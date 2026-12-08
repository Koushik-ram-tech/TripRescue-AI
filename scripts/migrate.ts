import './env';
import { readFile, readdir } from 'node:fs/promises';
import { createPostgresDatabase } from '../src/server/db';
if (!process.env.DATABASE_URL)
  throw new Error(
    'Set DATABASE_URL in .env.local for hosted migrations. Local demo initializes automatically.',
  );
const db = createPostgresDatabase(process.env.DATABASE_URL);
try {
  await db.owner(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(514221)');
    const state = await tx.query<{ name: string | null }>(
      "select to_regclass('public.schema_migrations')::text as name",
    );
    const applied = state.rows[0].name
      ? (await tx.query<{ version: string }>('select version from schema_migrations')).rows.map(
          (x) => x.version,
        )
      : [];
    for (const file of (await readdir('supabase/migrations'))
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      if (applied.includes(file.replace('.sql', ''))) continue;
      await tx.query(await readFile(`supabase/migrations/${file}`, 'utf8'));
      console.log(`Applied ${file}.`);
    }
  });
} finally {
  await db.close();
}
