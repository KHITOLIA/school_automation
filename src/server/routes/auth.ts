import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/client.js';
import { ensureDefaultClassesForSchool } from '../db/defaultClasses.js';
import { requireAuth, requireRole, requireSchoolContext, signToken, type AuthUser, type UserRole } from '../middleware/auth.js';

const router = Router();

router.get('/setup-status', async (_req, res) => {
  const row = await db.queryOne<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM users WHERE role = 'super_admin'`
  );
  res.json({ needsSuperAdminSetup: Number(row?.count || 0) === 0 });
});

router.post('/super-admin-setup', async (req, res) => {
  try {
    const existing = await db.queryOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM users WHERE role = 'super_admin'`
    );
    if (Number(existing?.count || 0) > 0) {
      res.status(403).json({ error: 'Super Admin already configured. Please sign in.' });
      return;
    }

    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
      phone: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid name, email, and 6+ char password are required.' });
      return;
    }

    const hash = await bcrypt.hash(parsed.data.password, 11);
    const created = await db.queryOne<{ id: number; name: string; email: string; role: UserRole }>(
      `INSERT INTO users (school_id, name, email, password_hash, role, phone, subjects)
       VALUES (NULL, $1, LOWER($2), $3, 'super_admin', $4, 'Platform Owner')
       RETURNING id, name, email, role`,
      [parsed.data.name.trim(), parsed.data.email.trim(), hash, parsed.data.phone?.trim() || null]
    );

    const authUser: AuthUser = {
      id: created!.id,
      name: created!.name,
      email: created!.email,
      role: 'super_admin',
      schoolId: null,
    };

    res.status(201).json({
      token: signToken(authUser),
      user: authUser,
    });
  } catch {
    res.status(500).json({ error: 'Super Admin setup failed' });
  }
});

// Public School Onboarding link (/onboard/:token)
router.get('/onboard/:token', async (req, res) => {
  const school = await db.queryOne<{
    id: number;
    name: string;
    slug: string;
    setup_completed: boolean;
    is_active: boolean;
  }>('SELECT id, name, slug, setup_completed, is_active FROM schools WHERE setup_token = $1', [req.params.token]);

  if (!school) {
    res.status(404).json({ error: 'Invalid or expired school onboarding link.' });
    return;
  }
  res.json({ school });
});

router.post('/onboard/:token', async (req, res) => {
  try {
    const school = await db.queryOne<{
      id: number;
      name: string;
      slug: string;
      setup_completed: boolean;
      is_active: boolean;
    }>('SELECT id, name, slug, setup_completed, is_active FROM schools WHERE setup_token = $1', [req.params.token]);

    if (!school || !school.is_active) {
      res.status(404).json({ error: 'Invalid or inactive school onboarding link.' });
      return;
    }
    if (school.setup_completed) {
      res.status(403).json({ error: 'This school has already completed setup. Please sign in.' });
      return;
    }

    const schema = z.object({
      adminName: z.string().min(2),
      adminEmail: z.string().email(),
      adminPassword: z.string().min(6),
      adminPhone: z.string().optional(),
      schoolName: z.string().min(2),
      tagline: z.string().optional(),
      address: z.string().min(2),
      phone: z.string().min(5),
      academicSession: z.string().default('2026-27'),
      schoolTimings: z.string().default('8:00 AM – 2:00 PM'),
      upiId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required school & admin fields.' });
      return;
    }

    const d = parsed.data;
    const hash = await bcrypt.hash(d.adminPassword, 11);

    const admin = await db.queryOne<{ id: number; name: string; email: string; role: UserRole }>(
      `INSERT INTO users (school_id, name, email, password_hash, role, phone, subjects)
       VALUES ($1, $2, LOWER($3), $4, 'admin', $5, 'School Administration')
       RETURNING id, name, email, role`,
      [school.id, d.adminName.trim(), d.adminEmail.trim(), hash, d.adminPhone?.trim() || d.phone.trim()]
    );

    await db.query(`UPDATE schools SET name = $1, setup_completed = TRUE WHERE id = $2`, [
      d.schoolName.trim(),
      school.id,
    ]);

    await db.query(
      `UPDATE school_settings SET
        school_name = $1,
        tagline = $2,
        address = $3,
        phone = $4,
        email = $5,
        academic_session = $6,
        principal_name = $7,
        admission_officer_name = $8,
        admission_officer_phone = $9,
        school_timings = $10,
        upi_id = $11,
        admission_process_json = $12::jsonb,
        updated_at = NOW()
      WHERE school_id = $13`,
      [
        d.schoolName.trim(),
        d.tagline?.trim() || 'Excellence in Education',
        d.address.trim(),
        d.phone.trim(),
        d.adminEmail.trim(),
        d.academicSession.trim(),
        d.adminName.trim(),
        d.adminName.trim(),
        d.adminPhone?.trim() || d.phone.trim(),
        d.schoolTimings.trim(),
        d.upiId?.trim() || null,
        JSON.stringify({
          steps: [
            'Complete the online Admission Form sent on WhatsApp.',
            'Visit campus with original documents for verification.',
          ],
          documents: ['Birth Certificate', 'Passport Photos', 'Previous Report Card / TC', 'Aadhaar Copy'],
          ageCriteria: 'As per CBSE / State Board norms.',
          scholarshipInfo: 'Contact Admissions Desk for scholarship details.',
        }),
        school.id,
      ]
    );

    await ensureDefaultClassesForSchool(school.id);

    const authUser: AuthUser = {
      id: admin!.id,
      name: admin!.name,
      email: admin!.email,
      role: 'admin',
      schoolId: school.id,
      schoolSlug: school.slug,
      schoolName: d.schoolName.trim(),
    };

    res.status(201).json({
      token: signToken(authUser),
      user: authUser,
    });
  } catch {
    res.status(500).json({ error: 'School onboarding failed' });
  }
});

router.get('/school-info/:slug', async (req, res) => {
  const row = await db.queryOne<{ id: number; name: string; slug: string; is_active: boolean }>(
    `SELECT id, name, slug, is_active FROM schools WHERE slug = $1`,
    [req.params.slug.toLowerCase()]
  );
  if (!row) {
    res.status(404).json({ error: 'School not found' });
    return;
  }
  res.json({ school: row });
});

router.post('/login', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
      schoolSlug: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const email = parsed.data.email.trim();
    const slug = (parsed.data.schoolSlug || '').trim().toLowerCase();

    let user: any = null;
    let schoolRow: { id: number; slug: string; name: string; is_active: boolean } | null = null;

    if (slug) {
      schoolRow = await db.queryOne('SELECT id, slug, name, is_active FROM schools WHERE slug = $1', [slug]);
      if (!schoolRow) {
        res.status(404).json({ error: `No school found with code "${slug}".` });
        return;
      }
      if (!schoolRow.is_active) {
        res.status(403).json({ error: 'This school workspace is currently suspended.' });
        return;
      }
      user = await db.queryOne(
        'SELECT * FROM users WHERE school_id = $1 AND LOWER(email) = LOWER($2)',
        [schoolRow.id, email]
      );
    } else {
      // Try Super Admin first
      user = await db.queryOne(
        `SELECT * FROM users WHERE school_id IS NULL AND role = 'super_admin' AND LOWER(email) = LOWER($1)`,
        [email]
      );
      // If not super admin, look up matching school user by email
      if (!user) {
        const matches = await db.query<any>(
          `SELECT u.*, s.slug AS school_slug, s.name AS school_name, s.is_active AS school_active
           FROM users u
           JOIN schools s ON s.id = u.school_id
           WHERE LOWER(u.email) = LOWER($1)`,
          [email]
        );
        if (matches.rows.length > 1) {
          res.status(400).json({
            error: 'Multiple schools use this email. Please enter your School Code (e.g. green-valley) or sign in via your school URL.',
          });
          return;
        }
        if (matches.rows.length === 1) {
          user = matches.rows[0];
          if (!user.school_active) {
            res.status(403).json({ error: 'This school workspace is currently suspended.' });
            return;
          }
          schoolRow = {
            id: user.school_id,
            slug: user.school_slug,
            name: user.school_name,
            is_active: user.school_active,
          };
        }
      }
    }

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
      schoolId: user.school_id ?? null,
      schoolSlug: schoolRow?.slug ?? null,
      schoolName: schoolRow?.name ?? null,
    };

    res.json({
      token: signToken(authUser),
      user: {
        ...authUser,
        phone: user.phone,
        subjects: user.subjects,
      },
    });
  } catch {
    res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await db.queryOne(
    'SELECT id, school_id, name, email, role, phone, subjects, created_at FROM users WHERE id = $1',
    [req.user!.id]
  );
  res.json({ user });
});

async function replaceTeacherClasses(schoolId: number, teacherId: number, classIds: number[]): Promise<void> {
  const uniqueIds = [...new Set(classIds.filter((id) => Number.isInteger(id) && id > 0))];
  await db.query('DELETE FROM teacher_classes WHERE school_id = $1 AND teacher_id = $2', [schoolId, teacherId]);
  for (const cid of uniqueIds) {
    const exists = await db.queryOne<{ id: number }>(
      'SELECT id FROM classes WHERE id = $1 AND school_id = $2',
      [cid, schoolId]
    );
    if (exists) {
      await db.query(
        'INSERT INTO teacher_classes (school_id, teacher_id, class_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [schoolId, teacherId, cid]
      );
    }
  }
}

router.get('/users', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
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
     LEFT JOIN teacher_classes tc ON tc.teacher_id = u.id AND tc.school_id = u.school_id
     LEFT JOIN classes c ON c.id = tc.class_id AND c.school_id = u.school_id
     WHERE u.school_id = $1
     GROUP BY u.id
     ORDER BY u.id ASC`,
    [req.schoolId!]
  );
  res.json({ users: result.rows });
});

router.post('/users', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
      role: z.enum(['admin', 'teacher', 'admission', 'accounts']),
      phone: z.string().optional(),
      subjects: z.string().optional(),
      assignedClassIds: z.array(z.coerce.number().int().positive()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid staff user data', details: parsed.error.flatten() });
      return;
    }

    const hash = await bcrypt.hash(parsed.data.password, 11);
    const created = await db.queryOne<{ id: number } & Record<string, any>>(
      `INSERT INTO users (school_id, name, email, password_hash, role, phone, subjects)
       VALUES ($1, $2, LOWER($3), $4, $5, $6, $7)
       RETURNING id, name, email, role, phone, subjects, is_active, created_at`,
      [
        req.schoolId!,
        parsed.data.name.trim(),
        parsed.data.email.trim(),
        hash,
        parsed.data.role,
        parsed.data.phone || null,
        parsed.data.subjects || null,
      ]
    );
    if (created && parsed.data.role === 'teacher' && parsed.data.assignedClassIds?.length) {
      await replaceTeacherClasses(req.schoolId!, created.id, parsed.data.assignedClassIds);
    }
    res.status(201).json({ user: created });
  } catch (err: any) {
    if (String(err?.message).toLowerCase().includes('unique')) {
      res.status(409).json({ error: 'A staff account with this email already exists in this school.' });
      return;
    }
    res.status(500).json({ error: 'Could not create user' });
  }
});

router.put('/users/:id/classes', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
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

    const target = await db.queryOne<{ id: number; role: string }>(
      'SELECT id, role FROM users WHERE id = $1 AND school_id = $2',
      [teacherId, req.schoolId!]
    );
    if (!target) {
      res.status(404).json({ error: 'Staff member not found for this school.' });
      return;
    }
    if (target.role !== 'teacher') {
      res.status(400).json({ error: 'Class assignments apply only to Teacher accounts.' });
      return;
    }

    await replaceTeacherClasses(req.schoolId!, teacherId, parsed.data.classIds);
    const assigned = await db.query(
      `SELECT c.id, c.name, c.section
       FROM classes c JOIN teacher_classes tc ON tc.class_id = c.id
       WHERE tc.school_id = $1 AND tc.teacher_id = $2
       ORDER BY c.display_order ASC, c.name ASC, c.section ASC`,
      [req.schoolId!, teacherId]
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
  } catch {
    res.status(500).json({ error: 'Failed to change password' });
  }
});

router.delete('/users/:id', requireAuth, requireRole('admin'), requireSchoolContext, async (req, res) => {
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
    'DELETE FROM users WHERE id = $1 AND school_id = $2 RETURNING id',
    [id, req.schoolId!]
  );
  if (!deleted) {
    res.status(404).json({ error: 'Staff account not found for this school.' });
    return;
  }
  res.json({ ok: true });
});

export default router;
