import { workerRun, recordClaim, type WorkerRun } from './worker-trace';
import { randomUUID } from 'node:crypto';
import { AppError, type Actor } from '../lib/types';
import type { Database } from './db';
import { advanceSyntheticDemo, getRecoveryPlan } from './synthetic';

// Called only by the authenticated worker endpoint, never by a passenger request.
export async function runSyntheticJobs(db: Database, limit = 10, run: WorkerRun = workerRun()) {
  // Adopt pre-Stage-3 active schedules without modifying their reservation or history.
  await db.owner(async (tx) => {
    await tx.query(`insert into jobs(id,workspace_id,trip_id,created_by,kind,dedupe_key,available_at)
      select gen_random_uuid(),s.workspace_id,s.trip_id,s.user_id,'SYNTHETIC_MONITOR',
        'synthetic:'||s.id||':'||(e.value->>'step'),
        s.created_at+make_interval(secs=>(e.value->>'delaySeconds')::int)
      from synthetic_demo_sessions s cross join lateral jsonb_array_elements(s.schedule) e
      where s.status='ACTIVE' and (e.value->>'step')::int>=s.current_step
      on conflict(dedupe_key) do nothing`);
    await tx.query(`update jobs set status='FAILED',error_code='LEASE_EXHAUSTED'
      where kind='SYNTHETIC_MONITOR' and status='RUNNING' and lease_until<now() and attempts>=max_attempts`);
  });
  const results = [];
  for (let n = 0; n < limit; n++) {
    const lease = randomUUID();
    const job = await db.owner(async (tx) => {
      const claimed = (
        await tx.query<{
          attempts: number;
          lease_until: unknown;
          id: string;
          trip_id: string;
          workspace_id: string;
          created_by: string;
        }>(
          `update jobs set status='RUNNING',attempts=attempts+1,
       lease_token=$1,lease_until=now()+interval '60 seconds'
       where id=(select id from jobs where kind='SYNTHETIC_MONITOR' and attempts<max_attempts
       and ((status='PENDING' and available_at<=now()) or (status='RUNNING' and lease_until<now()))
       order by available_at,id for update skip locked limit 1) returning *`,
          [lease],
        )
      ).rows[0];
      if (claimed) await recordClaim(tx, run, claimed);
      return claimed;
    });
    if (!job) break;
    try {
      const result = await db.owner(async (tx) => {
        const valid = await tx.query(
          `select id from jobs where id=$1 and lease_token=$2
          and status='RUNNING' and lease_until>now() for update`,
          [job.id, lease],
        );
        if (!valid.rows.length) throw new AppError('LEASE_LOST', 'Worker lease expired.', 409);
        const session = (
          await tx.query<{ id: string }>(
            `select id from synthetic_demo_sessions
          where trip_id=$1 and workspace_id=$2 and user_id=$3 for update`,
            [job.trip_id, job.workspace_id, job.created_by],
          )
        ).rows[0];
        if (!session) throw new AppError('NOT_FOUND', 'Synthetic schedule unavailable.', 404);
        const scoped: Database = {
          owner: (fn) => fn(tx),
          as: (_a, fn) => fn(tx),
          close: async () => {},
        };
        const actor: Actor = {
          id: job.created_by,
          workspaceId: job.workspace_id,
          role: 'viewer',
          label: 'Synthetic backend worker',
        };
        const progression = await advanceSyntheticDemo(scoped, actor, session.id);
        const plan = await getRecoveryPlan(scoped, actor, session.id);
        if (plan) {
          await tx.query(
            `insert into jobs(id,workspace_id,trip_id,created_by,kind,dedupe_key)
            values($1,$2,$3,$4,'RECOVERY_RAG',$5) on conflict(dedupe_key) do nothing`,
            [randomUUID(), job.workspace_id, job.trip_id, job.created_by, `rag:${plan.caseId}:v1`],
          );
        }
        if (plan)
          await tx.query(
            `update recovery_cases set assessment=$1 where id=$2 and workspace_id=$3`,
            [JSON.stringify(plan.assessment), plan.caseId, job.workspace_id],
          );
        await tx.query(
          `update jobs set status='DONE',lease_token=null,lease_until=null,error_code=null where id=$1`,
          [job.id],
        );
        await tx.query(
          `insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,'SYNTHETIC_WORKER_COMPLETED',$4)`,
          [
            randomUUID(),
            job.workspace_id,
            job.created_by,
            JSON.stringify({
              ...run,
              jobId: job.id,
              sessionId: session.id,
              caseId: plan?.caseId ?? null,
              status: progression.status,
              mode: 'SIMULATED',
              processing: 'DETERMINISTIC',
            }),
          ],
        );
        return {
          jobId: job.id,
          sessionId: session.id,
          caseId: plan?.caseId ?? null,
          ...progression,
        };
      });
      results.push(result);
    } catch (e) {
      const code = e instanceof AppError ? e.code : 'INTERNAL_ERROR';
      await db.owner((tx) =>
        tx.query(
          `update jobs set status=case when attempts>=max_attempts then 'FAILED' else 'PENDING' end,
        available_at=now()+make_interval(secs=>power(2,attempts)::int+floor(random()*power(2,attempts)*0.25)::int),lease_token=null,lease_until=null,error_code=$3
        where id=$1 and lease_token=$2`,
          [job.id, lease, code],
        ),
      );
      results.push({ jobId: job.id, error: code });
    }
  }
  return results;
}
