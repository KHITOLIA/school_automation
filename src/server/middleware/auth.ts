import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../config.js';
import { db } from '../db/client.js';

export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'admission' | 'accounts';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  schoolId: number | null;
  schoolSlug?: string | null;
  schoolName?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      schoolId?: number;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      schoolId: user.schoolId,
    },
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
    const dbUser = await db.queryOne<{
      id: number;
      name: string;
      email: string;
      role: UserRole;
      school_id: number | null;
      is_active: boolean;
    }>('SELECT id, name, email, role, school_id, is_active FROM users WHERE id = $1', [decoded.id]);

    if (!dbUser || !dbUser.is_active) {
      res.status(401).json({ error: 'Invalid or inactive account' });
      return;
    }

    let activeSchoolId: number | undefined = dbUser.school_id ?? undefined;

    if (dbUser.role === 'super_admin') {
      const headerSchool = req.headers['x-school-id'];
      const parsedHeader = typeof headerSchool === 'string' ? Number(headerSchool) : NaN;
      if (Number.isInteger(parsedHeader) && parsedHeader > 0) {
        activeSchoolId = parsedHeader;
      }
    } else {
      if (!dbUser.school_id) {
        res.status(403).json({ error: 'User is not assigned to a school.' });
        return;
      }
      const schoolRow = await db.queryOne<{ is_active: boolean }>(
        'SELECT is_active FROM schools WHERE id = $1',
        [dbUser.school_id]
      );
      if (!schoolRow || !schoolRow.is_active) {
        res.status(403).json({ error: 'This school workspace is currently suspended. Contact Super Admin.' });
        return;
      }
      activeSchoolId = dbUser.school_id;
    }

    req.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      schoolId: dbUser.school_id,
    };
    req.schoolId = activeSchoolId;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token' });
  }
}

export function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'super_admin') {
    res.status(403).json({ error: 'Super Admin privileges required' });
    return;
  }
  next();
}

export function requireSchoolContext(req: Request, res: Response, next: NextFunction): void {
  if (!req.schoolId) {
    res.status(400).json({ error: 'Select a school workspace first.' });
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role === 'super_admin' || req.user.role === 'admin') {
      next();
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

/** Teachers are strictly scoped to classes assigned to them by School Admin. */
export function isTeacherScoped(req: Request): boolean {
  return req.user?.role === 'teacher';
}

export async function canAccessClass(req: Request, classId: number | null | undefined): Promise<boolean> {
  if (!req.user) return false;
  if (req.user.role !== 'teacher') return true;
  if (!classId || !Number.isInteger(classId) || classId <= 0 || !req.schoolId) return false;
  const row = await db.queryOne<{ ok: number }>(
    'SELECT 1 AS ok FROM teacher_classes WHERE school_id = $1 AND teacher_id = $2 AND class_id = $3',
    [req.schoolId, req.user.id, classId]
  );
  return Boolean(row);
}

export async function canAccessStudent(req: Request, studentId: number): Promise<boolean> {
  if (!req.user) return false;
  if (!Number.isInteger(studentId) || studentId <= 0 || !req.schoolId) return false;
  if (req.user.role !== 'teacher') return true;
  const student = await db.queryOne<{ class_id: number }>(
    'SELECT class_id FROM students WHERE id = $1 AND school_id = $2',
    [studentId, req.schoolId]
  );
  if (!student) return false;
  return canAccessClass(req, student.class_id);
}
