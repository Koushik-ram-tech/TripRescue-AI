// Read-only setup checks. Does not start containers, import/publish workflows or stop workers.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const workflow = JSON.parse(readFileSync('automation/synthetic-monitoring.workflow.json', 'utf8'));
const request = workflow.nodes.find((node) => node.type === 'n8n-nodes-base.httpRequest');
if (workflow.active !== false || request?.parameters.authentication !== 'genericCredentialType' ||
    request?.parameters.genericAuthType !== 'httpHeaderAuth' ||
    request?.parameters.url !== 'http://127.0.0.1:3000/api/v1/worker/run') {
  throw new Error('Review workflow defaults: expected inactive schedule and authenticated loopback worker URL.');
}
const checks = [
  ['--version'],
  ['compose', 'version'],
  ['info', '--format', '{{.ServerVersion}}'],
  ['compose', '-f', 'automation/n8n/compose.yaml', 'config', '--quiet'],
];
for (const args of checks) {
  const result = spawnSync('docker', args, { encoding: 'utf8', timeout: 15000 });
  if (result.error?.code === 'ENOENT') {
    console.error('Docker CLI is not available in this terminal. Finish Docker Desktop setup, launch it, and open a new terminal. See automation/n8n/README.md.');
    process.exit(2);
  }
  if (result.error || result.status !== 0) {
    console.error(`Docker check failed: docker ${args.join(' ')}. Ensure Docker Desktop is running and the current Docker context is correct. No application settings were changed.`);
    process.exit(2);
  }
  console.log(`PASS: docker ${args.join(' ')}`);
}
console.log('Setup checks passed. Host networking, loopback connectivity, credential configuration and actual n8n execution still require verification. Do not run the CLI worker and n8n schedule together.');
