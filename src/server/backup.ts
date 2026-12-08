import type { Database, Row } from './db';
import { z } from 'zod';
export const backupTables = [
  'workspaces',
  'workspace_members',
  'trips',
  'observations',
  'recovery_cases',
  'recovery_options',
  'proposals',
  'approvals',
  'followups',
  'jobs',
  'audit_logs',
  'agent_runs',
  'leads',
  'policy_versions',
  'policy_sections',
  'provider_usage',
  'provider_cache',
  'rate_limits',
  'workflow_alerts',
  'landing_interests',
  'landing_events',
  'passenger_profiles',
  'passenger_conversations',
  'passenger_searches',
  'passenger_checkouts',
  'passenger_booking_approvals',
  'passenger_booking_attempts',
  'passenger_serpapi_searches',
  'synthetic_demo_sessions',
  'recovery_investigations',
] as const;
const backupSchema = z.object({
  format: z.literal('triprescue-v1'),
  createdAt: z.iso.datetime(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});
export async function exportBackup(db: Database) {
  return db.owner(async (tx) => {
    const tables: Record<string, Row[]> = {};
    for (const t of backupTables) tables[t] = (await tx.query(`select * from ${t}`)).rows;
    return { format: 'triprescue-v1', createdAt: new Date().toISOString(), tables };
  });
}
export async function restoreEmpty(db: Database, input: unknown) {
  const backup = backupSchema.parse(input);
  return db.owner(async (tx) => {
    for (const t of backupTables) {
      if ((await tx.query(`select 1 from ${t} limit 1`)).rows.length)
        throw new Error('Restore requires an empty database with the matching schema.');
      if (!backup.tables[t]) {
        // Pre-Stage-1 backups contain no passenger tables. Restore them as empty.
        if (
          t.startsWith('passenger_') ||
          ['synthetic_demo_sessions', 'recovery_investigations'].includes(t)
        )
          backup.tables[t] = [];
        else throw new Error(`Missing backup table ${t}`);
      }
    }
    for (const t of backupTables)
      for (const original of backup.tables[t]) {
        const row = { ...original };
        if (t === 'policy_sections') delete row.search_vector;
        const columns = Object.keys(row);
        if (columns.some((c) => !/^[a-z_][a-z0-9_]*$/.test(c))) throw new Error('Invalid backup column.');
        const values = columns.map((c) =>
          typeof row[c] === 'object' && row[c] !== null && !(row[c] instanceof Date)
            ? JSON.stringify(row[c])
            : row[c],
        );
        await tx.query(
          `insert into ${t} (${columns.map((c) => `"${c}"`).join(',')}) values (${columns.map((_, i) => `$${i + 1}`).join(',')})`,
          values,
        );
      }
  });
}
