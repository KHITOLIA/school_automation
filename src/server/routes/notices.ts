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

async function dispatchNoticeWhatsApp(noticeId: number): Promise<DispatchBatchSummary> {
  const waConfig = await getWhatsAppConfig();
  const notice = await db.queryOne<any>('SELECT * FROM notices_diary WHERE id = $1', [noticeId]);
  if (!notice) return summarizeDispatches([], waConfig.provider, 'Notice not found.');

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

  const messages: WhatsAppMessageRow[] = [];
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

    messages.push(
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
      })
    );
  }

  const summary = summarizeDispatches(
    messages,
    waConfig.provider,
    notice.target_type === 'class'
      ? 'No active students found in the selected class yet, so no parent WhatsApp messages were sent.'
      : 'No active students found in the directory yet, so no parent WhatsApp messages were sent.'
  );
  await db.query(
    `UPDATE notices_diary SET status = 'sent', sent_at = NOW(), sent_count = sent_count + $1 WHERE id = $2`,
    [summary.sentCount, noticeId]
  );
  return summary;
}

router.get('/notices', requireAuth, async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (isTeacherScoped(req)) {
    params.push(req.user!.id);
    conditions.push(
      `(n.target_type = 'all' OR EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.class_id = n.class_id AND tc.teacher_id = $${params.length}))`
    );
  }
  if (category && category !== 'all') {
    params.push(category);
    conditions.push(`n.category = $${params.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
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
    if (isTeacherScoped(req)) {
      if (d.targetType === 'all') {
        res.status(403).json({ error: 'Teachers can only publish notices to their assigned classes.' });
        return;
      }
      if (!(await canAccessClass(req, d.classId))) {
        res.status(403).json({ error: 'You can only publish notices for classes assigned to you.' });
        return;
      }
    }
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

    let dispatch: DispatchBatchSummary = {
      attempted: 0,
      sentCount: 0,
      simulatorCount: 0,
      failedCount: 0,
      provider: 'simulator',
      errors: [],
      warning: null,
    };
    if (!isScheduled && d.sendNow !== false) {
      dispatch = await dispatchNoticeWhatsApp(created.id);
      created.status = 'sent';
      created.sent_count = dispatch.sentCount;
    }

    res.status(201).json({ notice: created, ...dispatch });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create notice/diary' });
  }
});

router.post('/notices/:id/send-now', requireAuth, requireRole('teacher'), async (req, res) => {
  const notice = await db.queryOne<{ target_type: string; class_id: number | null }>(
    'SELECT target_type, class_id FROM notices_diary WHERE id = $1',
    [Number(req.params.id)]
  );
  if (!notice) {
    res.status(404).json({ error: 'Notice not found' });
    return;
  }
  if (isTeacherScoped(req) && (notice.target_type === 'all' || !(await canAccessClass(req, notice.class_id)))) {
    res.status(403).json({ error: 'You can only send notices for your assigned classes.' });
    return;
  }
  const dispatch = await dispatchNoticeWhatsApp(Number(req.params.id));
  res.json({ ok: dispatch.failedCount === 0, ...dispatch });
});

router.delete('/notices/:id', requireAuth, requireRole('teacher'), async (req, res) => {
  const notice = await db.queryOne<{ target_type: string; class_id: number | null }>(
    'SELECT target_type, class_id FROM notices_diary WHERE id = $1',
    [Number(req.params.id)]
  );
  if (notice && isTeacherScoped(req) && (notice.target_type === 'all' || !(await canAccessClass(req, notice.class_id)))) {
    res.status(403).json({ error: 'You can only remove notices for your assigned classes.' });
    return;
  }
  await db.query('DELETE FROM notices_diary WHERE id = $1', [Number(req.params.id)]);
  res.json({ ok: true });
});

export default router;
