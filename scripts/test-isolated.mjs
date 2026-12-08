// Build and browser-test a source copy, never the user's persistent demo DB.
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, cpSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
const root = process.cwd();
const directory = mkdtempSync(join(tmpdir(), 'triprescue-stage1-'));
const files = [
  ...new Set(
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean),
  ),
];
for (const file of files) {
  if (file.startsWith('.env') && file !== '.env.example') continue;
  if (!existsSync(join(root, file))) continue;
  mkdirSync(dirname(join(directory, file)), { recursive: true });
  copyFileSync(join(root, file), join(directory, file));
}
symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'), 'dir');
const env = {
  ...process.env,
  LOCAL_DEMO: '1',
  WORKER_SECRET: randomBytes(32).toString('hex'),
  FREE_PROVIDERS_CONFIRMED: '0',
  PLAYWRIGHT_PRODUCTION: '1',
  E2E_PORT: process.env.E2E_PORT || '3109',
  NEXT_TELEMETRY_DISABLED: '1',
};
for (const key of Object.keys(env)) {
  if (
    /^(DATABASE_URL|VERCEL.*|SUPABASE.*|SARVAM.*|SERPAPI.*|OPENROUTER.*|GEMINI.*|PINECONE.*|GROQ.*|DUFFEL.*|AVIATIONSTACK.*|AMADEUS.*)$/.test(
      key,
    )
  )
    delete env[key];
}
env.APP_ORIGIN = `http://127.0.0.1:${env.E2E_PORT}`;
console.log(`Disposable test workspace: ${directory}`);
let code = 0;
for (const script of ['build', 'test:e2e']) {
  const result = spawnSync('npm', ['run', script], { cwd: directory, env, stdio: 'inherit' });
  if (result.status !== 0) {
    code = result.status ?? 1;
    break;
  }
}
for (const path of ['artifacts', 'test-results']) {
  if (existsSync(join(directory, path)))
    cpSync(join(directory, path), join(root, 'artifacts', 'stage1', path), { recursive: true });
}
console.log(
  `Test data remains isolated at ${directory}. Existing .triprescue data was not opened.`,
);
process.exitCode = code;
