import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  AppError,
  type SerpApiFlightResult,
  type SerpApiSegment,
  type SerpApiLayover,
} from '../../lib/types';
import { serpApiEnabled } from '../../lib/config';
import type { TravelIntent } from '../../domain/travel-intent';
import type { Database } from '../db';
import { reserve, cached, cache, rateLimit } from '../budgets';

// ─── SerpApi Google Flights configuration ───────────────────────────────
// Credentials are server-side only. Never exposed in logs, responses, or client output.

const SERPAPI_BASE = 'https://serpapi.com/search';
const SEARCH_TIMEOUT_MS = 15000;

// Conservative monthly budget — App cap remains 80; the configured free plan advertises 250 searches/month.
const MONTHLY_BUDGET = 80;
const CACHE_MINUTES = 30; // Cache results for 30 minutes to reduce API calls.

// ─── Zod schemas for SerpApi Google Flights response ────────────────────

const airportSchema = z.object({
  name: z.string().default(''),
  id: z.string().default(''),
  time: z.string().default(''),
});

const segmentSchema = z.object({
  departure_airport: airportSchema,
  arrival_airport: airportSchema,
  duration: z.number().default(0),
  airplane: z.string().nullable().optional(),
  airline: z.string().default('Unknown'),
  airline_logo: z.string().nullable().optional(),
  travel_class: z.string().default('Economy'),
  flight_number: z.string().default(''),
  legroom: z.string().nullable().optional(),
  extensions: z.array(z.string()).default([]),
  often_delayed_by_over_30_min: z.boolean().optional().default(false),
});

const layoverSchema = z.object({
  name: z.string().default(''),
  id: z.string().default(''),
  duration: z.number().default(0),
  overnight: z.boolean().optional().default(false),
});

const carbonSchema = z
  .object({
    this_flight: z.number().optional(),
    typical_for_this_route: z.number().optional(),
    difference_percent: z.number().optional(),
  })
  .optional()
  .nullable();

const flightGroupSchema = z.object({
  flights: z.array(segmentSchema).min(1),
  layovers: z.array(layoverSchema).default([]),
  total_duration: z.number().default(0),
  price: z.number().nullable().optional(),
  type: z.string().optional(),
  airline_logo: z.string().nullable().optional(),
  carbon_emissions: carbonSchema,
  departure_token: z.string().nullable().optional(),
});

const responseSchema = z.object({
  search_metadata: z
    .object({
      id: z.string().optional(),
      status: z.string().optional(),
      google_flights_url: z.string().optional(),
    })
    .optional(),
  search_parameters: z.record(z.string(), z.unknown()).optional(),
  best_flights: z.array(flightGroupSchema).default([]),
  other_flights: z.array(flightGroupSchema).default([]),
  error: z.string().optional(),
  price_insights: z
    .object({
      lowest_price: z.number().optional(),
      price_level: z.string().optional(),
      typical_price_range: z.array(z.number()).optional(),
    })
    .optional()
    .nullable(),
});

// ─── Mapping helpers ────────────────────────────────────────────────────

function cabinClass(cabin: TravelIntent['cabin']): number {
  const map: Record<string, number> = {
    ECONOMY: 1,
    PREMIUM_ECONOMY: 2,
    BUSINESS: 3,
    FIRST: 4,
  };
  return map[cabin] ?? 1;
}

function stops(nonstop: boolean): number {
  // 0 = any number of stops, 1 = nonstop only
  return nonstop ? 1 : 0;
}

function hashGroup(group: z.infer<typeof flightGroupSchema>, rank: string, index: number): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        rank,
        index,
        flights: group.flights.map((f) => ({
          fn: f.flight_number,
          dep: f.departure_airport.time,
          arr: f.arrival_airport.time,
        })),
        price: group.price,
      }),
    )
    .digest('hex')
    .slice(0, 16);
}

function normalizeSegment(s: z.infer<typeof segmentSchema>): SerpApiSegment {
  return {
    origin: s.departure_airport.id,
    originName: s.departure_airport.name,
    destination: s.arrival_airport.id,
    destinationName: s.arrival_airport.name,
    departureTime: s.departure_airport.time,
    arrivalTime: s.arrival_airport.time,
    duration: s.duration,
    airline: s.airline,
    airlineLogo: s.airline_logo ?? null,
    flightNumber: s.flight_number,
    airplane: s.airplane ?? null,
    travelClass: s.travel_class,
    legroom: s.legroom ?? null,
    extensions: s.extensions,
    oftenDelayed: s.often_delayed_by_over_30_min ?? false,
  };
}

function normalizeLayover(l: z.infer<typeof layoverSchema>): SerpApiLayover {
  return {
    airport: l.id,
    airportName: l.name,
    duration: l.duration,
    overnight: l.overnight ?? false,
  };
}

function normalizeGroup(
  g: z.infer<typeof flightGroupSchema>,
  rank: 'best' | 'other',
  index: number,
  googleFlightsUrl: string | null,
): SerpApiFlightResult {
  return {
    id: `serpapi-${rank}-${hashGroup(g, rank, index)}`,
    flights: g.flights.map(normalizeSegment),
    layovers: g.layovers.map(normalizeLayover),
    totalDuration: g.total_duration,
    stops: Math.max(0, g.flights.length - 1),
    price: typeof g.price === 'number' && g.price > 0 ? g.price : null,
    currency: 'INR',
    rank,
    airlineLogo: g.airline_logo ?? g.flights[0]?.airline_logo ?? null,
    carbonEmissions: g.carbon_emissions
      ? {
          thisFlightKg: Math.round((g.carbon_emissions.this_flight ?? 0) / 1000),
          typicalKg: Math.round((g.carbon_emissions.typical_for_this_route ?? 0) / 1000),
          differencePercent: g.carbon_emissions.difference_percent ?? 0,
        }
      : null,
    source: 'SERPAPI_FLIGHTS',
    observedAt: new Date().toISOString(),
    departureToken: g.departure_token ?? null,
    googleFlightsUrl,
  };
}

// ─── Ranking ────────────────────────────────────────────────────────────

function timeHour(localTime: string): number {
  // "YYYY-MM-DD HH:MM" → extract hour
  const match = localTime.match(/\d{2}:\d{2}$/);
  return match ? Number(match[0].split(':')[0]) : -1;
}

function matchesTiming(result: SerpApiFlightResult, timing: TravelIntent['timing']): boolean {
  if (timing === 'ANY') return true;
  const hour = timeHour(result.flights[0]?.departureTime ?? '');
  if (hour < 0) return false;
  const ranges: Record<string, [number, number]> = {
    MORNING: [6, 12],
    AFTERNOON: [12, 17],
    EVENING: [17, 21],
    NIGHT: [21, 24],
  };
  const [start, end] = ranges[timing] ?? [0, 24];
  return hour >= start && hour < end;
}

export function rankSerpApiResults(
  results: SerpApiFlightResult[],
  intent: TravelIntent,
): SerpApiFlightResult[] {
  return results
    .map((r) => ({
      ...r,
      preferenceWarnings: [
        ...(!matchesTiming(r, intent.timing)
          ? ['Departure is outside your requested time preference; shown as an alternative.']
          : []),
        ...(intent.nonstop && r.stops > 0
          ? ['This itinerary has stops and does not match your nonstop preference.']
          : []),
        ...(intent.baggage === 'CHECKED'
          ? [
              'Checked baggage allowance is not verified; confirm it with the airline before booking.',
            ]
          : []),
      ],
    }))
    .filter((r) => {
      if (r.currency !== intent.currency) return false;
      const first = r.flights[0],
        last = r.flights.at(-1);
      if (
        !first ||
        !last ||
        first.origin !== intent.origin ||
        last.destination !== intent.destination ||
        first.departureTime.slice(0, 10) !== intent.departureDate
      )
        return false;
      if (r.flights.some((leg, n) => n > 0 && r.flights[n - 1].destination !== leg.origin))
        return false;
      // Never silently relax strict budget constraints
      if (
        intent.budget !== null &&
        (r.price === null ||
          (intent.budgetStrict ? r.price >= intent.budget : r.price > intent.budget))
      )
        return false;
      return true;
    })
    .sort((a, b) => {
      // 1. Timing preference match first
      const aMatch = matchesTiming(a, intent.timing) ? 0 : 1;
      const bMatch = matchesTiming(b, intent.timing) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;

      // 2. Budget compliance (within budget first)
      if (intent.budget !== null && !intent.budgetStrict) {
        const aOver = a.price !== null && a.price > intent.budget ? 1 : 0;
        const bOver = b.price !== null && b.price > intent.budget ? 1 : 0;
        if (aOver !== bOver) return aOver - bOver;
      }

      // 3. Nonstop preference
      if (intent.nonstop && a.stops !== b.stops) return a.stops - b.stops;

      // 4. Best flights before other flights
      if (a.rank !== b.rank) return a.rank === 'best' ? -1 : 1;

      // 5. Price (lower first, null last)
      const aPrice = a.price ?? Infinity;
      const bPrice = b.price ?? Infinity;
      if (aPrice !== bPrice) return aPrice - bPrice;

      // 6. Duration (shorter first)
      return a.totalDuration - b.totalDuration;
    });
}

// ─── Search function ────────────────────────────────────────────────────

export type SerpApiSearchResult = {
  results: SerpApiFlightResult[];
  googleFlightsUrl: string | null;
  priceInsights: {
    lowestPrice: number | null;
    priceLevel: string | null;
    typicalRange: [number, number] | null;
  } | null;
  searchParams: Record<string, string>;
  resultCount: number;
  cached: boolean;
};

export async function searchGoogleFlights(
  db: Database,
  intent: TravelIntent,
  fetcher: typeof fetch = fetch,
): Promise<SerpApiSearchResult> {
  if (!serpApiEnabled())
    throw new AppError(
      'NOT_CONFIGURED',
      'SerpApi is not configured. Set SERPAPI_API_KEY in your .env.local file.',
      503,
    );

  if (!intent.origin || !intent.destination || !intent.departureDate)
    throw new AppError(
      'INTENT_INCOMPLETE',
      'Origin, destination and departure date are required for flight research.',
      422,
    );

  const searchParams: Record<string, string> = {
    engine: 'google_flights',
    departure_id: intent.origin,
    arrival_id: intent.destination,
    outbound_date: intent.departureDate,
    currency: intent.currency,
    hl: 'en',
    gl: 'in',
    type: '2', // one-way (type 2)
    adults: String(intent.passengers),
    travel_class: String(cabinClass(intent.cabin)),
    stops: String(stops(intent.nonstop)),
  };

  if (intent.tripType === 'RETURN' && intent.returnDate) {
    searchParams.type = '1'; // round trip
    searchParams.return_date = intent.returnDate;
  }

  // Check cache first
  const cacheKey = `serpapi:${Object.entries(searchParams)
    .sort()
    .map(([k, v]) => `${k}=${v}`)
    .join('&')}`;
  const hit = await cached<SerpApiSearchResult>(db, cacheKey);
  if (hit) return { ...hit, cached: true };

  // Rate limiting
  await rateLimit(db, 'serpapi-search', 10); // max 10 per minute

  // Monthly budget enforcement
  await reserve(db, 'serpapi-flights', MONTHLY_BUDGET);

  // Build URL with API key (server-side only, never logged)
  const url = new URL(SERPAPI_BASE);
  for (const [k, v] of Object.entries(searchParams)) url.searchParams.set(k, v);
  url.searchParams.set('api_key', process.env.SERPAPI_API_KEY!);

  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
      redirect: 'error',
    });
  } catch {
    throw new AppError(
      'PROVIDER_UNAVAILABLE',
      'SerpApi is unavailable or timed out. No flight results were fabricated.',
      503,
    );
  }

  if (!response.ok) {
    if (response.status === 429)
      throw new AppError(
        'PROVIDER_RATE_LIMIT',
        'SerpApi rate limit reached. Try again later.',
        429,
      );
    throw new AppError(
      'PROVIDER_ERROR',
      `SerpApi returned HTTP ${response.status}. No results were invented.`,
      502,
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await response.json();
  } catch {
    throw new AppError('PROVIDER_SCHEMA', 'SerpApi returned invalid JSON.', 502);
  }

  const parsed = responseSchema.parse(rawBody);

  if (parsed.error) throw new AppError('PROVIDER_ERROR', `SerpApi error: ${parsed.error}`, 502);

  const googleFlightsUrl = parsed.search_metadata?.google_flights_url ?? null;

  // Normalize results — never invent flights if none returned
  const best = parsed.best_flights.map((g, i) => normalizeGroup(g, 'best', i, googleFlightsUrl));
  const other = parsed.other_flights.map((g, i) => normalizeGroup(g, 'other', i, googleFlightsUrl));
  const allResults = [...best, ...other];

  const priceInsights = parsed.price_insights
    ? {
        lowestPrice: parsed.price_insights.lowest_price ?? null,
        priceLevel: parsed.price_insights.price_level ?? null,
        typicalRange:
          parsed.price_insights.typical_price_range?.length === 2
            ? (parsed.price_insights.typical_price_range as [number, number])
            : null,
      }
    : null;

  const result: SerpApiSearchResult = {
    results: allResults,
    googleFlightsUrl,
    priceInsights,
    searchParams,
    resultCount: allResults.length,
    cached: false,
  };

  // Cache results
  if (allResults.length > 0) await cache(db, cacheKey, result, CACHE_MINUTES);

  return result;
}

// ─── Verification helper ────────────────────────────────────────────────

/** Verify SerpApi connectivity without consuming a search credit.
 *  Uses a lightweight locations endpoint or a minimal test query. */
export async function verifySerpApiKey(
  fetcher: typeof fetch = fetch,
): Promise<{ verified: boolean; error?: string }> {
  if (!serpApiEnabled()) return { verified: false, error: 'SERPAPI_API_KEY is not set.' };
  try {
    const url = new URL('https://serpapi.com/account');
    url.searchParams.set('api_key', process.env.SERPAPI_API_KEY!);
    const r = await fetcher(url.toString(), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { verified: false, error: `HTTP ${r.status}` };
    z.object({
      plan_id: z.string().optional(),
      plan_name: z.string().optional(),
      searches_per_month: z.number().optional(),
      total_searches_left: z.number().optional(),
    })
      .passthrough()
      .parse(await r.json());
    return {
      verified: true,
      error: undefined,
    };
  } catch (e) {
    return { verified: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}
