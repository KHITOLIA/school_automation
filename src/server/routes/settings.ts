import { Router } from 'express';
import { db } from '../db/client.js';
import { ensureDefaultClassesForSchool } from '../db/defaultClasses.js';
import { requireAuth, requireRole, requireSchoolContext } from '../middleware/auth.js';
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

router.get('/public/school/:slug?', async (req, res) => {
  const slug = (req.params.slug || (typeof req.query.slug === 'string' ? req.query.slug : '') || '').trim().toLowerCase();
  const row = slug
    ? await db.queryOne(
        `SELECT ss.school_name, ss.tagline, ss.address, ss.phone, ss.email, ss.website, ss.academic_session,
                ss.principal_name, ss.school_timings, ss.fee_structure_json, ss.transport_routes_json,
                ss.facilities_json, ss.admission_process_json, ss.upi_id, s.slug
         FROM school_settings ss
         JOIN schools s ON s.id = ss.school_id
         WHERE s.slug = $1`,
        [slug]
      )
    : await db.queryOne(
        `SELECT ss.school_name, ss.tagline, ss.address, ss.phone, ss.email, ss.website, ss.academic_session,
                ss.principal_name, ss.school_timings, ss.fee_structure_json, ss.transport_routes_json,
                ss.facilities_json, ss.admission_process_json, ss.upi_id, s.slug
         FROM school_settings ss
         JOIN schools s ON s.id = ss.school_id
         ORDER BY ss.school_id ASC LIMIT 1`
      );
  res.json({ school: row });
});

router.get('/settings', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
  const row = await db.queryOne(
    `SELECT ss.*, s.slug, s.name AS tenant_name
     FROM school_settings ss
     JOIN schools s ON s.id = ss.school_id
     WHERE ss.school_id = $1`,
    [req.schoolId!]
  );
  const baseUrl = getPublicBaseUrl();
  const slug = row?.slug || '';
  res.json({
    settings: sanitizeSettingsResponse(row),
    webhookUrl: `${baseUrl}/api/webhooks/whatsapp/${slug}`,
    publicAdmissionUrl: `${baseUrl}/s/${slug}/apply`,
    schoolLoginUrl: `${baseUrl}/s/${slug}/login`,
  });
});

router.put('/settings', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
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
        updated_at = NOW()
      WHERE school_id = $32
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
        req.schoolId!,
      ]
    );
    res.json({ settings: sanitizeSettingsResponse(updated) });
  } catch {
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

router.post('/settings/test-whatsapp', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
  try {
    const phone = String(req.body.phone || '').trim();
    if (!phone) {
      res.status(400).json({ error: 'Recipient WhatsApp number is required.' });
      return;
    }
    const settings = await db.queryOne<{ school_name: string }>(
      'SELECT school_name FROM school_settings WHERE school_id = $1',
      [req.schoolId!]
    );
    const customMsg = String(req.body.message || '').trim();
    const body =
      customMsg ||
      `✅ Test Message from *${settings?.school_name || 'EduPulse AI'}*!\n\nYour WhatsApp School Automation connection is working properly.`;

    const msg = await sendWhatsAppMessage({
      schoolId: req.schoolId!,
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

router.post('/settings/reset-school', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
  try {
    if (req.body.confirmation !== 'RESET') {
      res.status(400).json({ error: 'Type RESET to clear all records for this school.' });
      return;
    }
    const sid = req.schoolId!;
    await db.query('DELETE FROM automation_runs WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM whatsapp_messages WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM fee_invoices WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM exam_results WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM notices_diary WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM study_materials WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM exams WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM homework WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM whatsapp_sessions WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM admission_inquiries WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM uploaded_files WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM students WHERE school_id = $1', [sid]);
    await db.query('DELETE FROM classes WHERE school_id = $1', [sid]);
    await ensureDefaultClassesForSchool(sid);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'School reset failed' });
  }
});

export default router;
