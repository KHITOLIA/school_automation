import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { canAccessClass, isTeacherScoped, requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { getPublicBaseUrl, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();

async function dispatchHomeworkWhatsApp(hw: {
  id: number;
  school_id: number;
  class_id: number;
  subject: string;
  title: string;
  description: string;
  due_date: string;
  attachment_file_id: string | null;
  attachment_name: string | null;
  teacher_name: string;
}): Promise<number> {
  const settings = await db.queryOne<{ school_name: string }>(
    'SELECT school_name FROM school_settings WHERE school_id = $1',
    [hw.school_id]
  );
  const cls = await db.queryOne<{ name: string; section: string }>(
    'SELECT name, section FROM classes WHERE id = $1 AND school_id = $2',
    [hw.class_id, hw.school_id]
  );
  const students = await db.query<{ id: number; full_name: string; parent_name: string; parent_whatsapp: string }>(
    `SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE school_id = $1 AND class_id = $2 AND status = 'active'`,
    [hw.school_id, hw.class_id]
  );

  const mediaUrl = hw.attachment_file_id
    ? `/api/files/${hw.attachment_file_id}/${encodeURIComponent(hw.attachment_name || 'homework')}`
    : null;
  const fullMediaUrl = mediaUrl ? `${getPublicBaseUrl()}${mediaUrl}` : null;

  let sentCount = 0;
  for (const s of students.rows) {
    const body = [
      `📚 *Daily Homework — ${settings?.school_name || 'School'}*`,
      `Class: *${cls?.name || ''} ${cls?.section || ''}* | Student: *${s.full_name}*`,
      '',
      `📖 *Subject*: ${hw.subject}`,
      `📝 *Title*: ${hw.title}`,
      `📋 *Instructions*: ${hw.description}`,
      `📅 *Due Date*: ${hw.due_date}`,
      `👩‍🏫 *Teacher*: ${hw.teacher_name}`,
      fullMediaUrl ? `\n📎 *Attachment*: ${fullMediaUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await sendWhatsAppMessage({
      schoolId: hw.school_id,
      phone: s.parent_whatsapp,
      contactName: s.parent_name,
      category: 'homework',
      body,
      mediaUrl,
      mediaName: hw.attachment_name,
      studentId: s.id,
    });
    sentCount++;
  }

  await db.query('UPDATE homework SET sent_count = sent_count + $1 WHERE id = $2 AND school_id = $3', [
    sentCount,
    hw.id,
    hw.school_id,
  ]);
  return sentCount;
}

router.get('/homework', requireAuth, requireSchoolContext, async (req, res) => {
  const classId = req.query.classId ? Number(req.query.classId) : null;
  const conditions: string[] = ['h.school_id = $1'];
  const params: unknown[] = [req.schoolId!];
  if (isTeacherScoped(req)) {
    params.push(req.user!.id);
    conditions.push(
      `EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.school_id = h.school_id AND tc.class_id = h.class_id AND tc.teacher_id = $${params.length})`
    );
  }
  if (classId) {
    params.push(classId);
    conditions.push(`h.class_id = $${params.length}`);
  }
  const result = await db.query(
    `SELECT h.*, c.name AS class_name, c.section AS class_section
     FROM homework h
     JOIN classes c ON c.id = h.class_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY h.created_at DESC, h.id DESC`,
    params
  );
  res.json({ homework: result.rows });
});

router.post('/homework', requireAuth, requireRole('teacher'), requireSchoolContext, async (req, res) => {
  try {
    const schema = z.object({
      classId: z.number().int().positive(),
      subject: z.string().min(1),
      title: z.string().min(2),
      description: z.string().min(2),
      dueDate: z.string().min(4),
      attachmentFileId: z.string().nullable().optional(),
      attachmentName: z.string().nullable().optional(),
      teacherName: z.string().optional(),
      autoSend: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid homework fields', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const cls = await db.queryOne('SELECT id FROM classes WHERE id = $1 AND school_id = $2', [d.classId, req.schoolId!]);
    if (!cls) {
      res.status(404).json({ error: 'Class not found for this school' });
      return;
    }
    if (!(await canAccessClass(req, d.classId))) {
      res.status(403).json({ error: 'You can only publish homework for classes assigned to you.' });
      return;
    }

    const autoSend = d.autoSend !== false;
    const created = await db.queryOne<any>(
      `INSERT INTO homework (
        school_id, class_id, subject, title, description, due_date, attachment_file_id, attachment_name, teacher_name, auto_sent
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *`,
      [
        req.schoolId!,
        d.classId,
        d.subject.trim(),
        d.title.trim(),
        d.description.trim(),
        d.dueDate,
        d.attachmentFileId || null,
        d.attachmentName || null,
        d.teacherName || req.user!.name,
        autoSend,
      ]
    );

    let sentCount = 0;
    if (autoSend) {
      sentCount = await dispatchHomeworkWhatsApp(created);
      created.sent_count = sentCount;
    }

    res.status(201).json({ homework: created, sentCount });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to publish homework' });
  }
});

router.post('/homework/:id/resend', requireAuth, requireRole('teacher'), requireSchoolContext, async (req, res) => {
  const hw = await db.queryOne<any>('SELECT * FROM homework WHERE id = $1 AND school_id = $2', [
    Number(req.params.id),
    req.schoolId!,
  ]);
  if (!hw) {
    res.status(404).json({ error: 'Homework not found' });
    return;
  }
  if (!(await canAccessClass(req, hw.class_id))) {
    res.status(403).json({ error: 'You do not have access to this class.' });
    return;
  }
  const sentCount = await dispatchHomeworkWhatsApp(hw);
  res.json({ ok: true, sentCount });
});

router.delete('/homework/:id', requireAuth, requireRole('teacher'), requireSchoolContext, async (req, res) => {
  const hw = await db.queryOne<{ class_id: number }>('SELECT class_id FROM homework WHERE id = $1 AND school_id = $2', [
    Number(req.params.id),
    req.schoolId!,
  ]);
  if (hw && !(await canAccessClass(req, hw.class_id))) {
    res.status(403).json({ error: 'You do not have access to this class.' });
    return;
  }
  await db.query('DELETE FROM homework WHERE id = $1 AND school_id = $2', [Number(req.params.id), req.schoolId!]);
  res.json({ ok: true });
});

export default router;
