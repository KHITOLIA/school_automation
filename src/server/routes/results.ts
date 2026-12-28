import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { canAccessClass, isTeacherScoped, requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { getPublicBaseUrl, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();

function calcGrade(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 33) return 'D';
  return 'F';
}

async function sendResultWhatsApp(schoolId: number, resultId: number): Promise<boolean> {
  const row = await db.queryOne<any>(
    `SELECT r.*, s.full_name, s.admission_no, s.roll_no, s.parent_name, s.parent_whatsapp,
            c.name AS class_name, c.section AS class_section
     FROM exam_results r
     JOIN students s ON s.id = r.student_id
     JOIN classes c ON c.id = r.class_id
     WHERE r.id = $1 AND r.school_id = $2`,
    [resultId, schoolId]
  );
  if (!row) return false;

  const settings = await db.queryOne<{ school_name: string }>(
    'SELECT school_name FROM school_settings WHERE school_id = $1',
    [schoolId]
  );
  const subjects: Array<{ subject: string; marksObtained: number; maxMarks: number; grade?: string }> =
    row.subjects_json || [];

  const subjectLines = subjects.map(
    (sub) => `• *${sub.subject}*: ${sub.marksObtained}/${sub.maxMarks} (${sub.grade || calcGrade((sub.marksObtained / sub.maxMarks) * 100)})`
  );
  const reportUrl = `${getPublicBaseUrl()}/report-card/${row.result_token}`;

  const body = [
    `🏆 *Exam Result Update — ${settings?.school_name || 'School'}*`,
    '',
    `Dear *${row.parent_name}*, results for *${row.exam_cycle}* are now published:`,
    `🎒 *Student*: ${row.full_name} (${row.class_name} ${row.class_section}, Roll #${row.roll_no || '-'})`,
    '',
    `*Subject-wise Performance:*`,
    ...subjectLines,
    '',
    `📊 *Total*: ${row.total_obtained}/${row.total_max} (*${Number(row.percentage).toFixed(1)}%*)`,
    `🎖️ *Overall Grade*: *${row.overall_grade}*${row.rank_in_class ? ` | Class Rank: #${row.rank_in_class}` : ''}`,
    row.teacher_remarks ? `💬 *Teacher Remarks*: _${row.teacher_remarks}_` : '',
    '',
    `📄 *View / Print Digital Report Card*:`,
    `${reportUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  await sendWhatsAppMessage({
    schoolId,
    phone: row.parent_whatsapp,
    contactName: row.parent_name,
    category: 'marks',
    body,
    studentId: row.student_id,
  });

  await db.query(
    `UPDATE exam_results SET published = TRUE, whatsapp_sent = TRUE, sent_at = NOW() WHERE id = $1 AND school_id = $2`,
    [resultId, schoolId]
  );
  return true;
}

router.get('/results', requireAuth, requireSchoolContext, async (req, res) => {
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const examCycle = typeof req.query.examCycle === 'string' ? req.query.examCycle.trim() : '';

  const conditions: string[] = ['r.school_id = $1'];
  const params: unknown[] = [req.schoolId!];
  if (isTeacherScoped(req)) {
    params.push(req.user!.id);
    conditions.push(
      `EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.school_id = r.school_id AND tc.class_id = r.class_id AND tc.teacher_id = $${params.length})`
    );
  }
  if (classId) {
    params.push(classId);
    conditions.push(`r.class_id = $${params.length}`);
  }
  if (examCycle) {
    params.push(examCycle);
    conditions.push(`r.exam_cycle = $${params.length}`);
  }

  const result = await db.query(
    `SELECT r.*, s.full_name AS student_name, s.admission_no, s.roll_no, s.parent_name, s.parent_whatsapp,
            c.name AS class_name, c.section AS class_section
     FROM exam_results r
     JOIN students s ON s.id = r.student_id
     JOIN classes c ON c.id = r.class_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY r.created_at DESC, r.percentage DESC`,
    params
  );
  res.json({ results: result.rows });
});

router.post('/results', requireAuth, requireRole('teacher'), requireSchoolContext, async (req, res) => {
  try {
    const schema = z.object({
      examCycle: z.string().min(2),
      studentId: z.number().int().positive(),
      subjects: z
        .array(
          z.object({
            subject: z.string().min(1),
            marksObtained: z.number().nonnegative(),
            maxMarks: z.number().positive(),
          })
        )
        .min(1),
      rankInClass: z.number().int().positive().nullable().optional(),
      attendancePct: z.number().min(0).max(100).nullable().optional(),
      teacherRemarks: z.string().optional(),
      publishAndSend: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid marks entry', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const student = await db.queryOne<{ id: number; class_id: number }>(
      'SELECT id, class_id FROM students WHERE id = $1 AND school_id = $2',
      [d.studentId, req.schoolId!]
    );
    if (!student) {
      res.status(404).json({ error: 'Student not found for this school' });
      return;
    }
    if (!(await canAccessClass(req, student.class_id))) {
      res.status(403).json({ error: 'You can only publish marks for students in your assigned classes.' });
      return;
    }

    const enrichedSubjects = d.subjects.map((sub) => ({
      ...sub,
      grade: calcGrade((sub.marksObtained / sub.maxMarks) * 100),
    }));

    const totalObtained = enrichedSubjects.reduce((acc, s) => acc + s.marksObtained, 0);
    const totalMax = enrichedSubjects.reduce((acc, s) => acc + s.maxMarks, 0);
    const percentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(1)) : 0;
    const overallGrade = calcGrade(percentage);
    const token = `rc_${crypto.randomBytes(5).toString('hex')}`;

    const upserted = await db.queryOne<any>(
      `INSERT INTO exam_results (
        school_id, result_token, exam_cycle, student_id, class_id, subjects_json,
        total_obtained, total_max, percentage, overall_grade, rank_in_class, attendance_pct, teacher_remarks, published
      ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT (school_id, exam_cycle, student_id) DO UPDATE SET
        subjects_json = EXCLUDED.subjects_json,
        total_obtained = EXCLUDED.total_obtained,
        total_max = EXCLUDED.total_max,
        percentage = EXCLUDED.percentage,
        overall_grade = EXCLUDED.overall_grade,
        rank_in_class = EXCLUDED.rank_in_class,
        attendance_pct = EXCLUDED.attendance_pct,
        teacher_remarks = EXCLUDED.teacher_remarks
      RETURNING *`,
      [
        req.schoolId!,
        token,
        d.examCycle.trim(),
        student.id,
        student.class_id,
        JSON.stringify(enrichedSubjects),
        totalObtained,
        totalMax,
        percentage,
        overallGrade,
        d.rankInClass ?? null,
        d.attendancePct ?? null,
        d.teacherRemarks || null,
        Boolean(d.publishAndSend),
      ]
    );

    let sent = false;
    if (d.publishAndSend) {
      sent = await sendResultWhatsApp(req.schoolId!, upserted.id);
      upserted.whatsapp_sent = sent;
      upserted.published = true;
    }

    res.status(201).json({ result: upserted, sent });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to save marks' });
  }
});

router.post('/results/:id/send', requireAuth, requireRole('teacher'), requireSchoolContext, async (req, res) => {
  const row = await db.queryOne<{ class_id: number }>('SELECT class_id FROM exam_results WHERE id = $1 AND school_id = $2', [
    Number(req.params.id),
    req.schoolId!,
  ]);
  if (!row) {
    res.status(404).json({ error: 'Result not found' });
    return;
  }
  if (!(await canAccessClass(req, row.class_id))) {
    res.status(403).json({ error: 'You can only send marks for your assigned classes.' });
    return;
  }
  const ok = await sendResultWhatsApp(req.schoolId!, Number(req.params.id));
  if (!ok) {
    res.status(404).json({ error: 'Result not found' });
    return;
  }
  res.json({ ok: true });
});

router.post('/results/bulk-publish', requireAuth, requireRole('teacher'), requireSchoolContext, async (req, res) => {
  const examCycle = typeof req.body.examCycle === 'string' ? req.body.examCycle.trim() : '';
  const classId = req.body.classId ? Number(req.body.classId) : null;

  const conditions = ['school_id = $1', 'whatsapp_sent = FALSE'];
  const params: unknown[] = [req.schoolId!];
  if (isTeacherScoped(req)) {
    params.push(req.user!.id);
    conditions.push(
      `EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.school_id = exam_results.school_id AND tc.class_id = exam_results.class_id AND tc.teacher_id = $${params.length})`
    );
  }
  if (examCycle) {
    params.push(examCycle);
    conditions.push(`exam_cycle = $${params.length}`);
  }
  if (classId) {
    params.push(classId);
    conditions.push(`class_id = $${params.length}`);
  }

  const pending = await db.query<{ id: number }>(
    `SELECT id FROM exam_results WHERE ${conditions.join(' AND ')}`,
    params
  );

  let sentCount = 0;
  for (const r of pending.rows) {
    const ok = await sendResultWhatsApp(req.schoolId!, r.id);
    if (ok) sentCount++;
  }

  res.json({ ok: true, sentCount });
});

router.get('/public/report-card/:token', async (req, res) => {
  const row = await db.queryOne<any>(
    `SELECT r.*, s.full_name AS student_name, s.admission_no, s.roll_no, s.parent_name,
            c.name AS class_name, c.section AS class_section, c.class_teacher_name
     FROM exam_results r
     JOIN students s ON s.id = r.student_id
     JOIN classes c ON c.id = r.class_id
     WHERE r.result_token = $1`,
    [req.params.token]
  );
  if (!row) {
    res.status(404).json({ error: 'Report card not found' });
    return;
  }

  const school = await db.queryOne(
    'SELECT school_name, tagline, address, phone, email, academic_session, principal_name FROM school_settings WHERE school_id = $1',
    [row.school_id]
  );
  res.json({ reportCard: row, school });
});

export default router;
