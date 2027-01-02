import { Router } from 'express';
import { db } from '../db/client.js';
import { canAccessStudent, isTeacherScoped, requireAuth, requireRole } from '../middleware/auth.js';
import { handleIncomingWhatsAppMessage } from '../services/botEngine.js';
import { runAutomatedJobs } from '../services/scheduler.js';
import { formatTwilioError, getWhatsAppConfig, normalizePhone, sendWhatsAppMessage, summarizeDispatches } from '../services/whatsapp.js';

const router = Router();

// Meta Cloud API Webhook Verification (GET)
router.get('/webhooks/whatsapp', async (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const waConfig = await getWhatsAppConfig();
  if (mode === 'subscribe' && token === waConfig.verifyToken) {
    res.status(200).send(String(challenge || ''));
    return;
  }
  res.status(403).send('Forbidden: Verify token mismatch');
});

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Meta Cloud API & Twilio WhatsApp Incoming Webhook (POST)
router.post('/webhooks/whatsapp', async (req, res) => {
  try {
    const payload = req.body || {};

    // 1. Meta Cloud API format
    if (payload.object === 'whatsapp_business_account' && Array.isArray(payload.entry)) {
      for (const entry of payload.entry) {
        for (const change of entry.changes || []) {
          const value = change.value || {};
          // Update delivery status ticks
          if (Array.isArray(value.statuses)) {
            for (const st of value.statuses) {
              if (st.id && st.status) {
                await db.query(`UPDATE whatsapp_messages SET delivery_status = $1 WHERE provider_message_id = $2`, [
                  st.status,
                  st.id,
                ]);
              }
            }
          }
          // Process incoming parent messages
          if (Array.isArray(value.messages)) {
            const contactsMap = new Map<string, string>();
            for (const c of value.contacts || []) {
              if (c.wa_id && c.profile?.name) contactsMap.set(c.wa_id, c.profile.name);
            }
            for (const msg of value.messages) {
              const text =
                msg.text?.body ||
                msg.button?.text ||
                msg.interactive?.button_reply?.title ||
                msg.interactive?.list_reply?.title ||
                '';
              if (msg.from && text) {
                await handleIncomingWhatsAppMessage({
                  rawPhone: msg.from,
                  contactName: contactsMap.get(msg.from),
                  text,
                  provider: 'meta',
                  providerMessageId: msg.id,
                });
              }
            }
          }
        }
      }
      res.status(200).json({ status: 'ok' });
      return;
    }

    // 2. Twilio WhatsApp Webhook format (x-www-form-urlencoded or JSON)
    if (payload.From && payload.Body) {
      const waConfig = await getWhatsAppConfig();
      const canUseTwilioRest =
        waConfig.provider === 'twilio' && Boolean(waConfig.twilioSid && waConfig.twilioAuthToken && waConfig.twilioNumber);

      const botResult = await handleIncomingWhatsAppMessage({
        rawPhone: String(payload.From),
        contactName: payload.ProfileName ? String(payload.ProfileName) : undefined,
        text: String(payload.Body),
        provider: 'twilio',
        providerMessageId: payload.MessageSid ? String(payload.MessageSid) : undefined,
      });

      // If Twilio REST API wasn't configured/active yet, or if REST dispatch failed (e.g. template mismatch/timeout),
      // fall back to TwiML so the parent still receives the in-session bot reply immediately!
      const hasFailedRestReply = botResult.outboundReplies.some(
        (m) => m.category !== 'admission_alert' && m.delivery_status === 'failed'
      );
      if ((!canUseTwilioRest || hasFailedRestReply) && botResult.outboundReplies.length > 0) {
        const xmlMessages = botResult.outboundReplies
          .filter((m) => m.category !== 'admission_alert' && (!canUseTwilioRest || m.delivery_status === 'failed'))
          .map((m) => `<Message>${escapeXml(m.body)}</Message>`)
          .join('');
        if (xmlMessages) {
          res.status(200).type('text/xml').send(`<Response>${xmlMessages}</Response>`);
          return;
        }
      }

      res.status(200).type('text/xml').send('<Response></Response>');
      return;
    }

    // 3. Twilio WhatsApp Delivery Status Callback
    if (payload.MessageSid && (payload.MessageStatus || payload.SmsStatus)) {
      const st = String(payload.MessageStatus || payload.SmsStatus).toLowerCase();
      const mappedStatus = st === 'undelivered' ? 'failed' : st;
      const errDetail =
        payload.ErrorCode || payload.ErrorMessage
          ? formatTwilioError(payload.ErrorCode, payload.ErrorMessage)
          : null;
      await db.query(
        `UPDATE whatsapp_messages
         SET delivery_status = $1,
             error_message = COALESCE($2, error_message)
         WHERE provider_message_id = $3`,
        [mappedStatus, errDetail, String(payload.MessageSid)]
      );
      res.status(200).json({ status: 'updated' });
      return;
    }

    res.status(200).json({ status: 'ignored' });
  } catch (err: any) {
    console.error('[Webhook Error]', err);
    res.status(500).json({ error: err?.message || 'Webhook error' });
  }
});

// Built-in Live WhatsApp Simulator Endpoint (uses the exact same botEngine!)
router.post('/simulator/incoming', requireAuth, requireRole('admission'), async (req, res) => {
  try {
    const phone = normalizePhone(String(req.body.phone || '+919900112233'));
    const contactName = req.body.contactName ? String(req.body.contactName) : undefined;
    const text = String(req.body.text || '').trim();
    if (!text) {
      res.status(400).json({ error: 'Message text is required' });
      return;
    }

    const result = await handleIncomingWhatsAppMessage({
      rawPhone: phone,
      contactName,
      text,
      provider: 'simulator',
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Simulator error' });
  }
});

router.get('/whatsapp/threads', requireAuth, requireRole('admission'), async (_req, res) => {
  const result = await db.query(
    `SELECT DISTINCT ON (m.phone)
       m.phone,
       COALESCE(s.parent_name, m.contact_name, ai.parent_name, m.phone) AS display_name,
       m.body AS last_message,
       m.direction AS last_direction,
       m.category AS last_category,
       m.created_at AS last_at,
       s.full_name AS student_name,
       ws.step AS bot_step,
       COALESCE(ws.bot_paused, FALSE) AS bot_paused
     FROM whatsapp_messages m
     LEFT JOIN students s ON s.parent_whatsapp = m.phone
     LEFT JOIN admission_inquiries ai ON ai.parent_whatsapp = m.phone
     LEFT JOIN whatsapp_sessions ws ON ws.phone = m.phone
     ORDER BY m.phone, m.created_at DESC, m.id DESC`
  );

  // Sort threads newest first
  const threads = result.rows.sort((a: any, b: any) => new Date(b.last_at).getTime() - new Date(a.last_at).getTime());
  res.json({ threads });
});

router.get('/whatsapp/threads/:phone', requireAuth, requireRole('admission'), async (req, res) => {
  const phone = normalizePhone(decodeURIComponent(req.params.phone));
  const messages = await db.query(
    `SELECT * FROM whatsapp_messages WHERE phone = $1 ORDER BY created_at ASC, id ASC`,
    [phone]
  );
  const session = await db.queryOne('SELECT * FROM whatsapp_sessions WHERE phone = $1', [phone]);
  const student = await db.queryOne(
    `SELECT s.*, c.name AS class_name, c.section AS class_section
     FROM students s JOIN classes c ON c.id = s.class_id WHERE s.parent_whatsapp = $1 LIMIT 1`,
    [phone]
  );
  const inquiry = await db.queryOne(
    `SELECT * FROM admission_inquiries WHERE parent_whatsapp = $1 ORDER BY updated_at DESC LIMIT 1`,
    [phone]
  );
  res.json({ phone, messages: messages.rows, session, student, inquiry });
});

router.post('/whatsapp/threads/:phone/reply', requireAuth, requireRole('admission'), async (req, res) => {
  const phone = normalizePhone(decodeURIComponent(req.params.phone));
  const text = String(req.body.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'Reply text is required' });
    return;
  }

  const msg = await sendWhatsAppMessage({
    phone,
    category: 'manual_reply',
    body: text,
  });

  if (req.body.pauseBot) {
    await db.query(
      `INSERT INTO whatsapp_sessions (phone, bot_paused) VALUES ($1, TRUE)
       ON CONFLICT (phone) DO UPDATE SET bot_paused = TRUE, updated_at = NOW()`,
      [phone]
    );
  }

  res.status(201).json({ message: msg });
});

router.post('/whatsapp/threads/:phone/toggle-bot', requireAuth, requireRole('admission'), async (req, res) => {
  const phone = normalizePhone(decodeURIComponent(req.params.phone));
  const paused = Boolean(req.body.paused);
  await db.query(
    `INSERT INTO whatsapp_sessions (phone, bot_paused) VALUES ($1, $2)
     ON CONFLICT (phone) DO UPDATE SET bot_paused = $2, updated_at = NOW()`,
    [phone, paused]
  );
  res.json({ ok: true, botPaused: paused });
});

router.get('/teacher/parent-messages', requireAuth, requireRole('teacher'), async (req, res) => {
  const teacherScoped = isTeacherScoped(req);
  const studentsRes = await db.query<{
    id: number;
    full_name: string;
    roll_no: string | null;
    parent_name: string;
    parent_whatsapp: string;
    class_id: number;
    class_name: string;
    class_section: string;
  }>(
    `SELECT s.id, s.full_name, s.roll_no, s.parent_name, s.parent_whatsapp,
            s.class_id, c.name AS class_name, c.section AS class_section
     FROM students s
     JOIN classes c ON c.id = s.class_id
     ${teacherScoped ? 'JOIN teacher_classes tc ON tc.class_id = s.class_id AND tc.teacher_id = $1' : ''}
     WHERE s.status = 'active'
     ORDER BY c.display_order ASC, s.full_name ASC`,
    teacherScoped ? [req.user!.id] : []
  );

  if (studentsRes.rows.length === 0) {
    res.json({ threads: [] });
    return;
  }

  const studentIds = studentsRes.rows.map((s) => s.id);
  const msgsRes = await db.query(
    `SELECT id, student_id, phone, direction, category, body, delivery_status, error_message, created_at
     FROM whatsapp_messages
     WHERE student_id = ANY($1::int[])
       AND category IN ('teacher_note', 'chat', 'leave_request', 'attendance', 'manual_reply')
     ORDER BY created_at ASC, id ASC`,
    [studentIds]
  );

  const byStudent = new Map<number, any[]>();
  for (const m of msgsRes.rows) {
    if (!m.student_id) continue;
    const list = byStudent.get(m.student_id) || [];
    list.push(m);
    byStudent.set(m.student_id, list);
  }

  const threads = studentsRes.rows
    .map((s) => {
      const msgs = byStudent.get(s.id) || [];
      const latest = msgs[msgs.length - 1] || null;
      return {
        studentId: s.id,
        fullName: s.full_name,
        rollNo: s.roll_no,
        className: s.class_name,
        classSection: s.class_section,
        parentName: s.parent_name,
        parentWhatsapp: s.parent_whatsapp,
        latestAt: latest?.created_at || null,
        latestCategory: latest?.category || null,
        latestDirection: latest?.direction || null,
        messages: msgs.slice(-25),
      };
    })
    .sort((a, b) => {
      if (a.latestAt && b.latestAt) return new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime();
      if (a.latestAt) return -1;
      if (b.latestAt) return 1;
      return a.fullName.localeCompare(b.fullName);
    });

  res.json({ threads });
});

router.post('/teacher/parent-messages/:studentId/reply', requireAuth, requireRole('teacher'), async (req, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isInteger(studentId) || studentId <= 0) {
    res.status(400).json({ error: 'Valid student ID is required' });
    return;
  }
  if (!(await canAccessStudent(req, studentId))) {
    res.status(403).json({ error: 'You can only message parents of students in your assigned classes.' });
    return;
  }
  const text = String(req.body.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'Message text is required' });
    return;
  }

  const student = await db.queryOne<{
    id: number;
    full_name: string;
    parent_name: string;
    parent_whatsapp: string;
  }>(`SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE id = $1 AND status = 'active'`, [studentId]);
  if (!student) {
    res.status(404).json({ error: 'Active student not found' });
    return;
  }

  const waConfig = await getWhatsAppConfig();
  const msg = await sendWhatsAppMessage({
    phone: student.parent_whatsapp,
    contactName: student.parent_name,
    category: 'manual_reply',
    body: `👩‍🏫 *Message from ${req.user!.name} (Class Teacher — ${student.full_name})*\n\n${text}`,
    studentId: student.id,
    isInSessionReply: true,
  });
  const summary = summarizeDispatches([msg], waConfig.provider);
  res.status(201).json({ message: msg, ...summary });
});

router.get('/whatsapp/status', requireAuth, async (_req, res) => {
  const waConfig = await getWhatsAppConfig();
  const configured =
    waConfig.provider === 'twilio'
      ? Boolean(waConfig.twilioSid && waConfig.twilioAuthToken && waConfig.twilioNumber)
      : waConfig.provider === 'meta'
        ? Boolean(waConfig.phoneNumberId && waConfig.accessToken)
        : false;

  const recentFailures = await db.query(
    `SELECT m.id, m.category, m.contact_name, right(m.phone, 4) AS phone_last4, m.provider, m.error_message, m.created_at
     FROM whatsapp_messages m
     WHERE m.direction = 'outbound'
       AND m.delivery_status = 'failed'
       AND m.provider = $1
       AND m.created_at >= NOW() - INTERVAL '24 hours'
       AND NOT EXISTS (
         SELECT 1 FROM whatsapp_messages ok
         WHERE ok.phone = m.phone
           AND ok.direction = 'outbound'
           AND ok.delivery_status != 'failed'
           AND ok.provider = $1
           AND ok.id > m.id
       )
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT 5`,
    [waConfig.provider]
  );

  res.json({
    provider: waConfig.provider,
    configured,
    recentFailures: recentFailures.rows,
  });
});

router.get('/whatsapp/logs', requireAuth, requireRole('accounts'), async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const direction = typeof req.query.direction === 'string' ? req.query.direction : '';

  const conditions: string[] = [];
  const params: unknown[] = [];
  if (category && category !== 'all') {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (direction && direction !== 'all') {
    params.push(direction);
    conditions.push(`direction = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const logs = await db.query(
    `SELECT * FROM whatsapp_messages ${where} ORDER BY created_at DESC, id DESC LIMIT 200`,
    params
  );
  res.json({ logs: logs.rows });
});

router.post('/automations/run-now', requireAuth, requireRole('accounts'), async (_req, res) => {
  const result = await runAutomatedJobs('manual');
  res.json(result);
});

router.get('/automations/runs', requireAuth, requireRole('accounts'), async (_req, res) => {
  const runs = await db.query('SELECT * FROM automation_runs ORDER BY created_at DESC LIMIT 50');
  res.json({ runs: runs.rows });
});

router.get('/dashboard/overview', requireAuth, async (req, res) => {
  const role = req.user!.role;
  const isAdmin = role === 'admin';
  const canViewAdmissions = isAdmin || role === 'admission';
  const canViewFees = isAdmin || role === 'accounts';
  const canViewAcademics = isAdmin || role === 'teacher';
  const todayStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [
    studentsCount,
    inquiriesStats,
    feeStats,
    waStats,
    upcomingExams,
    recentInquiries,
    recentMessages,
    recentRuns,
    pendingLeavesRow,
    complianceRes,
    pendingLeavesListRes,
  ] = await Promise.all([
    role === 'teacher'
      ? db.queryOne<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM students s
           JOIN teacher_classes tc ON tc.class_id = s.class_id AND tc.teacher_id = $1
           WHERE s.status = 'active'`,
          [req.user!.id]
        )
      : db.queryOne<{ total: string }>(`SELECT COUNT(*)::text AS total FROM students WHERE status = 'active'`),
    canViewAdmissions
      ? db.queryOne<{ total: string; new_count: string; form_sent: string; admitted: string }>(
          `SELECT
             COUNT(*)::text AS total,
             COUNT(*) FILTER (WHERE status IN ('new', 'form_submitted', 'follow_up'))::text AS new_count,
             COUNT(*) FILTER (WHERE status = 'form_sent')::text AS form_sent,
             COUNT(*) FILTER (WHERE status = 'admitted')::text AS admitted
           FROM admission_inquiries`
        )
      : Promise.resolve(null),
    canViewFees
      ? db.queryOne<{ pending_amount: string; overdue_count: string; collected_amount: string }>(
          `SELECT
             COALESCE(SUM(amount_due - amount_paid) FILTER (WHERE status != 'paid'), 0)::text AS pending_amount,
             COUNT(*) FILTER (WHERE status = 'overdue')::text AS overdue_count,
             COALESCE(SUM(amount_paid), 0)::text AS collected_amount
           FROM fee_invoices`
        )
      : Promise.resolve(null),
    role === 'teacher'
      ? db.queryOne<{ total_sent: string; total_inbound: string; homework_sent: string; reminders_sent: string }>(
          `SELECT
             '0'::text AS total_sent,
             '0'::text AS total_inbound,
             COALESCE(SUM(h.sent_count), 0)::text AS homework_sent,
             '0'::text AS reminders_sent
           FROM homework h
           JOIN teacher_classes tc ON tc.class_id = h.class_id AND tc.teacher_id = $1`,
          [req.user!.id]
        )
      : isAdmin || canViewFees
        ? db.queryOne<{ total_sent: string; total_inbound: string; homework_sent: string; reminders_sent: string }>(
            `SELECT
               COUNT(*) FILTER (WHERE direction = 'outbound')::text AS total_sent,
               COUNT(*) FILTER (WHERE direction = 'inbound')::text AS total_inbound,
               COUNT(*) FILTER (WHERE category = 'homework')::text AS homework_sent,
               COUNT(*) FILTER (WHERE category IN ('exam_reminder', 'fee_reminder'))::text AS reminders_sent
             FROM whatsapp_messages`
          )
        : Promise.resolve(null),
    role === 'teacher'
      ? db.query(
          `SELECT e.*, c.name AS class_name, c.section AS class_section
           FROM exams e
           JOIN classes c ON c.id = e.class_id
           JOIN teacher_classes tc ON tc.class_id = e.class_id AND tc.teacher_id = $1
           ORDER BY e.exam_date ASC LIMIT 5`,
          [req.user!.id]
        )
      : canViewAcademics
        ? db.query(
            `SELECT e.*, c.name AS class_name, c.section AS class_section
             FROM exams e JOIN classes c ON c.id = e.class_id
             ORDER BY e.exam_date ASC LIMIT 5`
          )
        : Promise.resolve({ rows: [] }),
    canViewAdmissions
      ? db.query(`SELECT * FROM admission_inquiries ORDER BY updated_at DESC LIMIT 5`)
      : Promise.resolve({ rows: [] }),
    isAdmin
      ? db.query(`SELECT * FROM whatsapp_messages ORDER BY created_at DESC, id DESC LIMIT 8`)
      : Promise.resolve({ rows: [] }),
    canViewFees
      ? db.query(`SELECT * FROM automation_runs ORDER BY created_at DESC LIMIT 5`)
      : Promise.resolve({ rows: [] }),
    role === 'teacher'
      ? db.queryOne<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM leave_requests lr
           JOIN teacher_classes tc ON tc.class_id = lr.class_id AND tc.teacher_id = $1
           WHERE lr.status = 'pending'`,
          [req.user!.id]
        )
      : isAdmin
        ? db.queryOne<{ total: string }>(`SELECT COUNT(*)::text AS total FROM leave_requests WHERE status = 'pending'`)
        : Promise.resolve(null),
    isAdmin
      ? db.query(
          `SELECT c.id, c.name, c.section, c.class_teacher_name,
                  COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'active')::int AS student_count,
                  COUNT(DISTINCT a.id) FILTER (WHERE a.attendance_date = $1)::int AS attendance_marked,
                  COUNT(DISTINCT a.id) FILTER (WHERE a.attendance_date = $1 AND a.status = 'absent')::int AS absent_count,
                  COUNT(DISTINCT h.id) FILTER (WHERE h.created_at::date = $1::date)::int AS homework_today
           FROM classes c
           LEFT JOIN students s ON s.class_id = c.id
           LEFT JOIN attendance_records a ON a.class_id = c.id
           LEFT JOIN homework h ON h.class_id = c.id
           GROUP BY c.id
           ORDER BY c.display_order ASC, c.name ASC, c.section ASC`,
          [todayStr]
        )
      : Promise.resolve({ rows: [] }),
    role === 'teacher'
      ? db.query(
          `SELECT lr.id, lr.student_id, lr.from_date, lr.to_date, lr.reason, lr.parent_name, lr.parent_phone, lr.created_at,
                  s.full_name AS student_name, c.name AS class_name, c.section AS class_section
           FROM leave_requests lr
           JOIN students s ON s.id = lr.student_id
           JOIN classes c ON c.id = lr.class_id
           JOIN teacher_classes tc ON tc.class_id = lr.class_id AND tc.teacher_id = $1
           WHERE lr.status = 'pending'
           ORDER BY lr.created_at DESC, lr.id DESC
           LIMIT 8`,
          [req.user!.id]
        )
      : isAdmin
        ? db.query(
            `SELECT lr.id, lr.student_id, lr.from_date, lr.to_date, lr.reason, lr.parent_name, lr.parent_phone, lr.created_at,
                    s.full_name AS student_name, c.name AS class_name, c.section AS class_section
             FROM leave_requests lr
             JOIN students s ON s.id = lr.student_id
             JOIN classes c ON c.id = lr.class_id
             WHERE lr.status = 'pending'
             ORDER BY lr.created_at DESC, lr.id DESC
             LIMIT 8`
          )
        : Promise.resolve({ rows: [] }),
  ]);

  const school = await db.queryOne<{ school_name: string; whatsapp_provider: string; scheduler_enabled: boolean }>(
    'SELECT school_name, whatsapp_provider, scheduler_enabled FROM school_settings WHERE id = 1'
  );

  res.json({
    school,
    stats: {
      activeStudents: Number(studentsCount?.total || 0),
      totalInquiries: canViewAdmissions ? Number(inquiriesStats?.total || 0) : 0,
      activeLeads: canViewAdmissions ? Number(inquiriesStats?.new_count || 0) : 0,
      admittedLeads: canViewAdmissions ? Number(inquiriesStats?.admitted || 0) : 0,
      pendingFees: canViewFees ? Number(feeStats?.pending_amount || 0) : 0,
      collectedFees: canViewFees ? Number(feeStats?.collected_amount || 0) : 0,
      overdueInvoices: canViewFees ? Number(feeStats?.overdue_count || 0) : 0,
      whatsappSent: isAdmin ? Number(waStats?.total_sent || 0) : 0,
      whatsappInbound: isAdmin ? Number(waStats?.total_inbound || 0) : 0,
      homeworkDispatched: canViewAcademics ? Number(waStats?.homework_sent || 0) : 0,
      autoRemindersSent: canViewFees ? Number(waStats?.reminders_sent || 0) : 0,
      pendingLeaves: canViewAcademics ? Number(pendingLeavesRow?.total || 0) : 0,
    },
    upcomingExams: upcomingExams.rows,
    recentInquiries: recentInquiries.rows,
    recentMessages: recentMessages.rows,
    recentRuns: recentRuns.rows,
    complianceSummary: complianceRes.rows,
    pendingLeavesList: pendingLeavesListRes.rows,
  });
});

export default router;
