import { afterAll, beforeAll, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createLocalDatabase, type Database } from '../src/server/db';
import {
  createPassenger,
  passengerActor,
  newConversation,
  changeConversation,
} from '../src/server/passenger';
import {
  searchFlights,
  prepareCheckout,
  approveBooking,
  reconcileBooking,
  bookingHistory,
} from '../src/server/booking';
import {
  offerProblems,
  rankOffers,
  type FlightOffer,
  type VerifiedOrder,
} from '../src/domain/flight';
import {
  configuredDuffel,
  DuffelTest,
  normalizeOffer,
  type FlightProvider,
} from '../src/server/providers/duffel';
import { initialState, updateIntent } from '../src/domain/travel-intent';
let db: Database;
const now = new Date('2026-11-17T05:00:00Z');
beforeAll(async () => {
  db = await createLocalDatabase();
});
afterAll(async () => {
  await db.close();
});
const offer = (): FlightOffer => ({
  id: `off_fixture_${randomUUID()}`,
  source: 'DUFFEL_TEST',
  liveMode: false,
  observedAt: now.toISOString(),
  expiresAt: '2026-11-17T06:00:00Z',
  amount: '4900.00',
  currency: 'INR',
  segments: [
    {
      origin: 'BLR',
      destination: 'BOM',
      departingAt: '2026-11-21T08:00:00',
      arrivingAt: '2026-11-21T10:00:00',
      carrier: 'Synthetic fixture airline',
      flight: 'ZZ001',
      duration: 'PT2H',
    },
  ],
  duration: 'PT2H',
  passengerId: 'pas_fixture',
  baggage: [{ segment: 0, type: 'checked', quantity: 1 }],
  conditions: { refund_before_departure: { allowed: false } },
});
const order = (o: FlightOffer): VerifiedOrder => ({
  id: 'ord_fixture',
  offerId: o.id,
  source: 'DUFFEL_TEST',
  liveMode: false,
  bookingReference: 'FIXTURE',
  amount: o.amount,
  currency: o.currency,
  documents: [],
  verifiedAt: now.toISOString(),
  monitoring: 'PREPARED_NOT_ACTIVE',
});
function provider(o = offer()): FlightProvider {
  return {
    search: vi.fn(async () => [o]),
    refresh: vi.fn(async () => o),
    create: vi.fn(async () => 'ord_fixture'),
    retrieve: vi.fn(async () => order(o)),
    reconcile: vi.fn(async () => order(o)),
  };
}
async function ready(p: FlightProvider) {
  const a = await passengerActor(db, await createPassenger(db));
  let c: import('../src/server/passenger').Conversation = await newConversation(db, a, now);
  c = await changeConversation(
    db,
    a,
    c.id,
    0,
    'from BLR to BOM this Saturday morning less than ₹5000',
    now,
  );
  c = await changeConversation(db, a, c.id, c.version, null, now);
  const s = await searchFlights(db, a, c.id, c.version, p, now);
  const checkout = await prepareCheckout(db, a, s.id, s.offers[0].id, 'AVERY', p, now);
  return { a, c, s, checkout };
}
it('verifies approved synthetic fixture order exactly once across concurrent/repeated requests and reload', async () => {
  const p = provider(),
    { a, c, checkout } = await ready(p);
  const results = await Promise.all([
    approveBooking(db, a, checkout.id, checkout.payload_hash, p, now),
    approveBooking(db, a, checkout.id, checkout.payload_hash, p, now),
  ]);
  expect(results.some((r) => r.status === 'CONFIRMED')).toBe(true);
  expect(p.create).toHaveBeenCalledTimes(1);
  expect((await approveBooking(db, a, checkout.id, checkout.payload_hash, p, now)).status).toBe(
    'CONFIRMED',
  );
  expect((await bookingHistory(db, a, c.id)).attempts[0].result?.monitoring).toBe(
    'PREPARED_NOT_ACTIVE',
  );
  await expect(
    db.as(a, (tx) =>
      tx.query('update passenger_booking_approvals set payload_hash=$1', ['forged']),
    ),
  ).rejects.toBeDefined();
});
it('blocks another traveler, forged approval and edited conversation', async () => {
  const p = provider(),
    { a, c, s, checkout } = await ready(p),
    b = await passengerActor(db, await createPassenger(db));
  await expect(prepareCheckout(db, b, s.id, s.offers[0].id, 'AVERY', p, now)).rejects.toMatchObject(
    { status: 404 },
  );
  await expect(
    approveBooking(db, b, checkout.id, checkout.payload_hash, p, now),
  ).rejects.toMatchObject({ status: 404 });
  await expect(approveBooking(db, a, checkout.id, 'bad', p, now)).rejects.toMatchObject({
    status: 409,
  });
  await changeConversation(db, a, c.id, c.version, 'to Delhi', now);
  await expect(
    approveBooking(db, a, checkout.id, checkout.payload_hash, p, now),
  ).rejects.toMatchObject({ status: 409 });
  expect(p.create).not.toHaveBeenCalled();
});
it('rejects expired and changed offers before creating an approval or order', async () => {
  const o = offer(),
    p = provider(o),
    { a, c, checkout } = await ready(p);
  o.amount = '4950.00';
  await expect(
    approveBooking(db, a, checkout.id, checkout.payload_hash, p, now),
  ).rejects.toMatchObject({ code: 'OFFER_CHANGED' });
  o.amount = '4900.00';
  o.expiresAt = '2026-11-17T04:59:59Z';
  await expect(
    approveBooking(db, a, checkout.id, checkout.payload_hash, p, now),
  ).rejects.toMatchObject({ code: 'OFFER_CHANGED' });
  expect(p.create).not.toHaveBeenCalled();
  expect((await bookingHistory(db, a, c.id)).attempts).toHaveLength(0);
});
it('persists uncertain outcomes and reconciles without resubmitting', async () => {
  const p = provider(),
    { a, checkout } = await ready(p);
  p.create = vi.fn(async () => {
    throw new Error('timeout after supplier accepted order');
  });
  const first = await approveBooking(db, a, checkout.id, checkout.payload_hash, p, now);
  expect(first.status).toBe('UNCERTAIN');
  expect((await approveBooking(db, a, checkout.id, checkout.payload_hash, p, now)).id).toBe(
    first.id,
  );
  p.reconcile = vi.fn(async () => null);
  expect((await reconcileBooking(db, a, first.id, p)).status).toBe('UNCERTAIN');
  p.reconcile = vi.fn(async () => order(offer()));
  expect((await reconcileBooking(db, a, first.id, p)).status).toBe('CONFIRMED');
  expect(p.create).toHaveBeenCalledTimes(1);
});
it('prevents two checkout approvals from ordering the same offer', async () => {
  const p = provider(),
    { a, s, checkout } = await ready(p);
  const other = await prepareCheckout(db, a, s.id, s.offers[0].id, 'ROBIN', p, now);
  await approveBooking(db, a, checkout.id, checkout.payload_hash, p, now);
  await expect(approveBooking(db, a, other.id, other.payload_hash, p, now)).rejects.toMatchObject({
    code: 'DUPLICATE_ORDER',
  });
  expect(p.create).toHaveBeenCalledTimes(1);
});
it('enforces exact budgets, unknown FX, baggage, dates and time windows without invented options', () => {
  const i = updateIntent(
      initialState(now),
      'from BLR to BOM this Saturday morning less than ₹5000',
      now,
    ).intent,
    o = offer();
  expect(rankOffers([o], i, now)).toHaveLength(1);
  expect(rankOffers([{ ...o, amount: '5000.00' }], i, now)).toHaveLength(0);
  expect(rankOffers([{ ...o, currency: 'USD' }], i, now)).toHaveLength(0);
  expect(offerProblems({ ...o, baggage: [] }, { ...i, baggage: 'CHECKED' }, now)).not.toHaveLength(
    0,
  );
  expect(rankOffers([], i, now)).toEqual([]);
});
it('fails closed when provider missing or live token supplied', () => {
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '0');
  expect(() => configuredDuffel()).toThrow('disabled');
  expect(() => new DuffelTest('duffel_live_invalid')).toThrow('test credentials');
  vi.unstubAllEnvs();
});
export function rawFixture() {
  return {
    id: 'off_fixture',
    live_mode: false,
    expires_at: '2099-01-01T00:00:00Z',
    total_amount: '4900.00',
    total_currency: 'INR',
    passengers: [{ id: 'pas_fixture' }],
    conditions: null,
    slices: [
      {
        duration: 'PT2H',
        segments: [
          {
            origin: { iata_code: 'BLR' },
            destination: { iata_code: 'BOM' },
            departing_at: '2026-11-21T08:00:00',
            arriving_at: '2026-11-21T10:00:00',
            duration: 'PT2H',
            marketing_carrier: { name: 'Synthetic fixture' },
            marketing_carrier_flight_number: 'ZZ001',
            passengers: [{ baggages: [] }],
          },
        ],
      },
    ],
  };
}
it('Duffel adapter consumes fixtures, refreshes, submits test balance and rejects partial/timeout/live responses', async () => {
  const raw = rawFixture();
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: { offers: [raw] } }))
    .mockResolvedValueOnce(Response.json({ data: raw }))
    .mockResolvedValueOnce(
      Response.json({ data: { id: 'ord_fixture', live_mode: false } }, { status: 201 }),
    )
    .mockResolvedValueOnce(new Response('', { status: 202 }));
  const p = new DuffelTest('duffel_test_fixture', fetcher),
    i = updateIntent(initialState(now), 'from BLR to BOM this Saturday', now).intent;
  const offers = await p.search(i);
  expect(offers[0].source).toBe('DUFFEL_TEST');
  const refreshed = await p.refresh(offers[0].id);
  await p.create(refreshed, 'AVERY');
  const payload = JSON.parse(fetcher.mock.calls[2][1]!.body as string);
  expect(payload.data.payments).toEqual([{ type: 'balance', amount: '4900.00', currency: 'INR' }]);
  expect(payload.data.passengers[0].email).toBe('avery@example.invalid');
  await expect(p.create(refreshed, 'AVERY')).rejects.toMatchObject({ code: 'PROVIDER_UNCERTAIN' });
  expect(() => normalizeOffer({ ...raw, live_mode: true })).toThrow();
  const timeout = new DuffelTest(
    'duffel_test_fixture',
    vi.fn().mockRejectedValue(new Error('timeout')),
  );
  await expect(timeout.create(refreshed, 'AVERY')).rejects.toMatchObject({
    code: 'PROVIDER_UNCERTAIN',
  });
});

it('verifies retrieved order identity, passenger, itinerary, payment and environment using raw provider fixtures', async () => {
  const raw = rawFixture(),
    o = normalizeOffer(raw);
  const valid = {
    id: 'ord_fixture',
    live_mode: false,
    booking_reference: 'FIXTURE',
    total_amount: o.amount,
    total_currency: o.currency,
    cancelled_at: null,
    payment_status: { awaiting_payment: false },
    documents: [{ type: 'electronic_ticket', unique_identifier: 'TEST_DOCUMENT' }],
    slices: raw.slices,
    passengers: [{ given_name: 'Avery', family_name: 'Example' }],
  };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ data: valid }));
  const p = new DuffelTest('duffel_test_fixture', fetcher);
  expect((await p.retrieve('ord_fixture', o, 'AVERY')).documents).toHaveLength(1);
  for (const patch of [
    { live_mode: true },
    { total_amount: '9999.00' },
    { payment_status: { awaiting_payment: true } },
    { booking_reference: null },
    { passengers: [{ given_name: 'Another', family_name: 'Example' }] },
    { slices: [] },
  ]) {
    fetcher.mockResolvedValueOnce(Response.json({ data: { ...valid, ...patch } }));
    await expect(p.retrieve('ord_fixture', o, 'AVERY')).rejects.toBeDefined();
  }
});
it('reconciliation filters by offer and never posts another order on no result or duplicates', async () => {
  const o = normalizeOffer(rawFixture()),
    fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(
        Response.json({
          data: [
            { id: 'one', live_mode: false },
            { id: 'two', live_mode: false },
          ],
        }),
      );
  const p = new DuffelTest('duffel_test_fixture', fetcher);
  expect(await p.reconcile(o, 'AVERY')).toBeNull();
  await expect(p.reconcile(o, 'AVERY')).rejects.toMatchObject({ code: 'MULTIPLE_ORDERS' });
  expect(
    fetcher.mock.calls.every(
      ([url, init]) => String(url).includes('offer_id=off_fixture') && init?.method === 'GET',
    ),
  ).toBe(true);
});
it('restores booking history and immutable approval in a backup without activating monitoring', async () => {
  const { exportBackup, restoreEmpty } = await import('../src/server/backup');
  const p = provider(),
    { a, checkout } = await ready(p);
  await approveBooking(db, a, checkout.id, checkout.payload_hash, p, now);
  const backup = await exportBackup(db),
    restored = await createLocalDatabase();
  try {
    await restoreEmpty(restored, JSON.parse(JSON.stringify(backup)));
    const rows = await restored.as(a, (tx) =>
      tx.query('select status,result from passenger_booking_attempts'),
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].status).toBe('CONFIRMED');
  } finally {
    await restored.close();
  }
});

it('RLS prevents travelers from inserting fabricated confirmed provider results', async () => {
  const p = provider(),
    { a, checkout } = await ready(p);
  const approvalId = randomUUID();
  await db.as(a, (tx) =>
    tx.query(
      'insert into passenger_booking_approvals(id,checkout_id,user_id,workspace_id,payload_hash) values($1,$2,$3,$4,$5)',
      [approvalId, checkout.id, a.id, a.workspaceId, checkout.payload_hash],
    ),
  );
  await expect(
    db.as(a, (tx) =>
      tx.query(
        "insert into passenger_booking_attempts(id,approval_id,user_id,workspace_id,offer_id,status,result) values($1,$2,$3,$4,$5,'CONFIRMED',$6)",
        [
          randomUUID(),
          approvalId,
          a.id,
          a.workspaceId,
          checkout.offer.id,
          JSON.stringify(order(checkout.offer)),
        ],
      ),
    ),
  ).rejects.toBeDefined();
});

it('rejects international segments, impossible times and an offer expiring during refresh', async () => {
  const i = updateIntent(initialState(now), 'from BLR to BOM this Saturday', now).intent,
    o = offer();
  expect(
    offerProblems({ ...o, segments: [{ ...o.segments[0], origin: 'DXB' }] }, i, now).join(' '),
  ).toContain('domestic');
  expect(
    offerProblems(
      { ...o, segments: [{ ...o.segments[0], arrivingAt: '2026-11-21T07:00:00' }] },
      i,
      now,
    ).join(' '),
  ).toContain('impossible');
  const p = provider(o),
    { a, checkout } = await ready(p);
  const clock = vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValue(7201000);
  try {
    await expect(
      approveBooking(db, a, checkout.id, checkout.payload_hash, p, now),
    ).rejects.toMatchObject({ code: 'OFFER_CHANGED' });
    expect(p.create).not.toHaveBeenCalled();
  } finally {
    clock.mockRestore();
  }
});
