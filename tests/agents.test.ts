import { afterAll, beforeAll, it, expect } from 'vitest';
import { createLocalDatabase, type Database } from '../src/server/db';
import { seed } from '../src/server/seed';
import { policySearch, qualifyLead } from '../src/server/agents';
import { DEMO_USERS, DEMO_WORKSPACE } from '../src/lib/config';
import type { Actor } from '../src/lib/types';
let db: Database;
const admin: Actor = {
  id: DEMO_USERS.admin,
  workspaceId: DEMO_WORKSPACE,
  role: 'admin',
  label: 'Test administrator',
};
const viewer: Actor = {
  id: DEMO_USERS.viewer,
  workspaceId: DEMO_WORKSPACE,
  role: 'viewer',
  label: 'Test viewer',
};
beforeAll(async () => {
  db = await createLocalDatabase();
  await seed(db);
});
afterAll(async () => db.close());
it('does not expose draft policy content to authenticated retrieval', async () => {
  await db.owner(async (tx) => {
    await tx.query(
      "insert into policy_versions(id,title,url,revision,effective_date,sha256,status) values('draft-source','Synthetic test source','https://www.dgca.gov.in/','Test','2026-01-01',$1,'DRAFT')",
      ['a'.repeat(64)],
    );
    await tx.query(
      "insert into policy_sections(id,version_id,clause,body) values('draft-clause','draft-source','test','Synthetic private draft cancellation evidence.')",
    );
  });
  const records = await db.as(viewer, (tx) => tx.query('select * from policy_sections'));
  expect(records.rows).toHaveLength(0);
});
it('requires a reviewer and source hash before activation', async () => {
  await expect(
    db.owner((tx) =>
      tx.query("update policy_versions set status='ACTIVE' where id='draft-source'"),
    ),
  ).rejects.toBeDefined();
});
it('allows a viewer to read reviewed keyword references without granting write tools', async () => {
  await db.owner((tx) =>
    tx.query(
      "update policy_versions set status='ACTIVE',reviewed_by='Synthetic test reviewer',reviewed_at=now() where id='draft-source'",
    ),
  );
  const result = await policySearch(db, viewer, 'cancellation evidence');
  expect(result.mode).toBe('KEYWORD_REFERENCES');
  expect(result.citations[0].id).toBe('draft-clause');
});
it('prevents personal email and phone input from entering policy prompts', async () => {
  await expect(
    policySearch(db, admin, 'Tell customer traveller@example.invalid about cancellation'),
  ).rejects.toMatchObject({ code: 'PERSONAL_DATA' });
});
it('prepares an unsent discovery draft and a durable follow-up deadline', async () => {
  const result = await qualifyLead(db, admin, {
    company: 'Synthetic agency',
    volume: 40,
    pain: 'Manual cancellation followups',
  });
  const rows = await db.as(admin, (tx) =>
    tx.query<{ followup_status: string; followup_due_at: Date }>(
      'select followup_status,followup_due_at from leads where id=$1',
      [result.id],
    ),
  );
  expect(result.draft).toContain('synthetic passenger cases');
  expect(rows.rows[0].followup_status).toBe('PENDING');
  expect(new Date(rows.rows[0].followup_due_at).getTime()).toBeGreaterThan(Date.now());
});
