import { createHash, randomUUID } from 'node:crypto';
import {
  AppError,
  observationInput,
  tripInput,
  factsInput,
  type Actor,
  type Trip,
  type Case,
  type Facts,
  type Observation,
  type Option,
} from '../lib/types';
import { assess, rankOptions, syntheticOptions } from '../domain/policy';
import type { Connection, Database, Row } from './db';
export const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value));
export function mapTrip(r: Row): Trip {
  return {
    id: String(r.id),
    workspace_id: String(r.workspace_id),
    label: String(r.label),
    flightNumber: String(r.flight_number),
    origin: String(r.origin),
    destination: String(r.destination),
    departure: iso(r.departure),
    arrival: iso(r.arrival),
    domestic: Boolean(r.domestic),
    carrierCountry: String(r.carrier_country),
    codeshare: Boolean(r.codeshare),
    connection: Boolean(r.connection),
    mode: r.mode as Trip['mode'],
    maxPrice: r.max_price as number | null,
    latestArrival: r.latest_arrival ? iso(r.latest_arrival) : null,
    status: r.status as Trip['status'],
    observed_at: r.observed_at ? iso(r.observed_at) : null,
    created_at: iso(r.created_at),
  };
}
export function writeAccess(a: Actor) {
  if (a.role === 'viewer')
    throw new AppError('FORBIDDEN', 'This account has read-only access.', 403);
}
export async function audit(
  tx: Connection,
  a: Actor,
  action: string,
  caseId: string | null = null,
  detail: unknown = {},
) {
  await tx.query(
    'insert into audit_logs(id,workspace_id,case_id,actor_id,action,detail) values($1,$2,$3,$4,$5,$6)',
    [randomUUID(), a.workspaceId, caseId, a.id, action, JSON.stringify(detail)],
  );
}
export async function getTrip(tx: Connection, id: string) {
  const r = await tx.query('select * from trips where id=$1 for update', [id]);
  if (!r.rows[0]) throw new AppError('NOT_FOUND', 'Trip not found.', 404);
  return mapTrip(r.rows[0]);
}
// Every case mutation locks trip -> case -> proposal. A consistent order avoids
// deadlocks between ingestion, fact updates, and concurrent approval decisions.
async function lockCase(tx: Connection, id: string) {
  const found = (
    await tx.query<{ trip_id: string }>('select trip_id from recovery_cases where id=$1', [id])
  ).rows[0];
  if (!found) throw new AppError('NOT_FOUND', 'Case not found.', 404);
  const trip = await getTrip(tx, found.trip_id);
  const c = (await tx.query<Case>('select * from recovery_cases where id=$1 for update', [id]))
    .rows[0];
  if (!c) throw new AppError('NOT_FOUND', 'Case not found.', 404);
  return { c, trip };
}
export async function membership(tx: Connection, a: Actor) {
  const r = await tx.query<{ role: Actor['role'] }>(
    'select role from workspace_members where workspace_id=$1 and user_id=$2',
    [a.workspaceId, a.id],
  );
  if (!r.rows[0]) throw new AppError('FORBIDDEN', 'Workspace access has been revoked.', 403);
  return { ...a, role: r.rows[0].role };
}
export async function createTrip(db: Database, actor: Actor, input: unknown) {
  const v = tripInput.parse(input);
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const id = randomUUID();
    await tx.query(
      'insert into trips(id,workspace_id,label,flight_number,origin,destination,departure,arrival,domestic,carrier_country,codeshare,connection,mode,max_price,latest_arrival) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
      [
        id,
        a.workspaceId,
        v.label,
        v.flightNumber,
        v.origin,
        v.destination,
        v.departure,
        v.arrival,
        v.domestic,
        v.carrierCountry,
        v.codeshare,
        v.connection,
        v.mode,
        v.maxPrice,
        v.latestArrival,
      ],
    );
    await audit(tx, a, 'TRIP_CREATED', null, { tripId: id, mode: v.mode });
    return id;
  });
}
export async function ingest(db: Database, actor: Actor, raw: Observation) {
  const v = observationInput.parse(raw);
  if (Date.parse(v.observedAt) > Date.now() + 60000)
    throw new AppError('FUTURE_OBSERVATION', 'Observation timestamp is in the future.');
  if (
    (v.source === 'MockFlightProvider' && v.mode !== 'SIMULATED') ||
    (v.source === 'Aviationstack' && v.mode !== 'LIVE') ||
    (v.source === 'SyntheticScheduler' && v.mode !== 'SIMULATED')
  )
    throw new AppError('SOURCE_MISMATCH', 'Invalid source environment.');
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const trip = await getTrip(tx, v.tripId);
    if (trip.mode !== v.mode)
      throw new AppError(
        'MODE_MISMATCH',
        'A trip cannot silently switch between simulated and provider data.',
      );
    const inserted = await tx.query(
      'insert into observations(id,workspace_id,trip_id,external_id,status,observed_at,source,mode,evidence) values($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict(workspace_id,source,external_id) do nothing returning id',
      [
        randomUUID(),
        a.workspaceId,
        trip.id,
        v.externalId,
        v.status,
        v.observedAt,
        v.source,
        v.mode,
        JSON.stringify(v),
      ],
    );
    if (!inserted.rows.length) {
      const original = (
        await tx.query<{ trip_id: string; status: string; mode: string }>(
          'select trip_id,status,mode from observations where workspace_id=$1 and source=$2 and external_id=$3',
          [a.workspaceId, v.source, v.externalId],
        )
      ).rows[0];
      if (
        !original ||
        original.trip_id !== trip.id ||
        original.status !== v.status ||
        original.mode !== v.mode
      )
        throw new AppError(
          'IDEMPOTENCY_CONFLICT',
          'This event identifier was already used for different evidence.',
          409,
        );
      return { duplicate: true, queued: false };
    }
    if (trip.observed_at && Date.parse(v.observedAt) <= Date.parse(trip.observed_at)) {
      const conflict =
        Date.parse(v.observedAt) === Date.parse(trip.observed_at) && v.status !== trip.status;
      if (conflict) {
        await tx.query(
          "update recovery_cases set status='UNDER_REVIEW',assessment=null,version=version+1,updated_at=now() where trip_id=$1",
          [trip.id],
        );
        await tx.query(
          "update proposals set status='SUPERSEDED' where case_id in(select id from recovery_cases where trip_id=$1) and status in ('PENDING','APPROVED')",
          [trip.id],
        );
      }
      await audit(tx, a, conflict ? 'CONFLICTING_OBSERVATION' : 'LATE_OBSERVATION', null, {
        tripId: trip.id,
      });
      return { duplicate: false, queued: false, conflict };
    }
    await tx.query('update trips set status=$1,observed_at=$2,observation_source=$3 where id=$4', [
      v.status,
      v.observedAt,
      v.source,
      trip.id,
    ]);
    const disruptive = ['CANCELLED', 'DELAYED'].includes(v.status);
    const existing = await tx.query<{ id: string }>(
      'select id from recovery_cases where trip_id=$1',
      [trip.id],
    );
    if (!disruptive && existing.rows[0]) {
      await tx.query(
        "update recovery_cases set status='UNDER_REVIEW',assessment=null,version=version+1,updated_at=now() where trip_id=$1",
        [trip.id],
      );
      await tx.query(
        "update proposals set status='SUPERSEDED' where case_id=$1 and status in ('PENDING','APPROVED')",
        [existing.rows[0].id],
      );
      await audit(tx, a, 'STATUS_RECONCILIATION_REQUIRED', existing.rows[0].id, {
        status: v.status,
      });
    }
    if (!disruptive) return { duplicate: false, queued: false };
    await tx.query(
      'insert into recovery_cases(id,workspace_id,trip_id) values($1,$2,$3) on conflict(trip_id) do nothing',
      [randomUUID(), a.workspaceId, trip.id],
    );
    if (existing.rows[0]) {
      await tx.query(
        "update recovery_cases set status='UNDER_REVIEW',assessment=null,version=version+1,updated_at=now() where id=$1",
        [existing.rows[0].id],
      );
      await tx.query(
        "update proposals set status='SUPERSEDED' where case_id=$1 and status in ('PENDING','APPROVED')",
        [existing.rows[0].id],
      );
    }
    await tx.query(
      "insert into jobs(id,workspace_id,trip_id,created_by,kind,dedupe_key) values($1,$2,$3,$4,'EVALUATE',$5) on conflict(dedupe_key) do nothing",
      [randomUUID(), a.workspaceId, trip.id, a.id, `${a.workspaceId}:${v.source}:${v.externalId}`],
    );
    await audit(
      tx,
      a,
      'DISRUPTION_OBSERVED',
      existing.rows[0]?.id ??
        (
          await tx.query<{ id: string }>('select id from recovery_cases where trip_id=$1', [
            trip.id,
          ])
        ).rows[0].id,
      { tripId: trip.id, status: v.status, source: v.source, mode: v.mode },
    );
    return { duplicate: false, queued: true };
  });
}
async function evaluateTx(tx: Connection, a: Actor, tripId: string) {
  const started = Date.now();
  const trip = await getTrip(tx, tripId);
  const r = await tx.query<Case>('select * from recovery_cases where trip_id=$1 for update', [
    tripId,
  ]);
  const c = r.rows[0];
  if (!c) throw new AppError('NOT_FOUND', 'Case not found.', 404);
  if (c.status === 'RESOLVED') return { skipped: true };
  const assessment = assess(trip, c.facts);
  const options = rankOptions(trip, syntheticOptions(trip));
  for (const option of options)
    await tx.query(
      'insert into recovery_options(case_id,workspace_id,offer_id,option_data,expires_at) values($1,$2,$3,$4,$5) on conflict(case_id,offer_id) do update set option_data=excluded.option_data,expires_at=excluded.expires_at,fetched_at=now()',
      [c.id, a.workspaceId, option.id, JSON.stringify(option), option.expiresAt],
    );
  await tx.query(
    'update recovery_cases set assessment=$1,status=$2,updated_at=now(),version=version+1 where id=$3',
    [
      JSON.stringify(assessment),
      assessment.decision === 'NEEDS_INFORMATION' ? 'NEEDS_INFORMATION' : 'UNDER_REVIEW',
      c.id,
    ],
  );
  await audit(tx, a, 'CASE_EVALUATED', c.id, {
    decision: assessment.decision,
    policyIds: assessment.citations.map((x) => x.id),
  });
  await tx.query(
    "insert into agent_runs(id,workspace_id,case_id,kind,status,latency_ms,estimated_cost) values($1,$2,$3,'POLICY_RULES','SUCCESS',$4,0)",
    [randomUUID(), a.workspaceId, c.id, Date.now() - started],
  );
  return { assessment };
}
export async function evaluate(db: Database, actor: Actor, caseId: string, facts?: Facts) {
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const { c } = await lockCase(tx, caseId);
    if (c.status === 'RESOLVED')
      throw new AppError('RESOLVED', 'Reopen this case before changing it.', 409);
    if (facts) {
      const f = factsInput.parse(facts);
      await tx.query('update recovery_cases set facts=$1 where id=$2', [JSON.stringify(f), caseId]);
    }
    await tx.query(
      "update proposals set status='SUPERSEDED' where case_id=$1 and status in ('PENDING','APPROVED')",
      [caseId],
    );
    return evaluateTx(tx, a, c.trip_id);
  });
}
export async function runOneJob(db: Database, actor: Actor) {
  const claim = await db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    await tx.query(
      "update jobs set status='FAILED',error_code='LEASE_EXHAUSTED' where workspace_id=$1 and status='RUNNING' and lease_until<now() and attempts>=max_attempts",
      [a.workspaceId],
    );
    const lease = randomUUID();
    const r = await tx.query<{ id: string; trip_id: string; lease_token: string }>(
      "update jobs set status='RUNNING',attempts=attempts+1,lease_until=now()+interval '60 seconds',lease_token=$2 where id=(select id from jobs where workspace_id=$1 and kind='EVALUATE' and attempts<max_attempts and ((status='PENDING' and available_at<=now()) or (status='RUNNING' and lease_until<now())) order by available_at for update skip locked limit 1) returning id,trip_id,lease_token",
      [a.workspaceId, lease],
    );
    return r.rows[0];
  });
  if (!claim) return { processed: false };
  try {
    return await db.as(actor, async (tx) => {
      const a = await membership(tx, actor);
      writeAccess(a);
      const job = (
        await tx.query(
          "select id from jobs where id=$1 and lease_token=$2 and status='RUNNING' and lease_until>now() for update",
          [claim.id, claim.lease_token],
        )
      ).rows[0];
      if (!job) throw new AppError('LEASE_LOST', 'Job lease expired.', 409);
      await evaluateTx(tx, a, claim.trip_id);
      await tx.query(
        "update jobs set status='DONE',lease_until=null,lease_token=null,error_code=null where id=$1",
        [claim.id],
      );
      return { processed: true };
    });
  } catch (e) {
    await db.as(actor, (tx) =>
      tx.query(
        "update jobs set status=case when attempts>=max_attempts then 'FAILED' else 'PENDING' end,available_at=now()+make_interval(secs=>power(2,attempts)::integer),lease_until=null,lease_token=null,error_code=$3 where id=$1 and lease_token=$2",
        [claim.id, claim.lease_token, e instanceof AppError ? e.code : 'INTERNAL_ERROR'],
      ),
    );
    throw e;
  }
}
export async function propose(db: Database, actor: Actor, caseId: string, message: string) {
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const { c, trip } = await lockCase(tx, caseId);
    if (c.status === 'RESOLVED') throw new AppError('RESOLVED', 'Reopen the case first.', 409);
    if (!['CANCELLED', 'DELAYED'].includes(trip.status))
      throw new AppError(
        'STATUS_CHANGED',
        'Reconcile the flight status before creating a proposal.',
        409,
      );
    await tx.query(
      "update proposals set status='SUPERSEDED' where case_id=$1 and status in ('PENDING','APPROVED')",
      [caseId],
    );
    const version = Number(
      (
        await tx.query<{ v: number }>(
          'select coalesce(max(version),0)+1 as v from proposals where case_id=$1',
          [caseId],
        )
      ).rows[0].v,
    );
    const payload = {
      message,
      recipient: 'Airline support · manual destination verification required',
      execution: 'SIMULATED',
      tripId: trip.id,
    };
    const id = randomUUID();
    await tx.query(
      'insert into proposals(id,workspace_id,case_id,version,payload,payload_hash) values($1,$2,$3,$4,$5,$6)',
      [id, a.workspaceId, caseId, version, JSON.stringify(payload), hash(payload)],
    );
    await tx.query(
      "update recovery_cases set status='AWAITING_APPROVAL',version=version+1,updated_at=now() where id=$1",
      [caseId],
    );
    await audit(tx, a, 'PROPOSAL_CREATED', caseId, { proposalId: id, version });
    return { id, version, payloadHash: hash(payload) };
  });
}
export async function decide(
  db: Database,
  actor: Actor,
  input: { id: string; version: number; payloadHash: string; decision: 'APPROVED' | 'REJECTED' },
) {
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const reference = (
      await tx.query<{ case_id: string }>('select case_id from proposals where id=$1', [input.id])
    ).rows[0];
    if (!reference) throw new AppError('NOT_FOUND', 'Proposal not found.', 404);
    await lockCase(tx, reference.case_id);
    const p = (
      await tx.query<{
        id: string;
        case_id: string;
        version: number;
        payload_hash: string;
        status: string;
      }>('select * from proposals where id=$1 for update', [input.id])
    ).rows[0];
    if (!p) throw new AppError('NOT_FOUND', 'Proposal not found.', 404);
    if (
      p.status !== 'PENDING' ||
      p.version !== input.version ||
      p.payload_hash !== input.payloadHash
    )
      throw new AppError(
        'STALE_PROPOSAL',
        'This proposal changed or was already decided. Refresh before approving.',
        409,
      );
    await tx.query('update proposals set status=$1,decided_by=$2,decided_at=now() where id=$3', [
      input.decision,
      a.id,
      p.id,
    ]);
    await tx.query(
      'insert into approvals(id,workspace_id,proposal_id,proposal_version,payload_hash,decision,actor_id) values($1,$2,$3,$4,$5,$6,$7)',
      [randomUUID(), a.workspaceId, p.id, p.version, p.payload_hash, input.decision, a.id],
    );
    await tx.query(
      'update recovery_cases set status=$1,version=version+1,updated_at=now() where id=$2',
      [input.decision === 'APPROVED' ? 'FOLLOW_UP' : 'UNDER_REVIEW', p.case_id],
    );
    if (input.decision === 'APPROVED')
      await tx.query(
        "insert into followups(id,workspace_id,case_id,reason,due_at) values($1,$2,$3,'Review simulated airline response',now()+interval '24 hours') on conflict(case_id,reason) do update set status='PENDING',due_at=excluded.due_at",
        [randomUUID(), a.workspaceId, p.case_id],
      );
    await audit(tx, a, `PROPOSAL_${input.decision}`, p.case_id, {
      proposalId: p.id,
      version: p.version,
      payloadHash: p.payload_hash,
      execution: 'NO_EXTERNAL_ACTION',
    });
    return { decision: input.decision };
  });
}
export async function transition(
  db: Database,
  actor: Actor,
  id: string,
  action: 'RESOLVE' | 'REOPEN' | 'SIMULATE_RESPONSE',
  reason: string,
) {
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const { c, trip } = await lockCase(tx, id);
    if (action === 'REOPEN' && c.status !== 'RESOLVED')
      throw new AppError('INVALID_STATE', 'Only resolved cases can be reopened.', 409);
    if (action === 'RESOLVE' && c.status === 'RESOLVED')
      throw new AppError('INVALID_STATE', 'This case is already resolved.', 409);
    if (action === 'SIMULATE_RESPONSE') {
      if (trip.mode !== 'SIMULATED' || c.status !== 'FOLLOW_UP')
        throw new AppError(
          'INVALID_STATE',
          'A simulated response requires an approved synthetic case.',
          409,
        );
      const changed = await tx.query(
        "update followups set status='DONE' where case_id=$1 and status in ('PENDING','OVERDUE') returning id",
        [id],
      );
      if (!changed.rows.length)
        throw new AppError('INVALID_STATE', 'This simulated response was already recorded.', 409);
      await audit(tx, a, 'SIMULATED_AIRLINE_RESPONSE', id, { reason, mode: 'SIMULATED' });
      return { status: c.status };
    }
    if (action === 'RESOLVE') {
      await tx.query(
        "update proposals set status='SUPERSEDED' where case_id=$1 and status='PENDING'",
        [id],
      );
      await tx.query("update followups set status='DONE' where case_id=$1", [id]);
    }
    const status = action === 'RESOLVE' ? 'RESOLVED' : 'UNDER_REVIEW';
    await tx.query(
      'update recovery_cases set status=$1,version=version+1,updated_at=now() where id=$2',
      [status, id],
    );
    await audit(tx, a, action, id, { reason });
    return { status };
  });
}
export async function snapshot(db: Database, actor: Actor) {
  const availableWorkspaces = (
    await db.owner((tx) =>
      tx.query<{ id: string; name: string }>(
        'select w.id,w.name from workspaces w join workspace_members m on m.workspace_id=w.id where m.user_id=$1 order by w.name',
        [actor.id],
      ),
    )
  ).rows;
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    const trips = (
      await tx.query('select * from trips where workspace_id=$1 order by departure', [
        a.workspaceId,
      ])
    ).rows.map(mapTrip);
    const cases = (
      await tx.query<Case>(
        'select * from recovery_cases where workspace_id=$1 order by created_at desc',
        [a.workspaceId],
      )
    ).rows;
    const storedOptions = (
      await tx.query<{ case_id: string; option_data: Option }>(
        'select case_id,option_data from recovery_options where workspace_id=$1',
        [a.workspaceId],
      )
    ).rows;
    const result: Record<string, unknown> & { trips: Trip[]; cases: Case[] } = {
      actor: a,
      workspaces: availableWorkspaces,
      workspaceName:
        availableWorkspaces.find((w) => w.id === a.workspaceId)?.name ?? 'Agency workspace',
      trips,
      cases,
      options: Object.fromEntries(
        cases.map((c) => {
          const t = trips.find((t) => t.id === c.trip_id);
          return [
            c.id,
            t
              ? rankOptions(
                  t,
                  storedOptions.filter((o) => o.case_id === c.id).map((o) => o.option_data),
                )
              : [],
          ];
        }),
      ),
    };
    for (const t of [
      'proposals',
      'approvals',
      'followups',
      'jobs',
      'audit_logs',
      'agent_runs',
      'leads',
    ])
      result[t] = (
        await tx.query(
          `select * from ${t} where workspace_id=$1 order by created_at desc limit 200`,
          [a.workspaceId],
        )
      ).rows;
    return result;
  });
}
