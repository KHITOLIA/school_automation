import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/client.js';
import { ensureDefaultClassesForSchool } from '../db/defaultClasses.js';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { getPublicBaseUrl } from '../services/whatsapp.js';

const router = Router();

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || `school-${Date.now().toString().slice(-4)}`;
}

router.get('/schools', requireAuth, requireSuperAdmin, async (_req, res) => {
  const baseUrl = getPublicBaseUrl();
  const result = await db.query(
    `SELECT
       s.*,
       ss.school_name,
       ss.phone AS school_phone,
       ss.email AS school_email,
       ss.whatsapp_provider,
       ss.twilio_whatsapp_number,
       ss.whatsapp_phone_number_id,
       (SELECT COUNT(*)::int FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS student_count,
       (SELECT COUNT(*)::int FROM users u WHERE u.school_id = s.id) AS staff_count,
       (SELECT COUNT(*)::int FROM admission_inquiries ai WHERE ai.school_id = s.id) AS inquiry_count,
       (SELECT COUNT(*)::int FROM whatsapp_messages wm WHERE wm.school_id = s.id AND wm.direction = 'outbound') AS messages_sent
     FROM schools s
     LEFT JOIN school_settings ss ON ss.school_id = s.id
     ORDER BY s.created_at DESC, s.id DESC`
  );

  const schools = result.rows.map((row: any) => ({
    ...row,
    onboardUrl: `${baseUrl}/onboard/${row.setup_token}`,
    loginUrl: `${baseUrl}/s/${row.slug}/login`,
    admissionUrl: `${baseUrl}/s/${row.slug}/apply`,
    webhookUrl: `${baseUrl}/api/webhooks/whatsapp/${row.slug}`,
  }));

  res.json({ schools });
});

router.post('/schools', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      slug: z.string().optional(),
      plan: z.string().default('standard'),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid school name is required.' });
      return;
    }

    let candidateSlug = slugify(parsed.data.slug || parsed.data.name);
    const existingSlug = await db.queryOne('SELECT id FROM schools WHERE slug = $1', [candidateSlug]);
    if (existingSlug) {
      candidateSlug = `${candidateSlug}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const setupToken = `setup_${crypto.randomBytes(8).toString('hex')}`;
    const school = await db.queryOne<any>(
      `INSERT INTO schools (name, slug, setup_token, plan, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [parsed.data.name.trim(), candidateSlug, setupToken, parsed.data.plan, parsed.data.notes || null]
    );

    await db.query(
      `INSERT INTO school_settings (
        school_id, school_name, tagline, address, phone, email, academic_session,
        principal_name, school_timings, fee_structure_json, transport_routes_json,
        facilities_json, admission_process_json
      ) VALUES ($1, $2, 'Excellence in Education', 'Update Address', 'Update Phone', 'info@school.edu', '2026-27', 'Principal', '8:00 AM – 2:00 PM', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb)`,
      [school.id, school.name]
    );

    await ensureDefaultClassesForSchool(school.id);

    const baseUrl = getPublicBaseUrl();
    res.status(201).json({
      school: {
        ...school,
        onboardUrl: `${baseUrl}/onboard/${setupToken}`,
        loginUrl: `${baseUrl}/s/${candidateSlug}/login`,
        admissionUrl: `${baseUrl}/s/${candidateSlug}/apply`,
        webhookUrl: `${baseUrl}/api/webhooks/whatsapp/${candidateSlug}`,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to create school client' });
  }
});

router.patch('/schools/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const b = req.body;
  const updated = await db.queryOne(
    `UPDATE schools SET
      name = COALESCE($1, name),
      is_active = COALESCE($2, is_active),
      plan = COALESCE($3, plan),
      notes = COALESCE($4, notes)
     WHERE id = $5
     RETURNING *`,
    [b.name ?? null, typeof b.is_active === 'boolean' ? b.is_active : null, b.plan ?? null, b.notes ?? null, id]
  );
  res.json({ school: updated });
});

router.post('/schools/:id/regenerate-setup-link', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const newToken = `setup_${crypto.randomBytes(8).toString('hex')}`;
  const updated = await db.queryOne<any>(
    `UPDATE schools SET setup_token = $1 WHERE id = $2 RETURNING *`,
    [newToken, id]
  );
  if (!updated) {
    res.status(404).json({ error: 'School not found' });
    return;
  }
  const baseUrl = getPublicBaseUrl();
  res.json({ school: updated, onboardUrl: `${baseUrl}/onboard/${newToken}` });
});

router.delete('/schools/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = Number(req.params.id);
  await db.query('DELETE FROM schools WHERE id = $1', [id]);
  res.json({ ok: true });
});

export default router;
