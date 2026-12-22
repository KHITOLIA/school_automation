import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/client.js';
import { requireAuth, requireRole, signToken, type AuthUser } from '../middleware/auth.js';

const router = Router();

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
    'SELECT id, name, email, role, phone, subjects, is_active, created_at FROM users ORDER BY id ASC'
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
});

router.post('/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid staff user data', details: parsed.error.flatten() });
      return;
    }

    const hash = await bcrypt.hash(parsed.data.password, 10);
    const created = await db.queryOne(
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
    res.status(201).json({ user: created });
  } catch (err: any) {
    if (String(err?.message).toLowerCase().includes('unique')) {
      res.status(409).json({ error: 'A staff account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: err?.message || 'Could not create user' });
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

    const nextHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [nextHash, req.user!.id]);
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to change password' });
  }
});

router.delete('/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'You cannot delete your own logged-in account.' });
    return;
  }
  await db.query('DELETE FROM users WHERE id = $1', [id]);
  res.json({ ok: true });
});

export default router;
