// Explicit one-shot live smoke; a new temporary database, fictional facts, no automatic retries.
import './env';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalDatabase } from '../src/server/db';
import { initialState, updateIntent } from '../src/domain/travel-intent';
import { interpret, routerEnabled } from '../src/server/openrouter';
import { searchGoogleFlights } from '../src/server/providers/serpapi';
import { serpApiEnabled } from '../src/lib/config';
import { createPassenger, passengerActor, newConversation } from '../src/server/passenger';
import { startSyntheticDemo, getRecoveryPlan } from '../src/server/synthetic';
import { runSyntheticJobs } from '../src/server/synthetic-worker';
import { runRecoveryInvestigation } from '../src/server/recovery-rag-worker';
if (process.env.RUN_LIVE_PROTOTYPE !== '1')
  throw new Error(
    'Explicit RUN_LIVE_PROTOTYPE=1 is required. Uses up to one search and two free-model completions.',
  );
const directory = await mkdtemp(join(tmpdir(), 'triprescue-live-smoke-'));
const db = await createLocalDatabase(join(directory, 'db'));
const now = new Date();
const departure = new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10);
const text = `From Bengaluru to Mumbai on ${departure}, one adult, economy, any time.`;
const report: Record<string, unknown> = {
  at: now.toISOString(),
  isolatedDatabase: directory,
  syntheticFacts: true,
  automaticRetries: false,
  noExistingRecordsModified: true,
};
try {
  if (routerEnabled()) {
    const state = await interpret(db, initialState(now), text, now);
    report.intake = {
      mode: state.mode,
      inference: state.inference,
      routeValid: state.intent.origin === 'BLR' && state.intent.destination === 'BOM',
      dateValid: state.intent.departureDate === departure,
    };
  } else report.intake = { status: 'NOT_CONFIGURED' };
  if (serpApiEnabled()) {
    try {
      const result = await searchGoogleFlights(
        db,
        updateIntent(initialState(now), text, now).intent,
      );
      report.research = {
        status: 'SUCCESS',
        resultCount: result.resultCount,
        cached: result.cached,
        route: 'BLR-BOM',
        departure,
        currency: 'INR',
        pricedResults: result.results.filter((r) => r.price !== null).length,
      };
    } catch (error) {
      report.research = {
        status: 'FAILED',
        code:
          error && typeof error === 'object' && 'code' in error
            ? String(error.code)
            : 'UNAVAILABLE',
      };
    }
  } else report.research = { status: 'NOT_CONFIGURED' };
  const actor = await passengerActor(db, await createPassenger(db));
  const conversation = await newConversation(db, actor);
  const demo = await startSyntheticDemo(
    db,
    actor,
    conversation.id,
    new Date(now.getTime() - 120000),
  );
  await runSyntheticJobs(db);
  const result = await runRecoveryInvestigation(db);
  const plan = await getRecoveryPlan(db, actor, demo.id);
  report.recovery = {
    result,
    status: plan?.investigation?.status,
    error: plan?.investigation?.error_code,
    provenance: plan?.investigation?.analysis?.provenance,
    llmInference: plan?.investigation?.analysis?.llmInference,
    evidenceCount: plan?.investigation?.analysis?.evidence.length,
    reviewRequired: true,
  };
  report.usage = (
    await db.owner((tx) => tx.query('select provider,period,used from provider_usage'))
  ).rows;
  // Never serialize raw model responses, prompts, keys or passenger content.
  await mkdir('artifacts/final-prototype', { recursive: true });
  await writeFile('artifacts/final-prototype/live-smoke.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await db.close();
}
