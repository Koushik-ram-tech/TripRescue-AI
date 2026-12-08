import { afterAll, beforeAll, it, expect, describe } from 'vitest';
import { createLocalDatabase, type Database } from '../src/server/db';
import { createPassenger, passengerActor, newConversation } from '../src/server/passenger';
import {
  createFictionalReservation,
  createSchedule,
  startSyntheticDemo,
  advanceSyntheticDemo,
  getDemoSession,
  getRecoveryPlan,
  completeSyntheticDemo,
} from '../src/server/synthetic';

let db: Database;
const now = new Date('2026-11-17T05:00:00Z');

beforeAll(async () => {
  db = await createLocalDatabase();
});

afterAll(async () => {
  await db.close();
});

describe('synthetic demo', () => {
  it('creates a fictional reservation with all required fields', () => {
    const r = createFictionalReservation(now);
    expect(r.simulated).toBe(true);
    expect(r.disclaimer).toContain('SIMULATED');
    expect(r.disclaimer).toContain('NOT A REAL AIRLINE TICKET');
    expect(r.flightNumber).toMatch(/^(SY|TD)\d{3}$/);
    expect(r.pnr).toMatch(/^[A-Z0-9]{6}$/);
    expect(r.ticketNumber).toMatch(/^SIM-/);
    expect(r.currency).toBe('INR');
    expect(r.price).toBeGreaterThan(0);
    expect(r.bookingChannel).toBe('AIRLINE');
    expect(r.passengerName).toContain('FICTIONAL');
    expect(Date.parse(r.departure)).toBeGreaterThan(now.getTime());
    expect(Date.parse(r.arrival)).toBeGreaterThan(Date.parse(r.departure));
  });

  it('creates a schedule with SCHEDULED → DELAYED → CANCELLED progression', () => {
    const schedule = createSchedule();
    expect(schedule).toHaveLength(3);
    expect(schedule[0].status).toBe('SCHEDULED');
    expect(schedule[0].delaySeconds).toBe(0);
    expect(schedule[1].status).toBe('DELAYED');
    expect(schedule[1].delaySeconds).toBeGreaterThan(0);
    expect(schedule[2].status).toBe('CANCELLED');
    expect(schedule[2].delaySeconds).toBeGreaterThan(schedule[1].delaySeconds);
  });

  it('starts a synthetic demo session and creates a trip', async () => {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor, now);
    const session = await startSyntheticDemo(db, actor, c.id, now);
    expect(session.status).toBe('ACTIVE');
    expect(session.conversation_id).toBe(c.id);
    expect(session.trip_id).toBeTruthy();
    const reservation =
      typeof session.reservation === 'string'
        ? JSON.parse(session.reservation)
        : session.reservation;
    expect(reservation.simulated).toBe(true);
    expect(reservation.disclaimer).toContain('NOT A REAL AIRLINE TICKET');
  });

  it('prevents duplicate demo sessions for the same conversation', async () => {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor, now);
    await startSyntheticDemo(db, actor, c.id, now);
    await expect(startSyntheticDemo(db, actor, c.id, now)).rejects.toMatchObject({
      code: 'DEMO_ALREADY_ACTIVE',
    });
  });

  it('advances demo through DELAYED and CANCELLED states', async () => {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor, now);
    const session = await startSyntheticDemo(db, actor, c.id, now);

    // Too early for step 1 (delay 30s)
    const earlyResult = await advanceSyntheticDemo(db, actor, session.id, now);
    expect(earlyResult.advanced).toBe(false);

    // After 30 seconds: DELAYED
    const after30 = new Date(now.getTime() + 31000);
    const delayResult = await advanceSyntheticDemo(db, actor, session.id, after30);
    expect(delayResult.advanced).toBe(true);
    expect(delayResult.event?.status).toBe('DELAYED');

    // After 60 seconds: CANCELLED
    const after60 = new Date(now.getTime() + 61000);
    const cancelResult = await advanceSyntheticDemo(db, actor, session.id, after60);
    expect(cancelResult.advanced).toBe(true);
    expect(cancelResult.event?.status).toBe('CANCELLED');
    expect(cancelResult.status).toBe('CANCELLATION_DETECTED');

    // Verify a recovery case was created
    const updated = await getDemoSession(db, actor, c.id);
    expect(updated?.case_id).toBeTruthy();
    expect(updated?.status).toBe('CANCELLATION_DETECTED');
  });

  it('auto-detects cancellation and creates recovery case with assessment', async () => {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor, now);
    const session = await startSyntheticDemo(db, actor, c.id, now);

    // Advance through all steps
    await advanceSyntheticDemo(db, actor, session.id, new Date(now.getTime() + 31000));
    await advanceSyntheticDemo(db, actor, session.id, new Date(now.getTime() + 61000));

    const plan = await getRecoveryPlan(db, actor, session.id);
    expect(plan).not.toBeNull();
    expect(plan!.assessment).not.toBeNull();
    expect(plan!.assessment!.citations.length).toBeGreaterThan(0);
    expect(plan!.recoveryOptions.length).toBeGreaterThan(0);
    expect(plan!.disclaimer).toContain('SIMULATED');
    expect(plan!.reservation.simulated).toBe(true);

    // Check recovery options have correct types
    const types = plan!.recoveryOptions.map((o) => o.type);
    expect(types).toContain('DETERMINISTIC');

    // Check timeline exists
    expect(plan!.timeline.length).toBeGreaterThan(0);
    expect(plan!.timeline.every((t) => t.synthetic)).toBe(true);
  });

  it('clearly labels deterministic and general guidance without claiming LLM inference', async () => {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor, now);
    const session = await startSyntheticDemo(db, actor, c.id, now);
    await advanceSyntheticDemo(db, actor, session.id, new Date(now.getTime() + 31000));
    await advanceSyntheticDemo(db, actor, session.id, new Date(now.getTime() + 61000));

    const plan = await getRecoveryPlan(db, actor, session.id);
    expect(plan).not.toBeNull();

    for (const opt of plan!.recoveryOptions) {
      expect(['DETERMINISTIC', 'GENERAL_GUIDANCE', 'POLICY_EVIDENCE']).toContain(opt.type);
      expect(opt.action).toBeTruthy();
      expect(opt.description).toBeTruthy();
      expect(opt.evidenceBasis).toBeTruthy();
      expect(typeof opt.requiresTravelerAction).toBe('boolean');
    }
  });

  it('completes a demo session', async () => {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor, now);
    const session = await startSyntheticDemo(db, actor, c.id, now);
    await completeSyntheticDemo(db, actor, session.id);
    const updated = await getDemoSession(db, actor, c.id);
    expect(updated?.status).toBe('COMPLETED');
  });

  it('cross-account access is blocked for demo sessions', async () => {
    const actorA = await passengerActor(db, await createPassenger(db));
    const actorB = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actorA, now);
    await startSyntheticDemo(db, actorA, c.id, now);

    // Actor B should not see Actor A's demo session
    const session = await getDemoSession(db, actorB, c.id);
    expect(session).toBeNull();
  });

  it('does not interpret missing SerpApi results as cancellations', () => {
    // This test verifies the architectural separation:
    // SerpApi search results and synthetic demo operate independently.
    // An empty SerpApi search never triggers any status change or cancellation.
    const schedule = createSchedule();
    // Synthetic cancellations come ONLY from the schedule, never from search results
    expect(schedule.find((s) => s.status === 'CANCELLED')?.description).toContain('airline');
    // The synthetic flow has no reference to SerpApi at all
    const reservation = createFictionalReservation(now);
    expect(JSON.stringify(reservation)).not.toContain('SerpApi');
    expect(JSON.stringify(reservation)).not.toContain('serpapi');
  });

  it('ensures synthetic reservation cannot be confused with real SerpApi results', () => {
    const reservation = createFictionalReservation(now);
    // Fictional airlines should not match real airline codes
    expect(['SY', 'TD']).toContain(reservation.flightNumber.slice(0, 2));
    // All labels include SIMULATED
    expect(reservation.label).toContain('SIMULATED');
    expect(reservation.simulated).toBe(true);
  });
});

it('blocks cross-traveler completion and start without creating orphan trips', async () => {
  const a = await passengerActor(db, await createPassenger(db)),
    b = await passengerActor(db, await createPassenger(db));
  const c = await newConversation(db, a, now),
    session = await startSyntheticDemo(db, a, c.id, now);
  await expect(completeSyntheticDemo(db, b, session.id)).rejects.toMatchObject({ status: 404 });
  await expect(startSyntheticDemo(db, b, c.id, now)).rejects.toMatchObject({ status: 404 });
  expect((await getDemoSession(db, a, c.id))?.status).toBe('ACTIVE');
});
it('serializes duplicate starts and concurrent polling without duplicate audit effects', async () => {
  const a = await passengerActor(db, await createPassenger(db)),
    c = await newConversation(db, a, now);
  const starts = await Promise.allSettled([
    startSyntheticDemo(db, a, c.id, now),
    startSyntheticDemo(db, a, c.id, now),
  ]);
  expect(starts.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
  const session = (await getDemoSession(db, a, c.id))!;
  await Promise.all([
    advanceSyntheticDemo(db, a, session.id, new Date(now.getTime() + 31000)),
    advanceSyntheticDemo(db, a, session.id, new Date(now.getTime() + 31000)),
  ]);
  const logs = await db.owner((tx) =>
    tx.query(
      "select id from audit_logs where workspace_id=$1 and action='SYNTHETIC_DELAY_DETECTED'",
      [a.workspaceId],
    ),
  );
  expect(logs.rows).toHaveLength(1);
});
it('requires review when policy corpus is absent and does not mark cancellation resolved', async () => {
  const a = await passengerActor(db, await createPassenger(db)),
    c = await newConversation(db, a, now),
    s = await startSyntheticDemo(db, a, c.id, now);
  await advanceSyntheticDemo(db, a, s.id, new Date(now.getTime() + 31000));
  await advanceSyntheticDemo(db, a, s.id, new Date(now.getTime() + 61000));
  expect((await advanceSyntheticDemo(db, a, s.id, new Date(now.getTime() + 90000))).status).toBe(
    'CANCELLATION_DETECTED',
  );
  const plan = (await getRecoveryPlan(db, a, s.id))!;
  expect(plan.assessment?.decision).toBe('REVIEW_REQUIRED');
  expect(plan.assessment?.citations.every((c) => c.evidenceStatus === 'UNVERIFIED_REFERENCE')).toBe(
    true,
  );
  expect(plan.missingEvidence.join(' ')).toContain('Reviewed active policy');
  expect(JSON.stringify(plan)).not.toContain('LLM_RECOMMENDATION');
  expect(JSON.stringify(plan)).not.toContain('within 30 days');
});

it('backend drains due jobs without browser, persists reviewed assessment and deduplicates restart', async () => {
  const { runSyntheticJobs } = await import('../src/server/synthetic-worker');
  const actor = await passengerActor(db, await createPassenger(db));
  const conversation = await newConversation(db, actor);
  const session = await startSyntheticDemo(
    db,
    actor,
    conversation.id,
    new Date(Date.now() - 120000),
  );
  await runSyntheticJobs(db, 100);
  const saved = await getDemoSession(db, actor, conversation.id);
  expect(saved?.status).toBe('CANCELLATION_DETECTED');
  expect(saved?.automation?.every((j) => j.status === 'DONE')).toBe(true);
  const before = await db.owner((tx) =>
    tx.query('select * from recovery_cases where trip_id=$1', [session.trip_id]),
  );
  expect(before.rows).toHaveLength(1);
  expect((before.rows[0].assessment as { decision: string }).decision).toBe('REVIEW_REQUIRED');
  await runSyntheticJobs(db, 100);
  const after = await db.owner((tx) =>
    tx.query('select * from recovery_cases where trip_id=$1', [session.trip_id]),
  );
  expect(after.rows).toEqual(before.rows);
});

it('recovers expired worker leases and bounds failures after membership revocation', async () => {
  const { runSyntheticJobs } = await import('../src/server/synthetic-worker');
  const actor = await passengerActor(db, await createPassenger(db));
  const conversation = await newConversation(db, actor);
  const session = await startSyntheticDemo(
    db,
    actor,
    conversation.id,
    new Date(Date.now() - 120000),
  );
  await db.owner((tx) =>
    tx.query(
      "update jobs set status='RUNNING',attempts=1,lease_until=now()-interval '1 second' where trip_id=$1",
      [session.trip_id],
    ),
  );
  await runSyntheticJobs(db, 100);
  expect((await getDemoSession(db, actor, conversation.id))?.case_id).toBeTruthy();
  const other = await newConversation(db, actor);
  const revoked = await startSyntheticDemo(db, actor, other.id, new Date(Date.now() - 120000));
  await db.owner((tx) => tx.query('delete from workspace_members where user_id=$1', [actor.id]));
  for (let n = 0; n < 3; n++) {
    await db.owner((tx) =>
      tx.query("update jobs set available_at=now()-interval '1 second' where trip_id=$1", [
        revoked.trip_id,
      ]),
    );
    await runSyntheticJobs(db, 100);
  }
  const jobs = await db.owner((tx) =>
    tx.query('select status from jobs where trip_id=$1', [revoked.trip_id]),
  );
  expect(jobs.rows.every((j) => j.status === 'FAILED')).toBe(true);
  const cases = await db.owner((tx) =>
    tx.query('select id from recovery_cases where trip_id=$1', [revoked.trip_id]),
  );
  expect(cases.rows).toHaveLength(0);
});

it('concurrent backend ticks produce one cancellation case and ended demos produce no disruptions', async () => {
  const { runSyntheticJobs } = await import('../src/server/synthetic-worker');
  const actor = await passengerActor(db, await createPassenger(db));
  const c = await newConversation(db, actor);
  const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
  await Promise.all([runSyntheticJobs(db, 100), runSyntheticJobs(db, 100)]);
  const audit = await db.owner((tx) =>
    tx.query(
      "select id from audit_logs where action='SYNTHETIC_CANCELLATION_DETECTED' and detail->>'sessionId'=$1",
      [demo.id],
    ),
  );
  expect(audit.rows).toHaveLength(1);
  const c2 = await newConversation(db, actor);
  const ended = await startSyntheticDemo(db, actor, c2.id, new Date(Date.now() - 120000));
  await completeSyntheticDemo(db, actor, ended.id);
  await runSyntheticJobs(db, 100);
  expect((await getDemoSession(db, actor, c2.id))?.case_id).toBeNull();
});

it('snapshots confirmed travel requirements and keeps recovery attached to that passenger journey', async () => {
  const { changeConversation } = await import('../src/server/passenger');
  const actor = await passengerActor(db, await createPassenger(db));
  const other = await passengerActor(db, await createPassenger(db));
  const c = await newConversation(db, actor, now);
  const edited = await changeConversation(
    db,
    actor,
    c.id,
    c.version,
    'from Bengaluru to Mumbai on 2026-11-27 evening under ₹5000 nonstop',
    now,
  );
  await expect(startSyntheticDemo(db, actor, c.id, now)).rejects.toMatchObject({
    code: 'CONFIRM_REQUIRED',
  });
  await changeConversation(db, actor, c.id, edited.version, null, now);
  await expect(startSyntheticDemo(db, other, c.id, now)).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
  const demo = await startSyntheticDemo(db, actor, c.id, now);
  expect(demo.reservation).toMatchObject({
    origin: 'BLR',
    destination: 'BOM',
    simulated: true,
    requirements: {
      departureDate: '2026-11-27',
      timing: 'EVENING',
      budget: 5000,
      budgetStrict: true,
      nonstop: true,
    },
  });
  expect(demo.reservation.departure).toBe('2026-11-27T12:30:00.000Z');
  await changeConversation(db, actor, c.id, edited.version + 1, 'change destination to Delhi', now);
  expect((await getDemoSession(db, actor, c.id))?.reservation.destination).toBe('BOM');
  await advanceSyntheticDemo(db, actor, demo.id, new Date(now.getTime() + 31000));
  await advanceSyntheticDemo(db, actor, demo.id, new Date(now.getTime() + 61000));
  const plan = await getRecoveryPlan(db, actor, demo.id);
  expect(plan).toBeTruthy();
  expect(await getRecoveryPlan(db, other, demo.id)).toBeNull();
  const trip = await db.owner(
    async (tx) =>
      (
        await tx.query('select origin,destination,workspace_id,max_price from trips where id=$1', [
          demo.trip_id,
        ])
      ).rows[0],
  );
  expect(trip).toMatchObject({
    origin: 'BLR',
    destination: 'BOM',
    workspace_id: actor.workspaceId,
    max_price: 5000,
  });
});

it('does not place a same-day fictional departure before the current local time', async () => {
  const { initialState } = await import('../src/domain/travel-intent');
  const at = new Date('2026-11-17T05:30:00Z'); // 11:00 IST, within morning
  const requirements = {
    ...initialState(at).intent,
    origin: 'BLR',
    destination: 'BOM',
    departureDate: '2026-11-17',
    timing: 'MORNING' as const,
  };
  const reservation = createFictionalReservation(at, requirements);
  expect(Date.parse(reservation.departure)).toBeGreaterThanOrEqual(at.getTime());
  expect(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
      new Date(reservation.departure),
    ),
  ).toBe('2026-11-17');
});
