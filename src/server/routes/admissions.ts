import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/client.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getPublicBaseUrl, normalizePhone, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();

router.get('/admissions', requireAuth, requireRole('admission'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const params: unknown[] = [];
  let where = '';
  if (status && status !== 'all') {
    params.push(status);
    where = 'WHERE status = $1';
  }
  const result = await db.query(
    `SELECT * FROM admission_inquiries ${where} ORDER BY updated_at DESC, id DESC`,
    params
  );
  res.json({ inquiries: result.rows });
});

router.post('/admissions', requireAuth, requireRole('admission'), async (req, res) => {
  try {
    const b = req.body;
    const phone = normalizePhone(String(b.parentWhatsapp || ''));
    if (!phone) {
      res.status(400).json({ error: 'Parent WhatsApp number is required.' });
      return;
    }

    const token = `adm_${crypto.randomBytes(5).toString('hex')}`;
    const sendForm = b.sendFormNow !== false;

    const inquiry = await db.queryOne<{ id: number; inquiry_token: string }>(
      `INSERT INTO admission_inquiries (
        inquiry_token, parent_name, parent_whatsapp, parent_email, student_name,
        applying_class, transport_needed, locality, source, inquiry_topic, status, preferred_visit_date, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      RETURNING *`,
      [
        token,
        b.parentName || null,
        phone,
        b.parentEmail || null,
        b.studentName || null,
        b.applyingClass || null,
        Boolean(b.transportNeeded),
        b.locality || null,
        b.source || 'walkin',
        b.inquiryTopic || 'Direct Admission Inquiry',
        sendForm ? 'form_sent' : 'new',
        b.preferredVisitDate || null,
        b.notes || null,
      ]
    );

    if (sendForm) {
      const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
      const formUrl = `${getPublicBaseUrl()}/apply/${token}`;
      await sendWhatsAppMessage({
        phone,
        contactName: b.parentName || null,
        category: 'admission_bot',
        body: `Namaste *${b.parentName || 'Parent'}*! Thank you for contacting *${settings?.school_name || 'our school'}*.\n\n📝 Please complete your child's Admission Form here:\n${formUrl}`,
      });
    }

    res.status(201).json({ inquiry });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create inquiry' });
  }
});

router.patch('/admissions/:id', requireAuth, requireRole('admission'), async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body;
  const updated = await db.queryOne(
    `UPDATE admission_inquiries SET
      status = COALESCE($1, status),
      notes = COALESCE($2, notes),
      preferred_visit_date = COALESCE($3, preferred_visit_date),
      updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [b.status ?? null, b.notes ?? null, b.preferredVisitDate ?? null, id]
  );
  res.json({ inquiry: updated });
});

router.post('/admissions/:id/send-form', requireAuth, requireRole('admission'), async (req, res) => {
  const id = Number(req.params.id);
  const inquiry = await db.queryOne<any>('SELECT * FROM admission_inquiries WHERE id = $1', [id]);
  if (!inquiry) {
    res.status(404).json({ error: 'Inquiry not found' });
    return;
  }

  const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
  const formUrl = `${getPublicBaseUrl()}/apply/${inquiry.inquiry_token}`;

  const msg = await sendWhatsAppMessage({
    phone: inquiry.parent_whatsapp,
    contactName: inquiry.parent_name,
    category: 'admission_bot',
    body: `Namaste *${inquiry.parent_name || 'Parent'}*!\n\nHere is your online Admission Form link for *${inquiry.student_name || 'your child'}* at *${settings?.school_name || 'our school'}*:\n${formUrl}\n\nFeel free to reply here if you need any help!`,
  });

  const updated = await db.queryOne(
    `UPDATE admission_inquiries SET status = 'form_sent', updated_at = NOW() WHERE id = $1 RETURNING *`,
    [id]
  );

  res.json({ inquiry: updated, message: msg, formUrl });
});

router.post('/admissions/:id/convert-to-student', requireAuth, requireRole('admission'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const classId = Number(req.body.classId);
    const inquiry = await db.queryOne<any>('SELECT * FROM admission_inquiries WHERE id = $1', [id]);
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found' });
      return;
    }

    let targetClassId = classId;
    if (!targetClassId) {
      const matched = await db.queryOne<{ id: number }>(
        'SELECT id FROM classes WHERE LOWER(name) = LOWER($1) LIMIT 1',
        [inquiry.applying_class || 'Class 1']
      );
      if (matched) {
        targetClassId = matched.id;
      } else {
        const firstClass = await db.queryOne<{ id: number }>('SELECT id FROM classes ORDER BY display_order ASC LIMIT 1');
        targetClassId = firstClass!.id;
      }
    }

    const admNo = `DHPS-${new Date().getFullYear().toString().slice(-2)}${String(Math.floor(1000 + Math.random() * 9000))}`;
    const student = await db.queryOne<any>(
      `INSERT INTO students (
        admission_no, roll_no, full_name, class_id, parent_name, parent_whatsapp,
        parent_email, transport_opted, transport_route, monthly_fee_amount
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [
        admNo,
        'NEW',
        inquiry.student_name || 'New Student',
        targetClassId,
        inquiry.parent_name || 'Parent',
        inquiry.parent_whatsapp,
        inquiry.parent_email || null,
        Boolean(inquiry.transport_needed),
        inquiry.locality || null,
        4500,
      ]
    );
    if (!student) {
      res.status(500).json({ error: 'Failed to create student record' });
      return;
    }

    const updatedInquiry = await db.queryOne(
      `UPDATE admission_inquiries SET status = 'admitted', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id]
    );

    const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
    await sendWhatsAppMessage({
      phone: inquiry.parent_whatsapp,
      contactName: inquiry.parent_name,
      category: 'admission_bot',
      studentId: student.id,
      body: `🎉 *Admission Confirmed — Welcome to ${settings?.school_name || 'our school'}!*\n\nStudent: *${student.full_name}*\nAdmission No: *${admNo}*\n\nFrom today, you will automatically receive daily homework, exam reminders, worksheets, marks updates, and school notices right here on WhatsApp!`,
    });

    res.json({ student, inquiry: updatedInquiry });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to enroll student' });
  }
});

// Public Online Admission Form APIs (accessed from WhatsApp link!)
router.get('/public/apply/:token?', async (req, res) => {
  const token = req.params.token;
  const school = await db.queryOne(
    'SELECT school_name, tagline, address, phone, email, academic_session, fee_structure_json, transport_routes_json, admission_process_json FROM school_settings WHERE id = 1'
  );
  const inquiry = token
    ? await db.queryOne('SELECT id, inquiry_token, parent_name, parent_whatsapp, parent_email, student_name, applying_class, transport_needed, locality, status, form_data_json FROM admission_inquiries WHERE inquiry_token = $1', [token])
    : null;

  res.json({ school, inquiry });
});

router.post('/public/apply/:token?', async (req, res) => {
  try {
    const b = req.body;
    const phone = normalizePhone(String(b.parentWhatsapp || ''));
    if (!b.studentName || !b.parentName || !phone || !b.applyingClass) {
      res.status(400).json({ error: 'Student name, parent name, WhatsApp number, and applying class are required.' });
      return;
    }

    const token = req.params.token;
    const existing = token
      ? await db.queryOne<{ id: number; inquiry_token: string }>('SELECT id, inquiry_token FROM admission_inquiries WHERE inquiry_token = $1', [token])
      : null;

    let inquiry: any;
    if (existing) {
      inquiry = await db.queryOne(
        `UPDATE admission_inquiries SET
          parent_name = $1,
          parent_whatsapp = $2,
          parent_email = $3,
          student_name = $4,
          applying_class = $5,
          transport_needed = $6,
          locality = $7,
          preferred_visit_date = $8,
          form_data_json = $9::jsonb,
          status = 'form_submitted',
          dept_notified = TRUE,
          updated_at = NOW()
        WHERE id = $10
        RETURNING *`,
        [
          b.parentName,
          phone,
          b.parentEmail || null,
          b.studentName,
          b.applyingClass,
          Boolean(b.transportNeeded),
          b.locality || null,
          b.preferredVisitDate || null,
          JSON.stringify(b),
          existing.id,
        ]
      );
    } else {
      const newToken = `adm_${crypto.randomBytes(5).toString('hex')}`;
      inquiry = await db.queryOne(
        `INSERT INTO admission_inquiries (
          inquiry_token, parent_name, parent_whatsapp, parent_email, student_name,
          applying_class, transport_needed, locality, source, inquiry_topic,
          preferred_visit_date, form_data_json, status, dept_notified
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'web_form','Online Admission Form',$9,$10::jsonb,'form_submitted',TRUE)
        RETURNING *`,
        [
          newToken,
          b.parentName,
          phone,
          b.parentEmail || null,
          b.studentName,
          b.applyingClass,
          Boolean(b.transportNeeded),
          b.locality || null,
          b.preferredVisitDate || null,
          JSON.stringify(b),
        ]
      );
    }

    const settings = await db.queryOne<{
      school_name: string;
      admission_officer_phone: string | null;
      admission_officer_name: string | null;
    }>('SELECT school_name, admission_officer_phone, admission_officer_name FROM school_settings WHERE id = 1');

    // Send WhatsApp receipt to parent
    await sendWhatsAppMessage({
      phone,
      contactName: b.parentName,
      category: 'admission_bot',
      body: `✅ *Admission Form Received (#ADM-${inquiry.id})*\n\nThank you, *${b.parentName}*! We have received the application for *${b.studentName}* (*${b.applyingClass}*) at *${settings?.school_name || 'our school'}*.\n\nOur Admissions Counselor will contact you shortly for campus visit & verification.`,
    });

    // Alert Admissions Department
    if (settings?.admission_officer_phone) {
      await sendWhatsAppMessage({
        phone: settings.admission_officer_phone,
        contactName: settings.admission_officer_name || 'Admissions Desk',
        category: 'admission_alert',
        body: `📝 *ADMISSION FORM SUBMITTED (#ADM-${inquiry.id})*\nStudent: ${b.studentName} (${b.applyingClass})\nParent: ${b.parentName} (${phone})\nTransport: ${b.transportNeeded ? `Yes (${b.locality || 'Area noted'})` : 'No'}`,
      });
    }

    res.status(201).json({ ok: true, inquiry });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to submit admission form' });
  }
});

export default router;
