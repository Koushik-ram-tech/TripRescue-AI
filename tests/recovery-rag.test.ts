import { afterEach, it, expect, vi } from 'vitest';
import { createLocalDatabase } from '../src/server/db';
import { createPassenger, passengerActor, newConversation } from '../src/server/passenger';
import { startSyntheticDemo, getRecoveryPlan } from '../src/server/synthetic';
import { runSyntheticJobs } from '../src/server/synthetic-worker';
import { runRecoveryInvestigation } from '../src/server/recovery-rag-worker';
import {
  ingestRecoveryCorpus,
  retrieveRecoveryEvidence,
  validateRecoverySelection,
} from '../src/server/recovery-rag';
import { _resetCatalogCache } from '../src/server/openrouter';
afterEach(() => {
  vi.unstubAllEnvs();
  _resetCatalogCache();
});
const selected = (id: string) => ({
  applicableClauseIds: [id],
  exceptionClauseIds: [],
  missingFacts: ['POLICY_REVIEW'],
  nextActions: ['HUMAN_REVIEW'],
  abstain: false,
});
const fixtureFetch = () =>
  vi.fn<typeof fetch>(async (url, init) => {
    if (String(url).endsWith('/models'))
      return Response.json({
        data: [
          {
            id: 'openrouter/free',
            pricing: { prompt: '0', completion: '0' },
            supported_parameters: ['tools', 'tool_choice', 'structured_outputs'],
          },
        ],
      });
    const body = JSON.parse(String(init?.body));
    expect(body.provider.max_price).toEqual({ prompt: 0, completion: 0, request: 0 });
    expect(body.messages[1].content).not.toMatch(/passengerName|ticketNumber|pnr/);
    const data = JSON.parse(body.messages[1].content);
    return Response.json({
      id: 'fixture-request',
      model: 'fixture-not-real-inference',
      usage: { total_tokens: 100 },
      choices: [
        {
          message: {
            tool_calls: [
              {
                type: 'function',
                function: {
                  name: 'prepare_grounded_recovery',
                  arguments: JSON.stringify(selected(data.evidence[0].id)),
                },
              },
            ],
          },
        },
      ],
    });
  });
it('ingests immutable source hashes and page/clause provenance without inventing human review', async () => {
  const db = await createLocalDatabase();
  try {
    const first = await ingestRecoveryCorpus(db);
    await ingestRecoveryCorpus(db);
    expect(first).toHaveLength(3);
    const versions = await db.owner((tx) => tx.query('select * from policy_versions'));
    expect(versions.rows).toHaveLength(3);
    expect(versions.rows.every((v) => v.status === 'DRAFT' && v.reviewed_by === null)).toBe(true);
    const rows = await retrieveRecoveryEvidence(db, 'refund');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((e) => e.page_number > 0 && e.clause && e.sha256.length === 64)).toBe(true);
    const m2 = versions.rows.find((v) => String(v.id).startsWith('m2-'))!;
    expect(String(m2.revision)).toContain('24 Feb 2026');
    await db.owner((tx) =>
      tx.query("update policy_versions set status='SUPERSEDED' where id=$1", [m2.id]),
    );
    expect(
      (await retrieveRecoveryEvidence(db, 'refund')).every((e) => e.version_id !== m2.id),
    ).toBe(true);
  } finally {
    await db.close();
  }
});
it('rejects fabricated citations, money guarantees, free prose and unauthorized tools', async () => {
  for (const bad of [
    selected('invented'),
    { ...selected('x'), guarantee: 'You will receive INR 10000' },
    { ...selected('x'), tool: 'book' },
  ]) {
    expect(() => validateRecoverySelection(bad, [])).toThrow();
  }
  expect(
    validateRecoverySelection({ ...selected('x'), applicableClauseIds: [], abstain: true }, [])
      .abstain,
  ).toBe(true);
});
it('runs the separate durable investigation, fences duplicates and enforces passenger isolation (model fixture)', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const other = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    expect((await getRecoveryPlan(db, actor, demo.id))?.investigation?.status).toBe('PENDING');
    await db.owner((tx) =>
      tx.query(
        'update recovery_cases set facts=facts || \'{"passengerName":"DO_NOT_SEND"}\'::jsonb where trip_id=$1',
        [demo.trip_id],
      ),
    );
    const fetcher = fixtureFetch();
    const result = await runRecoveryInvestigation(db, fetcher);
    expect(result.status).toBe('LLM_COMPLETED');
    await runRecoveryInvestigation(db, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const plan = await getRecoveryPlan(db, actor, demo.id);
    expect(plan?.investigation?.analysis?.reviewStatus).toBe('REVIEW_REQUIRED');
    expect(plan?.investigation?.analysis?.provenance?.model).toBe('fixture-not-real-inference');
    expect(await getRecoveryPlan(db, other, demo.id)).toBeNull();
    expect(
      (await db.as(other, (tx) => tx.query('select id from recovery_investigations'))).rows,
    ).toHaveLength(0);
    await expect(
      db.as(actor, (tx) => tx.query("update recovery_investigations set status='SKIPPED'")),
    ).rejects.toThrow();
  } finally {
    await db.close();
  }
});
it('records disabled inference as skipped while preserving deterministic recovery', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '0');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    const result = await runRecoveryInvestigation(db, fixtureFetch());
    expect(result.status).toBe('SKIPPED');
    const plan = await getRecoveryPlan(db, actor, demo.id);
    expect(plan?.assessment).toBeTruthy();
    expect(plan?.investigation?.analysis?.llmInference).toBe(false);
  } finally {
    await db.close();
  }
});
it('retries rejected inference with bounded attempts without marking a case resolved', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    for (let i = 0; i < 3; i++) {
      await db.owner((tx) =>
        tx.query(
          "update jobs set available_at=now()-interval '1 second' where kind='RECOVERY_RAG'",
        ),
      );
      await runRecoveryInvestigation(
        db,
        vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout')),
      );
    }
    const plan = await getRecoveryPlan(db, actor, demo.id);
    expect(plan?.investigation?.status).toBe('FAILED');
    expect(plan?.status).not.toBe('RESOLVED');
    expect(plan?.assessment).toBeTruthy();
  } finally {
    await db.close();
  }
});
it('restores investigation provenance and reclaims an expired RAG lease without duplicate outputs', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '0');
  const { exportBackup, restoreEmpty } = await import('../src/server/backup');
  const db = await createLocalDatabase(),
    restored = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    await db.owner((tx) =>
      tx.query(
        "update jobs set status='RUNNING',attempts=1,lease_until=now()-interval '1 second' where kind='RECOVERY_RAG'",
      ),
    );
    await runRecoveryInvestigation(db);
    await runRecoveryInvestigation(db);
    await restoreEmpty(restored, JSON.parse(JSON.stringify(await exportBackup(db))));
    const data = await exportBackup(restored);
    expect(data.tables.recovery_investigations).toHaveLength(1);
    expect((await getRecoveryPlan(restored, actor, demo.id))?.investigation?.status).toBe(
      'SKIPPED',
    );
  } finally {
    await db.close();
    await restored.close();
  }
});
it('revoked membership blocks automatic investigation and source transmission', async () => {
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    await db.owner((tx) => tx.query('delete from workspace_members where user_id=$1', [actor.id]));
    const fetcher = fixtureFetch();
    const outcome = await runRecoveryInvestigation(db, fetcher);
    expect(outcome.error).toBe('OWNERSHIP_REVOKED');
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    await db.close();
  }
});

it('records HTTP 429 with run attribution and delays retry without leaking response secrets', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    const fetcher = fixtureFetch();
    fetcher.mockImplementation(async (url) =>
      String(url).endsWith('/models')
        ? Response.json({
            data: [
              {
                id: 'openrouter/free',
                pricing: { prompt: '0', completion: '0' },
                supported_parameters: ['tools', 'tool_choice', 'structured_outputs'],
              },
            ],
          })
        : Response.json(
            { error: { message: 'secret-provider-payload' } },
            { status: 429, headers: { 'retry-after': '120' } },
          ),
    );
    const run = { runId: 'test-run-429', caller: 'UNSPECIFIED' as const, serverPid: 123 };
    const result = await runRecoveryInvestigation(db, fetcher, run);
    expect(result.error).toBe('OPENROUTER_RATE_LIMITED');
    expect(result.diagnostic?.httpStatus).toBe(429);
    expect(result.jobStatus).toBe('PENDING');
    expect(Date.parse(String(result.nextAttemptAt)) - Date.now()).toBeGreaterThan(115000);
    const plan = await getRecoveryPlan(db, actor, demo.id);
    expect(plan?.investigation?.error_code).toBe('OPENROUTER_RATE_LIMITED');
    const audits = await db.owner((tx) =>
      tx.query("select detail from audit_logs where action='RECOVERY_RAG_ATTEMPT_FAILED'"),
    );
    expect(audits.rows[0].detail).toMatchObject({
      runId: 'test-run-429',
      httpStatus: 429,
      stage: 'COMPLETION_HTTP',
      attempt: 1,
    });
    expect(JSON.stringify(audits.rows)).not.toContain('secret-provider-payload');
    await runRecoveryInvestigation(db, fetcher, run);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally {
    await db.close();
  }
});
it('classifies access failures and never shortens a valid Retry-After', async () => {
  const { completionHttpFailure } = await import('../src/server/recovery-failure');
  expect(completionHttpFailure(new Response('', { status: 401 }))).toMatchObject({
    code: 'OPENROUTER_ACCESS_DENIED',
    httpStatus: 401,
  });
  expect(
    completionHttpFailure(new Response('', { status: 429, headers: { 'retry-after': '9999999' } }))
      .retryAfterSeconds,
  ).toBe(9999999);
  expect(
    completionHttpFailure(new Response('', { status: 429, headers: { 'retry-after': 'garbage' } }))
      .retryAfterSeconds,
  ).toBe(60);
});
it('separates a successful HTTP response with malformed tool output from provider access failure', async () => {
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { inferRecovery } = await import('../src/server/recovery-rag');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            id: 'openrouter/free',
            pricing: { prompt: '0', completion: '0' },
            supported_parameters: ['tools', 'tool_choice', 'structured_outputs'],
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ model: 'fixture', choices: [{ message: { content: 'not a tool' } }] }),
    );
  await expect(inferRecovery([], {}, fetcher)).rejects.toMatchObject({
    code: 'MODEL_RESPONSE_INVALID',
    stage: 'RESPONSE_VALIDATION',
    httpStatus: 200,
    responseShape: {
      finishReason: 'UNKNOWN',
      toolCount: null,
      invalidPaths: ['choices.0.message.tool_calls'],
    },
  });
});
it('preserves body-read timeout instead of mislabeling it as invalid structured output', async () => {
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { inferRecovery } = await import('../src/server/recovery-rag');
  const body = new ReadableStream({
    start(controller) {
      controller.error(new DOMException('synthetic read aborted', 'AbortError'));
    },
  });
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            id: 'openrouter/free',
            pricing: { prompt: '0', completion: '0' },
            supported_parameters: ['tools', 'tool_choice', 'structured_outputs'],
          },
        ],
      }),
    )
    .mockResolvedValueOnce(new Response(body, { status: 200 }));
  await expect(inferRecovery([], {}, fetcher)).rejects.toMatchObject({
    code: 'OPENROUTER_TIMEOUT',
    stage: 'COMPLETION_BODY',
    httpStatus: 200,
  });
});

it.each([
  {
    response: () => new Response('{bad-json', { status: 200 }),
    code: 'OPENROUTER_INVALID_JSON',
    stage: 'COMPLETION_BODY',
  },
  {
    response: () =>
      Response.json({
        model: 'fixture',
        choices: [{ finish_reason: 'length', message: { content: '' } }],
        usage: { total_tokens: 5659, completion_tokens_details: { reasoning_tokens: 1000 } },
      }),
    code: 'MODEL_OUTPUT_TRUNCATED',
    stage: 'RESPONSE_VALIDATION',
  },
])('identifies $code without accepting an investigation', async ({ response, code, stage }) => {
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { inferRecovery } = await import('../src/server/recovery-rag');
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            id: 'openrouter/free',
            pricing: { prompt: '0', completion: '0' },
            supported_parameters: ['tools', 'tool_choice', 'structured_outputs'],
          },
        ],
      }),
    )
    .mockResolvedValueOnce(response());
  await expect(inferRecovery([], {}, fetcher)).rejects.toMatchObject({
    code,
    stage,
    httpStatus: 200,
  });
});

it('retains the bounded deadline and identifies aborts even when a body reader loses the error type', async () => {
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  vi.useFakeTimers();
  try {
    const { inferRecovery } = await import('../src/server/recovery-rag');
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('expired', 'TimeoutError')), ms);
      return controller.signal;
    });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: [
            {
              id: 'openrouter/free',
              pricing: { prompt: '0', completion: '0' },
              supported_parameters: ['tools', 'tool_choice', 'structured_outputs'],
            },
          ],
        }),
      )
      .mockImplementationOnce(async (_input, init) => {
        const signal = init!.signal!;
        return new Response(
          new ReadableStream({
            start(controller) {
              signal.addEventListener('abort', () => controller.error({}));
            },
          }),
          { status: 200 },
        );
      });
    const result = expect(inferRecovery([], {}, fetcher)).rejects.toMatchObject({
      code: 'OPENROUTER_TIMEOUT',
      stage: 'COMPLETION_BODY',
      httpStatus: 200,
    });
    await vi.advanceTimersByTimeAsync(45000);
    await result;
    timeout.mockRestore();
  } finally {
    vi.useRealTimers();
  }
});

it('constrains the tool schema to exact retrieved IDs and safely diagnoses incompatible or absent selections', async () => {
  const { recoveryToolSchema } = await import('../src/server/recovery-rag');
  const { z } = await import('zod');
  const db = await createLocalDatabase();
  try {
    await ingestRecoveryCorpus(db);
    const evidence = await retrieveRecoveryEvidence(db, 'cancellation refund');
    const schema = z.toJSONSchema(recoveryToolSchema(evidence));
    expect(JSON.stringify(schema)).toContain('enum');
    for (const e of evidence)
      expect(recoveryToolSchema(evidence).safeParse(selected(e.id)).success).toBe(true);
    for (const id of [
      'confidential-model-string',
      evidence[0].clause,
      evidence[0].version_id,
      `${evidence[0].id} `,
    ]) {
      expect(recoveryToolSchema(evidence).safeParse(selected(id)).success).toBe(false);
      try {
        validateRecoverySelection(selected(id), evidence);
        throw new Error('unexpected acceptance');
      } catch (error) {
        expect(error).toMatchObject({
          code: 'UNSUPPORTED_CITATION',
          citationCheck: { unknownCount: 1, evidenceCount: evidence.length },
        });
        expect(JSON.stringify(error)).not.toContain(id);
      }
    }
    expect(() =>
      validateRecoverySelection({ ...selected(''), applicableClauseIds: [] }, evidence),
    ).toThrow('MISSING_APPLICABLE_CITATION');
    expect(
      validateRecoverySelection(
        { ...selected(''), applicableClauseIds: [], abstain: true },
        evidence,
      ).abstain,
    ).toBe(true);
  } finally {
    await db.close();
  }
});
it('does not call a model when no current policy evidence is available', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { investigateRecovery } = await import('../src/server/recovery-rag');
  const db = await createLocalDatabase();
  try {
    await ingestRecoveryCorpus(db);
    await db.owner((tx) => tx.query("update policy_versions set status='SUPERSEDED'"));
    const fetcher = vi.fn<typeof fetch>();
    const outcome = await investigateRecovery(db, { simulated: true }, fetcher);
    expect(outcome.analysis.reason).toBe('NO_POLICY_EVIDENCE');
    expect(fetcher).not.toHaveBeenCalled();
  } finally {
    await db.close();
  }
});
it('stops invalid citations immediately then explicitly reprocesses the same job without duplicating cases', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { retryRecoveryInvestigation } = await import('../src/server/recovery-rag-worker');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const other = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    const valid = fixtureFetch();
    const invalid: typeof fetch = async (url, init) => {
      const r = await valid(url, init);
      if (String(url).endsWith('/models')) return r;
      const data = await r.json();
      data.choices[0].message.tool_calls[0].function.arguments = JSON.stringify(
        selected('PRIVATE_DO_NOT_LOG'),
      );
      return Response.json(data);
    };
    expect((await runRecoveryInvestigation(db, invalid)).error).toBe('UNSUPPORTED_CITATION');
    const calls = valid.mock.calls.length;
    await runRecoveryInvestigation(db, invalid);
    expect(valid).toHaveBeenCalledTimes(calls);
    const plan = await getRecoveryPlan(db, actor, demo.id);
    const investigation = plan!.investigation!;
    expect(investigation.status).toBe('FAILED');
    const input = {
      sessionId: demo.id,
      jobId: investigation.id!,
      availableAt: new Date(investigation.available_at!).toISOString(),
    };
    await expect(retryRecoveryInvestigation(db, other, input)).rejects.toMatchObject({
      code: 'RETRY_NOT_AVAILABLE',
    });
    const queued = await Promise.allSettled([
      retryRecoveryInvestigation(db, actor, input),
      retryRecoveryInvestigation(db, actor, input),
    ]);
    expect(queued.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await runRecoveryInvestigation(db, fixtureFetch())).processed).toBe(true);
    await expect(retryRecoveryInvestigation(db, actor, input)).rejects.toMatchObject({
      code: 'RETRY_NOT_AVAILABLE',
    });
    const rows = await db.owner((tx) =>
      tx.query(
        'select (select count(*) from recovery_cases) as cases,(select count(*) from recovery_investigations) as investigations',
      ),
    );
    expect(rows.rows[0]).toMatchObject({ cases: 1, investigations: 1 });
    const audits = await db.owner((tx) =>
      tx.query(
        "select action,detail from audit_logs where action in ('RECOVERY_RAG_ATTEMPT_FAILED','RECOVERY_RAG_RETRY_REQUESTED')",
      ),
    );
    expect(audits.rows.filter((r) => r.action === 'RECOVERY_RAG_ATTEMPT_FAILED')).toHaveLength(1);
    expect(audits.rows.filter((r) => r.action === 'RECOVERY_RAG_RETRY_REQUESTED')).toHaveLength(1);
    expect(JSON.stringify(audits.rows)).not.toContain('PRIVATE_DO_NOT_LOG');
    expect((await getRecoveryPlan(db, actor, demo.id))?.investigation?.analysis?.reviewStatus).toBe(
      'REVIEW_REQUIRED',
    );
  } finally {
    await db.close();
  }
});

it('exhausts only transient retries and prevents manual retry from bypassing provider cooldown', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { retryRecoveryInvestigation } = await import('../src/server/recovery-rag-worker');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    const catalog = fixtureFetch();
    const fetcher = vi.fn<typeof fetch>(async (url, init) =>
      String(url).endsWith('/models')
        ? catalog(url, init)
        : new Response('', { status: 429, headers: { 'Retry-After': '7200' } }),
    );
    for (let attempt = 1; attempt <= 3; attempt++) {
      await db.owner((tx) =>
        tx.query(
          "update jobs set available_at=now()-interval '1 second' where kind='RECOVERY_RAG'",
        ),
      );
      const result = await runRecoveryInvestigation(db, fetcher);
      expect(result.diagnostic?.retryable).toBe(true);
      expect(result.jobStatus).toBe(attempt === 3 ? 'FAILED' : 'PENDING');
      const plan = await getRecoveryPlan(db, actor, demo.id);
      expect(Date.parse(String(plan!.investigation!.available_at)) - Date.now()).toBeGreaterThan(
        7195000,
      );
    }
    const calls = fetcher.mock.calls.length;
    expect(await runRecoveryInvestigation(db, fetcher)).toEqual({ processed: false });
    expect(fetcher).toHaveBeenCalledTimes(calls);
    const job = (await getRecoveryPlan(db, actor, demo.id))!.investigation!;
    await expect(
      retryRecoveryInvestigation(db, actor, {
        sessionId: demo.id,
        jobId: job.id!,
        availableAt: new Date(job.available_at!).toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'RETRY_NOT_AVAILABLE' });
    expect(
      (await db.owner((tx) => tx.query('select count(*) as n from recovery_investigations')))
        .rows[0].n,
    ).toBe(0);
  } finally {
    await db.close();
  }
});

it('preserves catalog rate limits before making a completion request', async () => {
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const { eligibleFreeModel } = await import('../src/server/openrouter');
  const fetcher = vi.fn<typeof fetch>(
    async () => new Response('', { status: 429, headers: { 'retry-after': '7200' } }),
  );
  await expect(eligibleFreeModel(fetcher)).rejects.toMatchObject({
    code: 'OPENROUTER_RATE_LIMITED',
    stage: 'CATALOG_HTTP',
    retryAfterSeconds: 7200,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it('preserves quota exhaustion and stops automatically without sending model requests', async () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  const db = await createLocalDatabase();
  try {
    const actor = await passengerActor(db, await createPassenger(db));
    const c = await newConversation(db, actor);
    const demo = await startSyntheticDemo(db, actor, c.id, new Date(Date.now() - 120000));
    await runSyntheticJobs(db);
    await db.owner((tx) =>
      tx.query('insert into provider_usage(provider,period,used) values($1,$2,10)', [
        'openrouter-recovery',
        new Date().toISOString().slice(0, 10),
      ]),
    );
    const fetcher = fixtureFetch();
    expect(await runRecoveryInvestigation(db, fetcher)).toMatchObject({
      error: 'QUOTA_EXHAUSTED',
      jobStatus: 'FAILED',
      diagnostic: { retryable: false },
    });
    expect(fetcher).not.toHaveBeenCalled();
    const job = (await getRecoveryPlan(db, actor, demo.id))!.investigation!;
    expect(Date.parse(String(job.available_at))).toBeGreaterThan(Date.now());
  } finally {
    await db.close();
  }
});

it('respects HTTP-date cooldowns and a provider 503 Retry-After', async () => {
  const { completionHttpFailure } = await import('../src/server/recovery-failure');
  const now = Date.parse('2026-11-24T00:00:00Z');
  expect(
    completionHttpFailure(
      new Response('', {
        status: 429,
        headers: { 'retry-after': 'Tue, 24 Nov 2026 02:00:00 GMT' },
      }),
      now,
    ).retryAfterSeconds,
  ).toBe(7200);
  expect(
    completionHttpFailure(
      new Response('', { status: 503, headers: { 'retry-after': '7200' } }),
      now,
    ),
  ).toMatchObject({ code: 'OPENROUTER_UNAVAILABLE', retryAfterSeconds: 7200 });
});
