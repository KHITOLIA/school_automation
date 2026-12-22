import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getPublicBaseUrl, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();

async function dispatchNoticeWhatsApp(noticeId: number): Promise<number> {
  const notice = await db.queryOne<any>('SELECT * FROM notices_diary WHERE id = $1', [noticeId]);
  if (!notice) return 0;

  const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
  const students =
    notice.target_type === 'class' && notice.class_id
      ? await db.query<{ id: number; parent_name: string; parent_whatsapp: string }>(
          `SELECT id, parent_name, parent_whatsapp FROM students WHERE class_id = $1 AND status = 'active'`,
          [notice.class_id]
        )
      : await db.query<{ id: number; parent_name: string; parent_whatsapp: string }>(
          `SELECT id, parent_name, parent_whatsapp FROM students WHERE status = 'active'`
        );

  const catLabels: Record<string, string> = {
    daily_diary: '📔 Daily School Diary',
    important_notice: '📢 Important School Notice',
    holiday: '🏖️ Holiday Announcement',
    ptm: '🤝 PTM Schedule Update',
    event: '🎉 School Event Update',
  };

  const mediaUrl = notice.attachment_file_id
    ? `/api/files/${notice.attachment_file_id}/${encodeURIComponent(notice.attachment_name || 'notice')}`
    : null;
  const fullMediaUrl = mediaUrl ? `${getPublicBaseUrl()}${mediaUrl}` : null;

  let count = 0;
  for (const s of students.rows) {
    const body = [
      `*${catLabels[notice.category] || 'School Update'} — ${settings?.school_name || 'School'}*`,
      '',
      `*${notice.title}*`,
      notice.event_date ? `📅 Date: ${notice.event_date}` : '',
      '',
      notice.content,
      fullMediaUrl ? `\n📎 *Circular / Attachment*: ${fullMediaUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await sendWhatsAppMessage({
      phone: s.parent_whatsapp,
      contactName: s.parent_name,
      category:
        notice.category === 'daily_diary'
          ? 'diary'
          : notice.category === 'important_notice'
            ? 'notice'
            : notice.category,
      body,
      mediaUrl,
      mediaName: notice.attachment_name,
      studentId: s.id,
    });
    count++;
  }

  await db.query(
    `UPDATE notices_diary SET status = 'sent', sent_at = NOW(), sent_count = sent_count + $1 WHERE id = $2`,
    [count, noticeId]
  );
  return count;
}

router.get('/notices', requireAuth, async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const params: unknown[] = [];
  const where = category && category !== 'all' ? (params.push(category), 'WHERE n.category = $1') : '';
  const result = await db.query(
    `SELECT n.*, c.name AS class_name, c.section AS class_section
     FROM notices_diary n
     LEFT JOIN classes c ON c.id = n.class_id
     ${where}
     ORDER BY n.created_at DESC, n.id DESC`,
    params
  );
  res.json({ notices: result.rows });
});

router.post('/notices', requireAuth, requireRole('teacher'), async (req, res) => {
  try {
    const schema = z.object({
      category: z.enum(['daily_diary', 'important_notice', 'holiday', 'ptm', 'event']),
      title: z.string().min(2),
      content: z.string().min(2),
      targetType: z.enum(['all', 'class']).default('all'),
      classId: z.number().int().positive().nullable().optional(),
      eventDate: z.string().nullable().optional(),
      attachmentFileId: z.string().nullable().optional(),
      attachmentName: z.string().nullable().optional(),
      scheduledFor: z.string().nullable().optional(),
      sendNow: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notice/diary entry', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const isScheduled = Boolean(d.scheduledFor && d.sendNow === false);
    const initialStatus = isScheduled ? 'scheduled' : 'draft';

    const created = await db.queryOne<any>(
      `INSERT INTO notices_diary (
        category, title, content, target_type, class_id, event_date,
        attachment_file_id, attachment_name, scheduled_for, status, created_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        d.category,
        d.title.trim(),
        d.content.trim(),
        d.targetType,
        d.targetType === 'class' ? d.classId || null : null,
        d.eventDate || null,
        d.attachmentFileId || null,
        d.attachmentName || null,
        isScheduled ? d.scheduledFor : null,
        initialStatus,
        req.user!.name,
      ]
    );

    let sentCount = 0;
    if (!isScheduled && d.sendNow !== false) {
      sentCount = await dispatchNoticeWhatsApp(created.id);
      created.status = 'sent';
      created.sent_count = sentCount;
    }

    res.status(201).json({ notice: created, sentCount });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create notice/diary' });
  }
});

router.post('/notices/:id/send-now', requireAuth, requireRole('teacher'), async (req, res) => {
  const sentCount = await dispatchNoticeWhatsApp(Number(req.params.id));
  res.json({ ok: true, sentCount });
});

router.delete('/notices/:id', requireAuth, requireRole('teacher'), async (req, res) => {
  await db.query('DELETE FROM notices_diary WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

export default router;
