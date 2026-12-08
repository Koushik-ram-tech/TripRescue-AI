import './env';
import { setTimeout as sleep } from 'node:timers/promises';
const origin = process.env.APP_ORIGIN ?? 'http://127.0.0.1:3000';
if (!process.env.WORKER_SECRET || process.env.WORKER_SECRET.length < 32)
  throw new Error('Set a random WORKER_SECRET with at least 32 characters.');
let stopping = false;
process.on('SIGINT', () => {
  stopping = true;
});
process.on('SIGTERM', () => {
  stopping = true;
});
const once = process.argv.includes('--once');
do {
  try {
    const response = await fetch(`${origin}/api/v1/worker/run`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.WORKER_SECRET}`,
        'x-triprescue-worker': 'cli',
      },
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) throw new Error(`Worker HTTP ${response.status}. No success was assumed.`);
    console.log(JSON.stringify({ at: new Date().toISOString(), ...(await response.json()) }));
  } catch (e) {
    console.error(
      e instanceof Error ? e.message : 'Worker request failed; pending jobs remain saved.',
    );
    if (once) process.exitCode = 1;
  }
  if (!once && !stopping) await sleep(5000);
} while (!once && !stopping);
