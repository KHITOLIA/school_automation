import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { canAccessClass, isTeacherScoped, requireAuth, requireRole } from '../middleware/auth.js';
import {
  getPublicBaseUrl,
  getWhatsAppConfig,
  sendWhatsAppMessage,
  summarizeDispatches,
  type DispatchBatchSummary,
  type WhatsAppMessageRow,
} from '../services/whatsapp.js';

const router = Router();

async function dispatchExamReminder(examId: number): Promise<DispatchBatchSummary> {
  const waConfig = await getWhatsAppConfig();
  const exam = await db.queryOne<any>(
    `SELECT e.*, c.name AS class_name, c.section AS class_section
     FROM exams e JOIN classes c ON c.id = e.class_id WHERE e.id = $1`,
    [examId]
  );
  if (!exam) return summarizeDispatches([], waConfig.provider);

  const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
  const students = await db.query<{ id: number; full_name: string; parent_name: string; parent_whatsapp: string }>(
    `SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE class_id = $1 AND status = 'active'`,
    [exam.class_id]
  );

  const messages: WhatsAppMessageRow[] = [];
  for (const s of students.rows) {
    const body = [
      `📘 *Exam Schedule & Syllabus Reminder — ${settings?.school_name || 'School'}*`,
      '',
      `Dear *${s.parent_name}*, upcoming exam details for *${s.full_name}* (${exam.class_name} ${exam.class_section}):`,
      `📝 *Exam*: ${exam.exam_name}`,
      `📚 *Subject*: ${exam.subject}`,
      `📅 *Exam Date*: ${exam.exam_date}`,
      `⏰ *Timing*: ${exam.start_time}${exam.room ? ` | Room: ${exam.room}` : ''}`,
      `🎯 *Max Marks*: ${exam.max_marks} (Passing: ${exam.passing_marks})`,
      `📖 *Syllabus*: ${exam.syllabus}`,
    ].join('\n');

    messages.push(
      await sendWhatsAppMessage({
        phone: s.parent_whatsapp,
        contactName: s.parent_name,
        category: 'exam_reminder',
        body,
        studentId: s.id,
      })
    );
  }
  return summarizeDispatches(
    messages,
    waConfig.provider,
    'No active students found in the selected class yet, so no parent WhatsApp messages were sent.'
  );
}

async function dispatchMaterialWhatsApp(materialId: number): Promise<DispatchBatchSummary> {
  const waConfig = await getWhatsAppConfig();
  const m = await db.queryOne<any>(
    `SELECT m.*, c.name AS class_name, c.section AS class_section
     FROM study_materials m JOIN classes c ON c.id = m.class_id WHERE m.id = $1`,
    [materialId]
  );
  if (!m) return summarizeDispatches([], waConfig.provider);

  const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
  const students = await db.query<{ id: number; full_name: string; parent_name: string; parent_whatsapp: string }>(
    `SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE class_id = $1 AND status = 'active'`,
    [m.class_id]
  );

  const typeLabel: Record<string, string> = {
    exam_sheet: '📄 Exam Sheet / Question Paper',
    worksheet: '📝 Practice Worksheet',
    answer_key: '✅ Answer Key',
    syllabus_pdf: '📘 Official Syllabus Sheet',
  };

  const mediaUrl = m.file_id ? `/api/files/${m.file_id}/${encodeURIComponent(m.file_name || 'sheet.pdf')}` : null;
  const fullMediaUrl = mediaUrl ? `${getPublicBaseUrl()}${mediaUrl}` : null;

  const messages: WhatsAppMessageRow[] = [];
  for (const s of students.rows) {
    const body = [
      `*${typeLabel[m.material_type] || 'Study Sheet'} — ${settings?.school_name || 'School'}*`,
      `Class: *${m.class_name} ${m.class_section}* | Subject: *${m.subject}*`,
      '',
      `📌 *Title*: ${m.title}`,
      m.description ? `📋 *Notes*: ${m.description}` : '',
      `👩‍🏫 *Uploaded By*: ${m.teacher_name}`,
      fullMediaUrl ? `\n📥 *Download / View Sheet*: ${fullMediaUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    messages.push(
      await sendWhatsAppMessage({
        phone: s.parent_whatsapp,
        contactName: s.parent_name,
        category: 'worksheet',
        body,
        mediaUrl,
        mediaName: m.file_name,
        studentId: s.id,
      })
    );
  }

  const summary = summarizeDispatches(
    messages,
    waConfig.provider,
    'No active students found in the selected class yet, so no parent WhatsApp messages were sent.'
  );
  if (summary.sentCount > 0) {
    await db.query('UPDATE study_materials SET shared_count = shared_count + $1 WHERE id = $2', [summary.sentCount, m.id]);
  }
  return summary;
}

router.get('/exams', requireAuth, async (req, res) => {
  const params: unknown[] = [];
  const where = isTeacherScoped(req)
    ? (params.push(req.user!.id), 'WHERE EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.class_id = e.class_id AND tc.teacher_id = $1)')
    : '';
  const result = await db.query(
    `SELECT e.*, c.name AS class_name, c.section AS class_section
     FROM exams e JOIN classes c ON c.id = e.class_id
     ${where}
     ORDER BY e.exam_date ASC, e.id DESC`,
    params
  );
  res.json({ exams: result.rows });
});

router.post('/exams', requireAuth, requireRole('teacher'), async (req, res) => {
  try {
    const schema = z.object({
      examName: z.string().min(2),
      classId: z.number().int().positive(),
      subject: z.string().min(1),
      examDate: z.string().min(4),
      startTime: z.string().min(2),
      room: z.string().optional(),
      maxMarks: z.number().int().positive().default(100),
      passingMarks: z.number().int().nonnegative().default(33),
      syllabus: z.string().min(2),
      sendNow: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid exam payload', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (!(await canAccessClass(req, d.classId))) {
      res.status(403).json({ error: 'You can only schedule exams for your assigned classes.' });
      return;
    }
    const created = await db.queryOne<any>(
      `INSERT INTO exams (exam_name, class_id, subject, exam_date, start_time, room, max_marks, passing_marks, syllabus)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [d.examName.trim(), d.classId, d.subject.trim(), d.examDate, d.startTime, d.room || null, d.maxMarks, d.passingMarks, d.syllabus.trim()]
    );

    let dispatch: DispatchBatchSummary = {
      attempted: 0,
      sentCount: 0,
      simulatorCount: 0,
      failedCount: 0,
      provider: 'simulator',
      errors: [],
      warning: null,
    };
    if (d.sendNow) {
      dispatch = await dispatchExamReminder(created.id);
    }

    res.status(201).json({ exam: created, ...dispatch });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to schedule exam' });
  }
});

router.post('/exams/:id/remind', requireAuth, requireRole('teacher'), async (req, res) => {
  const exam = await db.queryOne<{ class_id: number }>('SELECT class_id FROM exams WHERE id = $1', [Number(req.params.id)]);
  if (!exam) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }
  if (!(await canAccessClass(req, exam.class_id))) {
    res.status(403).json({ error: 'You do not have access to this class.' });
    return;
  }
  const dispatch = await dispatchExamReminder(Number(req.params.id));
  res.json({ ok: dispatch.failedCount === 0, ...dispatch });
});

router.delete('/exams/:id', requireAuth, requireRole('teacher'), async (req, res) => {
  const exam = await db.queryOne<{ class_id: number }>('SELECT class_id FROM exams WHERE id = $1', [Number(req.params.id)]);
  if (exam && !(await canAccessClass(req, exam.class_id))) {
    res.status(403).json({ error: 'You do not have access to this class.' });
    return;
  }
  await db.query('DELETE FROM exams WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

// Exam Sheets & Worksheets
router.get('/materials', requireAuth, async (req, res) => {
  const params: unknown[] = [];
  const where = isTeacherScoped(req)
    ? (params.push(req.user!.id), 'WHERE EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.class_id = m.class_id AND tc.teacher_id = $1)')
    : '';
  const result = await db.query(
    `SELECT m.*, c.name AS class_name, c.section AS class_section
     FROM study_materials m JOIN classes c ON c.id = m.class_id
     ${where}
     ORDER BY m.created_at DESC, m.id DESC`,
    params
  );
  res.json({ materials: result.rows });
});

router.post('/materials', requireAuth, requireRole('teacher'), async (req, res) => {
  try {
    const schema = z.object({
      classId: z.number().int().positive(),
      subject: z.string().min(1),
      materialType: z.enum(['exam_sheet', 'worksheet', 'answer_key', 'syllabus_pdf']),
      title: z.string().min(2),
      description: z.string().optional(),
      fileId: z.string().nullable().optional(),
      fileName: z.string().nullable().optional(),
      teacherName: z.string().optional(),
      autoShare: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sheet/worksheet details' });
      return;
    }

    const d = parsed.data;
    if (!(await canAccessClass(req, d.classId))) {
      res.status(403).json({ error: 'You can only upload worksheets/exam sheets for your assigned classes.' });
      return;
    }
    const created = await db.queryOne<any>(
      `INSERT INTO study_materials (class_id, subject, material_type, title, description, file_id, file_name, teacher_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        d.classId,
        d.subject.trim(),
        d.materialType,
        d.title.trim(),
        d.description || null,
        d.fileId || null,
        d.fileName || null,
        d.teacherName || req.user!.name,
      ]
    );

    let dispatch: DispatchBatchSummary = {
      attempted: 0,
      sentCount: 0,
      simulatorCount: 0,
      failedCount: 0,
      provider: 'simulator',
      errors: [],
      warning: null,
    };
    if (d.autoShare !== false) {
      dispatch = await dispatchMaterialWhatsApp(created.id);
      created.shared_count = dispatch.sentCount;
    }

    res.status(201).json({ material: created, ...dispatch });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to share material' });
  }
});

router.post('/materials/:id/share', requireAuth, requireRole('teacher'), async (req, res) => {
  const mat = await db.queryOne<{ class_id: number }>('SELECT class_id FROM study_materials WHERE id = $1', [Number(req.params.id)]);
  if (!mat) {
    res.status(404).json({ error: 'Study material not found' });
    return;
  }
  if (!(await canAccessClass(req, mat.class_id))) {
    res.status(403).json({ error: 'You do not have access to this class.' });
    return;
  }
  const dispatch = await dispatchMaterialWhatsApp(Number(req.params.id));
  res.json({ ok: dispatch.failedCount === 0, ...dispatch });
});

router.delete('/materials/:id', requireAuth, requireRole('teacher'), async (req, res) => {
  const mat = await db.queryOne<{ class_id: number }>('SELECT class_id FROM study_materials WHERE id = $1', [Number(req.params.id)]);
  if (mat && !(await canAccessClass(req, mat.class_id))) {
    res.status(403).json({ error: 'You do not have access to this class.' });
    return;
  }
  await db.query('DELETE FROM study_materials WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

export default router;
