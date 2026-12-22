import pg, { type Pool as PoolType, type PoolClient } from 'pg';
const { Pool } = pg;
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export interface QueryResult<T = Record<string, any>> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  queryOne<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
}

let pgPool: PoolType | null = null;
let pglite: PGlite | null = null;
let driverMode: 'postgres' | 'pglite' = 'pglite';

export function getDbDriverMode(): 'postgres' | 'pglite' {
  return driverMode;
}

export async function initDatabase(): Promise<void> {
  if (pgPool || pglite) return;

  if (config.databaseUrl) {
    driverMode = 'postgres';
    let hostname = '';
    try {
      hostname = new URL(config.databaseUrl).hostname;
    } catch {
      hostname = '';
    }
    const isInternalOrLocal =
      !hostname ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.railway.internal') ||
      !hostname.includes('.');

    const requiresSsl =
      config.databaseUrl.includes('sslmode=require') ||
      (!isInternalOrLocal && !config.databaseUrl.includes('sslmode=disable'));

    const connectWithSsl = async (useSsl: boolean) => {
      const pool = new Pool({
        connectionString: config.databaseUrl,
        ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      });
      await pool.query('SELECT 1');
      return pool;
    };

    try {
      pgPool = await connectWithSsl(requiresSsl);
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (requiresSsl && msg.includes('does not support ssl')) {
        pgPool = await connectWithSsl(false);
      } else if (!requiresSsl && (msg.includes('ssl') || msg.includes('no pg_hba.conf entry'))) {
        pgPool = await connectWithSsl(true);
      } else {
        throw err;
      }
    }
    console.log('[DB] Connected to external PostgreSQL database.');
  } else {
    driverMode = 'pglite';
    const dataDir = process.env.PGLITE_DATA_DIR
      ? path.resolve(process.env.PGLITE_DATA_DIR)
      : path.resolve(process.cwd(), 'data', 'pgdata');
    fs.mkdirSync(dataDir, { recursive: true });
    pglite = new PGlite(dataDir);
    await pglite.waitReady;
    console.log(`[DB] Initialized local embedded PostgreSQL (PGlite) at ${dataDir}`);
  }
}

export const db: DbClient = {
  async query<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    if (pgPool) {
      const res = await pgPool.query(sql, params as any[]);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    }
    if (pglite) {
      const res = await pglite.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    }
    throw new Error('Database not initialized. Call initDatabase() first.');
  },

  async queryOne<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T | null> {
    const res = await this.query<T>(sql, params);
    return res.rows[0] ?? null;
  },

  async exec(sql: string): Promise<void> {
    if (pgPool) {
      await pgPool.query(sql);
      return;
    }
    if (pglite) {
      await pglite.exec(sql);
      return;
    }
    throw new Error('Database not initialized.');
  },
};

export async function withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  if (pgPool) {
    const client: PoolClient = await pgPool.connect();
    const txClient: DbClient = {
      async query<R = Record<string, any>>(sql: string, params: unknown[] = []) {
        const res = await client.query(sql, params as any[]);
        return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
      },
      async queryOne<R = Record<string, any>>(sql: string, params: unknown[] = []) {
        const res = await client.query(sql, params as any[]);
        return (res.rows[0] as R) ?? null;
      },
      async exec(sql: string) {
        await client.query(sql);
      },
    };
    try {
      await client.query('BEGIN');
      const result = await fn(txClient);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  if (pglite) {
    return await pglite.transaction(async (tx) => {
      const txClient: DbClient = {
        async query<R = Record<string, any>>(sql: string, params: unknown[] = []) {
          const res = await tx.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
        },
        async queryOne<R = Record<string, any>>(sql: string, params: unknown[] = []) {
          const res = await tx.query<R>(sql, params);
          return res.rows[0] ?? null;
        },
        async exec(sql: string) {
          await tx.exec(sql);
        },
      };
      return await fn(txClient);
    });
  }
  throw new Error('Database not initialized.');
}
