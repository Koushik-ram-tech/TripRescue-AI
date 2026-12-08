import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createLocalDatabase } from '../src/server/db';
import { ingestRecoveryCorpus, retrieveRecoveryEvidence } from '../src/server/recovery-rag';
const db = await createLocalDatabase();
try {
  await ingestRecoveryCorpus(db);
  const scenarios = JSON.parse(await readFile('evaluation/recovery-scenarios.json', 'utf8')) as {
    id: string;
    query: string;
  }[];
  const results = [];
  for (const s of scenarios) {
    const evidence = await retrieveRecoveryEvidence(db, s.query);
    results.push({
      id: s.id,
      retrieved: evidence.length,
      citationIds: evidence.map((e) => e.id),
      pageProvenanceValid: evidence.every((e) => e.page_number > 0 && e.sha256.length === 64),
    });
  }
  let inference: {
    investigation?: {
      analysis?: {
        llmInference: boolean;
        selection?: { applicableClauseIds: string[]; exceptionClauseIds: string[] };
        evidence: { id: string }[];
      };
    };
  } | null = null;
  try {
    inference = JSON.parse(await readFile('artifacts/stage4/real-inference.json', 'utf8'));
  } catch {}
  const a = inference?.investigation?.analysis;
  const selected = a?.selection
    ? [...a.selection.applicableClauseIds, ...a.selection.exceptionClauseIds]
    : [];
  const valid = selected.filter((id) => a?.evidence.some((e) => e.id === id)).length;
  const report = {
    at: new Date().toISOString(),
    scenarios: scenarios.length,
    retrievalScenariosEvaluated: results.length,
    retrievalNonempty: results.filter((r) => r.retrieved > 0).length,
    actualModelScenariosEvaluated: a?.llmInference ? 1 : 0,
    actualModelSelectedCitations: selected.length,
    actualModelValidCitations: valid,
    citationValidity: selected.length ? valid / selected.length : null,
    humanReviewedAnswers: 0,
    groundedFactualAccuracy: null,
    refusalAbstentionQuality: null,
    faculty90PercentThreshold: 'NOT_ESTABLISHED',
    note: 'Retrieval availability and identifier validity are mechanical checks, not legal correctness or grounded applicability. Reference answers await independent human review.',
    results,
  };
  await mkdir('artifacts/stage4', { recursive: true });
  await writeFile('artifacts/stage4/evaluation.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, results: undefined }));
} finally {
  await db.close();
}
