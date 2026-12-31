import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/client.js';
import { ensureDefaultClasses } from '../db/defaultClasses.js';
import { requireAuth, requireRole, signToken, type AuthUser } from '../middleware/auth.js';

const router = Router();

router.get('/setup-status', async (_req, res) => {
  const row = await db.queryOne<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
  res.json({ needsSetup: Number(row?.count || 0) === 0 });
});

const setupSchema = z.object({
  adminName: z.string().min(2),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(6),
  adminPhone: z.string().optional(),
  schoolName: z.string().min(2),
  tagline: z.string().optional(),
  address: z.string().min(2),
  phone: z.string().min(5),
  email: z.string().email().optional(),
  academicSession: z.string().default('2026-27'),
  schoolTimings: z.string().default('8:00 AM – 2:00 PM'),
  upiId: z.string().optional(),
});

router.post('/setup', async (req, res) => {
  try {
    const existing = await db.queryOne<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');
    if (Number(existing?.count || 0) > 0) {
      res.status(403).json({ error: 'Initial setup has already been completed. Please sign in.' });
      return;
    }

    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill all required setup fields.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const hash = await bcrypt.hash(d.adminPassword, 11);

    const admin = await db.queryOne<{ id: number; name: string; email: string; role: AuthUser['role'] }>(
      `INSERT INTO users (name, email, password_hash, role, phone, subjects)
       VALUES ($1, LOWER($2), $3, 'admin', $4, 'School Administration')
       RETURNING id, name, email, role`,
      [d.adminName.trim(), d.adminEmail.trim(), hash, d.adminPhone?.trim() || d.phone.trim()]
    );

    await db.query(
      `INSERT INTO school_settings (
        id, school_name, tagline, address, phone, email, academic_session,
        principal_name, admission_officer_name, admission_officer_phone, school_timings,
        fee_structure_json, transport_routes_json, facilities_json, admission_process_json,
        upi_id, whatsapp_provider, whatsapp_verify_token
      ) VALUES (
        1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, $11::jsonb, $12, 'simulator', 'edupulse-verify-2026'
      )
      ON CONFLICT (id) DO UPDATE SET
        school_name = EXCLUDED.school_name,
        tagline = EXCLUDED.tagline,
        address = EXCLUDED.address,
        phone = EXCLUDED.phone,
        email = EXCLUDED.email,
        academic_session = EXCLUDED.academic_session,
        principal_name = EXCLUDED.principal_name,
        admission_officer_phone = EXCLUDED.admission_officer_phone,
        school_timings = EXCLUDED.school_timings,
        upi_id = EXCLUDED.upi_id`,
      [
        d.schoolName.trim(),
        d.tagline?.trim() || 'Excellence in Education',
        d.address.trim(),
        d.phone.trim(),
        (d.email || d.adminEmail).trim(),
        d.academicSession.trim(),
        d.adminName.trim(),
        d.adminName.trim(),
        d.adminPhone?.trim() || d.phone.trim(),
        d.schoolTimings.trim(),
        JSON.stringify({
          steps: [
            'Complete the online Admission Form sent on WhatsApp.',
            'Visit campus with original documents for verification.',
          ],
          documents: ['Birth Certificate', 'Passport Photos', 'Previous Report Card / TC', 'Aadhaar Copy'],
          ageCriteria: 'As per CBSE / State Board norms.',
          scholarshipInfo: 'Contact Admissions Desk for scholarship details.',
        }),
        d.upiId?.trim() || null,
      ]
    );

    await ensureDefaultClasses();

    const authUser: AuthUser = {
      id: admin!.id,
      name: admin!.name,
      email: admin!.email,
      role: admin!.role,
    };

    res.status(201).json({
      token: signToken(authUser),
      user: authUser,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Setup failed' });
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const user = await db.queryOne<{
      id: number;
      name: string;
      email: string;
      password_hash: string;
      role: AuthUser['role'];
      phone: string | null;
      subjects: string | null;
      is_active: boolean;
    }>('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [parsed.data.email.trim()]);

    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const ok = await bcrypt.compare(parsed.data.password, user.password_hash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const authUser: AuthUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    res.json({
      token: signToken(authUser),
      user: {
        ...authUser,
        phone: user.phone,
        subjects: user.subjects,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Login failed' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await db.queryOne(
    'SELECT id, name, email, role, phone, subjects, created_at FROM users WHERE id = $1',
    [req.user!.id]
  );
  res.json({ user });
});

router.get('/users', requireAuth, requireRole('admin'), async (_req, res) => {
  const result = await db.query(
    `SELECT u.id, u.name, u.email, u.role, u.phone, u.subjects, u.is_active, u.created_at,
            COALESCE(
              JSON_AGG(
                JSON_BUILD_OBJECT('id', c.id, 'name', c.name, 'section', c.section)
                ORDER BY c.display_order ASC, c.name ASC, c.section ASC
              ) FILTER (WHERE c.id IS NOT NULL),
              '[]'::json
            ) AS assigned_classes
     FROM users u
     LEFT JOIN teacher_classes tc ON tc.teacher_id = u.id
     LEFT JOIN classes c ON c.id = tc.class_id
     GROUP BY u.id
     ORDER BY u.id ASC`
  );
  res.json({ users: result.rows });
});

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(['admin', 'teacher', 'admission', 'accounts']),
  phone: z.string().optional(),
  subjects: z.string().optional(),
  assignedClassIds: z.array(z.coerce.number().int().positive()).optional(),
});

async function replaceTeacherClasses(teacherId: number, classIds: number[]): Promise<void> {
  const uniqueIds = [...new Set(classIds.filter((id) => Number.isInteger(id) && id > 0))];
  await db.query('DELETE FROM teacher_classes WHERE teacher_id = $1', [teacherId]);
  for (const cid of uniqueIds) {
    const exists = await db.queryOne<{ id: number }>('SELECT id FROM classes WHERE id = $1', [cid]);
    if (exists) {
      await db.query(
        'INSERT INTO teacher_classes (teacher_id, class_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [teacherId, cid]
      );
    }
  }
}

router.post('/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid staff user data', details: parsed.error.flatten() });
      return;
    }

    const hash = await bcrypt.hash(parsed.data.password, 11);
    const created = await db.queryOne<{ id: number; role: AuthUser['role'] } & Record<string, any>>(
      `INSERT INTO users (name, email, password_hash, role, phone, subjects)
       VALUES ($1, LOWER($2), $3, $4, $5, $6)
       RETURNING id, name, email, role, phone, subjects, is_active, created_at`,
      [
        parsed.data.name.trim(),
        parsed.data.email.trim(),
        hash,
        parsed.data.role,
        parsed.data.phone || null,
        parsed.data.subjects || null,
      ]
    );

    if (created && parsed.data.role === 'teacher' && parsed.data.assignedClassIds?.length) {
      await replaceTeacherClasses(created.id, parsed.data.assignedClassIds);
    }

    res.status(201).json({ user: created });
  } catch (err: any) {
    if (String(err?.message).toLowerCase().includes('unique')) {
      res.status(409).json({ error: 'A staff account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Could not create user' });
  }
});

router.put('/users/:id/classes', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const teacherId = Number(req.params.id);
    const schema = z.object({
      classIds: z.array(z.coerce.number().int().positive()),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid classIds array is required.' });
      return;
    }

    const target = await db.queryOne<{ id: number; role: string }>('SELECT id, role FROM users WHERE id = $1', [teacherId]);
    if (!target) {
      res.status(404).json({ error: 'Staff member not found.' });
      return;
    }
    if (target.role !== 'teacher') {
      res.status(400).json({ error: 'Class assignments apply only to Teacher accounts.' });
      return;
    }

    await replaceTeacherClasses(teacherId, parsed.data.classIds);
    const assigned = await db.query(
      `SELECT c.id, c.name, c.section
       FROM classes c JOIN teacher_classes tc ON tc.class_id = c.id
       WHERE tc.teacher_id = $1
       ORDER BY c.display_order ASC, c.name ASC, c.section ASC`,
      [teacherId]
    );
    res.json({ ok: true, assignedClasses: assigned.rows });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update teacher classes' });
  }
});

router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const user = await db.queryOne<{ id: number; password_hash: string }>(
      'SELECT id, password_hash FROM users WHERE id = $1',
      [req.user!.id]
    );
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const ok = await bcrypt.compare(parsed.data.currentPassword, user.password_hash);
    if (!ok) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const nextHash = await bcrypt.hash(parsed.data.newPassword, 11);
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [nextHash, req.user!.id]);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to change password' });
  }
});

router.delete('/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Valid staff user ID is required.' });
    return;
  }
  if (id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own logged-in account.' });
    return;
  }
  const deleted = await db.queryOne<{ id: number }>(
    'DELETE FROM users WHERE id = $1 RETURNING id',
    [id]
  );
  if (!deleted) {
    res.status(404).json({ error: 'Staff account not found.' });
    return;
  }
  res.json({ ok: true });
});

export default router;
