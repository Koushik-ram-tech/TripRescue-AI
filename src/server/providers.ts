import { z } from 'zod';
import { AppError, type Trip, type Observation, type Option } from '../lib/types';
import { providerEnabled } from '../lib/config';
import type { Database } from './db';
import { reserve, cached, cache } from './budgets';
export async function fetchJson(url: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(10000), redirect: 'error' });
  } catch {
    throw new AppError(
      'PROVIDER_UNAVAILABLE',
      'Provider unavailable or timed out. No successful action was recorded.',
      503,
    );
  }
  if (!response.ok)
    throw new AppError(
      response.status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_ERROR',
      `Provider returned HTTP ${response.status}.`,
      response.status === 429 ? 429 : 502,
    );
  try {
    return await response.json();
  } catch {
    throw new AppError('PROVIDER_SCHEMA', 'Provider returned invalid JSON.', 502);
  }
}
export async function aviationStatus(db: Database, trip: Trip): Promise<Observation> {
  if (trip.mode !== 'LIVE')
    throw new AppError(
      'MODE_MISMATCH',
      'Live status checks require a LIVE trip. Synthetic trips stay synthetic.',
    );
  if (!providerEnabled('AVIATIONSTACK_API_KEY'))
    throw new AppError(
      'NOT_CONFIGURED',
      'Aviationstack is not enabled on a confirmed free account.',
      503,
    );
  const cacheKey = `aviationstack:${trip.flightNumber}:${trip.departure.slice(0, 10)}`;
  const hit = await cached<Observation>(db, cacheKey);
  if (hit) return { ...hit, tripId: trip.id };
  await reserve(db, 'Aviationstack', 80);
  const u = new URL('https://api.aviationstack.com/v1/flights');
  u.searchParams.set('access_key', process.env.AVIATIONSTACK_API_KEY!);
  u.searchParams.set('flight_iata', trip.flightNumber.replace(/\s/g, ''));
  u.searchParams.set('flight_date', trip.departure.slice(0, 10));
  const body = z
    .object({
      error: z.unknown().optional(),
      data: z
        .array(
          z.object({
            flight_date: z.string(),
            flight_status: z.string(),
            departure: z.object({ iata: z.string(), delay: z.number().nullable().optional() }),
            arrival: z.object({ iata: z.string() }),
            flight: z.object({ iata: z.string().nullable() }),
          }),
        )
        .optional(),
    })
    .parse(await fetchJson(u.toString()));
  if (body.error)
    throw new AppError('PROVIDER_ERROR', 'The provider rejected this status request.', 502);
  const f = body.data?.find(
    (x) =>
      x.flight_date === trip.departure.slice(0, 10) &&
      x.departure.iata === trip.origin &&
      x.arrival.iata === trip.destination &&
      x.flight.iata === trip.flightNumber.replace(/\s/g, ''),
  );
  if (!f)
    throw new AppError(
      'NO_COVERAGE',
      'No matching flight returned. India coverage is not confirmed for this itinerary.',
      404,
    );
  const mapping: Record<string, Observation['status']> = {
    scheduled: 'SCHEDULED',
    active: 'DEPARTED',
    landed: 'ARRIVED',
    cancelled: 'CANCELLED',
  };
  const status =
    f.flight_status === 'scheduled' && (f.departure.delay ?? 0) > 0
      ? 'DELAYED'
      : mapping[f.flight_status];
  if (!status) throw new AppError('UNKNOWN_STATUS', 'Provider status needs manual review.', 409);
  // API receipt time is not proof of upstream freshness. It is labeled as such in the UI.
  const observedAt = new Date().toISOString();
  const result: Observation = {
    tripId: trip.id,
    externalId: `${f.flight_date}:${trip.flightNumber}:${status}:${observedAt}`,
    status,
    observedAt,
    source: 'Aviationstack',
    mode: 'LIVE',
  };
  await cache(db, cacheKey, result);
  return result;
}
export async function amadeusSearch(db: Database, trip: Trip): Promise<Option[]> {
  if (!providerEnabled('AMADEUS_CLIENT_ID') || !process.env.AMADEUS_CLIENT_SECRET)
    throw new AppError(
      'NOT_CONFIGURED',
      'Amadeus development credentials are not configured.',
      503,
    );
  const key = `amadeus:${trip.origin}:${trip.destination}:${trip.departure.slice(0, 10)}`;
  const hit = await cached<Option[]>(db, key);
  if (hit) return hit;
  await reserve(db, 'Amadeus-test', 40);
  const token = z
    .object({ access_token: z.string() })
    .parse(
      await fetchJson('https://test.api.amadeus.com/v1/security/oauth2/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: process.env.AMADEUS_CLIENT_ID!,
          client_secret: process.env.AMADEUS_CLIENT_SECRET!,
        }),
      }),
    );
  const u = new URL('https://test.api.amadeus.com/v2/shopping/flight-offers');
  for (const [k, v] of Object.entries({
    originLocationCode: trip.origin,
    destinationLocationCode: trip.destination,
    departureDate: trip.departure.slice(0, 10),
    adults: '1',
    nonStop: 'true',
    currencyCode: 'INR',
    max: '3',
  }))
    u.searchParams.set(k, v);
  const body = await fetchJson(u.toString(), {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  const result = normalizeTestOffers(body);
  await cache(db, key, result, 5);
  return result;
}
const indianAirports = new Set([
  'BLR',
  'DEL',
  'BOM',
  'HYD',
  'MAA',
  'CCU',
  'COK',
  'GOI',
  'GOX',
  'PNQ',
  'AMD',
]);
export function airportInstant(at: string, airport: string) {
  if (!indianAirports.has(airport))
    throw new AppError(
      'TIMEZONE_REVIEW_REQUIRED',
      'Airport time-zone mapping is not verified for this test offer.',
      409,
    );
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(at))
    throw new AppError('PROVIDER_SCHEMA', 'Unexpected provider local timestamp.', 502);
  const instant = new Date(`${at}+05:30`);
  if (Number.isNaN(instant.getTime()))
    throw new AppError('PROVIDER_SCHEMA', 'Invalid provider timestamp.', 502);
  return instant.toISOString();
}
export function normalizeTestOffers(body: unknown): Option[] {
  const point = z.object({ iataCode: z.string(), at: z.string() });
  const parsed = z
    .object({
      data: z.array(
        z.object({
          id: z.string(),
          price: z.object({ currency: z.string(), total: z.string() }),
          itineraries: z.array(
            z.object({ segments: z.array(z.object({ departure: point, arrival: point })) }),
          ),
        }),
      ),
    })
    .parse(body);
  return parsed.data.flatMap((o) => {
    if (o.itineraries.length !== 1 || o.itineraries[0].segments.length !== 1) return [];
    const segment = o.itineraries[0].segments[0];
    const price = Number(o.price.total);
    return [
      {
        id: `amadeus-test-${o.id}`,
        origin: segment.departure.iataCode,
        destination: segment.arrival.iataCode,
        departure: airportInstant(segment.departure.at, segment.departure.iataCode),
        arrival: airportInstant(segment.arrival.at, segment.arrival.iataCode),
        stops: 0,
        price: o.price.currency === 'INR' && Number.isFinite(price) && price >= 0 ? price : null,
        expiresAt: new Date(Date.now() + 5 * 60000).toISOString(),
        mode: 'TEST_DATA' as const,
        source: 'Amadeus development environment · cached test data',
      },
    ];
  });
}
