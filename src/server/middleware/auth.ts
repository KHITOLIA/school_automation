import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config.js';
import { db } from '../db/client.js';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'teacher' | 'admission' | 'accounts';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '7d' }
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as AuthUser;
    const dbUser = await db.queryOne<{ id: number; name: string; email: string; role: AuthUser['role']; is_active: boolean }>(
      'SELECT id, name, email, role, is_active FROM users WHERE id = $1',
      [decoded.id]
    );

    if (!dbUser || !dbUser.is_active) {
      res.status(401).json({ error: 'Invalid or inactive account' });
      return;
    }

    req.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token' });
  }
}

export function requireRole(...roles: AuthUser['role'][]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role) && req.user.role !== 'admin') {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

/** Teachers are strictly scoped to classes assigned to them by Admin. */
export function isTeacherScoped(req: Request): boolean {
  return req.user?.role === 'teacher';
}

export async function canAccessClass(req: Request, classId: number | null | undefined): Promise<boolean> {
  if (!req.user) return false;
  if (req.user.role !== 'teacher') return true;
  if (!classId || !Number.isInteger(classId) || classId <= 0) return false;
  const row = await db.queryOne<{ ok: number }>(
    'SELECT 1 AS ok FROM teacher_classes WHERE teacher_id = $1 AND class_id = $2',
    [req.user.id, classId]
  );
  return Boolean(row);
}

export async function canAccessStudent(req: Request, studentId: number): Promise<boolean> {
  if (!req.user) return false;
  if (req.user.role !== 'teacher') return true;
  if (!Number.isInteger(studentId) || studentId <= 0) return false;
  const student = await db.queryOne<{ class_id: number }>('SELECT class_id FROM students WHERE id = $1', [studentId]);
  if (!student) return false;
  return canAccessClass(req, student.class_id);
}
