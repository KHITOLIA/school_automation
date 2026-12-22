import cron from 'node-cron';
import { db } from '../db/client.js';
import { sendWhatsAppMessage } from './whatsapp.js';

function todayIsoIST(): string {
  // Format current date in Asia/Kolkata YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function diffDays(targetIso: string, baseIso: string): number {
  const t = new Date(`${targetIso}T00:00:00Z`).getTime();
  const b = new Date(`${baseIso}T00:00:00Z`).getTime();
  return Math.round((t - b) / (1000 * 60 * 60 * 24));
}

export async function runAutomatedJobs(triggeredBy: 'scheduler' | 'manual' = 'scheduler'): Promise<{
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
    `SELECT school_name, upi_id, auto_exam_reminder_days, auto_fee_reminder_days_before,
            auto_fee_overdue_interval_days, scheduler_enabled
     FROM school_settings WHERE id = 1`
  );

  if (!settings) {
    return { examRemindersSent: 0, feeRemindersSent: 0, scheduledNoticesSent: 0, totalSent: 0, summary: 'No settings found' };
  }

  if (triggeredBy === 'scheduler' && !settings.scheduler_enabled) {
    return { examRemindersSent: 0, feeRemindersSent: 0, scheduledNoticesSent: 0, totalSent: 0, summary: 'Scheduler paused' };
  }

  const today = todayIsoIST();
  let examRemindersSent = 0;
  let feeRemindersSent = 0;
  let scheduledNoticesSent = 0;

  // 1. Automatic Exam Reminders (Exam Date, Subject, Syllabus)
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
     WHERE e.exam_date >= $1`,
    [today]
  );

  for (const exam of exams.rows) {
    const daysLeft = diffDays(exam.exam_date, today);
    const alreadySent: number[] = Array.isArray(exam.last_reminder_days_sent) ? exam.last_reminder_days_sent : [];

    // Trigger if daysLeft matches a configured offset (or if manual trigger and <= max offset and not sent today-tier yet)
    const matchingOffset = reminderOffsets.find((off) => daysLeft === off && !alreadySent.includes(off));
    if (matchingOffset === undefined) continue;

    const students = await db.query<{ id: number; full_name: string; parent_name: string; parent_whatsapp: string }>(
      `SELECT id, full_name, parent_name, parent_whatsapp FROM students WHERE class_id = $1 AND status = 'active'`,
      [exam.class_id]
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
        phone: s.parent_whatsapp,
        contactName: s.parent_name,
        category: 'exam_reminder',
        body: msgBody,
        studentId: s.id,
      });
      examRemindersSent++;
    }

    const updatedSent = [...alreadySent, matchingOffset];
    await db.query(`UPDATE exams SET last_reminder_days_sent = $1 WHERE id = $2`, [JSON.stringify(updatedSent), exam.id]);
  }

  // 2. Automatic Scheduled Notices / Daily Diary / Holidays / PTMs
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
    `SELECT * FROM notices_diary WHERE status = 'scheduled' AND scheduled_for <= NOW()`
  );

  for (const notice of scheduledNotices.rows) {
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
      `UPDATE notices_diary SET status = 'sent', sent_at = NOW(), sent_count = $1 WHERE id = $2`,
      [count, notice.id]
    );
  }

  // 3. Automatic Fee Due & Overdue Reminders
  // Mark past-due pending/partial invoices as overdue first
  await db.query(
    `UPDATE fee_invoices
     SET status = 'overdue'
     WHERE status IN ('pending', 'partial') AND due_date < $1`,
    [today]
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
     WHERE f.status IN ('pending', 'partial', 'overdue') AND s.status = 'active'`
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
      phone: inv.parent_whatsapp,
      contactName: inv.parent_name,
      category: 'fee_reminder',
      body: msgBody,
      studentId: inv.student_id,
    });

    await db.query(
      `UPDATE fee_invoices SET last_reminded_at = NOW(), reminder_count = reminder_count + 1 WHERE id = $1`,
      [inv.id]
    );
    feeRemindersSent++;
  }

  const totalSent = examRemindersSent + feeRemindersSent + scheduledNoticesSent;
  const summary = `Exam reminders: ${examRemindersSent}, Fee reminders: ${feeRemindersSent}, Scheduled notices: ${scheduledNoticesSent}`;

  await db.query(
    `INSERT INTO automation_runs (job_type, summary, messages_dispatched, triggered_by)
     VALUES ($1, $2, $3, $4)`,
    [triggeredBy === 'manual' ? 'manual_all' : 'scheduler_tick', summary, totalSent, triggeredBy]
  );

  return { examRemindersSent, feeRemindersSent, scheduledNoticesSent, totalSent, summary };
}

let schedulerStarted = false;

export function startAutomationScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Check scheduled notices & automated reminders every 15 minutes
  cron.schedule('*/15 * * * *', async () => {
    try {
      const res = await runAutomatedJobs('scheduler');
      if (res.totalSent > 0) {
        console.log(`[Scheduler] Dispatched ${res.totalSent} messages (${res.summary})`);
      }
    } catch (err) {
      console.error('[Scheduler] Error running automated jobs:', err);
    }
  });

  console.log('[Scheduler] Automated WhatsApp engine active (runs every 15 mins + on-demand triggers).');
}
