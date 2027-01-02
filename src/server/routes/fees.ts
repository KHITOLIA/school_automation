import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getPublicBaseUrl,
  getWhatsAppConfig,
  sendWhatsAppMessage,
  summarizeDispatches,
  type WhatsAppMessageRow,
} from '../services/whatsapp.js';

const router = Router();

async function dispatchFeeReminder(invoiceId: number): Promise<WhatsAppMessageRow | null> {
  const inv = await db.queryOne<any>(
    `SELECT f.*, s.full_name, s.parent_name, s.parent_whatsapp, c.name AS class_name, c.section AS class_section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE f.id = $1`,
    [invoiceId]
  );
  if (!inv) return null;

  const balance = inv.amount_due - inv.amount_paid;
  if (balance <= 0) return null;

  const settings = await db.queryOne<{ school_name: string; upi_id: string | null }>(
    'SELECT school_name, upi_id FROM school_settings WHERE id = 1'
  );
  const body = [
    `💳 *Fee Reminder — ${settings?.school_name || 'School'}*`,
    '',
    `Dear *${inv.parent_name}*,`,
    `Fee payment reminder for *${inv.full_name}* (${inv.class_name} ${inv.class_section}):`,
    `🧾 *Invoice*: ${inv.invoice_no}`,
    `📌 *Fee Head*: ${inv.fee_title}`,
    `💰 *Balance Due*: ₹${balance.toLocaleString('en-IN')}`,
    `📅 *Due Date*: ${inv.due_date}${inv.status === 'overdue' ? ' (OVERDUE)' : ''}`,
    settings?.upi_id ? `\n📲 *Pay via UPI*: \`${settings.upi_id}\`\n(Mention ${inv.invoice_no} in payment note)` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const msg = await sendWhatsAppMessage({
    phone: inv.parent_whatsapp,
    contactName: inv.parent_name,
    category: 'fee_reminder',
    body,
    studentId: inv.student_id,
  });

  if (msg.delivery_status !== 'failed') {
    await db.query(`UPDATE fee_invoices SET last_reminded_at = NOW(), reminder_count = reminder_count + 1 WHERE id = $1`, [
      invoiceId,
    ]);
  }
  return msg;
}

router.get('/fees', requireAuth, requireRole('accounts'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const params: unknown[] = [];
  const where = status && status !== 'all' ? (params.push(status), 'WHERE f.status = $1') : '';

  const invoices = await db.query(
    `SELECT f.*, s.full_name AS student_name, s.admission_no, s.parent_name, s.parent_whatsapp,
            c.name AS class_name, c.section AS class_section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     ${where}
     ORDER BY CASE WHEN f.status = 'overdue' THEN 0 WHEN f.status IN ('pending','partial') THEN 1 ELSE 2 END, f.due_date ASC`,
    params
  );

  const summary = await db.queryOne<{
    total_due: string;
    total_collected: string;
    overdue_count: string;
    pending_count: string;
  }>(
    `SELECT
      COALESCE(SUM(amount_due - amount_paid) FILTER (WHERE status != 'paid'), 0)::text AS total_due,
      COALESCE(SUM(amount_paid), 0)::text AS total_collected,
      COUNT(*) FILTER (WHERE status = 'overdue')::text AS overdue_count,
      COUNT(*) FILTER (WHERE status IN ('pending', 'partial'))::text AS pending_count
     FROM fee_invoices`
  );

  res.json({ invoices: invoices.rows, summary });
});

router.post('/fees', requireAuth, requireRole('accounts'), async (req, res) => {
  try {
    const schema = z.object({
      mode: z.enum(['single', 'class']).default('single'),
      studentId: z.number().int().positive().optional(),
      classId: z.number().int().positive().optional(),
      feeTitle: z.string().min(2),
      amountDue: z.number().int().positive().optional(),
      dueDate: z.string().min(4),
      sendReminderNow: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid fee invoice payload' });
      return;
    }

    const d = parsed.data;
    const createdIds: number[] = [];

    if (d.mode === 'class' && d.classId) {
      const students = await db.query<{ id: number; monthly_fee_amount: number }>(
        `SELECT id, monthly_fee_amount FROM students WHERE class_id = $1 AND status = 'active'`,
        [d.classId]
      );
      for (const s of students.rows) {
        const invNo = `INV-${Date.now().toString().slice(-5)}-${s.id}`;
        const amount = d.amountDue || s.monthly_fee_amount || 4500;
        const row = await db.queryOne<{ id: number }>(
          `INSERT INTO fee_invoices (invoice_no, receipt_token, student_id, fee_title, amount_due, due_date, status)
           VALUES ($1,$2,$3,$4,$5,$6,'pending') RETURNING id`,
          [invNo, `rcpt_${crypto.randomBytes(5).toString('hex')}`, s.id, d.feeTitle.trim(), amount, d.dueDate]
        );
        createdIds.push(row!.id);
      }
    } else if (d.studentId) {
      const student = await db.queryOne<{ id: number; monthly_fee_amount: number }>(
        'SELECT id, monthly_fee_amount FROM students WHERE id = $1',
        [d.studentId]
      );
      if (!student) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }
      const invNo = `INV-${Date.now().toString().slice(-6)}`;
      const amount = d.amountDue || student.monthly_fee_amount || 4500;
      const row = await db.queryOne<{ id: number }>(
        `INSERT INTO fee_invoices (invoice_no, receipt_token, student_id, fee_title, amount_due, due_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,'pending') RETURNING id`,
        [invNo, `rcpt_${crypto.randomBytes(5).toString('hex')}`, student.id, d.feeTitle.trim(), amount, d.dueDate]
      );
      createdIds.push(row!.id);
    }

    const sentMessages: WhatsAppMessageRow[] = [];
    if (d.sendReminderNow) {
      for (const id of createdIds) {
        const msg = await dispatchFeeReminder(id);
        if (msg) sentMessages.push(msg);
      }
    }
    const waConfig = await getWhatsAppConfig();
    const summary = d.sendReminderNow
      ? summarizeDispatches(
          sentMessages,
          waConfig.provider,
          d.mode === 'class'
            ? 'No active students found in the selected class to generate fee invoices or reminders.'
            : 'No fee reminder was sent (invoice balance may be ₹0 or student inactive).'
        )
      : null;

    res.status(201).json({
      createdCount: createdIds.length,
      reminded: summary?.sentCount ?? 0,
      ...(summary || {}),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create fee invoice' });
  }
});

router.post('/fees/:id/pay', requireAuth, requireRole('accounts'), async (req, res) => {
  const id = Number(req.params.id);
  const amount = Number(req.body.amount);
  const paymentMethod = String(req.body.paymentMethod || 'UPI');
  const paymentRef = String(req.body.paymentRef || `TXN-${Date.now().toString().slice(-6)}`);

  const inv = await db.queryOne<any>(
    `SELECT f.*, s.full_name, s.parent_name, s.parent_whatsapp, c.name AS class_name, c.section AS class_section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE f.id = $1`,
    [id]
  );
  if (!inv) {
    res.status(404).json({ error: 'Invoice not found' });
    return;
  }

  const payAmt = Number.isFinite(amount) && amount > 0 ? amount : inv.amount_due - inv.amount_paid;
  const newPaid = Math.min(inv.amount_due, inv.amount_paid + payAmt);
  const newStatus = newPaid >= inv.amount_due ? 'paid' : 'partial';
  const receiptToken = inv.receipt_token || `rcpt_${crypto.randomBytes(5).toString('hex')}`;

  const updated = await db.queryOne(
    `UPDATE fee_invoices SET
      amount_paid = $1, status = $2, payment_method = $3, payment_ref = $4, paid_at = NOW(), receipt_token = $5
     WHERE id = $6 RETURNING *`,
    [newPaid, newStatus, paymentMethod, paymentRef, receiptToken, id]
  );

  const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
  const balanceLeft = inv.amount_due - newPaid;
  const receiptUrl = `${getPublicBaseUrl()}/receipt/${receiptToken}`;
  const receiptMsg = await sendWhatsAppMessage({
    phone: inv.parent_whatsapp,
    contactName: inv.parent_name,
    category: 'fee_receipt',
    studentId: inv.student_id,
    body: [
      `✅ *Fee Payment Receipt — ${settings?.school_name || 'School'}*`,
      '',
      `Dear *${inv.parent_name}*, payment received for *${inv.full_name}* (${inv.class_name} ${inv.class_section}):`,
      `🧾 *Invoice*: ${inv.invoice_no}`,
      `💵 *Paid Now*: ₹${payAmt.toLocaleString('en-IN')} (${paymentMethod})`,
      `🔖 *Ref No*: ${paymentRef}`,
      balanceLeft > 0 ? `📌 *Remaining Balance*: ₹${balanceLeft.toLocaleString('en-IN')}` : `🎉 *Status*: Fully Paid — Thank you!`,
      '',
      `📄 *View / Print Digital Fee Receipt*:`,
      receiptUrl,
    ].join('\n'),
  });
  const waConfig = await getWhatsAppConfig();
  const summary = summarizeDispatches([receiptMsg], waConfig.provider);

  res.json({ invoice: updated, ...summary });
});

router.post('/fees/:id/remind', requireAuth, requireRole('accounts'), async (req, res) => {
  const msg = await dispatchFeeReminder(Number(req.params.id));
  const waConfig = await getWhatsAppConfig();
  const summary = summarizeDispatches(
    msg ? [msg] : [],
    waConfig.provider,
    'This invoice has ₹0 balance due (already paid), so no reminder was sent.'
  );
  res.json({ ok: summary.failedCount === 0, ...summary });
});

router.post('/fees/remind-all-due', requireAuth, requireRole('accounts'), async (_req, res) => {
  const dueInvoices = await db.query<{ id: number }>(
    `SELECT f.id FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     WHERE f.status IN ('pending', 'partial', 'overdue') AND s.status = 'active'`
  );

  const msgs: WhatsAppMessageRow[] = [];
  for (const row of dueInvoices.rows) {
    const msg = await dispatchFeeReminder(row.id);
    if (msg) msgs.push(msg);
  }
  const waConfig = await getWhatsAppConfig();
  const summary = summarizeDispatches(
    msgs,
    waConfig.provider,
    'No unpaid or due fee invoices found for active students across any class, so no reminders were sent.'
  );
  res.json({ ok: summary.failedCount === 0, ...summary });
});

router.get('/public/receipt/:token', async (req, res) => {
  const invoice = await db.queryOne<any>(
    `SELECT f.*, s.full_name AS student_name, s.admission_no, s.roll_no, s.parent_name, s.parent_whatsapp,
            c.name AS class_name, c.section AS class_section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE f.receipt_token = $1`,
    [req.params.token]
  );
  if (!invoice) {
    res.status(404).json({ error: 'Fee receipt not found' });
    return;
  }

  const school = await db.queryOne(
    'SELECT school_name, tagline, address, phone, email, academic_session, principal_name, upi_id FROM school_settings WHERE id = 1'
  );
  res.json({ invoice, school });
});

export default router;
