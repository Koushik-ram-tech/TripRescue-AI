import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { localDemo } from '../lib/config';
import type { Actor } from '../lib/types';
export type Row = Record<string, unknown>;
export interface Connection {
  query<T = Row>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }>;
}
export interface Database {
  owner<T>(fn: (tx: Connection) => Promise<T>): Promise<T>;
  as<T>(actor: Actor, fn: (tx: Connection) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export async function migrateLocal(db: PGlite) {
  const directory = path.join(process.cwd(), 'supabase/migrations');
  const initialized = (
    await db.query<{ name: string | null }>(
      "select to_regclass('public.schema_migrations')::text as name",
    )
  ).rows[0].name;
  const applied = initialized
    ? (await db.query<{ version: string }>('select version from schema_migrations')).rows.map(
        (x) => x.version,
      )
    : [];
  for (const file of (await readdir(directory)).filter((f) => f.endsWith('.sql')).sort())
    if (!applied.includes(file.replace('.sql', '')))
      await db.exec(await readFile(path.join(directory, file), 'utf8'));
}
export async function createLocalDatabase(dataDir?: string): Promise<Database> {
  const db = new PGlite(dataDir);
  await db.exec('create role authenticated; create role anon;');
  await migrateLocal(db);
  const run = async <T>(actor: Actor | null, fn: (tx: Connection) => Promise<T>) =>
    db.transaction(async (tx) => {
      if (actor) {
        await tx.exec('set local role authenticated');
        await tx.query(
          "select set_config('app.actor_id',$1,true),set_config('app.workspace_id',$2,true)",
          [actor.id, actor.workspaceId],
        );
      }
      return fn({
        query: async <R = Row>(s: string, p: unknown[] = []) => {
          const r = await tx.query<R>(s, p);
          return { rows: r.rows, rowCount: r.affectedRows };
        },
      });
    });
  return { owner: (fn) => run(null, fn), as: (a, fn) => run(a, fn), close: () => db.close() };
}
async function openPersistentLocal(): Promise<Database> {
  await mkdir(path.join(process.cwd(), '.triprescue'), { recursive: true, mode: 0o700 });
  const db = new PGlite(path.join(process.cwd(), '.triprescue/db'));
  const exists = await db.query<{ name: string }>(
    "select to_regclass('public.schema_migrations')::text as name",
  );
  if (!exists.rows[0]?.name) {
    await db.exec('create role authenticated; create role anon;');
  }
  await migrateLocal(db);
  const run = async <T>(actor: Actor | null, fn: (tx: Connection) => Promise<T>) =>
    db.transaction(async (tx) => {
      if (actor) {
        await tx.exec('set local role authenticated');
        await tx.query(
          "select set_config('app.actor_id',$1,true),set_config('app.workspace_id',$2,true)",
          [actor.id, actor.workspaceId],
        );
      }
      return fn({
        query: async <R = Row>(s: string, p: unknown[] = []) => {
          const r = await tx.query<R>(s, p);
          return { rows: r.rows, rowCount: r.affectedRows };
        },
      });
    });
  return { owner: (fn) => run(null, fn), as: (a, fn) => run(a, fn), close: () => db.close() };
}
export function createPostgresDatabase(url: string): Database {
  const pool = new Pool({
    connectionString: url,
    max: 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 20000,
  });
  const run = async <T>(actor: Actor | null, fn: (tx: Connection) => Promise<T>) => {
    const client = await pool.connect();
    try {
      await client.query('begin');
      if (actor) {
        await client.query('set local role authenticated');
        await client.query(
          "select set_config('app.actor_id',$1,true),set_config('app.workspace_id',$2,true)",
          [actor.id, actor.workspaceId],
        );
      }
      const result = await fn(client as Connection);
      await client.query('commit');
      return result;
    } catch (e) {
      await client.query('rollback');
      throw e;
    } finally {
      client.release();
    }
  };
  return { owner: (fn) => run(null, fn), as: (a, fn) => run(a, fn), close: () => pool.end() };
}
const globalDb = globalThis as typeof globalThis & { triprescueDb?: Promise<Database> };
export function database(): Promise<Database> {
  if (!globalDb.triprescueDb)
    globalDb.triprescueDb = (async () => {
      if (process.env.DATABASE_URL) return createPostgresDatabase(process.env.DATABASE_URL);
      if (!localDemo())
        throw new Error('Database is not configured. Set DATABASE_URL and Supabase credentials.');
      const db = await openPersistentLocal();
      const { seed } = await import('./seed');
      await seed(db);
      return db;
    })().catch((error) => {
      globalDb.triprescueDb = undefined;
      throw error;
    });
  return globalDb.triprescueDb;
}
