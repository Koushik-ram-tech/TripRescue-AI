import { createHash, randomUUID } from 'node:crypto';
import { AppError, type Actor, type SerpApiFlightResult } from '../lib/types';
import {
  offerProblems,
  rankOffers,
  personaSchema,
  type FlightOffer,
  type Persona,
  type VerifiedOrder,
} from '../domain/flight';
import { searchRequest } from '../domain/travel-intent';
import { configuredDuffel, type FlightProvider } from './providers/duffel';
import { searchGoogleFlights, rankSerpApiResults } from './providers/serpapi';
import { conversations, type Conversation } from './passenger';
import { reserve } from './budgets';
import type { Database, Connection } from './db';
export type Search = {
  id: string;
  conversation_id: string;
  conversation_version: number;
  offers: FlightOffer[];
  observed_at: string;
};
export type Checkout = {
  id: string;
  conversation_id: string;
  conversation_version: number;
  offer: FlightOffer;
  persona: Persona;
  payload_hash: string;
};
export type Attempt = {
  id: string;
  approval_id: string;
  status: 'SUBMITTING' | 'UNCERTAIN' | 'CONFIRMED';
  provider_order_id: string | null;
  result: VerifiedOrder | null;
};
const hash = (o: FlightOffer, p: Persona) =>
  createHash('sha256')
    .update(JSON.stringify({ ...o, observedAt: undefined, persona: p }))
    .digest('hex');
async function one<T>(
  db: Database,
  a: Actor,
  table: 'passenger_searches' | 'passenger_checkouts' | 'passenger_booking_attempts',
  id: string,
): Promise<T> {
  const r = await db.as(a, (tx) => tx.query<T>(`select * from ${table} where id=$1`, [id]));
  if (!r.rows[0]) throw new AppError('NOT_FOUND', 'Travel record not found.', 404);
  return r.rows[0];
}
function ready(c: Conversation, version: number, now: Date) {
  if (c.version !== version)
    throw new AppError(
      'VERSION_CONFLICT',
      'Travel requirements changed. Confirm and search again.',
      409,
    );
  const errors = searchRequest(c.state, now).errors;
  if (!c.state.confirmed || errors.length)
    throw new AppError(
      'INTENT_INCOMPLETE',
      'Confirm valid travel requirements first. ' + errors.join(' '),
      422,
    );
}
async function locked(tx: Connection, id: string, version: number, now: Date) {
  const c = (
    await tx.query<Conversation>(
      'select id,state,version from passenger_conversations where id=$1 for update',
      [id],
    )
  ).rows[0];
  if (!c) throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
  ready(c, version, now);
  return c;
}
async function audit(db: Database, a: Actor, action: string, detail: Record<string, unknown>) {
  await db.owner((tx) =>
    tx.query(
      'insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,$4,$5)',
      [randomUUID(), a.workspaceId, a.id, action, JSON.stringify(detail)],
    ),
  );
}
export async function searchFlights(
  db: Database,
  a: Actor,
  id: string,
  version: number,
  provider?: FlightProvider,
  now = new Date(),
) {
  const c = (await conversations(db, a, id))[0];
  ready(c, version, now);
  const p = provider ?? configuredDuffel();
  await reserve(db, 'duffel-search', 40, now.toISOString().slice(0, 10));
  const start = Date.now(),
    raw = await p.search(c.state.intent),
    offers = rankOffers(raw, c.state.intent, now);
  const searchId = randomUUID();
  await db.as(a, async (tx) => {
    await locked(tx, id, version, now);
    await tx.query(
      'insert into passenger_searches(id,conversation_id,user_id,workspace_id,conversation_version,offers) values($1,$2,$3,$4,$5,$6)',
      [searchId, id, a.id, a.workspaceId, version, JSON.stringify(offers)],
    );
  });
  await audit(db, a, 'PASSENGER_SEARCH', {
    searchId,
    source: 'DUFFEL_TEST',
    tool: 'search_flights',
    latencyMs: Date.now() - start,
    resultCount: offers.length,
  });
  return one<Search>(db, a, 'passenger_searches', searchId);
}
export async function prepareCheckout(
  db: Database,
  a: Actor,
  searchId: string,
  offerId: string,
  persona: Persona,
  provider?: FlightProvider,
  now = new Date(),
) {
  personaSchema.parse(persona);
  const s = await one<Search>(db, a, 'passenger_searches', searchId),
    c = (await conversations(db, a, s.conversation_id))[0];
  ready(c, s.conversation_version, now);
  const original = s.offers.find((o) => o.id === offerId);
  if (!original) throw new AppError('NOT_FOUND', 'Select an offer from your own search.', 404);
  const refreshed = await (provider ?? configuredDuffel()).refresh(offerId);
  if (refreshed.id !== offerId)
    throw new AppError('OFFER_MISMATCH', 'Provider returned another offer.', 409);
  const problems = offerProblems(refreshed, c.state.intent, now);
  if (problems.length) throw new AppError('OFFER_INVALID', problems.join(' '), 409);
  const id = randomUUID(),
    payloadHash = hash(refreshed, persona);
  await db.as(a, async (tx) => {
    await locked(tx, c.id, c.version, now);
    await tx.query(
      'insert into passenger_checkouts(id,search_id,user_id,workspace_id,conversation_id,conversation_version,offer,persona,payload_hash) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        s.id,
        a.id,
        a.workspaceId,
        c.id,
        c.version,
        JSON.stringify(refreshed),
        persona,
        payloadHash,
      ],
    );
  });
  return {
    ...(await one<Checkout>(db, a, 'passenger_checkouts', id)),
    changed: hash(original, persona) !== payloadHash,
  };
}
export async function bookingHistory(db: Database, a: Actor, conversationId: string) {
  await conversations(db, a, conversationId);
  return db.as(a, async (tx) => ({
    searches: (
      await tx.query<Search>(
        'select * from passenger_searches where conversation_id=$1 order by observed_at desc limit 5',
        [conversationId],
      )
    ).rows,
    checkouts: (
      await tx.query<Checkout>(
        'select * from passenger_checkouts where conversation_id=$1 order by created_at desc limit 5',
        [conversationId],
      )
    ).rows,
    attempts: (
      await tx.query<Attempt>(
        `select b.* from passenger_booking_attempts b join passenger_booking_approvals a on a.id=b.approval_id join passenger_checkouts c on c.id=a.checkout_id where c.conversation_id=$1 order by b.created_at desc`,
        [conversationId],
      )
    ).rows,
  }));
}
async function saveAttempt(
  db: Database,
  a: Actor,
  id: string,
  status: Attempt['status'],
  result: VerifiedOrder | null,
  orderId?: string,
) {
  // Internal write only after ownership read. No endpoint accepts status/provider results from clients.
  await one<Attempt>(db, a, 'passenger_booking_attempts', id);
  await db.owner((tx) =>
    tx.query(
      "update passenger_booking_attempts set status=$1,result=$2,provider_order_id=coalesce($3,provider_order_id),updated_at=now() where id=$4 and user_id=$5 and status<>'CONFIRMED'",
      [status, result ? JSON.stringify(result) : null, orderId ?? result?.id ?? null, id, a.id],
    ),
  );
  return one<Attempt>(db, a, 'passenger_booking_attempts', id);
}
export async function approveBooking(
  db: Database,
  a: Actor,
  checkoutId: string,
  payloadHash: string,
  provider?: FlightProvider,
  now = new Date(),
) {
  const started = Date.now();
  const checkout = await one<Checkout>(db, a, 'passenger_checkouts', checkoutId);
  if (payloadHash !== checkout.payload_hash)
    throw new AppError(
      'APPROVAL_MISMATCH',
      'Approval must match the displayed itinerary, passenger and total.',
      409,
    );
  // Returning an existing attempt is safe; never resubmit it, even after a process crash.
  const existing = await db.as(a, (tx) =>
    tx.query<Attempt>(
      'select b.* from passenger_booking_attempts b join passenger_booking_approvals a on a.id=b.approval_id where a.checkout_id=$1',
      [checkoutId],
    ),
  );
  if (existing.rows[0]) return existing.rows[0];
  const c = (await conversations(db, a, checkout.conversation_id))[0];
  ready(c, checkout.conversation_version, now);
  const p = provider ?? configuredDuffel(),
    fresh = await p.refresh(checkout.offer.id);
  if (
    hash(fresh, checkout.persona) !== payloadHash ||
    offerProblems(fresh, c.state.intent, new Date(now.getTime() + Date.now() - started)).length
  )
    throw new AppError(
      'OFFER_CHANGED',
      'Offer price, expiry, itinerary or terms changed. Select it again and review a new approval.',
      409,
    );
  const attemptId = randomUUID(),
    approvalId = randomUUID();
  const claimed = await db.as(a, async (tx) => {
    await locked(tx, c.id, c.version, now);
    const existing = (
      await tx.query<Attempt>(
        'select b.* from passenger_booking_attempts b join passenger_booking_approvals a on a.id=b.approval_id where a.checkout_id=$1',
        [checkoutId],
      )
    ).rows[0];
    if (existing) return { fresh: false, attempt: existing };
    await tx.query(
      'insert into passenger_booking_approvals(id,checkout_id,user_id,workspace_id,payload_hash) values($1,$2,$3,$4,$5)',
      [approvalId, checkoutId, a.id, a.workspaceId, payloadHash],
    );
    // Global offer uniqueness prevents a second checkout from ordering the same provider offer.
    const inserted = await tx.query<Attempt>(
      "insert into passenger_booking_attempts(id,approval_id,user_id,workspace_id,offer_id,status) values($1,$2,$3,$4,$5,'SUBMITTING') on conflict(offer_id) do nothing returning *",
      [attemptId, approvalId, a.id, a.workspaceId, checkout.offer.id],
    );
    if (!inserted.rows[0])
      throw new AppError(
        'DUPLICATE_ORDER',
        'An order attempt already exists for this offer. Reconcile it instead of booking again.',
        409,
      );
    return { fresh: true, attempt: inserted.rows[0] };
  });
  if (!claimed.fresh) return claimed.attempt;
  await audit(db, a, 'SANDBOX_BOOKING_APPROVED', {
    attemptId,
    approvalId,
    payloadHash,
    source: 'DUFFEL_TEST',
  });
  try {
    if (Date.parse(fresh.expiresAt) <= now.getTime() + Date.now() - started)
      throw new AppError(
        'OFFER_EXPIRED',
        'Offer expired before submission. No order was submitted.',
        409,
      );
    const orderId = await p.create(fresh, checkout.persona);
    await saveAttempt(db, a, attemptId, 'UNCERTAIN', null, orderId);
    const verified = await p.retrieve(orderId, fresh, checkout.persona);
    const saved = await saveAttempt(db, a, attemptId, 'CONFIRMED', verified);
    await audit(db, a, 'SANDBOX_ORDER_VERIFIED', {
      attemptId,
      source: 'DUFFEL_TEST',
      monitoring: 'PREPARED_NOT_ACTIVE',
    });
    return saved;
  } catch {
    // Includes transport, provider validation, malformed result and persistence ambiguity.
    // Keep the durable attempt. Never retry POST /orders.
    return saveAttempt(db, a, attemptId, 'UNCERTAIN', null);
  }
}
export async function reconcileBooking(
  db: Database,
  a: Actor,
  attemptId: string,
  provider?: FlightProvider,
) {
  const attempt = await one<Attempt>(db, a, 'passenger_booking_attempts', attemptId);
  if (attempt.status === 'CONFIRMED') return attempt;
  const checkout = (
    await db.as(a, (tx) =>
      tx.query<Checkout>(
        'select c.* from passenger_checkouts c join passenger_booking_approvals a on a.checkout_id=c.id where a.id=$1',
        [attempt.approval_id],
      ),
    )
  ).rows[0];
  if (!checkout) throw new AppError('NOT_FOUND', 'Approval not found.', 404);
  const p = provider ?? configuredDuffel();
  const verified = attempt.provider_order_id
    ? await p.retrieve(attempt.provider_order_id, checkout.offer, checkout.persona)
    : await p.reconcile(checkout.offer, checkout.persona);
  await audit(db, a, 'SANDBOX_ORDER_RECONCILED', {
    attemptId,
    found: !!verified,
    source: 'DUFFEL_TEST',
  });
  return saveAttempt(db, a, attemptId, verified ? 'CONFIRMED' : 'UNCERTAIN', verified);
}

// ─── SerpApi Google Flights research ────────────────────────────────────
// Returns real flight information for research. Never passes results into
// the synthetic booking flow or fabricates results on failure.

export type SerpApiSearch = {
  id: string;
  conversation_id: string;
  conversation_version: number;
  results: SerpApiFlightResult[];
  search_params: Record<string, string>;
  google_flights_url: string | null;
  result_count: number;
  observed_at: string;
};

export async function searchSerpApiFlights(
  db: Database,
  a: Actor,
  conversationId: string,
  version: number,
  now = new Date(),
): Promise<SerpApiSearch> {
  const c = (await conversations(db, a, conversationId))[0];
  if (c.version !== version)
    throw new AppError('VERSION_CONFLICT', 'Travel requirements changed. Confirm and search again.', 409);
  const sr = searchRequest(c.state, now);
  if (!c.state.confirmed || sr.errors.length)
    throw new AppError('INTENT_INCOMPLETE', 'Confirm valid travel requirements first. ' + sr.errors.join(' '), 422);

  const start = Date.now();
  const serpResult = await searchGoogleFlights(db, c.state.intent);
  const ranked = rankSerpApiResults(serpResult.results, c.state.intent);

  const searchId = randomUUID();
  await db.as(a, async (tx) => {
    await locked(tx, conversationId, version, now);
    await tx.query(
      `insert into passenger_serpapi_searches(id,conversation_id,user_id,workspace_id,conversation_version,results,search_params,google_flights_url,result_count)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        searchId,
        conversationId,
        a.id,
        a.workspaceId,
        version,
        JSON.stringify(ranked),
        JSON.stringify(serpResult.searchParams),
        serpResult.googleFlightsUrl,
        ranked.length,
      ],
    );
  });

  await audit(db, a, 'SERPAPI_SEARCH', {
    searchId,
    source: 'SERPAPI_FLIGHTS',
    tool: 'google_flights',
    latencyMs: Date.now() - start,
    resultCount: ranked.length,
    cached: serpResult.cached,
    priceInsights: serpResult.priceInsights,
  });

  return (
    await db.as(a, (tx) =>
      tx.query<SerpApiSearch>('select * from passenger_serpapi_searches where id=$1', [searchId]),
    )
  ).rows[0];
}

export async function serpApiSearchHistory(db: Database, a: Actor, conversationId: string) {
  await conversations(db, a, conversationId);
  return db.as(a, async (tx) => ({
    serpApiSearches: (
      await tx.query<SerpApiSearch>(
        'select * from passenger_serpapi_searches where conversation_id=$1 order by observed_at desc limit 5',
        [conversationId],
      )
    ).rows,
  }));
}
