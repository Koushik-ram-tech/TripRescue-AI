import {
  sarvamEnabled,
  requireSarvam,
  reserveVoice,
  validateAudio,
  transcribe,
  speak,
  AUDIO_LIMIT,
} from '../../../../server/providers/sarvam';
import { retryRecoveryInvestigation } from '../../../../server/recovery-rag-worker';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { localDemo } from '../../../../lib/config';
import { AppError } from '../../../../lib/types';
import { assertLocalRequest, assertSameOrigin } from '../../../../server/auth';
import { database } from '../../../../server/db';
import { readLimited } from '../../../../server/http';
import { rateLimit } from '../../../../server/budgets';
import {
  PASSENGER_COOKIE,
  createPassenger,
  passengerActor,
  endPassenger,
  newConversation,
  conversations,
  changeConversation,
  messageInput,
} from '../../../../server/passenger';
import { searchRequest, TIME_ZONE } from '../../../../domain/travel-intent';
import { routerEnabled } from '../../../../server/openrouter';
import { duffelEnabled } from '../../../../server/providers/duffel';
import { serpApiEnabled } from '../../../../lib/config';
import { verifySerpApiKey } from '../../../../server/providers/serpapi';
import { personaSchema } from '../../../../domain/flight';
import {
  searchFlights,
  prepareCheckout,
  approveBooking,
  reconcileBooking,
  bookingHistory,
  searchSerpApiFlights,
  serpApiSearchHistory,
} from '../../../../server/booking';
import {
  startSyntheticDemo,
  getDemoSession,
  getRecoveryPlan,
  completeSyntheticDemo,
} from '../../../../server/synthetic';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });
async function handler(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    assertLocalRequest(req);
    const path = (await ctx.params).path.join('/');
    if (req.method === 'GET' && path === 'config')
      return json({
        available: localDemo(),
        mode: routerEnabled() ? 'OPENROUTER_CONFIGURED' : 'LOCAL_RULES',
        llmInference: routerEnabled(),
        providerSearchEnabled: duffelEnabled(),
        bookingEnabled: duffelEnabled(),
        serpApiEnabled: serpApiEnabled(),
        timeZone: TIME_ZONE,
      });
    if (!localDemo())
      throw new AppError(
        'DEMO_UNAVAILABLE',
        'Stage 1 passenger intake is a loopback-only synthetic demo. Hosted passenger enrollment is not enabled.',
        503,
      );
    if (req.method === 'POST') assertSameOrigin(req);
    const db = await database(),
      jar = await cookies();
    if (req.method === 'POST' && path === 'session') {
      await rateLimit(db, 'passenger-session-create', 10);
      const existing = jar.get(PASSENGER_COOKIE)?.value;
      if (existing) {
        try {
          await passengerActor(db, existing);
          return json({ ok: true });
        } catch (e) {
          if (!(e instanceof AppError) || e.status !== 401) throw e;
        }
      }
      const token = await createPassenger(db);
      jar.set(PASSENGER_COOKIE, token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: false,
        path: '/',
        maxAge: 30 * 86400,
      });
      jar.delete('triprescue-demo');
      jar.delete('triprescue-workspace');
      return json({ ok: true });
    }
    const token = jar.get(PASSENGER_COOKIE)?.value ?? '';
    const actor = await passengerActor(db, token);
    await rateLimit(db, `passenger:${actor.id}`, 60);
    if (req.method === 'GET' && path === 'voice-config') return json({ enabled: sarvamEnabled() });
    if (req.method === 'POST' && ['voice-transcribe', 'voice-speak'].includes(path)) {
      requireSarvam();
      await rateLimit(db, `voice:${actor.id}`, 6);
      if (req.headers.get('x-voice-consent') !== '1')
        throw new AppError('VOICE_CONSENT', 'Approve sending speech data to Sarvam first.', 400);
      if (path === 'voice-transcribe') {
        const id = z.uuid().parse(new URL(req.url).searchParams.get('conversationId'));
        await conversations(db, actor, id); // ownership/RLS before external calls
        const bytes = await readLimited(req, AUDIO_LIMIT);
        const mime = validateAudio(bytes, req.headers.get('content-type') ?? '');
        // Fixed lifetime cap, not an endlessly renewing allowance. Shared across passengers.
        await reserveVoice(db);
        return json(
          await transcribe(bytes, mime, new URL(req.url).searchParams.get('english') !== '0'),
        );
      }
      const input = z
        .object({
          id: z.uuid(),
          version: z.number().int().nonnegative(),
          index: z.number().int().nonnegative(),
        })
        .strict()
        .parse(JSON.parse(new TextDecoder().decode(await readLimited(req, 2048))));
      const conversation = (await conversations(db, actor, input.id))[0];
      if (conversation.version !== input.version)
        throw new AppError('VERSION_CONFLICT', 'Reload the conversation before playback.', 409);
      const message = conversation.state.messages[input.index];
      if (!message || message.role !== 'assistant' || message.text.length > 1200)
        throw new AppError('INVALID_SPEECH_TEXT', 'Select a short saved assistant response.', 400);
      await reserveVoice(db);
      return json(await speak(message.text));
    }
    if (req.method === 'GET' && path === 'conversations') {
      const rawId = new URL(req.url).searchParams.get('id');
      const rows = await conversations(db, actor, rawId ? z.uuid().parse(rawId) : undefined);
      return json({ conversations: rows.map((c) => ({ ...c, prepared: searchRequest(c.state) })) });
    }
    if (req.method === 'GET' && path === 'booking-history')
      return json(
        await bookingHistory(db, actor, z.uuid().parse(new URL(req.url).searchParams.get('id'))),
      );
    if (req.method === 'GET' && path === 'serpapi-history')
      return json(
        await serpApiSearchHistory(
          db,
          actor,
          z.uuid().parse(new URL(req.url).searchParams.get('id')),
        ),
      );
    if (req.method === 'GET' && path === 'serpapi-verify') return json(await verifySerpApiKey());
    if (req.method === 'GET' && path === 'demo-session') {
      const session = await getDemoSession(
        db,
        actor,
        z.uuid().parse(new URL(req.url).searchParams.get('conversationId')),
      );
      return json({ session });
    }
    if (
      req.method === 'POST' &&
      [
        'search',
        'checkout',
        'book',
        'reconcile',
        'serpapi-search',
        'demo-start',
        'demo-advance',
        'demo-plan',
        'demo-complete',
        'demo-retry-investigation',
      ].includes(path)
    ) {
      const body = JSON.parse(new TextDecoder().decode(await readLimited(req, 8192)));
      if (path === 'serpapi-search') {
        const v = z
          .object({ id: z.uuid(), version: z.number().int().nonnegative() })
          .strict()
          .parse(body);
        return json(await searchSerpApiFlights(db, actor, v.id, v.version));
      }
      if (path === 'demo-retry-investigation') {
        const v = z
          .object({
            sessionId: z.uuid(),
            jobId: z.uuid(),
            availableAt: z.iso.datetime(),
            approved: z.literal(true),
          })
          .strict()
          .parse(body);
        return json(await retryRecoveryInvestigation(db, actor, v));
      }
      if (path === 'demo-start') {
        const v = z.object({ conversationId: z.uuid() }).strict().parse(body);
        return json(await startSyntheticDemo(db, actor, v.conversationId));
      }
      if (path === 'demo-advance') {
        const v = z.object({ sessionId: z.uuid() }).strict().parse(body);
        void v;
        throw new AppError(
          'BACKEND_MONITORING',
          'Synthetic progression is handled by the backend worker.',
          409,
        );
      }
      if (path === 'demo-plan') {
        const v = z.object({ sessionId: z.uuid() }).strict().parse(body);
        const plan = await getRecoveryPlan(db, actor, v.sessionId);
        if (!plan)
          throw new AppError(
            'NOT_FOUND',
            'No recovery plan available yet. Wait for cancellation detection.',
            404,
          );
        return json(plan);
      }
      if (path === 'demo-complete') {
        const v = z.object({ sessionId: z.uuid() }).strict().parse(body);
        await completeSyntheticDemo(db, actor, v.sessionId);
        return json({ ok: true });
      }
      if (path === 'search') {
        const v = z
          .object({ id: z.uuid(), version: z.number().int().nonnegative() })
          .strict()
          .parse(body);
        return json(await searchFlights(db, actor, v.id, v.version));
      }
      if (path === 'checkout') {
        const v = z
          .object({
            searchId: z.uuid(),
            offerId: z.string().min(1).max(200),
            persona: personaSchema,
          })
          .strict()
          .parse(body);
        return json(await prepareCheckout(db, actor, v.searchId, v.offerId, v.persona));
      }
      if (path === 'book') {
        const v = z
          .object({
            checkoutId: z.uuid(),
            payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
            approved: z.literal(true),
          })
          .strict()
          .parse(body);
        return json(await approveBooking(db, actor, v.checkoutId, v.payloadHash));
      }
      const v = z.object({ attemptId: z.uuid() }).strict().parse(body);
      return json(await reconcileBooking(db, actor, v.attemptId));
    }
    if (req.method === 'POST' && path === 'logout') {
      await endPassenger(db, token);
      jar.delete(PASSENGER_COOKIE);
      return json({ ok: true });
    }
    if (req.method === 'POST' && path === 'conversations')
      return json(await newConversation(db, actor), 201);
    if (req.method === 'POST' && ['message', 'confirm'].includes(path)) {
      const body = JSON.parse(new TextDecoder().decode(await readLimited(req, 8192)));
      if (path === 'message') {
        const v = messageInput.parse(body);
        return json(await changeConversation(db, actor, v.id, v.version, v.text));
      }
      const v = z
        .object({ id: z.uuid(), version: z.number().int().nonnegative() })
        .strict()
        .parse(body);
      return json(await changeConversation(db, actor, v.id, v.version, null));
    }
    throw new AppError('NOT_FOUND', 'Passenger operation not found.', 404);
  } catch (e) {
    return json(
      {
        error:
          e instanceof AppError
            ? e.message
            : e instanceof z.ZodError || e instanceof SyntaxError
              ? 'Invalid request.'
              : 'Passenger service unavailable.',
      },
      e instanceof AppError
        ? e.status
        : e instanceof z.ZodError || e instanceof SyntaxError
          ? 400
          : 500,
    );
  }
}
export const GET = handler;
export const POST = handler;
