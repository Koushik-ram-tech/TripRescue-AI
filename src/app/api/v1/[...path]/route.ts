import { workerRun } from '../../../../server/worker-trace';
import { runRecoveryInvestigation } from '../../../../server/recovery-rag-worker';
import { runSyntheticJobs } from '../../../../server/synthetic-worker';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { timingSafeEqual, randomUUID } from 'node:crypto';
import { AppError, factsInput } from '../../../../lib/types';
import { localDemo, providerEnabled } from '../../../../lib/config';
import {
  currentActor,
  makeDemoToken,
  supabase,
  assertSameOrigin,
  assertLocalRequest,
} from '../../../../server/auth';
import { database } from '../../../../server/db';
import {
  createTrip,
  ingest,
  runOneJob,
  evaluate,
  propose,
  decide,
  transition,
  snapshot,
  getTrip,
  audit,
  membership,
  writeAccess,
} from '../../../../server/engine';
import { rateLimit } from '../../../../server/budgets';
import { aviationStatus, amadeusSearch } from '../../../../server/providers';
import { policySearch, qualifyLead, transcribe } from '../../../../server/agents';
import { maintain, operationalReport } from '../../../../server/maintenance';
import { watchPolicies } from '../../../../server/policy-sources';
import { readLimited } from '../../../../server/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ path: string[] }> };
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
async function body(req: Request) {
  const text = new TextDecoder().decode(await readLimited(req, 32768));
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError('INVALID_JSON', 'Expected a JSON request.');
  }
}
async function handler(req: Request, ctx: Context) {
  try {
    assertLocalRequest(req);
    const parts = (await ctx.params).path;
    const path = parts.join('/');
    if (req.method === 'GET' && path === 'config')
      return json({
        localDemo: localDemo(),
        configured:
          localDemo() ||
          Boolean(
            process.env.DATABASE_URL &&
            process.env.SUPABASE_URL &&
            process.env.SUPABASE_PUBLISHABLE_KEY,
          ),
      });
    if (
      req.method === 'POST' &&
      [
        'worker/run',
        'worker/report',
        'worker/maintenance',
        'worker/policies/check',
        'worker/error',
      ].includes(path)
    ) {
      const expected = process.env.WORKER_SECRET;
      const received = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      if (
        !expected ||
        expected.length < 32 ||
        received.length !== expected.length ||
        !timingSafeEqual(Buffer.from(expected), Buffer.from(received))
      )
        throw new AppError('UNAUTHORIZED_WORKER', 'Worker authentication failed.', 401);
      const db = await database();
      await rateLimit(db, 'worker-global', 20);
      if (path === 'worker/report') return json(await operationalReport(db));
      if (path === 'worker/maintenance') return json(await maintain(db));
      if (path === 'worker/policies/check') return json({ sources: await watchPolicies(db) });
      if (path === 'worker/error') {
        await db.owner((tx) =>
          tx.query("insert into workflow_alerts(id,code) values($1,'N8N_WORKFLOW_FAILED')", [
            randomUUID(),
          ]),
        );
        console.error('n8n reported a workflow failure. Check its local execution history.');
        return json({ recorded: true, externalAlertSent: false });
      }
      const run = workerRun(
        req.headers.get('x-triprescue-worker') === 'cli' ? 'CLI' : 'UNSPECIFIED',
      );
      const synthetic = await runSyntheticJobs(db, 10, run);
      const actors = await db.owner((tx) =>
        tx.query<{ id: string; workspaceId: string; role: 'admin'; label: string }>(
          `select distinct on(workspace_id) user_id as id,workspace_id as "workspaceId",role,'Workflow worker' as label from workspace_members where role in ('admin','agent_operator') order by workspace_id,role`,
        ),
      );
      const results = [];
      for (const a of actors.rows.slice(0, 10)) {
        results.push(await runOneJob(db, a));
      }
      return json({
        runId: run.runId,
        results,
        synthetic,
        investigation: await runRecoveryInvestigation(db, fetch, run),
      });
    }
    if (req.method === 'POST') assertSameOrigin(req);
    if (req.method === 'POST' && path === 'landing/interest') {
      const v = z
        .object({
          email: z.email().max(254),
          agency: z.string().trim().min(2).max(80),
          consent: z.literal(true),
        })
        .parse(await body(req));
      const db = await database();
      await rateLimit(db, 'landing-interest-global', 5);
      await db.owner(async (tx) => {
        const r = await tx.query(
          'insert into landing_interests(id,email,agency) values($1,$2,$3) on conflict(email) do nothing returning id',
          [randomUUID(), v.email.toLowerCase(), v.agency],
        );
        if (r.rows.length)
          await tx.query("insert into landing_events values($1,'INTEREST',now())", [randomUUID()]);
      });
      return json({
        ok: true,
        message: 'Your evaluation interest was saved. No email has been sent.',
      });
    }
    if (req.method === 'POST' && path === 'landing/view') {
      const db = await database();
      await rateLimit(db, 'landing-views-global', 100);
      await db.owner((tx) =>
        tx.query("insert into landing_events values($1,'VIEW',now())", [randomUUID()]),
      );
      return json({ ok: true });
    }
    if (req.method === 'POST' && path === 'auth/login') {
      if ((await cookies()).has('triprescue-passenger'))
        throw new AppError(
          'PASSENGER_ONLY',
          'End your passenger demo session before using the legacy agency demo.',
          403,
        );
      const input = z
        .object({
          role: z.enum(['admin', 'agent_operator', 'viewer']).optional(),
          email: z.email().optional(),
          password: z.string().min(1).max(256).optional(),
        })
        .parse(await body(req));
      const db = await database();
      await rateLimit(db, 'auth-login-global', 10);
      if (localDemo()) {
        const role = input.role ?? 'agent_operator';
        (await cookies()).set('triprescue-demo', makeDemoToken(role), {
          httpOnly: true,
          sameSite: 'strict',
          path: '/',
          maxAge: 8 * 3600,
          secure: false,
        });
      } else {
        if (!input.email || !input.password)
          throw new AppError('CREDENTIALS_REQUIRED', 'Enter your invitation email and password.');
        const client = await supabase();
        const { error } = await client.auth.signInWithPassword({
          email: input.email,
          password: input.password,
        });
        if (error)
          throw new AppError(
            'LOGIN_FAILED',
            'Sign-in failed. Check your credentials or invitation.',
            401,
          );
      }
      return json({ ok: true });
    }
    if (req.method === 'POST' && path === 'auth/logout') {
      if (localDemo()) (await cookies()).delete('triprescue-demo');
      else await (await supabase()).auth.signOut();
      return json({ ok: true });
    }
    const a = await currentActor();
    const db = await database();
    await rateLimit(db, `${a.id}:${req.method}`, req.method === 'GET' ? 90 : 30);
    if (req.method === 'GET') {
      if (path === 'snapshot') return json(await snapshot(db, a));
      if (path === 'integrations')
        return json({
          mode: localDemo() ? 'LOCAL EDUCATIONAL DEMO' : 'INVITATION-ONLY EDUCATIONAL PILOT',
          integrations: [
            'AVIATIONSTACK_API_KEY',
            'AMADEUS_CLIENT_ID',
            'GEMINI_API_KEY',
            'PINECONE_API_KEY',
            'GROQ_API_KEY',
          ].map((key) => ({
            name: key.replace('_API_KEY', '').replace('_CLIENT_ID', ''),
            enabled: providerEnabled(key),
          })),
        });
      if (parts[0] === 'cases' && parts[2] === 'report') {
        const id = z.uuid().parse(parts[1]);
        const s = await snapshot(db, a);
        const c = (s.cases as { id: string }[]).find((c) => c.id === id);
        if (!c) throw new AppError('NOT_FOUND', 'Case not found.', 404);
        return json({
          generatedAt: new Date().toISOString(),
          disclosure:
            'Educational case report. No external action or financial transaction was executed.',
          case: c,
          timeline: (s.audit_logs as { case_id: string }[]).filter((x) => x.case_id === id),
        });
      }
    }
    if (req.method === 'POST') {
      if (path === 'workspaces/select') {
        const { id } = z.object({ id: z.uuid() }).parse(await body(req));
        const member = await db.owner((tx) =>
          tx.query('select 1 from workspace_members where user_id=$1 and workspace_id=$2', [
            a.id,
            id,
          ]),
        );
        if (!member.rows.length)
          throw new AppError('FORBIDDEN', 'You are not a member of that workspace.', 403);
        (await cookies()).set('triprescue-workspace', id, {
          httpOnly: true,
          sameSite: 'strict',
          secure: !localDemo(),
          path: '/',
          maxAge: 8 * 3600,
        });
        return json({ ok: true });
      }
      if (path === 'voice/transcribe') {
        if (Number(req.headers.get('content-length')) > 6 * 1024 * 1024)
          throw new AppError('BODY_TOO_LARGE', 'Audio request too large.', 413);
        const bytes = await readLimited(req, 6 * 1024 * 1024);
        const form = await new Response(Buffer.from(bytes), {
          headers: { 'content-type': req.headers.get('content-type') ?? '' },
        }).formData();
        if (form.get('consent') !== 'yes')
          throw new AppError('CONSENT_REQUIRED', 'Consent is required before transcription.');
        const audio = form.get('audio');
        if (!(audio instanceof File))
          throw new AppError('INVALID_AUDIO', 'An audio file is required.');
        return json(await transcribe(db, a, audio));
      }
      const input = await body(req);
      if (path === 'trips') return json({ id: await createTrip(db, a, input) }, 201);
      if (path === 'observations') {
        const v = z
          .object({
            tripId: z.uuid(),
            status: z.enum(['CANCELLED', 'DELAYED', 'SCHEDULED']),
            externalId: z.string().max(120).optional(),
          })
          .parse(input);
        return json(
          await ingest(db, a, {
            tripId: v.tripId,
            status: v.status,
            externalId: v.externalId ?? randomUUID(),
            observedAt: new Date().toISOString(),
            source: 'MockFlightProvider',
            mode: 'SIMULATED',
          }),
        );
      }
      if (path === 'jobs/run') return json(await runOneJob(db, a));
      if (path === 'jobs/replay') {
        const { id } = z.object({ id: z.uuid() }).parse(input);
        return json(
          await db.as(a, async (tx) => {
            const actor = await membership(tx, a);
            if (actor.role !== 'admin')
              throw new AppError('FORBIDDEN', 'Only admins can replay failed work.', 403);
            const row = await tx.query(
              "update jobs set status='PENDING',attempts=0,lease_token=null,lease_until=null,available_at=now(),error_code=null where id=$1 and status='FAILED' returning id",
              [id],
            );
            if (!row.rows.length) throw new AppError('INVALID_STATE', 'Failed job not found.', 409);
            await audit(tx, a, 'JOB_REPLAYED', null, { jobId: id });
            return { ok: true };
          }),
        );
      }
      if (path === 'cases/evaluate') {
        const v = z.object({ id: z.uuid(), facts: factsInput.optional() }).parse(input);
        return json(await evaluate(db, a, v.id, v.facts));
      }
      if (path === 'proposals') {
        const v = z
          .object({ caseId: z.uuid(), message: z.string().trim().min(10).max(4000) })
          .parse(input);
        return json(await propose(db, a, v.caseId, v.message));
      }
      if (path === 'approvals') {
        const v = z
          .object({
            id: z.uuid(),
            version: z.number().int().positive(),
            payloadHash: z.string().length(64),
            decision: z.enum(['APPROVED', 'REJECTED']),
          })
          .parse(input);
        return json(await decide(db, a, v));
      }
      if (path === 'cases/transition') {
        const v = z
          .object({
            id: z.uuid(),
            action: z.enum(['RESOLVE', 'REOPEN', 'SIMULATE_RESPONSE']),
            reason: z.string().trim().min(5).max(500),
          })
          .parse(input);
        return json(await transition(db, a, v.id, v.action, v.reason));
      }
      if (path === 'policy/search') {
        const v = z.object({ question: z.string().trim().min(3).max(1000) }).parse(input);
        return json(await policySearch(db, a, v.question));
      }
      if (path === 'leads') {
        const v = z
          .object({
            company: z.string().trim().min(2).max(80),
            volume: z.number().int().min(0).max(100000),
            pain: z.string().trim().min(5).max(1000),
          })
          .parse(input);
        return json(await qualifyLead(db, a, v));
      }
      if (path === 'leads/followup') {
        const { id } = z.object({ id: z.uuid() }).parse(input);
        return json(
          await db.as(a, async (tx) => {
            writeAccess(await membership(tx, a));
            const changed = await tx.query(
              "update leads set followup_status='DONE' where id=$1 and followup_status<>'DONE' returning id",
              [id],
            );
            if (!changed.rows.length)
              throw new AppError('NOT_FOUND', 'Pending follow-up not found.', 404);
            await audit(tx, a, 'LEAD_FOLLOWUP_REVIEWED', null, {
              leadId: id,
              execution: 'NO_EXTERNAL_ACTION',
            });
            return { ok: true };
          }),
        );
      }
      if (path === 'providers/status' || path === 'providers/search') {
        const v = z.object({ tripId: z.uuid() }).parse(input);
        const t = await db.as(a, async (tx) => {
          writeAccess(await membership(tx, a));
          return getTrip(tx, v.tripId);
        });
        if (path === 'providers/search')
          return json({ options: await amadeusSearch(db, t), mode: 'TEST_DATA' });
        return json(await ingest(db, a, await aviationStatus(db, t)));
      }
      if (path === 'demo/reset') {
        if (!localDemo())
          throw new AppError('DEMO_LOCAL_ONLY', 'Reset is disabled on hosted deployments.', 403);
        await db.as(a, async (tx) => {
          if ((await membership(tx, a)).role !== 'admin')
            throw new AppError('FORBIDDEN', 'Only admins can reset the demo.', 403);
          await tx.query("delete from trips where workspace_id=$1 and mode='SIMULATED'", [
            a.workspaceId,
          ]);
          await audit(tx, a, 'DEMO_RESET', null, { scope: 'SYNTHETIC_TRIPS_ONLY' });
        });
        const { seed } = await import('../../../../server/seed');
        await seed(db);
        return json({ ok: true });
      }
    }
    throw new AppError('NOT_FOUND', 'Endpoint not found.', 404);
  } catch (e) {
    if (e instanceof AppError)
      return json({ error: { code: e.code, message: e.message } }, e.status);
    if (e instanceof z.ZodError)
      return json(
        {
          error: {
            code: 'VALIDATION',
            message: e.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; '),
          },
        },
        400,
      );
    // Never log request bodies, keys, provider URLs, credentials or raw database errors.
    console.error('TripRescue request failed', { type: e instanceof Error ? e.name : 'Unknown' });
    return json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message:
            'The operation could not complete. Your case remains saved. Check configuration or retry.',
        },
      },
      500,
    );
  }
}
export const GET = handler;
export const POST = handler;
