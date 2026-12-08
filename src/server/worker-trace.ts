import { randomUUID } from 'node:crypto';
import type { Connection } from './db';
export type WorkerRun = { runId: string; caller: 'CLI' | 'UNSPECIFIED'; serverPid: number };
export const workerRun = (caller: WorkerRun['caller'] = 'UNSPECIFIED'): WorkerRun => ({
  runId: randomUUID(),
  caller,
  serverPid: process.pid,
});
export async function recordClaim(
  tx: Connection,
  run: WorkerRun,
  job: {
    id: string;
    workspace_id: string;
    created_by: string;
    attempts: number;
    lease_until: unknown;
  },
) {
  await tx.query(
    `insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,'WORKER_JOB_CLAIMED',$4)`,
    [
      randomUUID(),
      job.workspace_id,
      job.created_by,
      JSON.stringify({ ...run, jobId: job.id, attempt: job.attempts, leaseUntil: job.lease_until }),
    ],
  );
}
