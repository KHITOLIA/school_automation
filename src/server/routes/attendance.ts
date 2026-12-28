import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { canAccessClass, canAccessStudent, isTeacherScoped, requireAuth, requireRole } from '../middleware/auth.js';
import {
  getWhatsAppConfig,
  sendWhatsAppMessage,
  summarizeDispatches,
  type DispatchBatchSummary,
  type WhatsAppMessageRow,
} from '../services/whatsapp.js';

const router = Router();

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function expandDateRange(fromDate: string, toDate: string): string[] {
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return [fromDate];
  }
  const dates: string[] = [];
  const cur = new Date(start);
  while (cur <= end && dates.length < 14) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

router.get('/attendance', requireAuth, requireRole('teacher'), async (req, res) => {
  const classId = Number(req.query.classId);
  const date = typeof req.query.date === 'string' && req.query.date.trim() ? req.query.date.trim() : todayDateStr();

  if (!classId || !Number.isInteger(classId)) {
    res.status(400).json({ error: 'classId is required' });
    return;
  }
  if (!(await canAccessClass(req, classId))) {
    res.status(403).json({ error: 'You only have attendance access to your assigned classes.' });
    return;
  }

  const rows = await db.query(
    `SELECT s.id AS student_id, s.admission_no, s.roll_no, s.full_name, s.parent_name, s.parent_whatsapp,
            ar.status AS saved_status, ar.remarks, ar.parent_notified, ar.marked_by, ar.updated_at,
            COALESCE(ar.locked_leave, FALSE) AS locked_leave,
            EXISTS (
              SELECT 1 FROM leave_requests lr
              WHERE lr.student_id = s.id AND lr.status = 'approved' AND lr.source = 'whatsapp'
                AND $2 >= lr.from_date AND $2 <= lr.to_date
            ) AS has_approved_wa_leave
     FROM students s
     LEFT JOIN attendance_records ar ON ar.student_id = s.id AND ar.attendance_date = $2
     WHERE s.class_id = $1 AND s.status = 'active'
     ORDER BY s.roll_no ASC, s.full_name ASC`,
    [classId, date]
  );

  const entries = rows.rows.map((r: any) => ({
    studentId: r.student_id,
    admissionNo: r.admission_no,
    rollNo: r.roll_no,
    fullName: r.full_name,
    parentName: r.parent_name,
    parentWhatsapp: r.parent_whatsapp,
    status: r.saved_status || 'present',
    isMarked: Boolean(r.saved_status),
    remarks: r.remarks || '',
    parentNotified: Boolean(r.parent_notified),
    lockedLeave: Boolean(r.locked_leave || r.has_approved_wa_leave),
    markedBy: r.marked_by || null,
  }));

  const summary = {
    total: entries.length,
    marked: entries.filter((e: any) => e.isMarked).length,
    present: entries.filter((e: any) => e.status === 'present').length,
    absent: entries.filter((e: any) => e.status === 'absent').length,
    late: entries.filter((e: any) => e.status === 'late').length,
    leave: entries.filter((e: any) => e.status === 'leave').length,
  };

  res.json({ date, classId, entries, summary });
});

router.post('/attendance', requireAuth, requireRole('teacher'), async (req, res) => {
  try {
    const schema = z.object({
      classId: z.coerce.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
      entries: z
        .array(
          z.object({
            studentId: z.coerce.number().int().positive(),
            status: z.enum(['present', 'absent', 'late', 'leave']),
            remarks: z.string().max(200).optional(),
          })
        )
        .min(1),
      notifyAbsentees: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attendance payload' });
      return;
    }

    const d = parsed.data;
    if (!(await canAccessClass(req, d.classId))) {
      res.status(403).json({ error: 'You can only mark attendance for your assigned classes.' });
      return;
    }

    const cls = await db.queryOne<{ name: string; section: string }>('SELECT name, section FROM classes WHERE id = $1', [
      d.classId,
    ]);
    const studentsRes = await db.query<{
      id: number;
      full_name: string;
      parent_name: string;
      parent_whatsapp: string;
    }>(`SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE class_id = $1 AND status = 'active'`, [
      d.classId,
    ]);
    const studentMap = new Map(studentsRes.rows.map((s) => [s.id, s]));

    for (const entry of d.entries) {
      if (!studentMap.has(entry.studentId)) {
        res.status(400).json({ error: `Student #${entry.studentId} does not belong to this class.` });
        return;
      }
    }

    const settings = await db.queryOne<{ school_name: string; phone: string }>(
      'SELECT school_name, phone FROM school_settings WHERE id = 1'
    );
    const waConfig = await getWhatsAppConfig();
    const shouldNotify = d.notifyAbsentees !== false;
    const messages: WhatsAppMessageRow[] = [];

    for (const entry of d.entries) {
      const existing = await db.queryOne<{ status: string; remarks: string | null; parent_notified: boolean; locked_leave: boolean }>(
        'SELECT status, remarks, parent_notified, locked_leave FROM attendance_records WHERE student_id = $1 AND attendance_date = $2',
        [entry.studentId, d.date]
      );

      const hasApprovedWaLeave = await db.queryOne<{ id: number }>(
        `SELECT id FROM leave_requests
         WHERE student_id = $1 AND status = 'approved' AND source = 'whatsapp'
           AND $2 >= from_date AND $2 <= to_date
         LIMIT 1`,
        [entry.studentId, d.date]
      );
      const isLocked = Boolean(existing?.locked_leave || hasApprovedWaLeave);
      if (isLocked) {
        const existingRemark = String(existing?.remarks || '').trim();
        const incomingRemark = String(entry.remarks || '').trim();
        if (entry.status !== 'leave' || (existingRemark && incomingRemark !== existingRemark)) {
          res.status(403).json({
            error:
              "This Leave record was approved from the parent's own WhatsApp request and is audit-locked (cannot be edited).",
          });
          return;
        }
        continue;
      }

      let parentNotified = existing?.status === entry.status ? Boolean(existing.parent_notified) : false;

      await db.query(
        `INSERT INTO attendance_records (student_id, class_id, attendance_date, status, remarks, marked_by, parent_notified)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (student_id, attendance_date) DO UPDATE SET
           status = EXCLUDED.status,
           remarks = EXCLUDED.remarks,
           marked_by = EXCLUDED.marked_by,
           parent_notified = CASE
             WHEN attendance_records.status = EXCLUDED.status THEN attendance_records.parent_notified
             ELSE FALSE
           END,
           updated_at = NOW()`,
        [entry.studentId, d.classId, d.date, entry.status, entry.remarks?.trim() || null, req.user!.name, parentNotified]
      );

      if (shouldNotify && entry.status === 'absent' && !parentNotified) {
        const student = studentMap.get(entry.studentId)!;
        const body = [
          `🚨 *Attendance Alert — ${settings?.school_name || 'School'}*`,
          '',
          `Dear *${student.parent_name}*,`,
          `*${student.full_name}* (*${cls?.name || ''} ${cls?.section || ''}*) has been marked *ABSENT* today (*${d.date}*).`,
          entry.remarks?.trim() ? `📝 Note: ${entry.remarks.trim()}` : '',
          '',
          `If this is an unplanned absence or you'd like to submit a leave note, please reply here or call ${settings?.phone || 'the school office'}.`,
        ]
          .filter(Boolean)
          .join('\n');

        const msg = await sendWhatsAppMessage({
          phone: student.parent_whatsapp,
          contactName: student.parent_name,
          category: 'attendance',
          body,
          studentId: student.id,
        });
        messages.push(msg);

        if (msg.delivery_status !== 'failed') {
          await db.query(
            `UPDATE attendance_records SET parent_notified = TRUE WHERE student_id = $1 AND attendance_date = $2`,
            [student.id, d.date]
          );
        }
      }
    }

    const dispatch: DispatchBatchSummary =
      messages.length > 0
        ? summarizeDispatches(messages, waConfig.provider)
        : {
            attempted: 0,
            sentCount: 0,
            simulatorCount: 0,
            failedCount: 0,
            provider: waConfig.provider,
            errors: [],
            warning: null,
          };

    res.json({ ok: true, savedCount: d.entries.length, ...dispatch });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to save attendance' });
  }
});

router.get('/attendance/summary', requireAuth, async (req, res) => {
  const studentId = Number(req.query.studentId);
  if (!studentId || !Number.isInteger(studentId)) {
    res.status(400).json({ error: 'studentId is required' });
    return;
  }
  if (!(await canAccessStudent(req, studentId))) {
    res.status(403).json({ error: 'You do not have access to this student.' });
    return;
  }

  const row = await db.queryOne<{
    total_days: string;
    attended_days: string;
    absent_days: string;
    leave_days: string;
  }>(
    `SELECT
       COUNT(*)::text AS total_days,
       COUNT(*) FILTER (WHERE status IN ('present', 'late'))::text AS attended_days,
       COUNT(*) FILTER (WHERE status = 'absent')::text AS absent_days,
       COUNT(*) FILTER (WHERE status = 'leave')::text AS leave_days
     FROM attendance_records WHERE student_id = $1`,
    [studentId]
  );

  const totalDays = Number(row?.total_days || 0);
  const attendedDays = Number(row?.attended_days || 0);
  const attendancePct = totalDays > 0 ? Number(((attendedDays / totalDays) * 100).toFixed(1)) : null;

  res.json({
    studentId,
    totalDays,
    attendedDays,
    absentDays: Number(row?.absent_days || 0),
    leaveDays: Number(row?.leave_days || 0),
    attendancePct,
  });
});

// Leave Requests (Parent -> Assigned Class Teacher Approval)
router.get('/leaves', requireAuth, requireRole('teacher'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (isTeacherScoped(req)) {
    params.push(req.user!.id);
    conditions.push(
      `EXISTS (SELECT 1 FROM teacher_classes tc WHERE tc.class_id = lr.class_id AND tc.teacher_id = $${params.length})`
    );
  }
  if (status && status !== 'all') {
    params.push(status);
    conditions.push(`lr.status = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await db.query(
    `SELECT lr.*, s.full_name AS student_name, s.admission_no, s.roll_no,
            c.name AS class_name, c.section AS class_section
     FROM leave_requests lr
     JOIN students s ON s.id = lr.student_id
     JOIN classes c ON c.id = lr.class_id
     ${where}
     ORDER BY CASE WHEN lr.status = 'pending' THEN 0 ELSE 1 END, lr.created_at DESC`,
    params
  );
  res.json({ leaves: result.rows });
});

router.post('/leaves', requireAuth, requireRole('teacher'), async (req, res) => {
  try {
    const schema = z.object({
      studentId: z.coerce.number().int().positive(),
      fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().trim().min(2, 'Leave reason is required'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid leave request payload' });
      return;
    }

    const d = parsed.data;
    const student = await db.queryOne<{ id: number; class_id: number; parent_name: string; parent_whatsapp: string }>(
      'SELECT id, class_id, parent_name, parent_whatsapp FROM students WHERE id = $1',
      [d.studentId]
    );
    if (!student) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    if (!(await canAccessClass(req, student.class_id))) {
      res.status(403).json({ error: 'You can only log leave requests for your assigned classes.' });
      return;
    }

    const created = await db.queryOne(
      `INSERT INTO leave_requests (student_id, class_id, parent_phone, parent_name, from_date, to_date, reason, status, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', 'staff')
       RETURNING *`,
      [student.id, student.class_id, student.parent_whatsapp, student.parent_name, d.fromDate, d.toDate, d.reason]
    );
    res.status(201).json({ leave: created });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create leave request' });
  }
});

router.patch('/leaves/:id', requireAuth, requireRole('teacher'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      action: z.enum(['approve', 'decline']),
      reviewNote: z.string().max(250).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Action must be approve or decline' });
      return;
    }

    const leave = await db.queryOne<any>(
      `SELECT lr.*, s.full_name, c.name AS class_name, c.section AS class_section
       FROM leave_requests lr
       JOIN students s ON s.id = lr.student_id
       JOIN classes c ON c.id = lr.class_id
       WHERE lr.id = $1`,
      [id]
    );
    if (!leave) {
      res.status(404).json({ error: 'Leave request not found' });
      return;
    }
    if (!(await canAccessClass(req, leave.class_id))) {
      res.status(403).json({ error: 'You can only review leave requests for your assigned classes.' });
      return;
    }
    if (leave.status !== 'pending') {
      res.status(409).json({
        error: `This leave request was already ${leave.status} and is audit-locked.`,
      });
      return;
    }

    const nextStatus = parsed.data.action === 'approve' ? 'approved' : 'declined';
    const note = parsed.data.reviewNote?.trim() || null;

    const updated = await db.queryOne(
      `UPDATE leave_requests
       SET status = $1, reviewed_by = $2, review_note = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [nextStatus, req.user!.name, note, id]
    );

    if (nextStatus === 'approved') {
      const dates = expandDateRange(leave.from_date, leave.to_date);
      const isParentBotLeave = leave.source === 'whatsapp';
      const leaveNote = isParentBotLeave
        ? `Parent WhatsApp Leave: ${leave.reason}`
        : `Approved leave: ${leave.reason}`;
      for (const dt of dates) {
        await db.query(
          `INSERT INTO attendance_records (student_id, class_id, attendance_date, status, remarks, marked_by, parent_notified, locked_leave)
           VALUES ($1, $2, $3, 'leave', $4, $5, TRUE, $6)
           ON CONFLICT (student_id, attendance_date) DO UPDATE SET
             status = 'leave',
             remarks = CASE WHEN attendance_records.locked_leave THEN attendance_records.remarks ELSE EXCLUDED.remarks END,
             marked_by = CASE WHEN attendance_records.locked_leave THEN attendance_records.marked_by ELSE EXCLUDED.marked_by END,
             locked_leave = (attendance_records.locked_leave OR EXCLUDED.locked_leave),
             updated_at = NOW()`,
          [leave.student_id, leave.class_id, dt, leaveNote, req.user!.name, isParentBotLeave]
        );
      }
    }

    const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
    const waConfig = await getWhatsAppConfig();
    const dateSpan = leave.from_date === leave.to_date ? leave.from_date : `${leave.from_date} to ${leave.to_date}`;
    const body =
      nextStatus === 'approved'
        ? [
            `✅ *Leave Approved — ${settings?.school_name || 'School'}*`,
            '',
            `Dear *${leave.parent_name || 'Parent'}*,`,
            `Leave for *${leave.full_name}* (*${leave.class_name} ${leave.class_section}*) for *${dateSpan}* has been *APPROVED* by ${req.user!.name}.`,
            note ? `💬 Note: ${note}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `ℹ️ *Leave Request Update — ${settings?.school_name || 'School'}*`,
            '',
            `Dear *${leave.parent_name || 'Parent'}*,`,
            `Leave request for *${leave.full_name}* (*${leave.class_name} ${leave.class_section}*) for *${dateSpan}* was marked as *DECLINED* by ${req.user!.name}.`,
            note ? `💬 Note: ${note}` : 'Please contact the class teacher / office for details.',
          ].join('\n');

    const msg = await sendWhatsAppMessage({
      phone: leave.parent_phone,
      contactName: leave.parent_name,
      category: 'leave_request',
      body,
      studentId: leave.student_id,
    });
    const summary = summarizeDispatches([msg], waConfig.provider);

    res.json({ leave: updated, ...summary });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update leave request' });
  }
});

export default router;
