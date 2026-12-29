import crypto from 'node:crypto';
import { db } from './client.js';
import { setRuntimeJwtSecret } from '../config.js';

export const DEFAULT_CLASSES: Array<{ name: string; displayOrder: number }> = [
  { name: 'LKG', displayOrder: 1 },
  { name: 'UKG', displayOrder: 2 },
  { name: 'Class 1', displayOrder: 3 },
  { name: 'Class 2', displayOrder: 4 },
  { name: 'Class 3', displayOrder: 5 },
  { name: 'Class 4', displayOrder: 6 },
  { name: 'Class 5', displayOrder: 7 },
  { name: 'Class 6', displayOrder: 8 },
  { name: 'Class 7', displayOrder: 9 },
  { name: 'Class 8', displayOrder: 10 },
  { name: 'Class 9', displayOrder: 11 },
  { name: 'Class 10', displayOrder: 12 },
  { name: 'Class 11', displayOrder: 13 },
  { name: 'Class 12', displayOrder: 14 },
];

/** Ensures standard classes (LKG through Class 12, Section A) exist without duplicating existing sections. */
export async function ensureDefaultClasses(): Promise<void> {
  for (const cls of DEFAULT_CLASSES) {
    await db.query(
      `INSERT INTO classes (name, section, display_order)
       SELECT $1::text, 'A', $2::int
       WHERE NOT EXISTS (
         SELECT 1 FROM classes WHERE LOWER(name) = LOWER($1::text) AND LOWER(section) = 'a'
       )`,
      [cls.name, cls.displayOrder]
    );
    await db.query(
      `UPDATE classes SET display_order = $2::int
       WHERE LOWER(name) = LOWER($1::text) AND display_order IN (0, 10)`,
      [cls.name, cls.displayOrder]
    );
  }
}

/** Loads or generates a persistent cryptographically random JWT signing secret. */
export async function ensureJwtSecret(): Promise<void> {
  const envSecret = (process.env.JWT_SECRET || '').trim();
  if (envSecret) {
    setRuntimeJwtSecret(envSecret);
    return;
  }
  const existing = await db.queryOne<{ value: string }>(
    "SELECT value FROM system_secrets WHERE key = 'jwt_secret'"
  );
  if (existing?.value) {
    setRuntimeJwtSecret(existing.value);
    return;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  await db.query(
    `INSERT INTO system_secrets (key, value) VALUES ('jwt_secret', $1)
     ON CONFLICT (key) DO NOTHING`,
    [generated]
  );
  const stored = await db.queryOne<{ value: string }>(
    "SELECT value FROM system_secrets WHERE key = 'jwt_secret'"
  );
  setRuntimeJwtSecret(stored?.value || generated);
}
