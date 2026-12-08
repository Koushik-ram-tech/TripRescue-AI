import { z } from 'zod';
import { airports, type TravelIntent } from './travel-intent';
export const segmentSchema = z.object({
  origin: z.string(),
  destination: z.string(),
  departingAt: z.string(),
  arrivingAt: z.string(),
  carrier: z.string(),
  flight: z.string(),
  duration: z.string().nullable(),
});
export const offerSchema = z.object({
  id: z.string(),
  source: z.literal('DUFFEL_TEST'),
  liveMode: z.literal(false),
  observedAt: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  segments: z.array(segmentSchema).min(1),
  duration: z.string().nullable(),
  passengerId: z.string(),
  baggage: z.array(
    z.object({ segment: z.number(), type: z.string(), quantity: z.number().int().nonnegative() }),
  ),
  conditions: z.record(z.string(), z.unknown()).nullable(),
});
export type FlightOffer = z.infer<typeof offerSchema>;
export function amountMinor(amount: string) {
  const [a, b = ''] = amount.split('.');
  return BigInt(a) * 100n + BigInt(b.padEnd(2, '0'));
}
export function offerProblems(o: FlightOffer, i: TravelIntent, now = new Date()): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(Date.parse(o.expiresAt)) || Date.parse(o.expiresAt) <= now.getTime())
    errors.push('Offer expired. Search again.');
  const instant = (value: string) =>
    Date.parse(value + (/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? '' : '+05:30'));
  let precedingArrival = now.getTime();
  for (const segment of o.segments) {
    if (![segment.origin, segment.destination].every((code) => airports.some((a) => a[0] === code)))
      errors.push('Only supported domestic airport segments are accepted in this slice.');
    const departure = instant(segment.departingAt),
      arrival = instant(segment.arrivingAt);
    if (
      !Number.isFinite(departure) ||
      !Number.isFinite(arrival) ||
      departure <= precedingArrival ||
      arrival <= departure
    )
      errors.push('Offer contains a past or impossible segment/connection time.');
    precedingArrival = arrival;
  }
  const first = o.segments[0],
    last = o.segments.at(-1)!;
  if (
    first.origin !== i.origin ||
    last.destination !== i.destination ||
    first.departingAt.slice(0, 10) !== i.departureDate
  )
    errors.push('Offer does not match the requested itinerary.');
  if (
    i.budget !== null &&
    (o.currency !== i.currency ||
      (i.budgetStrict
        ? amountMinor(o.amount) >= amountMinor(i.budget.toFixed(2))
        : amountMinor(o.amount) > amountMinor(i.budget.toFixed(2))))
  )
    errors.push('Offer does not satisfy the verified INR budget.');
  const hour = Number(first.departingAt.slice(11, 13));
  const ranges = {
    ANY: [0, 24],
    MORNING: [6, 12],
    AFTERNOON: [12, 17],
    EVENING: [17, 21],
    NIGHT: [21, 24],
  };
  const [start, end] = ranges[i.timing];
  if (!Number.isFinite(hour) || hour < start || hour >= end)
    errors.push('Departure is outside the requested time window.');
  if (
    i.baggage === 'CHECKED' &&
    o.segments.some(
      (_, n) => !o.baggage.some((b) => b.segment === n && b.type === 'checked' && b.quantity > 0),
    )
  )
    errors.push('Checked baggage is not verified for every segment.');
  return errors;
}
export function rankOffers(offers: FlightOffer[], i: TravelIntent, now = new Date()) {
  return offers
    .filter((o) => !offerProblems(o, i, now).length)
    .sort((a, b) => {
      if (i.nonstop && (a.segments.length === 1) !== (b.segments.length === 1))
        return a.segments.length === 1 ? -1 : 1;
      // Never compare nominal prices across currencies or invent FX conversion.
      if (a.currency === b.currency && amountMinor(a.amount) !== amountMinor(b.amount))
        return amountMinor(a.amount) < amountMinor(b.amount) ? -1 : 1;
      return (
        a.segments.length - b.segments.length ||
        a.segments.at(-1)!.arrivingAt.localeCompare(b.segments.at(-1)!.arrivingAt)
      );
    });
}
export const personas = {
  AVERY: {
    title: 'mr',
    gender: 'm',
    given_name: 'Avery',
    family_name: 'Example',
    born_on: '1995-01-01',
    email: 'avery@example.invalid',
    phone_number: '+12025550123',
  },
  ROBIN: {
    title: 'ms',
    gender: 'f',
    given_name: 'Robin',
    family_name: 'Example',
    born_on: '1996-02-02',
    email: 'robin@example.invalid',
    phone_number: '+12025550124',
  },
} as const;
export const personaSchema = z.enum(['AVERY', 'ROBIN']);
export type Persona = z.infer<typeof personaSchema>;
export type VerifiedOrder = {
  id: string;
  offerId: string;
  source: 'DUFFEL_TEST';
  liveMode: false;
  bookingReference: string | null;
  amount: string;
  currency: string;
  documents: { type: string; uniqueIdentifier: string }[];
  verifiedAt: string;
  monitoring: 'PREPARED_NOT_ACTIVE';
};
