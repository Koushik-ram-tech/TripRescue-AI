import { RecoveryFailure } from './recovery-failure';
import { workerRun, recordClaim, type WorkerRun } from './worker-trace';
import { randomUUID } from 'node:crypto';
import { AppError, factsInput } from '../lib/types';
import type { Database } from './db';
import { investigateRecovery } from './recovery-rag';

export async function runRecoveryInvestigation(
  db: Database,
  fetcher: typeof fetch = fetch,
  run: WorkerRun = workerRun(),
) {
  const lease = randomUUID();
  const job = await db.owner(async (tx) => {
    await tx.query(
      `update jobs set status='FAILED',error_code='LEASE_EXHAUSTED' where kind='RECOVERY_RAG' and status='RUNNING' and lease_until<now() and attempts>=max_attempts`,
    );
    const claimed = (
      await tx.query<{
        id: string;
        workspace_id: string;
        created_by: string;
        trip_id: string;
        attempts: number;
        lease_until: unknown;
      }>(
        `update jobs set status='RUNNING',attempts=attempts+1,lease_token=$1,lease_until=now()+interval '90 seconds'
      where id=(select id from jobs where kind='RECOVERY_RAG' and attempts<max_attempts
      and ((status='PENDING' and available_at<=now()) or (status='RUNNING' and lease_until<now()))
      order by available_at for update skip locked limit 1) returning *`,
        [lease],
      )
    ).rows[0];
    if (claimed) await recordClaim(tx, run, claimed);
    return claimed;
  });
  if (!job) return { processed: false };
  try {
    const session = await db.owner(
      async (tx) =>
        (
          await tx.query<{
            id: string;
            case_id: string;
            facts: Record<string, unknown>;
            status: string;
            domestic: boolean;
            carrier_country: string;
            departure: string;
          }>(
            `select s.id,s.case_id,c.facts,t.status,t.domestic,t.carrier_country,t.departure from synthetic_demo_sessions s
      join recovery_cases c on c.id=s.case_id and c.workspace_id=s.workspace_id
      join trips t on t.id=s.trip_id and t.workspace_id=s.workspace_id
      where s.trip_id=$1 and s.workspace_id=$2 and s.user_id=$3 and t.mode='SIMULATED'
      and exists(select 1 from workspace_members where workspace_id=$2 and user_id=$3)`,
            [job.trip_id, job.workspace_id, job.created_by],
          )
        ).rows[0],
    );
    if (!session) throw new Error('OWNERSHIP_REVOKED');
    // Deliberately omit reservation/name/PNR/conversation and any real research data.
    const outcome = await investigateRecovery(
      db,
      {
        simulated: true,
        status: session.status,
        domestic: session.domestic,
        carrierCountry: session.carrier_country,
        departure: session.departure,
        ...factsInput.parse(session.facts),
      },
      fetcher,
    );
    await db.owner(async (tx) => {
      const valid = await tx.query(
        `select id from jobs where id=$1 and lease_token=$2 and status='RUNNING' and lease_until>now()
        and exists(select 1 from workspace_members where workspace_id=$3 and user_id=$4) for update`,
        [job.id, lease, job.workspace_id, job.created_by],
      );
      if (!valid.rows.length) throw new Error('LEASE_OR_MEMBERSHIP_LOST');
      await tx.query(
        `insert into recovery_investigations(id,workspace_id,user_id,session_id,case_id,job_id,status,analysis)
        values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(job_id) do nothing`,
        [
          randomUUID(),
          job.workspace_id,
          job.created_by,
          session.id,
          session.case_id,
          job.id,
          outcome.status,
          JSON.stringify(outcome.analysis),
        ],
      );
      await tx.query(
        `insert into audit_logs(id,workspace_id,actor_id,case_id,action,detail) values($1,$2,$3,$4,'RECOVERY_RAG_COMPLETED',$5)`,
        [
          randomUUID(),
          job.workspace_id,
          job.created_by,
          session.case_id,
          JSON.stringify({
            ...run,
            jobId: job.id,
            sessionId: session.id,
            status: outcome.status,
            llmInference: outcome.analysis.llmInference,
            reviewStatus: 'REVIEW_REQUIRED',
          }),
        ],
      );
      await tx.query(
        `update jobs set status='DONE',lease_token=null,lease_until=null,error_code=null where id=$1`,
        [job.id],
      );
    });
    return {
      processed: true,
      jobId: job.id,
      caseId: session.case_id,
      status: outcome.status,
      llmInference: outcome.analysis.llmInference,
    };
  } catch (error) {
    const known = [
      'FREE_MODEL_REQUIRED',
      'MODEL_CATALOG_UNAVAILABLE',
      'MODEL_NOT_ELIGIBLE',
      'OPENROUTER_UNAVAILABLE',
      'UNSUPPORTED_CITATION',
      'OWNERSHIP_REVOKED',
      'LEASE_OR_MEMBERSHIP_LOST',
    ];
    const errorCode =
      error instanceof RecoveryFailure || error instanceof AppError
        ? error.code
        : error instanceof Error && known.includes(error.message)
          ? error.message
          : 'RAG_UNAVAILABLE_OR_INVALID';
    const retryableCodes = [
      'OPENROUTER_RATE_LIMITED',
      'OPENROUTER_UNAVAILABLE',
      'OPENROUTER_TIMEOUT',
      'OPENROUTER_TRANSPORT_ERROR',
      'MODEL_CATALOG_UNAVAILABLE',
    ];
    const diagnostic = {
      code: errorCode,
      retryable: retryableCodes.includes(errorCode),
      stage: error instanceof RecoveryFailure ? error.stage : 'INVESTIGATION',
      httpStatus: error instanceof RecoveryFailure ? error.httpStatus : null,
      retryAfterSeconds: error instanceof RecoveryFailure ? error.retryAfterSeconds : null,
      responseShape: error instanceof RecoveryFailure ? error.responseShape : null,
      citationCheck: error instanceof RecoveryFailure ? error.citationCheck : null,
    };
    // Quota exhaustion requires the next UTC daily allowance, not repeated calls.
    const quotaDelay =
      errorCode === 'QUOTA_EXHAUSTED'
        ? Math.ceil(
            (Date.parse(new Date(Date.now() + 86400000).toISOString().slice(0, 10)) - Date.now()) /
              1000,
          )
        : 0;
    const saved = await db.owner(async (tx) => {
      const updated = await tx.query<{ status: string; available_at: string }>(
        `update jobs set status=case when not $5::boolean or attempts>=max_attempts then 'FAILED' else 'PENDING' end,
        available_at=now()+make_interval(secs=>case when $5::boolean then greatest(power(2,attempts),$4::double precision)*(1+random()*0.25) else $4::double precision end),error_code=$3,lease_token=null,lease_until=null
        where id=$1 and lease_token=$2 returning status,available_at`,
        [
          job.id,
          lease,
          errorCode,
          Math.max(diagnostic.retryAfterSeconds ?? 0, quotaDelay),
          diagnostic.retryable,
        ],
      );
      if (updated.rows.length)
        await tx.query(
          `insert into audit_logs(id,workspace_id,actor_id,action,detail)
        values($1,$2,$3,'RECOVERY_RAG_ATTEMPT_FAILED',$4)`,
          [
            randomUUID(),
            job.workspace_id,
            job.created_by,
            JSON.stringify({
              ...run,
              jobId: job.id,
              attempt: job.attempts,
              ...diagnostic,
              ...updated.rows[0],
              validatedInference: false,
            }),
          ],
        );
      return updated.rows[0];
    });
    return {
      processed: false,
      jobId: job.id,
      error: errorCode,
      diagnostic,
      jobStatus: saved?.status ?? 'LEASE_LOST',
      nextAttemptAt: saved?.status === 'PENDING' ? saved.available_at : null,
      validatedInference: false,
    };
  }
}

// Explicit passenger request only: reuses the same job/case and retains prior failure audits.
export async function retryRecoveryInvestigation(
  db: Database,
  actor: import('../lib/types').Actor,
  input: { sessionId: string; jobId: string; availableAt: string },
) {
  const { AppError } = await import('../lib/types');
  return db.owner(async (tx) => {
    const owned = await tx.query<{ id: string; attempts: number }>(
      `select j.id,j.attempts from jobs j join synthetic_demo_sessions s on s.trip_id=j.trip_id and s.workspace_id=j.workspace_id
       where s.id=$1 and s.user_id=$2 and s.workspace_id=$3 and j.id=$4 and j.created_by=$2
       and j.kind='RECOVERY_RAG' and j.status='FAILED' and j.available_at=$5::timestamptz
       and j.available_at<=now()
       and s.case_id is not null
       and exists(select 1 from workspace_members where user_id=$2 and workspace_id=$3)
       and not exists(select 1 from recovery_investigations where job_id=j.id)
       for update of j`,
      [input.sessionId, actor.id, actor.workspaceId, input.jobId, input.availableAt],
    );
    if (!owned.rows.length)
      throw new AppError(
        'RETRY_NOT_AVAILABLE',
        'This investigation is unavailable, still in its provider cooldown, or already reprocessed. Reload its status and respect the retry time.',
        409,
      );
    await tx.query(
      "update jobs set status='PENDING',attempts=0,error_code=null,lease_token=null,lease_until=null,available_at=now() where id=$1",
      [input.jobId],
    );
    await tx.query(
      "insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,'RECOVERY_RAG_RETRY_REQUESTED',$4)",
      [
        randomUUID(),
        actor.workspaceId,
        actor.id,
        JSON.stringify({
          jobId: input.jobId,
          sessionId: input.sessionId,
          previousAttempts: owned.rows[0].attempts,
          reason: 'PASSENGER_EXPLICIT_RETRY',
        }),
      ],
    );
    return { queued: true };
  });
}
