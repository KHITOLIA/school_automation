import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/client.js';
import { requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
import { getPublicBaseUrl, normalizePhone, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();

router.get('/admissions', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const params: unknown[] = [req.schoolId!];
  let where = 'WHERE school_id = $1';
  if (status && status !== 'all') {
    params.push(status);
    where += ` AND status = $${params.length}`;
  }
  const result = await db.query(
    `SELECT * FROM admission_inquiries ${where} ORDER BY updated_at DESC, id DESC`,
    params
  );
  res.json({ inquiries: result.rows });
});

router.post('/admissions', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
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
        school_id, inquiry_token, parent_name, parent_whatsapp, parent_email, student_name,
        applying_class, transport_needed, locality, source, inquiry_topic, status, preferred_visit_date, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      RETURNING *`,
      [
        req.schoolId!,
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
      const settings = await db.queryOne<{ school_name: string }>(
        'SELECT school_name FROM school_settings WHERE school_id = $1',
        [req.schoolId!]
      );
      const formUrl = `${getPublicBaseUrl()}/apply/${token}`;
      await sendWhatsAppMessage({
        schoolId: req.schoolId!,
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

router.patch('/admissions/:id', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body;
  const updated = await db.queryOne(
    `UPDATE admission_inquiries SET
      status = COALESCE($1, status),
      notes = COALESCE($2, notes),
      preferred_visit_date = COALESCE($3, preferred_visit_date),
      updated_at = NOW()
     WHERE id = $4 AND school_id = $5
     RETURNING *`,
    [b.status ?? null, b.notes ?? null, b.preferredVisitDate ?? null, id, req.schoolId!]
  );
  res.json({ inquiry: updated });
});

router.post('/admissions/:id/send-form', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  const id = Number(req.params.id);
  const inquiry = await db.queryOne<any>('SELECT * FROM admission_inquiries WHERE id = $1 AND school_id = $2', [
    id,
    req.schoolId!,
  ]);
  if (!inquiry) {
    res.status(404).json({ error: 'Inquiry not found' });
    return;
  }

  const settings = await db.queryOne<{ school_name: string }>(
    'SELECT school_name FROM school_settings WHERE school_id = $1',
    [req.schoolId!]
  );
  const formUrl = `${getPublicBaseUrl()}/apply/${inquiry.inquiry_token}`;

  const msg = await sendWhatsAppMessage({
    schoolId: req.schoolId!,
    phone: inquiry.parent_whatsapp,
    contactName: inquiry.parent_name,
    category: 'admission_bot',
    body: `Namaste *${inquiry.parent_name || 'Parent'}*!\n\nHere is your online Admission Form link for *${inquiry.student_name || 'your child'}* at *${settings?.school_name || 'our school'}*:\n${formUrl}\n\nFeel free to reply here if you need any help!`,
  });

  const updated = await db.queryOne(
    `UPDATE admission_inquiries SET status = 'form_sent', updated_at = NOW() WHERE id = $1 AND school_id = $2 RETURNING *`,
    [id, req.schoolId!]
  );

  res.json({ inquiry: updated, message: msg, formUrl });
});

router.post('/admissions/:id/convert-to-student', requireAuth, requireRole('admission'), requireSchoolContext, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schoolId = req.schoolId!;
    const classId = Number(req.body.classId);
    const inquiry = await db.queryOne<any>('SELECT * FROM admission_inquiries WHERE id = $1 AND school_id = $2', [
      id,
      schoolId,
    ]);
    if (!inquiry) {
      res.status(404).json({ error: 'Inquiry not found' });
      return;
    }

    let targetClassId = classId;
    if (!targetClassId) {
      const matched = await db.queryOne<{ id: number }>(
        'SELECT id FROM classes WHERE school_id = $1 AND LOWER(name) = LOWER($2) LIMIT 1',
        [schoolId, inquiry.applying_class || 'Class 1']
      );
      if (matched) {
        targetClassId = matched.id;
      } else {
        const firstClass = await db.queryOne<{ id: number }>(
          'SELECT id FROM classes WHERE school_id = $1 ORDER BY display_order ASC LIMIT 1',
          [schoolId]
        );
        if (!firstClass) {
          const createdCls = await db.queryOne<{ id: number }>(
            'INSERT INTO classes (school_id, name, section) VALUES ($1, $2, $3) RETURNING id',
            [schoolId, inquiry.applying_class || 'Class 1', 'A']
          );
          targetClassId = createdCls!.id;
        } else {
          targetClassId = firstClass.id;
        }
      }
    }

    const admNo = `ADM-${new Date().getFullYear().toString().slice(-2)}${String(Math.floor(1000 + Math.random() * 9000))}`;
    const student = await db.queryOne<any>(
      `INSERT INTO students (
        school_id, admission_no, roll_no, full_name, class_id, parent_name, parent_whatsapp,
        parent_email, transport_opted, transport_route, monthly_fee_amount
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING *`,
      [
        schoolId,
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
      `UPDATE admission_inquiries SET status = 'admitted', updated_at = NOW() WHERE id = $1 AND school_id = $2 RETURNING *`,
      [id, schoolId]
    );

    const settings = await db.queryOne<{ school_name: string }>(
      'SELECT school_name FROM school_settings WHERE school_id = $1',
      [schoolId]
    );
    await sendWhatsAppMessage({
      schoolId,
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

// Public Online Admission Form APIs (handles both /apply/:token and /s/:slug/apply)
router.get('/public/apply/:token?', async (req, res) => {
  const token = req.params.token;
  const slug = typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';

  const inquiry = token
    ? await db.queryOne<any>(
        `SELECT id, school_id, inquiry_token, parent_name, parent_whatsapp, parent_email, student_name,
                applying_class, transport_needed, locality, status, form_data_json
         FROM admission_inquiries WHERE inquiry_token = $1`,
        [token]
      )
    : null;

  let school: any = null;
  if (inquiry) {
    school = await db.queryOne(
      `SELECT school_name, tagline, address, phone, email, academic_session, fee_structure_json, transport_routes_json, admission_process_json
       FROM school_settings WHERE school_id = $1`,
      [inquiry.school_id]
    );
  } else if (slug) {
    school = await db.queryOne(
      `SELECT ss.school_name, ss.tagline, ss.address, ss.phone, ss.email, ss.academic_session,
              ss.fee_structure_json, ss.transport_routes_json, ss.admission_process_json
       FROM school_settings ss JOIN schools s ON s.id = ss.school_id WHERE s.slug = $1`,
      [slug]
    );
  } else {
    school = await db.queryOne(
      `SELECT school_name, tagline, address, phone, email, academic_session, fee_structure_json, transport_routes_json, admission_process_json
       FROM school_settings ORDER BY school_id ASC LIMIT 1`
    );
  }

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
      ? await db.queryOne<{ id: number; school_id: number; inquiry_token: string }>(
          'SELECT id, school_id, inquiry_token FROM admission_inquiries WHERE inquiry_token = $1',
          [token]
        )
      : null;

    let schoolId: number;
    if (existing) {
      schoolId = existing.school_id;
    } else if (b.schoolSlug) {
      const s = await db.queryOne<{ id: number }>('SELECT id FROM schools WHERE slug = $1 AND is_active = TRUE', [
        String(b.schoolSlug).toLowerCase(),
      ]);
      if (!s) {
        res.status(404).json({ error: 'School not found or inactive.' });
        return;
      }
      schoolId = s.id;
    } else {
      const s = await db.queryOne<{ id: number }>('SELECT id FROM schools WHERE is_active = TRUE ORDER BY id ASC LIMIT 1');
      if (!s) {
        res.status(404).json({ error: 'No active school found.' });
        return;
      }
      schoolId = s.id;
    }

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
          school_id, inquiry_token, parent_name, parent_whatsapp, parent_email, student_name,
          applying_class, transport_needed, locality, source, inquiry_topic,
          preferred_visit_date, form_data_json, status, dept_notified
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'web_form','Online Admission Form',$10,$11::jsonb,'form_submitted',TRUE)
        RETURNING *`,
        [
          schoolId,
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
    }>('SELECT school_name, admission_officer_phone, admission_officer_name FROM school_settings WHERE school_id = $1', [
      schoolId,
    ]);

    await sendWhatsAppMessage({
      schoolId,
      phone,
      contactName: b.parentName,
      category: 'admission_bot',
      body: `✅ *Admission Form Received (#ADM-${inquiry.id})*\n\nThank you, *${b.parentName}*! We have received the application for *${b.studentName}* (*${b.applyingClass}*) at *${settings?.school_name || 'our school'}*.\n\nOur Admissions Counselor will contact you shortly for campus visit & verification.`,
    });

    if (settings?.admission_officer_phone) {
      await sendWhatsAppMessage({
        schoolId,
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
