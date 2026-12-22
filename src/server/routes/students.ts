import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { normalizePhone } from '../services/whatsapp.js';

const router = Router();

router.get('/classes', requireAuth, requireSchoolContext, async (req, res) => {
  const result = await db.query(
    `SELECT c.*, COUNT(s.id) FILTER (WHERE s.status = 'active')::int AS student_count
     FROM classes c
     LEFT JOIN students s ON s.class_id = c.id AND s.school_id = c.school_id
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
      name: z.string().min(1),
      section: z.string().min(1).default('A'),
      classTeacherName: z.string().optional(),
      displayOrder: z.number().int().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid class payload' });
      return;
    }

    const created = await db.queryOne(
      `INSERT INTO classes (school_id, name, section, class_teacher_name, display_order)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        req.schoolId!,
        parsed.data.name.trim(),
        parsed.data.section.trim(),
        parsed.data.classTeacherName || null,
        parsed.data.displayOrder ?? 10,
      ]
    );
    res.status(201).json({ classItem: created });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create class' });
  }
});

router.get('/students', requireAuth, requireSchoolContext, async (req, res) => {
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: string[] = ['s.school_id = $1'];
  const params: unknown[] = [req.schoolId!];

  if (classId) {
    params.push(classId);
    conditions.push(`s.class_id = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(
      `(s.full_name ILIKE $${params.length} OR s.parent_name ILIKE $${params.length} OR s.parent_whatsapp ILIKE $${params.length} OR s.admission_no ILIKE $${params.length})`
    );
  }

  const result = await db.query(
    `SELECT s.*, c.name AS class_name, c.section AS class_section
     FROM students s
     JOIN classes c ON c.id = s.class_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY c.display_order ASC, s.roll_no ASC, s.full_name ASC`,
    params
  );
  res.json({ students: result.rows });
});

const studentSchema = z.object({
  admissionNo: z.string().min(1),
  rollNo: z.string().optional(),
  fullName: z.string().min(2),
  classId: z.number().int().positive(),
  parentName: z.string().min(2),
  parentWhatsapp: z.string().min(8),
  secondaryPhone: z.string().optional(),
  parentEmail: z.string().optional(),
  transportOpted: z.boolean().optional(),
  transportRoute: z.string().optional(),
  monthlyFeeAmount: z.number().int().nonnegative().optional(),
  status: z.enum(['active', 'inactive', 'alumni']).optional(),
});

router.post('/students', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  try {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid student fields', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const cls = await db.queryOne('SELECT id FROM classes WHERE id = $1 AND school_id = $2', [d.classId, req.schoolId!]);
    if (!cls) {
      res.status(404).json({ error: 'Selected class not found for this school' });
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
        d.admissionNo.trim(),
        d.rollNo || null,
        d.fullName.trim(),
        d.classId,
        d.parentName.trim(),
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
    res.status(500).json({ error: err?.message || 'Could not add student' });
  }
});

router.put('/students/:id', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const d = req.body;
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
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update student' });
  }
});

router.delete('/students/:id', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  await db.query('DELETE FROM students WHERE id = $1 AND school_id = $2', [Number(req.params.id), req.schoolId!]);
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

router.post('/students/import-csv', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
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

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    let imported = 0;
    const schoolId = req.schoolId!;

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
      if (!cls) {
        cls = await db.queryOne<{ id: number }>(
          'INSERT INTO classes (school_id, name, section) VALUES ($1, $2, $3) RETURNING id',
          [schoolId, row.class_name, section]
        );
      }

      const admNo = row.admission_no || `ADM-${Date.now()}-${i}`;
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
          admNo,
          row.roll_no || null,
          row.full_name,
          cls!.id,
          row.parent_name || 'Parent',
          normalizePhone(row.parent_whatsapp),
          row.parent_email || null,
          row.transport_opted === 'true' || row.transport_opted === 'yes',
          row.transport_route || null,
          Number(row.monthly_fee_amount) || 4500,
        ]
      );
      imported++;
    }

    res.json({ imported });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'CSV import failed' });
  }
});

export default router;
