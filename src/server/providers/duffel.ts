import { z } from 'zod';
import { AppError } from '../../lib/types';
import {
  offerSchema,
  personas,
  type FlightOffer,
  type Persona,
  type VerifiedOrder,
} from '../../domain/flight';
import type { TravelIntent } from '../../domain/travel-intent';
export interface FlightProvider {
  search(intent: TravelIntent): Promise<FlightOffer[]>;
  refresh(id: string): Promise<FlightOffer>;
  create(offer: FlightOffer, persona: Persona): Promise<string>;
  retrieve(id: string, offer: FlightOffer, persona: Persona): Promise<VerifiedOrder>;
  reconcile(offer: FlightOffer, persona: Persona): Promise<VerifiedOrder | null>;
}
export const duffelEnabled = () =>
  process.env.FREE_PROVIDERS_CONFIRMED === '1' &&
  !!process.env.DUFFEL_ACCESS_TOKEN?.startsWith('duffel_test_');
const airport = z.object({ iata_code: z.string() });
const rawOffer = z.object({
  id: z.string(),
  live_mode: z.literal(false),
  expires_at: z.string(),
  total_amount: z.string(),
  total_currency: z.string(),
  passengers: z.array(z.object({ id: z.string() })).length(1),
  conditions: z.record(z.string(), z.unknown()).nullable(),
  slices: z
    .array(
      z.object({
        duration: z.string().nullable(),
        segments: z
          .array(
            z.object({
              origin: airport,
              destination: airport,
              departing_at: z.string(),
              arriving_at: z.string(),
              duration: z.string().nullable(),
              marketing_carrier: z.object({ name: z.string() }),
              marketing_carrier_flight_number: z.string(),
              passengers: z
                .array(
                  z.object({
                    baggages: z.array(
                      z.object({ type: z.string(), quantity: z.number().int().nonnegative() }),
                    ),
                  }),
                )
                .length(1),
            }),
          )
          .min(1),
      }),
    )
    .length(1),
});
export function normalizeOffer(input: unknown): FlightOffer {
  const o = rawOffer.parse(input),
    slice = o.slices[0];
  return offerSchema.parse({
    id: o.id,
    source: 'DUFFEL_TEST',
    liveMode: false,
    observedAt: new Date().toISOString(),
    expiresAt: o.expires_at,
    amount: o.total_amount,
    currency: o.total_currency,
    passengerId: o.passengers[0].id,
    duration: slice.duration,
    conditions: o.conditions,
    segments: slice.segments.map((s) => ({
      origin: s.origin.iata_code,
      destination: s.destination.iata_code,
      departingAt: s.departing_at,
      arrivingAt: s.arriving_at,
      carrier: s.marketing_carrier.name,
      flight: s.marketing_carrier_flight_number,
      duration: s.duration,
    })),
    baggage: slice.segments.flatMap((s, n) =>
      s.passengers[0].baggages.map((b) => ({ segment: n, ...b })),
    ),
  });
}
export class DuffelTest implements FlightProvider {
  constructor(
    private readonly token = process.env.DUFFEL_ACCESS_TOKEN ?? '',
    private readonly fetcher: typeof fetch = fetch,
  ) {
    if (!token.startsWith('duffel_test_'))
      throw new AppError(
        'PROVIDER_DISABLED',
        'Duffel test credentials are missing. No provider search or booking was performed.',
        503,
      );
  }
  private async call(path: string, body?: unknown): Promise<unknown> {
    let r: Response;
    try {
      r = await this.fetcher(`https://api.duffel.com${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Duffel-Version': 'v2',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify({ data: body }),
        signal: AbortSignal.timeout(25000),
      });
    } catch {
      throw new AppError(
        'PROVIDER_UNCERTAIN',
        'Provider response unavailable. Booking requests must be reconciled, never retried.',
        502,
      );
    }
    if (r.status === 202)
      throw new AppError(
        'PROVIDER_UNCERTAIN',
        'Provider processing is pending. Reconcile the attempt; do not create another order.',
        502,
      );
    if (!r.ok)
      throw new AppError(
        'PROVIDER_ERROR',
        `Duffel test request failed (HTTP ${r.status}). No substitute offers were generated.`,
        502,
      );
    return z.object({ data: z.unknown() }).parse(await r.json()).data;
  }
  async search(i: TravelIntent) {
    const result = z.object({ offers: z.array(z.unknown()) }).parse(
      await this.call('/air/offer_requests?return_offers=true', {
        slices: [{ origin: i.origin, destination: i.destination, departure_date: i.departureDate }],
        passengers: [{ type: 'adult' }],
        cabin_class: 'economy',
        supplier_timeout: 15000,
      }),
    );
    return result.offers.map(normalizeOffer);
  }
  async refresh(id: string) {
    return normalizeOffer(await this.call(`/air/offers/${encodeURIComponent(id)}`));
  }
  async create(o: FlightOffer, persona: Persona) {
    const result = z.object({ id: z.string(), live_mode: z.literal(false) }).parse(
      await this.call('/air/orders', {
        type: 'instant',
        selected_offers: [o.id],
        passengers: [{ id: o.passengerId, ...personas[persona] }],
        payments: [{ type: 'balance', amount: o.amount, currency: o.currency }],
      }),
    );
    return result.id;
  }
  async retrieve(id: string, o: FlightOffer, persona: Persona): Promise<VerifiedOrder> {
    const raw = z
      .object({
        id: z.string(),
        live_mode: z.literal(false),
        booking_reference: z.string().nullable(),
        total_amount: z.string(),
        total_currency: z.string(),
        cancelled_at: z.string().nullable(),
        payment_status: z.object({ awaiting_payment: z.boolean() }),
        documents: z.array(z.object({ type: z.string(), unique_identifier: z.string() })),
        slices: z.array(
          z.object({
            segments: z.array(
              z.object({
                origin: airport,
                destination: airport,
                departing_at: z.string(),
                arriving_at: z.string(),
              }),
            ),
          }),
        ),
        passengers: z.array(z.object({ given_name: z.string(), family_name: z.string() })),
      })
      .parse(await this.call(`/air/orders/${encodeURIComponent(id)}`));
    const segments = raw.slices.flatMap((s) => s.segments);
    if (
      raw.id !== id ||
      !raw.booking_reference ||
      raw.passengers.length !== 1 ||
      raw.passengers[0].given_name !== personas[persona].given_name ||
      raw.passengers[0].family_name !== personas[persona].family_name ||
      raw.cancelled_at ||
      raw.payment_status.awaiting_payment ||
      raw.total_amount !== o.amount ||
      raw.total_currency !== o.currency ||
      segments.length !== o.segments.length ||
      segments.some(
        (s, n) =>
          s.origin.iata_code !== o.segments[n].origin ||
          s.destination.iata_code !== o.segments[n].destination ||
          s.departing_at !== o.segments[n].departingAt ||
          s.arriving_at !== o.segments[n].arrivingAt,
      )
    )
      throw new AppError(
        'ORDER_UNVERIFIED',
        'Provider order could not be verified against the approved itinerary and total. Manual reconciliation required.',
        409,
      );
    return {
      id: raw.id,
      offerId: o.id,
      source: 'DUFFEL_TEST',
      liveMode: false,
      bookingReference: raw.booking_reference,
      amount: raw.total_amount,
      currency: raw.total_currency,
      documents: raw.documents.map((d) => ({
        type: d.type,
        uniqueIdentifier: d.unique_identifier,
      })),
      verifiedAt: new Date().toISOString(),
      monitoring: 'PREPARED_NOT_ACTIVE',
    };
  }
  async reconcile(o: FlightOffer, persona: Persona) {
    const orders = z
      .array(z.object({ id: z.string(), live_mode: z.literal(false) }))
      .parse(await this.call(`/air/orders?offer_id=${encodeURIComponent(o.id)}&limit=2`));
    if (orders.length > 1)
      throw new AppError(
        'MULTIPLE_ORDERS',
        'Multiple provider orders require manual investigation. No new order will be created.',
        409,
      );
    return orders.length === 1 ? this.retrieve(orders[0].id, o, persona) : null;
  }
}
export function configuredDuffel(): FlightProvider {
  if (!duffelEnabled())
    throw new AppError(
      'PROVIDER_DISABLED',
      'Duffel test search is disabled or unconfigured. No offers or bookings have been generated.',
      503,
    );
  return new DuffelTest();
}
