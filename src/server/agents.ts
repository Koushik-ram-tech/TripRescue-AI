import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import type { AIMessage } from '@langchain/core/messages';
import { Pinecone } from '@pinecone-database/pinecone';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { citations } from '../domain/policy';
import { AppError, type Actor, type Citation } from '../lib/types';
import { providerEnabled } from '../lib/config';
import { reserve } from './budgets';
import type { Database } from './db';
import { fetchJson } from './providers';
import { audit, membership, writeAccess } from './engine';
import { reciprocalRankFusion, validateCitationSelection } from '../domain/retrieval';
import {
  POLICY_SELECTOR_PROMPT,
  POLICY_SELECTOR_VERSION,
  SALES_SELECTOR_PROMPT,
} from '../agents/prompts';
export async function policySearch(db: Database, a: Actor, question: string) {
  await db.as(a, (tx) => membership(tx, a));
  const started = Date.now();
  if (/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\+?\d[\d -]{8,}\d\b/.test(question))
    throw new AppError(
      'PERSONAL_DATA',
      'Remove email addresses and phone numbers. Use only synthetic policy questions.',
    );
  // Only activated, reviewed policy sections can enter external retrieval.
  type Clause = {
    id: string;
    body: string;
    clause: string;
    title: string;
    url: string;
    revision: string;
    effective_date: string | Date;
  };
  const select =
    'select s.id,s.body,s.clause,v.title,v.url,v.revision,v.effective_date from policy_sections s join policy_versions v on v.id=s.version_id';
  const lexical = await db.as(a, (tx) =>
    tx.query<Clause>(
      `${select} where s.search_vector@@plainto_tsquery('english',$1) order by ts_rank(s.search_vector,plainto_tsquery('english',$1)) desc limit 6`,
      [question],
    ),
  );
  let records = lexical.rows;
  let ids = records.map((x) => x.id);
  let mode = 'KEYWORD_REFERENCES';
  let tokens: number | null = 0;
  const hasCorpus = await db.as(a, (tx) => tx.query('select id from policy_versions limit 1'));
  if (
    providerEnabled('GEMINI_API_KEY') &&
    providerEnabled('PINECONE_API_KEY') &&
    process.env.PINECONE_INDEX &&
    hasCorpus.rows.length
  ) {
    await reserve(db, 'Gemini', 100, new Date().toISOString().slice(0, 10));
    const embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
      maxRetries: 0,
    });
    const vector = await embeddings.embedQuery(question);
    await reserve(db, 'Pinecone-query', 100, new Date().toISOString().slice(0, 10));
    const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });
    const results = await pc
      .index(process.env.PINECONE_INDEX)
      .namespace(`workspace-${a.workspaceId}`)
      .query({ vector, topK: 6, includeMetadata: true });
    const vectorIds = results.matches.map((x) => x.id);
    const vectorRecords = vectorIds.length
      ? await db.as(a, (tx) =>
          tx.query<Clause>(`${select} where s.id=any($1::text[])`, [vectorIds]),
        )
      : { rows: [] };
    records = [...new Map([...records, ...vectorRecords.rows].map((x) => [x.id, x])).values()];
    const known = new Set(records.map((x) => x.id));
    ids = reciprocalRankFusion([ids, vectorIds.filter((id) => known.has(id))]);
    // The model selects identifiers, never invents policy prose, entitlements or tools.
    const model = new ChatGoogleGenerativeAI({
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
      maxOutputTokens: 256,
      maxRetries: 0,
    });
    const selection = z.object({ citationIds: z.array(z.string()).max(6) });
    await reserve(db, 'Gemini', 100, new Date().toISOString().slice(0, 10));
    const reply = await model.withStructuredOutput(selection, { includeRaw: true }).invoke(
      [
        { role: 'system', content: POLICY_SELECTOR_PROMPT },
        {
          role: 'user',
          content: JSON.stringify({
            question,
            records: ids.map((id) => records.find((x) => x.id === id)),
          }),
        },
      ],
      { timeout: 10000 },
    );
    try {
      ids = validateCitationSelection(reply.parsed.citationIds, known);
    } catch {
      throw new AppError(
        'UNSUPPORTED_CITATION',
        'The agent returned an unknown citation and its output was rejected.',
        502,
      );
    }
    mode = 'HYBRID_AGENT';
    tokens = (reply.raw as AIMessage).usage_metadata?.total_tokens ?? null;
  }
  const references: Citation[] = ids.flatMap((id) => {
    const c = records.find((c) => c.id === id);
    return c
      ? [
          {
            id: c.id,
            title: c.title,
            url: c.url,
            revision: c.revision,
            clause: c.clause,
            effectiveDate:
              c.effective_date instanceof Date
                ? c.effective_date.toISOString().slice(0, 10)
                : String(c.effective_date),
            summary: c.body,
          },
        ]
      : [];
  });
  const fallback = !references.length;
  const result = {
    mode: fallback ? 'REFERENCE_LOOKUP' : mode,
    promptVersion: POLICY_SELECTOR_VERSION,
    answer: fallback
      ? 'No activated, reviewed corpus matched this question. These starter references are provided for operator review; no generated policy answer or entitlement is asserted.'
      : 'Relevant reviewed references were selected. Read the source clauses and evaluate the case facts before relying on them.',
    citations: fallback ? citations : references,
  };
  await db.owner((tx) =>
    tx.query(
      "insert into agent_runs(id,workspace_id,kind,status,latency_ms,tokens,model,estimated_cost) values($1,$2,'POLICY_SEARCH','SUCCESS',$3,$4,$5,null)",
      [
        randomUUID(),
        a.workspaceId,
        Date.now() - started,
        tokens,
        mode === 'HYBRID_AGENT' ? process.env.GEMINI_MODEL : null,
      ],
    ),
  );
  return result;
}
export async function qualifyLead(
  db: Database,
  actor: Actor,
  input: { company: string; volume: number; pain: string },
) {
  await db.as(actor, async (tx) => writeAccess(await membership(tx, actor)));
  let nextStep = 'DISCOVERY_CALL';
  if (providerEnabled('GEMINI_API_KEY')) {
    if (/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\+?\d[\d -]{8,}\d\b/.test(JSON.stringify(input)))
      throw new AppError(
        'PERSONAL_DATA',
        'Use synthetic agency details without emails or phone numbers.',
      );
    await reserve(db, 'Gemini', 100, new Date().toISOString().slice(0, 10));
    const model = new ChatGoogleGenerativeAI({
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
      maxOutputTokens: 128,
      maxRetries: 0,
    });
    const selection = await model
      .withStructuredOutput(
        z.object({ nextStep: z.enum(['DISCOVERY_CALL', 'WORKFLOW_REVIEW', 'PILOT_WALKTHROUGH']) }),
      )
      .invoke(
        [
          { role: 'system', content: SALES_SELECTOR_PROMPT },
          { role: 'user', content: JSON.stringify(input) },
        ],
        { timeout: 10000 },
      );
    nextStep = selection.nextStep;
  }
  return db.as(actor, async (tx) => {
    const a = await membership(tx, actor);
    writeAccess(a);
    const qualification = input.volume >= 20 ? 'PILOT_CANDIDATE' : 'DISCOVERY';
    const draft = `Hello ${input.company},\n\nThank you for your interest in TripRescue AI. We would like to understand your disruption-handling workflow and invite you to evaluate our educational prototype using synthetic passenger cases.\n\nSuggested next step: ${nextStep.toLowerCase().replaceAll('_', ' ')} in a supervised session. No live booking or refund action is offered.`;
    const id = randomUUID();
    await tx.query(
      'insert into leads(id,workspace_id,company,volume,pain,qualification,draft) values($1,$2,$3,$4,$5,$6,$7)',
      [id, a.workspaceId, input.company, input.volume, input.pain, qualification, draft],
    );
    await audit(tx, a, 'LEAD_QUALIFIED', null, {
      leadId: id,
      qualification,
      execution: 'DRAFT_ONLY',
    });
    return { id, qualification, draft };
  });
}
export async function transcribe(db: Database, a: Actor, audio: File) {
  if (!providerEnabled('GROQ_API_KEY'))
    throw new AppError(
      'NOT_CONFIGURED',
      'Groq transcription is not enabled on a confirmed free account.',
      503,
    );
  if (
    audio.size > 5 * 1024 * 1024 ||
    !['audio/webm', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/mpeg'].includes(
      audio.type.split(';')[0],
    )
  )
    throw new AppError('INVALID_AUDIO', 'Use an audio file under 5 MB.');
  await reserve(db, 'Groq-STT', 20, new Date().toISOString().slice(0, 10));
  const started = Date.now();
  const form = new FormData();
  form.set('file', audio);
  form.set('model', 'whisper-large-v3-turbo');
  form.set('response_format', 'json');
  const result = z.object({ text: z.string().max(10000) }).parse(
    await fetchJson('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
    }),
  );
  await db.owner((tx) =>
    tx.query(
      "insert into agent_runs(id,workspace_id,kind,status,latency_ms,model) values($1,$2,'VOICE_INTAKE','SUCCESS',$3,'whisper-large-v3-turbo')",
      [randomUUID(), a.workspaceId, Date.now() - started],
    ),
  );
  return { text: result.text, latencyMs: Date.now() - started, retained: false };
}
