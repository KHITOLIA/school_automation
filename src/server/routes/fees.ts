import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { getPublicBaseUrl, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();

async function dispatchFeeReminder(schoolId: number, invoiceId: number): Promise<boolean> {
  const inv = await db.queryOne<any>(
    `SELECT f.*, s.full_name, s.parent_name, s.parent_whatsapp, c.name AS class_name, c.section AS class_section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE f.id = $1 AND f.school_id = $2`,
    [invoiceId, schoolId]
  );
  if (!inv) return false;

  const balance = inv.amount_due - inv.amount_paid;
  if (balance <= 0) return false;

  const settings = await db.queryOne<{ school_name: string; upi_id: string | null }>(
    'SELECT school_name, upi_id FROM school_settings WHERE school_id = $1',
    [schoolId]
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

  await sendWhatsAppMessage({
    schoolId,
    phone: inv.parent_whatsapp,
    contactName: inv.parent_name,
    category: 'fee_reminder',
    body,
    studentId: inv.student_id,
  });

  await db.query(
    `UPDATE fee_invoices SET last_reminded_at = NOW(), reminder_count = reminder_count + 1 WHERE id = $1 AND school_id = $2`,
    [invoiceId, schoolId]
  );
  return true;
}

router.get('/fees', requireAuth, requireRole('accounts'), requireSchoolContext, async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const params: unknown[] = [req.schoolId!];
  const where =
    status && status !== 'all'
      ? (params.push(status), 'WHERE f.school_id = $1 AND f.status = $2')
      : 'WHERE f.school_id = $1';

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
     FROM fee_invoices WHERE school_id = $1`,
    [req.schoolId!]
  );

  res.json({ invoices: invoices.rows, summary });
});

router.post('/fees', requireAuth, requireRole('accounts'), requireSchoolContext, async (req, res) => {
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
    const schoolId = req.schoolId!;
    const createdIds: number[] = [];

    if (d.mode === 'class' && d.classId) {
      const students = await db.query<{ id: number; monthly_fee_amount: number }>(
        `SELECT id, monthly_fee_amount FROM students WHERE school_id = $1 AND class_id = $2 AND status = 'active'`,
        [schoolId, d.classId]
      );
      for (const s of students.rows) {
        const invNo = `INV-${Date.now().toString().slice(-5)}-${s.id}`;
        const amount = d.amountDue || s.monthly_fee_amount || 4500;
        const row = await db.queryOne<{ id: number }>(
          `INSERT INTO fee_invoices (school_id, invoice_no, receipt_token, student_id, fee_title, amount_due, due_date, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING id`,
          [schoolId, invNo, `rcpt_${crypto.randomBytes(5).toString('hex')}`, s.id, d.feeTitle.trim(), amount, d.dueDate]
        );
        createdIds.push(row!.id);
      }
    } else if (d.studentId) {
      const student = await db.queryOne<{ id: number; monthly_fee_amount: number }>(
        'SELECT id, monthly_fee_amount FROM students WHERE id = $1 AND school_id = $2',
        [d.studentId, schoolId]
      );
      if (!student) {
        res.status(404).json({ error: 'Student not found' });
        return;
      }
      const invNo = `INV-${Date.now().toString().slice(-6)}`;
      const amount = d.amountDue || student.monthly_fee_amount || 4500;
      const row = await db.queryOne<{ id: number }>(
        `INSERT INTO fee_invoices (school_id, invoice_no, receipt_token, student_id, fee_title, amount_due, due_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING id`,
        [schoolId, invNo, `rcpt_${crypto.randomBytes(5).toString('hex')}`, student.id, d.feeTitle.trim(), amount, d.dueDate]
      );
      createdIds.push(row!.id);
    }

    let reminded = 0;
    if (d.sendReminderNow) {
      for (const id of createdIds) {
        if (await dispatchFeeReminder(schoolId, id)) reminded++;
      }
    }

    res.status(201).json({ createdCount: createdIds.length, reminded });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create fee invoice' });
  }
});

router.post('/fees/:id/pay', requireAuth, requireRole('accounts'), requireSchoolContext, async (req, res) => {
  const id = Number(req.params.id);
  const schoolId = req.schoolId!;
  const amount = Number(req.body.amount);
  const paymentMethod = String(req.body.paymentMethod || 'UPI');
  const paymentRef = String(req.body.paymentRef || `TXN-${Date.now().toString().slice(-6)}`);

  const inv = await db.queryOne<any>(
    `SELECT f.*, s.full_name, s.parent_name, s.parent_whatsapp, c.name AS class_name, c.section AS class_section
     FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE f.id = $1 AND f.school_id = $2`,
    [id, schoolId]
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
     WHERE id = $6 AND school_id = $7 RETURNING *`,
    [newPaid, newStatus, paymentMethod, paymentRef, receiptToken, id, schoolId]
  );

  const settings = await db.queryOne<{ school_name: string }>(
    'SELECT school_name FROM school_settings WHERE school_id = $1',
    [schoolId]
  );
  const balanceLeft = inv.amount_due - newPaid;
  const receiptUrl = `${getPublicBaseUrl()}/receipt/${receiptToken}`;
  await sendWhatsAppMessage({
    schoolId,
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

  res.json({ invoice: updated });
});

router.post('/fees/:id/remind', requireAuth, requireRole('accounts'), requireSchoolContext, async (req, res) => {
  const ok = await dispatchFeeReminder(req.schoolId!, Number(req.params.id));
  res.json({
    ok,
    warning: ok ? null : 'This invoice has ₹0 balance due (already paid), so no reminder was sent.',
  });
});

router.post('/fees/remind-all-due', requireAuth, requireRole('accounts'), requireSchoolContext, async (req, res) => {
  const dueInvoices = await db.query<{ id: number }>(
    `SELECT f.id FROM fee_invoices f
     JOIN students s ON s.id = f.student_id
     WHERE f.school_id = $1 AND f.status IN ('pending', 'partial', 'overdue') AND s.status = 'active'`,
    [req.schoolId!]
  );

  let sentCount = 0;
  for (const row of dueInvoices.rows) {
    if (await dispatchFeeReminder(req.schoolId!, row.id)) sentCount++;
  }
  res.json({
    ok: true,
    sentCount,
    warning:
      sentCount === 0
        ? 'No unpaid or due fee invoices found for active students across any class, so no reminders were sent.'
        : null,
  });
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
  const school = await db.queryOne<{
    school_name: string;
    address: string;
    phone: string;
    email: string;
    academic_session: string;
    upi_id: string | null;
  }>(
    'SELECT school_name, address, phone, email, academic_session, upi_id FROM school_settings WHERE school_id = $1',
    [invoice.school_id]
  );
  res.json({ invoice, school });
});

export default router;
