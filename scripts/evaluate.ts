import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { assess } from '../src/domain/policy';
import type { Trip, Facts } from '../src/lib/types';
const dataset = z
  .object({
    version: z.string(),
    humanReviewStatus: z.string(),
    kind: z.string(),
    now: z.string(),
    cases: z
      .array(
        z.object({
          id: z.string(),
          question: z.string(),
          trip: z.record(z.string(), z.unknown()),
          facts: z.record(z.string(), z.unknown()),
          expected: z.string(),
        }),
      )
      .min(50),
  })
  .parse(JSON.parse(await readFile('evaluation/cases.json', 'utf8')));
const base: Trip = {
  id: '30000000-0000-4000-8000-000000000001',
  workspace_id: '10000000-0000-4000-8000-000000000001',
  label: 'Synthetic evaluation',
  flightNumber: 'TR101',
  origin: 'BLR',
  destination: 'DEL',
  departure: '2026-11-15T16:00:00Z',
  arrival: '2026-11-15T18:45:00Z',
  domestic: true,
  carrierCountry: 'IN',
  codeshare: false,
  connection: false,
  mode: 'SIMULATED',
  status: 'CANCELLED',
  observed_at: dataset.now,
  created_at: dataset.now,
  maxPrice: null,
  latestArrival: null,
};
const facts: Facts = {
  noticeAt: '2026-11-15T05:00:00Z',
  cause: 'AIRLINE',
  bookingChannel: 'AIRLINE',
};
const results = dataset.cases.map((c) => {
  const result = assess(
    { ...base, ...c.trip } as Trip,
    { ...facts, ...c.facts } as Facts,
    new Date(dataset.now),
  );
  return {
    id: c.id,
    pass: result.decision === c.expected,
    actual: result.decision,
    expected: c.expected,
    citationIds: result.citations.map((r) => r.id),
  };
});
const passed = results.filter((r) => r.pass).length;
const report = {
  kind: dataset.kind,
  generatedAt: new Date().toISOString(),
  humanReviewStatus: dataset.humanReviewStatus,
  total: results.length,
  passed,
  conditionAccuracy: passed / results.length,
  groundedRagAccuracy: null,
  releaseGroundingGateMet: false,
  disclosure:
    'Offline deterministic condition regression only. Does not measure model grounding, retrieval recall, source applicability review, or human validation.',
  results,
};
await mkdir('artifacts', { recursive: true });
await writeFile('artifacts/evaluation-report.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, results: undefined }, null, 2));
if (passed !== results.length) process.exitCode = 1;
