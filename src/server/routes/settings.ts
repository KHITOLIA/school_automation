import { Router } from 'express';
import { db } from '../db/client.js';
import { ensureDefaultClasses } from '../db/defaultClasses.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getPublicBaseUrl, sendWhatsAppMessage } from '../services/whatsapp.js';

const router = Router();
const MASK_PREFIX = '••••••';

function maskSecret(val: string | null | undefined): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 4) return MASK_PREFIX;
  return `${MASK_PREFIX}${s.slice(-4)}`;
}

function sanitizeSettingsResponse(row: any) {
  if (!row) return row;
  return {
    ...row,
    whatsapp_access_token: maskSecret(row.whatsapp_access_token),
    twilio_auth_token: maskSecret(row.twilio_auth_token),
    gemini_api_key: maskSecret(row.gemini_api_key),
  };
}

function resolveSecretUpdate(submitted: unknown): string | null {
  if (typeof submitted !== 'string') return null;
  const trimmed = submitted.trim();
  if (trimmed.startsWith(MASK_PREFIX)) return null;
  return trimmed;
}

router.get('/public/school', async (_req, res) => {
  const row = await db.queryOne(
    `SELECT school_name, tagline, address, phone, email, website, academic_session,
            principal_name, school_timings, fee_structure_json, transport_routes_json,
            facilities_json, admission_process_json, upi_id
     FROM school_settings WHERE id = 1`
  );
  res.json({ school: row });
});

router.get('/settings', requireAuth, requireRole('admin'), async (_req, res) => {
  const row = await db.queryOne('SELECT * FROM school_settings WHERE id = 1');
  const baseUrl = getPublicBaseUrl();
  res.json({
    settings: sanitizeSettingsResponse(row),
    webhookUrl: `${baseUrl}/api/webhooks/whatsapp`,
    publicAdmissionUrl: `${baseUrl}/apply`,
  });
});

router.put('/settings', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const s = req.body;
    const updated = await db.queryOne(
      `UPDATE school_settings SET
        school_name = COALESCE($1, school_name),
        tagline = COALESCE($2, tagline),
        address = COALESCE($3, address),
        phone = COALESCE($4, phone),
        email = COALESCE($5, email),
        website = COALESCE($6, website),
        academic_session = COALESCE($7, academic_session),
        principal_name = COALESCE($8, principal_name),
        admission_officer_name = COALESCE($9, admission_officer_name),
        admission_officer_phone = COALESCE($10, admission_officer_phone),
        school_timings = COALESCE($11, school_timings),
        fee_structure_json = COALESCE($12::jsonb, fee_structure_json),
        transport_routes_json = COALESCE($13::jsonb, transport_routes_json),
        facilities_json = COALESCE($14::jsonb, facilities_json),
        admission_process_json = COALESCE($15::jsonb, admission_process_json),
        upi_id = COALESCE($16, upi_id),
        whatsapp_provider = COALESCE($17, whatsapp_provider),
        whatsapp_verify_token = COALESCE($18, whatsapp_verify_token),
        whatsapp_phone_number_id = COALESCE($19, whatsapp_phone_number_id),
        whatsapp_business_account_id = COALESCE($20, whatsapp_business_account_id),
        whatsapp_access_token = COALESCE($21, whatsapp_access_token),
        twilio_account_sid = COALESCE($22, twilio_account_sid),
        twilio_auth_token = COALESCE($23, twilio_auth_token),
        twilio_whatsapp_number = COALESCE($24, twilio_whatsapp_number),
        gemini_api_key = COALESCE($25, gemini_api_key),
        auto_exam_reminder_days = COALESCE($26::jsonb, auto_exam_reminder_days),
        auto_fee_reminder_days_before = COALESCE($27, auto_fee_reminder_days_before),
        auto_fee_overdue_interval_days = COALESCE($28, auto_fee_overdue_interval_days),
        scheduler_enabled = COALESCE($29, scheduler_enabled),
        whatsapp_template_name = COALESCE($30, whatsapp_template_name),
        whatsapp_template_lang = COALESCE($31, whatsapp_template_lang),
        twilio_content_sid = COALESCE($32, twilio_content_sid),
        updated_at = NOW()
      WHERE id = 1
      RETURNING *`,
      [
        s.school_name ?? null,
        s.tagline ?? null,
        s.address ?? null,
        s.phone ?? null,
        s.email ?? null,
        s.website ?? null,
        s.academic_session ?? null,
        s.principal_name ?? null,
        s.admission_officer_name ?? null,
        s.admission_officer_phone ?? null,
        s.school_timings ?? null,
        s.fee_structure_json ? JSON.stringify(s.fee_structure_json) : null,
        s.transport_routes_json ? JSON.stringify(s.transport_routes_json) : null,
        s.facilities_json ? JSON.stringify(s.facilities_json) : null,
        s.admission_process_json ? JSON.stringify(s.admission_process_json) : null,
        s.upi_id ?? null,
        typeof s.whatsapp_provider === 'string' ? s.whatsapp_provider.trim() : null,
        typeof s.whatsapp_verify_token === 'string' ? s.whatsapp_verify_token.trim() : null,
        typeof s.whatsapp_phone_number_id === 'string' ? s.whatsapp_phone_number_id.trim() : null,
        typeof s.whatsapp_business_account_id === 'string' ? s.whatsapp_business_account_id.trim() : null,
        resolveSecretUpdate(s.whatsapp_access_token),
        typeof s.twilio_account_sid === 'string' ? s.twilio_account_sid.trim() : null,
        resolveSecretUpdate(s.twilio_auth_token),
        typeof s.twilio_whatsapp_number === 'string' ? s.twilio_whatsapp_number.trim() : null,
        resolveSecretUpdate(s.gemini_api_key),
        s.auto_exam_reminder_days ? JSON.stringify(s.auto_exam_reminder_days) : null,
        s.auto_fee_reminder_days_before ?? null,
        s.auto_fee_overdue_interval_days ?? null,
        typeof s.scheduler_enabled === 'boolean' ? s.scheduler_enabled : null,
        s.whatsapp_template_name ?? null,
        s.whatsapp_template_lang ?? null,
        typeof s.twilio_content_sid === 'string' ? s.twilio_content_sid.trim() : null,
      ]
    );
    res.json({ settings: sanitizeSettingsResponse(updated) });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

router.post('/settings/test-whatsapp', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const phone = String(req.body.phone || '').trim();
    if (!phone) {
      res.status(400).json({ error: 'Recipient WhatsApp number is required.' });
      return;
    }
    const settings = await db.queryOne<{ school_name: string }>('SELECT school_name FROM school_settings WHERE id = 1');
    const customMsg = String(req.body.message || '').trim();
    const body =
      customMsg ||
      `✅ Test Message from *${settings?.school_name || 'EduPulse AI'}*!\n\nYour WhatsApp School Automation connection is working properly.`;

    const msg = await sendWhatsAppMessage({
      phone,
      contactName: 'Admin Connection Test',
      category: 'notice',
      body,
    });
    res.json({
      ok: msg.delivery_status !== 'failed',
      message: msg,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Test dispatch failed' });
  }
});

router.post('/settings/factory-reset', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    if (req.body.confirmation !== 'RESET') {
      res.status(400).json({ error: 'Type RESET to confirm wiping all school data.' });
      return;
    }
    await db.exec(`
      TRUNCATE TABLE
        automation_runs,
        whatsapp_messages,
        fee_invoices,
        exam_results,
        notices_diary,
        study_materials,
        exams,
        homework,
        whatsapp_sessions,
        admission_inquiries,
        uploaded_files,
        students,
        classes,
        school_settings,
        users
      RESTART IDENTITY CASCADE;
    `);
    await ensureDefaultClasses();
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Factory reset failed' });
  }
});

export default router;
