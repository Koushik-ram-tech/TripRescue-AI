import './env';
import { mkdir, writeFile } from 'node:fs/promises';
import { createLocalDatabase } from '../src/server/db';
import { createPassenger, passengerActor, newConversation } from '../src/server/passenger';
import { startSyntheticDemo, getRecoveryPlan } from '../src/server/synthetic';
import { runSyntheticJobs } from '../src/server/synthetic-worker';
import { runRecoveryInvestigation } from '../src/server/recovery-rag-worker';
const db = await createLocalDatabase();
try {
  const actor = await passengerActor(db, await createPassenger(db));
  const c = await newConversation(db, actor);
  const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
  await runSyntheticJobs(db);
  const result = await runRecoveryInvestigation(db);
  const plan = await getRecoveryPlan(db, actor, demo.id);
  const audit = await db.owner((tx) =>
    tx.query(
      "select action,detail,created_at from audit_logs where action='RECOVERY_RAG_COMPLETED'",
    ),
  );
  const report = {
    at: new Date().toISOString(),
    isolatedDatabase: true,
    syntheticFacts: true,
    result,
    investigation: plan?.investigation,
    audit: audit.rows,
  };
  await mkdir('artifacts/stage4', { recursive: true });
  await writeFile('artifacts/stage4/real-inference.json', JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({
      result,
      provenance: plan?.investigation?.analysis?.provenance,
      evidenceCount: plan?.investigation?.analysis?.evidence.length,
    }),
  );
} finally {
  await db.close();
}
