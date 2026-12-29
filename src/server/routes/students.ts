import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { ensureDefaultClassesForSchool } from '../db/defaultClasses.js';
import { canAccessClass, canAccessStudent, isTeacherScoped, requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { normalizePhone } from '../services/whatsapp.js';

const router = Router();

router.get('/classes', requireAuth, requireSchoolContext, async (req, res) => {
  await ensureDefaultClassesForSchool(req.schoolId!);
  const result = isTeacherScoped(req)
    ? await db.query(
        `SELECT c.*, COUNT(s.id) FILTER (WHERE s.status = 'active')::int AS student_count
         FROM classes c
         JOIN teacher_classes tc ON tc.class_id = c.id AND tc.school_id = c.school_id AND tc.teacher_id = $2
         LEFT JOIN students s ON s.class_id = c.id AND s.school_id = c.school_id
         WHERE c.school_id = $1
         GROUP BY c.id
         ORDER BY c.display_order ASC, c.name ASC, c.section ASC`,
        [req.schoolId!, req.user!.id]
      )
    : await db.query(
        `SELECT c.*,
                COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'active')::int AS student_count,
                COALESCE(
                  JSON_AGG(DISTINCT JSONB_BUILD_OBJECT('id', u.id, 'name', u.name))
                  FILTER (WHERE u.id IS NOT NULL),
                  '[]'::json
                ) AS assigned_teachers
         FROM classes c
         LEFT JOIN students s ON s.class_id = c.id AND s.school_id = c.school_id
         LEFT JOIN teacher_classes tc ON tc.class_id = c.id AND tc.school_id = c.school_id
         LEFT JOIN users u ON u.id = tc.teacher_id AND u.school_id = c.school_id
         WHERE c.school_id = $1
         GROUP BY c.id
         ORDER BY c.display_order ASC, c.name ASC, c.section ASC`,
        [req.schoolId!]
      );
  res.json({ classes: result.rows });
});

router.post('/classes', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(1, 'Class name is required'),
      section: z.string().trim().min(1, 'Section is required').default('A'),
      classTeacherName: z.string().trim().optional().nullable(),
      displayOrder: z.coerce.number().int().optional(),
      teacherIds: z.array(z.coerce.number().int().positive()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid class payload' });
      return;
    }

    const created = await db.queryOne<{ id: number } & Record<string, any>>(
      `INSERT INTO classes (school_id, name, section, class_teacher_name, display_order)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        req.schoolId!,
        parsed.data.name,
        parsed.data.section,
        parsed.data.classTeacherName || null,
        parsed.data.displayOrder ?? 10,
      ]
    );

    if (created && (req.user!.role === 'admin' || req.user!.role === 'super_admin') && parsed.data.teacherIds?.length) {
      const uniqueTeachers = [...new Set(parsed.data.teacherIds)];
      for (const tid of uniqueTeachers) {
        const teacherRow = await db.queryOne<{ id: number }>(
          "SELECT id FROM users WHERE id = $1 AND school_id = $2 AND role = 'teacher'",
          [tid, req.schoolId!]
        );
        if (teacherRow) {
          await db.query(
            'INSERT INTO teacher_classes (school_id, teacher_id, class_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
            [req.schoolId!, tid, created.id]
          );
        }
      }
    }

    res.status(201).json({ classItem: created });
  } catch (err: any) {
    if (err?.code === '23505' || String(err?.message).toLowerCase().includes('unique')) {
      res.status(409).json({ error: `Class "${req.body?.name}" (${req.body?.section || 'A'}) already exists.` });
      return;
    }
    res.status(500).json({ error: err?.message || 'Failed to create class' });
  }
});

router.get('/students', requireAuth, requireSchoolContext, async (req, res) => {
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const rollNo = typeof req.query.rollNo === 'string' ? req.query.rollNo.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: string[] = ['s.school_id = $1'];
  const params: unknown[] = [req.schoolId!];

  if (isTeacherScoped(req)) {
    params.push(req.user!.id);
    conditions.push(
      `EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.school_id = s.school_id AND tc.class_id = s.class_id AND tc.teacher_id = $${params.length})`
    );
  }
  if (classId) {
    params.push(classId);
    conditions.push(`s.class_id = $${params.length}`);
  }
  if (rollNo) {
    params.push(`%${rollNo}%`);
    conditions.push(`COALESCE(s.roll_no, '') ILIKE $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(
      `(s.full_name ILIKE $${params.length} OR s.parent_name ILIKE $${params.length} OR s.parent_whatsapp ILIKE $${params.length} OR s.admission_no ILIKE $${params.length} OR COALESCE(s.roll_no, '') ILIKE $${params.length})`
    );
  }

  const result = await db.query(
    `SELECT s.*,
            c.name AS class_name,
            c.section AS class_section,
            att.total_days::int AS total_attendance_days,
            att.attendance_pct::float AS attendance_pct,
            res_latest.percentage::float AS latest_pct,
            res_latest.overall_grade AS latest_grade,
            res_latest.exam_cycle AS latest_exam_cycle,
            COALESCE(res_cnt.exams_count, 0)::int AS exams_count
     FROM students s
     JOIN classes c ON c.id = s.class_id
     LEFT JOIN LATERAL (
       SELECT COUNT(*) AS total_days,
              CASE WHEN COUNT(*) > 0
                THEN ROUND((COUNT(*) FILTER (WHERE status IN ('present', 'late', 'leave'))::numeric / COUNT(*)) * 100, 1)
                ELSE NULL
              END AS attendance_pct
       FROM attendance_records ar
       WHERE ar.student_id = s.id AND ar.school_id = s.school_id
     ) att ON TRUE
     LEFT JOIN LATERAL (
       SELECT percentage, overall_grade, exam_cycle
       FROM exam_results r
       WHERE r.student_id = s.id AND r.school_id = s.school_id
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 1
     ) res_latest ON TRUE
     LEFT JOIN LATERAL (
       SELECT COUNT(*) AS exams_count FROM exam_results r WHERE r.student_id = s.id AND r.school_id = s.school_id
     ) res_cnt ON TRUE
     WHERE ${conditions.join(' AND ')}
     ORDER BY c.display_order ASC,
              CASE WHEN s.roll_no ~ '^[0-9]+$' THEN s.roll_no::int ELSE 999999 END ASC,
              s.roll_no ASC,
              s.full_name ASC`,
    params
  );
  res.json({ students: result.rows });
});

router.get('/students/:id/progress', requireAuth, requireSchoolContext, async (req, res) => {
  const id = Number(req.params.id);
  const schoolId = req.schoolId!;
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Valid student ID is required' });
    return;
  }
  const student = await db.queryOne<any>(
    `SELECT s.*, c.name AS class_name, c.section AS class_section, c.class_teacher_name
     FROM students s
     JOIN classes c ON c.id = s.class_id AND c.school_id = s.school_id
     WHERE s.id = $1 AND s.school_id = $2`,
    [id, schoolId]
  );
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  if (!(await canAccessStudent(req, id))) {
    res.status(403).json({ error: 'You only have access to students in your assigned classes.' });
    return;
  }

  const canSeeFees =
    req.user!.role === 'super_admin' || req.user!.role === 'admin' || req.user!.role === 'accounts';
  const [attSummary, attRecent, results, leaves, gatePasses, hwCount, fees] = await Promise.all([
    db.queryOne<{
      total_days: string;
      present_days: string;
      absent_days: string;
      late_days: string;
      leave_days: string;
    }>(
      `SELECT COUNT(*)::text AS total_days,
              COUNT(*) FILTER (WHERE status = 'present')::text AS present_days,
              COUNT(*) FILTER (WHERE status = 'absent')::text AS absent_days,
              COUNT(*) FILTER (WHERE status = 'late')::text AS late_days,
              COUNT(*) FILTER (WHERE status = 'leave')::text AS leave_days
       FROM attendance_records WHERE student_id = $1 AND school_id = $2`,
      [id, schoolId]
    ),
    db.query(
      `SELECT attendance_date, status, remarks, locked_leave, marked_by
       FROM attendance_records
       WHERE student_id = $1 AND school_id = $2
       ORDER BY attendance_date DESC
       LIMIT 12`,
      [id, schoolId]
    ),
    db.query(
      `SELECT id, result_token, exam_cycle, subjects_json, total_obtained, total_max,
              percentage, overall_grade, rank_in_class, attendance_pct, teacher_remarks, created_at
       FROM exam_results
       WHERE student_id = $1 AND school_id = $2
       ORDER BY created_at DESC, id DESC`,
      [id, schoolId]
    ),
    db.query(
      `SELECT id, from_date, to_date, reason, status, source, created_at
       FROM leave_requests
       WHERE student_id = $1 AND school_id = $2
       ORDER BY created_at DESC
       LIMIT 8`,
      [id, schoolId]
    ),
    db.query(
      `SELECT id, pass_code, pickup_by_name, relation, reason, pickup_time, created_at
       FROM gate_passes
       WHERE student_id = $1 AND school_id = $2
       ORDER BY created_at DESC
       LIMIT 8`,
      [id, schoolId]
    ),
    db.queryOne<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM homework WHERE class_id = $1 AND school_id = $2`,
      [student.class_id, schoolId]
    ),
    canSeeFees
      ? db.query(
          `SELECT id, invoice_no, receipt_token, fee_title, amount_due, amount_paid, due_date, status, paid_at
           FROM fee_invoices
           WHERE student_id = $1 AND school_id = $2
           ORDER BY due_date DESC`,
          [id, schoolId]
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const totalDays = Number(attSummary?.total_days || 0);
  const attendedDays =
    Number(attSummary?.present_days || 0) +
    Number(attSummary?.late_days || 0) +
    Number(attSummary?.leave_days || 0);

  res.json({
    student,
    attendance: {
      totalDays,
      presentDays: Number(attSummary?.present_days || 0),
      absentDays: Number(attSummary?.absent_days || 0),
      lateDays: Number(attSummary?.late_days || 0),
      leaveDays: Number(attSummary?.leave_days || 0),
      attendancePct: totalDays > 0 ? Number(((attendedDays / totalDays) * 100).toFixed(1)) : null,
      recent: attRecent.rows,
    },
    results: results.rows,
    leaves: leaves.rows,
    gatePasses: gatePasses.rows,
    homeworkCount: Number(hwCount?.total || 0),
    fees: fees.rows,
  });
});

const studentSchema = z.object({
  admissionNo: z.string().trim().min(1, 'Admission No is required'),
  rollNo: z.string().trim().nullish(),
  fullName: z.string().trim().min(2, 'Student name must be at least 2 characters'),
  classId: z.coerce.number().int().positive('Please select a class first'),
  parentName: z.string().trim().min(2, 'Parent name must be at least 2 characters'),
  parentWhatsapp: z.string().trim().min(8, 'Enter a valid parent WhatsApp number (min 8 digits)'),
  secondaryPhone: z.string().trim().nullish(),
  parentEmail: z.string().trim().nullish(),
  transportOpted: z.boolean().optional(),
  transportRoute: z.string().trim().nullish(),
  monthlyFeeAmount: z.coerce.number().int().nonnegative().optional(),
  status: z.enum(['active', 'inactive', 'alumni']).optional(),
});

router.post('/students', requireAuth, requireRole('teacher', 'admission'), requireSchoolContext, async (req, res) => {
  try {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student fields', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const cls = await db.queryOne('SELECT id FROM classes WHERE id = $1 AND school_id = $2', [d.classId, req.schoolId!]);
    if (!cls) {
      res.status(404).json({ error: 'Selected class not found for this school' });
      return;
    }
    if (!(await canAccessClass(req, d.classId))) {
      res.status(403).json({ error: 'You can only add students to classes assigned to you by the School Admin.' });
      return;
    }

    const created = await db.queryOne(
      `INSERT INTO students (
        school_id, admission_no, roll_no, full_name, class_id, parent_name, parent_whatsapp,
        secondary_phone, parent_email, transport_opted, transport_route, monthly_fee_amount, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      RETURNING *`,
      [
        req.schoolId!,
        d.admissionNo,
        d.rollNo || null,
        d.fullName,
        d.classId,
        d.parentName,
        normalizePhone(d.parentWhatsapp),
        d.secondaryPhone ? normalizePhone(d.secondaryPhone) : null,
        d.parentEmail || null,
        Boolean(d.transportOpted),
        d.transportRoute || null,
        d.monthlyFeeAmount ?? 4500,
        d.status || 'active',
      ]
    );
    res.status(201).json({ student: created });
  } catch (err: any) {
    if (err?.code === '23505' || String(err?.message).toLowerCase().includes('unique')) {
      res.status(409).json({ error: `A student with Admission No "${req.body?.admissionNo}" already exists.` });
      return;
    }
    res.status(500).json({ error: err?.message || 'Could not add student' });
  }
});

const updateStudentSchema = studentSchema.partial();

router.put('/students/:id', requireAuth, requireRole('teacher', 'admission'), requireSchoolContext, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }
    if (!(await canAccessStudent(req, id))) {
      res.status(403).json({ error: 'You can only edit students in your assigned classes.' });
      return;
    }
    const parsed = updateStudentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student update payload' });
      return;
    }
    const d = parsed.data;
    if (d.classId !== undefined && d.classId !== null && !(await canAccessClass(req, Number(d.classId)))) {
      res.status(403).json({ error: 'You cannot move a student into an unassigned class.' });
      return;
    }
    const updated = await db.queryOne(
      `UPDATE students SET
        roll_no = COALESCE($1, roll_no),
        full_name = COALESCE($2, full_name),
        class_id = COALESCE($3, class_id),
        parent_name = COALESCE($4, parent_name),
        parent_whatsapp = COALESCE($5, parent_whatsapp),
        parent_email = COALESCE($6, parent_email),
        transport_opted = COALESCE($7, transport_opted),
        transport_route = COALESCE($8, transport_route),
        monthly_fee_amount = COALESCE($9, monthly_fee_amount),
        status = COALESCE($10, status)
       WHERE id = $11 AND school_id = $12
       RETURNING *`,
      [
        d.rollNo ?? null,
        d.fullName ?? null,
        d.classId ?? null,
        d.parentName ?? null,
        d.parentWhatsapp ? normalizePhone(d.parentWhatsapp) : null,
        d.parentEmail ?? null,
        typeof d.transportOpted === 'boolean' ? d.transportOpted : null,
        d.transportRoute ?? null,
        d.monthlyFeeAmount ?? null,
        d.status ?? null,
        id,
        req.schoolId!,
      ]
    );
    res.json({ student: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update student' });
  }
});

router.delete('/students/:id', requireAuth, requireRole('teacher', 'admission'), requireSchoolContext, async (req, res) => {
  const id = Number(req.params.id);
  if (!(await canAccessStudent(req, id))) {
    res.status(403).json({ error: 'You can only remove students from your assigned classes.' });
    return;
  }
  await db.query('DELETE FROM students WHERE id = $1 AND school_id = $2', [id, req.schoolId!]);
  res.json({ ok: true });
});

router.get('/students/sample-csv', (_req, res) => {
  const csv = [
    'admission_no,roll_no,full_name,class_name,section,parent_name,parent_whatsapp,parent_email,transport_opted,transport_route,monthly_fee_amount',
    'ADM-101,11,Rohan Kulkarni,Class 5,A,Sandeep Kulkarni,+919822334455,sandeep@example.com,true,Route R1,4500',
    'ADM-102,12,Tara Verma,Class 8,A,Meena Verma,+919822334466,meena@example.com,false,,5166',
  ].join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="students_import_template.csv"');
  res.send(csv);
});

router.post('/students/import-csv', requireAuth, requireRole('teacher', 'admission'), requireSchoolContext, async (req, res) => {
  try {
    const csvText = String(req.body.csvText || '').trim();
    if (!csvText) {
      res.status(400).json({ error: 'CSV content is empty' });
      return;
    }

    const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      res.status(400).json({ error: 'CSV must include header row and at least one student row' });
      return;
    }
    if (lines.length > 501) {
      res.status(400).json({ error: 'Maximum 500 students per CSV import batch.' });
      return;
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const schoolId = req.schoolId!;
    const preparedRows: Array<{
      admNo: string;
      rollNo: string | null;
      fullName: string;
      classId: number;
      parentName: string;
      parentWhatsapp: string;
      parentEmail: string | null;
      transportOpted: boolean;
      transportRoute: string | null;
      monthlyFeeAmount: number;
    }> = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] ?? '';
      });

      if (!row.full_name || !row.parent_whatsapp || !row.class_name) continue;
      const section = row.section || 'A';

      let cls = await db.queryOne<{ id: number }>(
        'SELECT id FROM classes WHERE school_id = $1 AND LOWER(name) = LOWER($2) AND LOWER(section) = LOWER($3)',
        [schoolId, row.class_name, section]
      );
      if (isTeacherScoped(req)) {
        if (!cls || !(await canAccessClass(req, cls.id))) {
          res.status(403).json({
            error: `Row ${i}: Class "${row.class_name} ${section}" is not assigned to you. Ask School Admin to create/assign it first.`,
          });
          return;
        }
      } else if (!cls) {
        cls = await db.queryOne<{ id: number }>(
          'INSERT INTO classes (school_id, name, section) VALUES ($1, $2, $3) RETURNING id',
          [schoolId, row.class_name, section]
        );
      }

      const admNo = row.admission_no || `ADM-${Date.now()}-${i}`;
      if (row.admission_no && isTeacherScoped(req)) {
        const existingStudent = await db.queryOne<{ class_id: number }>(
          'SELECT class_id FROM students WHERE school_id = $1 AND admission_no = $2',
          [schoolId, admNo]
        );
        if (existingStudent && !(await canAccessClass(req, existingStudent.class_id))) {
          res.status(403).json({
            error: `Row ${i}: Student "${admNo}" belongs to another class that is not assigned to you.`,
          });
          return;
        }
      }

      preparedRows.push({
        admNo,
        rollNo: row.roll_no || null,
        fullName: row.full_name,
        classId: cls!.id,
        parentName: row.parent_name || 'Parent',
        parentWhatsapp: normalizePhone(row.parent_whatsapp),
        parentEmail: row.parent_email || null,
        transportOpted: row.transport_opted === 'true' || row.transport_opted === 'yes',
        transportRoute: row.transport_route || null,
        monthlyFeeAmount: Number(row.monthly_fee_amount) || 4500,
      });
    }

    if (preparedRows.length === 0) {
      res.status(400).json({ error: 'No valid student rows found. Ensure full_name, parent_whatsapp, and class_name are filled.' });
      return;
    }

    for (const r of preparedRows) {
      await db.query(
        `INSERT INTO students (
          school_id, admission_no, roll_no, full_name, class_id, parent_name, parent_whatsapp,
          parent_email, transport_opted, transport_route, monthly_fee_amount
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (school_id, admission_no) DO UPDATE SET
          full_name = EXCLUDED.full_name,
          class_id = EXCLUDED.class_id,
          parent_name = EXCLUDED.parent_name,
          parent_whatsapp = EXCLUDED.parent_whatsapp`,
        [
          schoolId,
          r.admNo,
          r.rollNo,
          r.fullName,
          r.classId,
          r.parentName,
          r.parentWhatsapp,
          r.parentEmail,
          r.transportOpted,
          r.transportRoute,
          r.monthlyFeeAmount,
        ]
      );
    }

    res.json({ imported: preparedRows.length });
  } catch {
    res.status(500).json({ error: 'CSV import failed' });
  }
});

export default router;
