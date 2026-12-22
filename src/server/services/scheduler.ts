import cron from 'node-cron';
import { db } from '../db/client.js';
import { sendWhatsAppMessage } from './whatsapp.js';

function todayIsoIST(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function diffDays(targetIso: string, baseIso: string): number {
  const t = new Date(`${targetIso}T00:00:00Z`).getTime();
  const b = new Date(`${baseIso}T00:00:00Z`).getTime();
  return Math.round((t - b) / (1000 * 60 * 60 * 24));
}

export async function runAutomatedJobsForSchool(
  schoolId: number,
  triggeredBy: 'scheduler' | 'manual' = 'scheduler'
): Promise<{
  examRemindersSent: number;
  feeRemindersSent: number;
  scheduledNoticesSent: number;
  totalSent: number;
  summary: string;
}> {
  const settings = await db.queryOne<{
    school_name: string;
    upi_id: string | null;
    auto_exam_reminder_days: number[];
    auto_fee_reminder_days_before: number;
    auto_fee_overdue_interval_days: number;
    scheduler_enabled: boolean;
  }>(
    `SELECT ss.school_name, ss.upi_id, ss.auto_exam_reminder_days, ss.auto_fee_reminder_days_before,
            ss.auto_fee_overdue_interval_days, ss.scheduler_enabled
     FROM school_settings ss
     JOIN schools s ON s.id = ss.school_id
     WHERE ss.school_id = $1 AND s.is_active = TRUE`,
    [schoolId]
  );

  if (!settings) {
    return { examRemindersSent: 0, feeRemindersSent: 0, scheduledNoticesSent: 0, totalSent: 0, summary: 'School inactive or missing' };
  }

  if (triggeredBy === 'scheduler' && !settings.scheduler_enabled) {
    return { examRemindersSent: 0, feeRemindersSent: 0, scheduledNoticesSent: 0, totalSent: 0, summary: 'Scheduler paused' };
  }

  const today = todayIsoIST();
  let examRemindersSent = 0;
  let feeRemindersSent = 0;
  let scheduledNoticesSent = 0;

  // 1. Automatic Exam Reminders
  const reminderOffsets: number[] = Array.isArray(settings.auto_exam_reminder_days)
    ? settings.auto_exam_reminder_days.map(Number)
    : [7, 2, 0];

  const exams = await db.query<{
    id: number;
    exam_name: string;
    class_id: number;
    class_name: string;
    section: string;
    subject: string;
    exam_date: string;
    start_time: string;
    room: string | null;
    syllabus: string;
    last_reminder_days_sent: number[];
  }>(
    `SELECT e.*, c.name AS class_name, c.section
     FROM exams e
     JOIN classes c ON c.id = e.class_id
     WHERE e.school_id = $1 AND e.exam_date >= $2`,
    [schoolId, today]
  );

  for (const exam of exams.rows) {
    const daysLeft = diffDays(exam.exam_date, today);
    const alreadySent: number[] = Array.isArray(exam.last_reminder_days_sent) ? exam.last_reminder_days_sent : [];
    const matchingOffset = reminderOffsets.find((off) => daysLeft === off && !alreadySent.includes(off));
    if (matchingOffset === undefined) continue;

    const students = await db.query<{ id: number; full_name: string; parent_name: string; parent_whatsapp: string }>(
      `SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE school_id = $1 AND class_id = $2 AND status = 'active'`,
      [schoolId, exam.class_id]
    );

    const whenLabel =
      daysLeft === 0 ? 'TODAY' : daysLeft === 1 ? 'TOMORROW' : `in ${daysLeft} days (${exam.exam_date})`;

    for (const s of students.rows) {
      const msgBody = [
        `📘 *Exam Reminder — ${settings.school_name}*`,
        '',
        `Dear *${s.parent_name}*, reminder for *${s.full_name}* (${exam.class_name} ${exam.section}):`,
        `📝 *Exam*: ${exam.exam_name}`,
        `📚 *Subject*: ${exam.subject}`,
        `📅 *Date*: ${exam.exam_date} (*${whenLabel}*)`,
        `⏰ *Time*: ${exam.start_time}${exam.room ? ` | Room: ${exam.room}` : ''}`,
        `📖 *Syllabus*: ${exam.syllabus}`,
        '',
        `Wishing ${s.full_name} all the very best!`,
      ].join('\n');

      await sendWhatsAppMessage({
        schoolId,
        phone: s.parent_whatsapp,
        contactName: s.parent_name,
        category: 'exam_reminder',
        body: msgBody,
        studentId: s.id,
      });
      examRemindersSent++;
    }

    const updatedSent = [...alreadySent, matchingOffset];
    await db.query(`UPDATE exams SET last_reminder_days_sent = $1 WHERE id = $2 AND school_id = $3`, [
      JSON.stringify(updatedSent),
      exam.id,
      schoolId,
    ]);
  }

  // 2. Scheduled Notices / Diary
  const scheduledNotices = await db.query<{
    id: number;
    category: string;
    title: string;
    content: string;
    target_type: string;
    class_id: number | null;
    event_date: string | null;
    attachment_file_id: string | null;
    attachment_name: string | null;
  }>(
    `SELECT * FROM notices_diary WHERE school_id = $1 AND status = 'scheduled' AND scheduled_for <= NOW()`,
    [schoolId]
  );

  for (const notice of scheduledNotices.rows) {
    const students =
      notice.target_type === 'class' && notice.class_id
        ? await db.query<{ id: number; parent_name: string; parent_whatsapp: string }>(
            `SELECT id, parent_name, parent_whatsapp FROM students WHERE school_id = $1 AND class_id = $2 AND status = 'active'`,
            [schoolId, notice.class_id]
          )
        : await db.query<{ id: number; parent_name: string; parent_whatsapp: string }>(
            `SELECT id, parent_name, parent_whatsapp FROM students WHERE school_id = $1 AND status = 'active'`,
            [schoolId]
          );

    const catLabels: Record<string, string> = {
      daily_diary: '📔 Daily School Diary',
      important_notice: '📢 Important School Notice',
      holiday: '🏖️ Holiday Announcement',
      ptm: '🤝 PTM Schedule Update',
      event: '🎉 School Event Update',
    };

    const mediaUrl = notice.attachment_file_id
      ? `/api/files/${notice.attachment_file_id}/${encodeURIComponent(notice.attachment_name || 'attachment')}`
      : null;

    let count = 0;
    for (const s of students.rows) {
      const msgBody = [
        `*${catLabels[notice.category] || 'School Update'} — ${settings.school_name}*`,
        '',
        `*${notice.title}*`,
        notice.event_date ? `📅 Date: ${notice.event_date}` : '',
        '',
        notice.content,
      ]
        .filter(Boolean)
        .join('\n');

      await sendWhatsAppMessage({
        schoolId,
        phone: s.parent_whatsapp,
        contactName: s.parent_name,
        category: notice.category === 'daily_diary' ? 'diary' : notice.category === 'important_notice' ? 'notice' : notice.category,
        body: msgBody,
        mediaUrl,
        mediaName: notice.attachment_name,
        studentId: s.id,
      });
      count++;
      scheduledNoticesSent++;
    }

    await db.query(
      `UPDATE notices_diary SET status = 'sent', sent_at = NOW(), sent_count = $1 WHERE id = $2 AND school_id = $3`,
      [count, notice.id, schoolId]
    );
  }

  // 3. Fee Due & Overdue Reminders
  await db.query(
    `UPDATE fee_invoices SET status = 'overdue' WHERE school_id = $1 AND status IN ('pending', 'partial') AND due_date < $2`,
    [schoolId, today]
  );

  const invoices = await db.query<{
    id: number;
    invoice_no: string;
    fee_title: string;
    amount_due: number;
    amount_paid: number;
    due_date: string;
    status: string;
    last_reminded_at: string | null;
    student_id: number;
    full_name: string;
    parent_name: string;
    parent_whatsapp: string;
    class_name: string;
    section: string;
  }>(
    `SELECT f.*, s.full_name, s.parent_name, s.parent_whatsapp, c.name AS class_name, c.section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE f.school_id = $1 AND f.status IN ('pending', 'partial', 'overdue') AND s.status = 'active'`,
    [schoolId]
  );

  const beforeDays = settings.auto_fee_reminder_days_before ?? 3;
  const overdueInterval = settings.auto_fee_overdue_interval_days ?? 5;

  for (const inv of invoices.rows) {
    const daysToDue = diffDays(inv.due_date, today);
    const shouldRemindUpcoming = daysToDue >= 0 && daysToDue <= beforeDays;
    const shouldRemindOverdue = daysToDue < 0;

    if (!shouldRemindUpcoming && !shouldRemindOverdue) continue;

    if (inv.last_reminded_at) {
      const hoursSinceLast = (Date.now() - new Date(inv.last_reminded_at).getTime()) / (1000 * 60 * 60);
      const minHours = shouldRemindOverdue ? overdueInterval * 24 : 24;
      if (triggeredBy === 'scheduler' && hoursSinceLast < minHours) continue;
      if (triggeredBy === 'manual' && hoursSinceLast < 1) continue;
    }

    const balance = inv.amount_due - inv.amount_paid;
    if (balance <= 0) continue;

    const statusLine =
      daysToDue < 0
        ? `⚠️ *OVERDUE by ${Math.abs(daysToDue)} days*`
        : daysToDue === 0
          ? `⏰ *Due TODAY (${inv.due_date})*`
          : `📅 *Due in ${daysToDue} days (${inv.due_date})*`;

    const msgBody = [
      `💳 *Fee Reminder — ${settings.school_name}*`,
      '',
      `Dear *${inv.parent_name}*,`,
      `This is an automated fee reminder for *${inv.full_name}* (${inv.class_name} ${inv.section}).`,
      '',
      `🧾 *Invoice*: ${inv.invoice_no}`,
      `📌 *Fee*: ${inv.fee_title}`,
      `💰 *Balance Due*: ₹${balance.toLocaleString('en-IN')}`,
      statusLine,
      settings.upi_id ? `\n📲 *Quick UPI Pay*: \`${settings.upi_id}\`\n(Please mention ${inv.invoice_no} in remarks)` : '',
      `\nThank you! Ignore if already paid.`,
    ]
      .filter(Boolean)
      .join('\n');

    await sendWhatsAppMessage({
      schoolId,
      phone: inv.parent_whatsapp,
      contactName: inv.parent_name,
      category: 'fee_reminder',
      body: msgBody,
      studentId: inv.student_id,
    });

    await db.query(
      `UPDATE fee_invoices SET last_reminded_at = NOW(), reminder_count = reminder_count + 1 WHERE id = $1 AND school_id = $2`,
      [inv.id, schoolId]
    );
    feeRemindersSent++;
  }

  const totalSent = examRemindersSent + feeRemindersSent + scheduledNoticesSent;
  const summary = `Exam reminders: ${examRemindersSent}, Fee reminders: ${feeRemindersSent}, Scheduled notices: ${scheduledNoticesSent}`;

  await db.query(
    `INSERT INTO automation_runs (school_id, job_type, summary, messages_dispatched, triggered_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [schoolId, triggeredBy === 'manual' ? 'manual_all' : 'scheduler_tick', summary, totalSent, triggeredBy]
  );

  return { examRemindersSent, feeRemindersSent, scheduledNoticesSent, totalSent, summary };
}

export async function runAutomatedJobsAllSchools(triggeredBy: 'scheduler' | 'manual' = 'scheduler') {
  const schools = await db.query<{ id: number }>(
    `SELECT id FROM schools WHERE is_active = TRUE AND setup_completed = TRUE`
  );
  let total = 0;
  for (const s of schools.rows) {
    const res = await runAutomatedJobsForSchool(s.id, triggeredBy);
    total += res.totalSent;
  }
  return total;
}

let schedulerStarted = false;

export function startAutomationScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  cron.schedule('*/15 * * * *', async () => {
    try {
      const totalSent = await runAutomatedJobsAllSchools('scheduler');
      if (totalSent > 0) {
        console.log(`[Scheduler] Multi-tenant cron dispatched ${totalSent} messages across active schools.`);
      }
    } catch (err) {
      console.error('[Scheduler] Error running automated jobs:', err);
    }
  });

  console.log('[Scheduler] Multi-tenant WhatsApp automation scheduler active (15 min intervals).');
}
