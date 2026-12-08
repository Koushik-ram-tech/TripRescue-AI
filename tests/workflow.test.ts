import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { createLocalDatabase, type Database } from '../src/server/db';
import { seed } from '../src/server/seed';
import { DEMO_USERS, DEMO_WORKSPACE, OTHER_WORKSPACE } from '../src/lib/config';
import type { Actor, Observation, Case } from '../src/lib/types';
import {
  ingest,
  runOneJob,
  snapshot,
  evaluate,
  propose,
  decide,
  transition,
  createTrip,
} from '../src/server/engine';
import { reserve, rateLimit } from '../src/server/budgets';
let db: Database;
const admin: Actor = {
  id: DEMO_USERS.admin,
  workspaceId: DEMO_WORKSPACE,
  role: 'admin',
  label: 'Test admin',
};
const viewer: Actor = {
  id: DEMO_USERS.viewer,
  workspaceId: DEMO_WORKSPACE,
  role: 'viewer',
  label: 'Reviewer',
};
const other: Actor = {
  id: '20000000-0000-4000-8000-000000000099',
  workspaceId: OTHER_WORKSPACE,
  role: 'admin',
  label: 'Other agency',
};
let seq = 0;
const observation = (tripId: string, more: Partial<Observation> = {}): Observation => ({
  tripId,
  externalId: `test-${++seq}`,
  status: 'CANCELLED',
  observedAt: new Date().toISOString(),
  source: 'MockFlightProvider',
  mode: 'SIMULATED',
  ...more,
});
async function newTrip() {
  return createTrip(db, admin, {
    label: 'Test synthetic itinerary',
    flightNumber: 'TR999',
    origin: 'BLR',
    destination: 'DEL',
    departure: new Date(Date.now() + 36000000).toISOString(),
    arrival: new Date(Date.now() + 46000000).toISOString(),
    domestic: true,
    carrierCountry: 'IN',
    mode: 'SIMULATED',
  });
}
async function newCase() {
  const id = await newTrip();
  await ingest(db, admin, observation(id));
  while ((await runOneJob(db, admin)).processed) {}
  const c = (await snapshot(db, admin)).cases as Case[];
  return c.find((c) => c.trip_id === id)!;
}
beforeAll(async () => {
  db = await createLocalDatabase();
  await seed(db);
});
afterAll(async () => {
  await db?.close();
});
describe('database-backed event and approval guarantees', () => {
  it('rejects reuse of an event key for conflicting evidence', async () => {
    const id = await newTrip();
    const event = observation(id);
    await ingest(db, admin, event);
    await expect(ingest(db, admin, { ...event, status: 'SCHEDULED' })).rejects.toMatchObject({
      code: 'IDEMPOTENCY_CONFLICT',
    });
  });
  it('deduplicates identical concurrent deliveries and creates exactly one case', async () => {
    const id = await newTrip();
    const event = observation(id);
    const result = await Promise.all([ingest(db, admin, event), ingest(db, admin, event)]);
    expect(result.filter((x) => x.duplicate)).toHaveLength(1);
    expect((await snapshot(db, admin)).cases.filter((c: Case) => c.trip_id === id)).toHaveLength(1);
  });
  it('retains late observations without replacing the newer status', async () => {
    const id = await newTrip();
    const now = Date.now();
    await ingest(db, admin, observation(id, { observedAt: new Date(now - 1000).toISOString() }));
    await ingest(
      db,
      admin,
      observation(id, { status: 'SCHEDULED', observedAt: new Date(now - 60000).toISOString() }),
    );
    const trip = (await snapshot(db, admin)).trips.find((t) => t.id === id);
    expect(trip?.status).toBe('CANCELLED');
    const count = await db.as(admin, (tx) =>
      tx.query<{ count: number }>(
        'select count(*)::integer as count from observations where trip_id=$1',
        [id],
      ),
    );
    expect(count.rows[0].count).toBe(2);
  });
  it('rejects future evidence and source/mode mismatches', async () => {
    const id = await newTrip();
    await expect(
      ingest(
        db,
        admin,
        observation(id, { observedAt: new Date(Date.now() + 3600000).toISOString() }),
      ),
    ).rejects.toMatchObject({ code: 'FUTURE_OBSERVATION' });
    await expect(ingest(db, admin, observation(id, { mode: 'LIVE' }))).rejects.toMatchObject({
      code: 'SOURCE_MISMATCH',
    });
  });
  it('routes equal-time contradictory evidence for review and invalidates proposals', async () => {
    const c = await newCase();
    const p = await propose(db, admin, c.id, 'Please review this synthetic flight.');
    const t = (await snapshot(db, admin)).trips.find((t) => t.id === c.trip_id)!;
    await ingest(db, admin, observation(t.id, { status: 'SCHEDULED', observedAt: t.observed_at! }));
    expect(((await snapshot(db, admin)).cases as Case[]).find((x) => x.id === c.id)?.status).toBe(
      'UNDER_REVIEW',
    );
    await expect(
      decide(db, admin, { ...p, payloadHash: p.payloadHash, decision: 'APPROVED' }),
    ).rejects.toMatchObject({ code: 'STALE_PROPOSAL' });
  });
  it('evaluates missing facts without promising an entitlement', async () => {
    const c = await newCase();
    const result = await evaluate(db, admin, c.id);
    expect(result).toHaveProperty('assessment.decision', 'NEEDS_INFORMATION');
    expect(JSON.stringify(result)).not.toContain('guaranteed compensation');
  });
  it('binds an approval to its payload hash', async () => {
    const c = await newCase();
    const p = await propose(db, admin, c.id, 'Please confirm available recovery options.');
    await expect(
      decide(db, admin, { ...p, payloadHash: '0'.repeat(64), decision: 'APPROVED' }),
    ).rejects.toMatchObject({ code: 'STALE_PROPOSAL' });
  });
  it('invalidates an older draft when a replacement is created', async () => {
    const c = await newCase();
    const p = await propose(db, admin, c.id, 'The first synthetic request draft.');
    const replacement = await propose(db, admin, c.id, 'The revised synthetic request draft.');
    expect(replacement.version).toBe(p.version + 1);
    await expect(decide(db, admin, { ...p, decision: 'APPROVED' })).rejects.toMatchObject({
      code: 'STALE_PROPOSAL',
    });
  });
  it('accepts only one of two concurrent approval decisions', async () => {
    const c = await newCase();
    const p = await propose(db, admin, c.id, 'Please review this synthetic recovery request.');
    const results = await Promise.allSettled([
      decide(db, admin, { ...p, decision: 'APPROVED' }),
      decide(db, admin, { ...p, decision: 'REJECTED' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const count = await db.as(admin, (tx) =>
      tx.query<{ count: number }>(
        'select count(*)::integer as count from approvals where proposal_id=$1',
        [p.id],
      ),
    );
    expect(count.rows[0].count).toBe(1);
  });
  it('creates follow-up after approval without recording an external send', async () => {
    const c = await newCase();
    const p = await propose(db, admin, c.id, 'Please review synthetic recovery options.');
    await decide(db, admin, { ...p, decision: 'APPROVED' });
    const s = await snapshot(db, admin);
    expect(s.followups).toEqual(
      expect.arrayContaining([expect.objectContaining({ case_id: c.id, status: 'PENDING' })]),
    );
    expect(JSON.stringify(s.audit_logs)).toContain('NO_EXTERNAL_ACTION');
  });
  it('rejects viewers at application and database layers', async () => {
    const id = await newTrip();
    await expect(ingest(db, viewer, observation(id))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      db.as(viewer, (tx) =>
        tx.query(
          "insert into leads values(gen_random_uuid(),$1,'Forbidden',1,'test','TEST','test',now())",
          [DEMO_WORKSPACE],
        ),
      ),
    ).rejects.toBeDefined();
    const changed = await db.as(viewer, (tx) =>
      tx.query("update trips set label='forbidden' where id=$1 returning id", [id]),
    );
    expect(changed.rows).toHaveLength(0);
  });
  it('blocks reads and mutations across agencies', async () => {
    const id = await newTrip();
    const visible = await db.as(other, (tx) => tx.query('select * from trips where id=$1', [id]));
    expect(visible.rows).toHaveLength(0);
    await expect(ingest(db, other, observation(id))).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('does not trust a cached role after membership is revoked', async () => {
    const id = await newTrip();
    await db.owner((tx) =>
      tx.query('delete from workspace_members where user_id=$1', [DEMO_USERS.viewer]),
    );
    await expect(snapshot(db, viewer)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await db.owner((tx) =>
      tx.query("insert into workspace_members values($1,$2,'viewer')", [
        DEMO_WORKSPACE,
        DEMO_USERS.viewer,
      ]),
    );
    expect(id).toBeTruthy();
  });
  it('blocks a direct PostgREST-style session without server context', async () => {
    const count = await db.owner(async (tx) => {
      await tx.query('set local role authenticated');
      await tx.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: admin.id }),
      ]);
      return tx.query('select * from trips');
    });
    expect(count.rows).toHaveLength(0);
  });
  it('prevents app-role alteration of audit history', async () => {
    await expect(
      db.as(admin, (tx) => tx.query("update audit_logs set action='FORGED'")),
    ).rejects.toBeDefined();
    await expect(db.as(admin, (tx) => tx.query('delete from approvals'))).rejects.toBeDefined();
  });
  it('treats cancellation reversal as reconciliation, not resolution', async () => {
    const c = await newCase();
    await ingest(
      db,
      admin,
      observation(c.trip_id, {
        status: 'SCHEDULED',
        observedAt: new Date(Date.now() + 1000).toISOString(),
      }),
    );
    expect(((await snapshot(db, admin)).cases as Case[]).find((x) => x.id === c.id)?.status).toBe(
      'UNDER_REVIEW',
    );
    await expect(
      propose(db, admin, c.id, 'Draft for an inactive cancellation.'),
    ).rejects.toMatchObject({ code: 'STATUS_CHANGED' });
  });
  it('requires explicit reopening before editing a resolved case', async () => {
    const c = await newCase();
    await transition(db, admin, c.id, 'RESOLVE', 'Resolved after manual evidence review.');
    await expect(evaluate(db, admin, c.id)).rejects.toMatchObject({ code: 'RESOLVED' });
    await transition(db, admin, c.id, 'REOPEN', 'New evidence needs review.');
    expect(((await snapshot(db, admin)).cases as Case[]).find((x) => x.id === c.id)?.status).toBe(
      'UNDER_REVIEW',
    );
  });
  it('invalidates approvals when evidence facts change', async () => {
    const c = await newCase();
    const p = await propose(db, admin, c.id, 'Please investigate the cancellation cause.');
    await evaluate(db, admin, c.id, {
      noticeAt: null,
      cause: 'EXTRAORDINARY',
      bookingChannel: 'OTA',
    });
    await expect(decide(db, admin, { ...p, decision: 'APPROVED' })).rejects.toMatchObject({
      code: 'STALE_PROPOSAL',
    });
  });
  it('reclaims an abandoned worker lease', async () => {
    const id = await newTrip();
    await ingest(db, admin, observation(id));
    await db.owner((tx) =>
      tx.query(
        "update jobs set status='RUNNING',attempts=1,lease_until=now()-interval '1 minute',lease_token=gen_random_uuid() where trip_id=$1",
        [id],
      ),
    );
    while ((await runOneJob(db, admin)).processed) {}
    const j = await db.as(admin, (tx) =>
      tx.query<{ status: string; attempts: number }>(
        'select status,attempts from jobs where trip_id=$1',
        [id],
      ),
    );
    expect(j.rows[0]).toMatchObject({ status: 'DONE', attempts: 2 });
  });
  it('marks exhausted abandoned work failed without resolving the case', async () => {
    const id = await newTrip();
    await ingest(db, admin, observation(id));
    await db.owner((tx) =>
      tx.query(
        "update jobs set status='RUNNING',attempts=3,lease_until=now()-interval '1 minute' where trip_id=$1",
        [id],
      ),
    );
    await runOneJob(db, admin);
    const j = await db.as(admin, (tx) =>
      tx.query<{ status: string }>('select status from jobs where trip_id=$1', [id]),
    );
    expect(j.rows[0].status).toBe('FAILED');
    expect(
      ((await snapshot(db, admin)).cases as Case[]).find((c) => c.trip_id === id)?.status,
    ).not.toBe('RESOLVED');
  });
  it('enforces a shared quota even under concurrent reservations', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 7 }, () => reserve(db, 'test-provider', 3, 'test')),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  });
  it('enforces a database-backed rate limit', async () => {
    await rateLimit(db, 'test-rate', 1);
    await expect(rateLimit(db, 'test-rate', 1)).rejects.toMatchObject({ code: 'RATE_LIMIT' });
  });
});
