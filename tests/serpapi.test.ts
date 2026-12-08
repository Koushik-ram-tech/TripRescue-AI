import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  searchGoogleFlights,
  rankSerpApiResults,
  verifySerpApiKey,
} from '../src/server/providers/serpapi';
import type { SerpApiFlightResult } from '../src/lib/types';
import { createLocalDatabase } from '../src/server/db';
import type { TravelIntent } from '../src/domain/travel-intent';

const now = new Date('2026-11-17T05:00:00Z');

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function intent(overrides: Partial<TravelIntent> = {}): TravelIntent {
  return {
    origin: 'BLR',
    destination: 'DEL',
    departureDate: '2026-11-27',
    returnDate: null,
    budget: 8000,
    budgetStrict: false,
    currency: 'INR',
    timing: 'ANY',
    passengers: 1,
    tripType: 'ONE_WAY',
    cabin: 'ECONOMY',
    nonstop: false,
    baggage: 'UNSPECIFIED',
    ...overrides,
  };
}

function serpApiResponse(overrides: Record<string, unknown> = {}) {
  return {
    search_metadata: {
      id: 'test-search-id',
      status: 'Success',
      google_flights_url: 'https://www.google.com/travel/flights?tfs=test',
    },
    search_parameters: {
      engine: 'google_flights',
      departure_id: 'BLR',
      arrival_id: 'DEL',
    },
    best_flights: [
      {
        flights: [
          {
            departure_airport: {
              name: 'Kempegowda International Airport',
              id: 'BLR',
              time: '2026-11-27 06:00',
            },
            arrival_airport: {
              name: 'Indira Gandhi International Airport',
              id: 'DEL',
              time: '2026-11-27 08:45',
            },
            duration: 165,
            airplane: 'Airbus A320neo',
            airline: 'IndiGo',
            airline_logo: 'https://logo.example/indigo.png',
            travel_class: 'Economy',
            flight_number: '6E 2135',
            legroom: '29 in',
            extensions: ['Below average legroom (29 in)', '1 carry-on bag'],
            often_delayed_by_over_30_min: false,
          },
        ],
        layovers: [],
        total_duration: 165,
        price: 4356,
        type: 'One way',
        airline_logo: 'https://logo.example/indigo.png',
        carbon_emissions: {
          this_flight: 115000,
          typical_for_this_route: 120000,
          difference_percent: -4,
        },
        departure_token: 'token-123',
      },
    ],
    other_flights: [
      {
        flights: [
          {
            departure_airport: {
              name: 'Kempegowda International Airport',
              id: 'BLR',
              time: '2026-11-27 14:00',
            },
            arrival_airport: {
              name: 'Indira Gandhi International Airport',
              id: 'DEL',
              time: '2026-11-27 16:30',
            },
            duration: 150,
            airplane: 'Boeing 737',
            airline: 'Air India',
            travel_class: 'Economy',
            flight_number: 'AI 503',
            legroom: '31 in',
            extensions: ['Average legroom (31 in)', '1 checked bag included'],
          },
        ],
        layovers: [],
        total_duration: 150,
        price: 5890,
        type: 'One way',
        carbon_emissions: {
          this_flight: 120000,
          typical_for_this_route: 120000,
          difference_percent: 0,
        },
      },
    ],
    price_insights: {
      lowest_price: 3950,
      price_level: 'low',
      typical_price_range: [4200, 6800],
    },
    ...overrides,
  };
}

function result(overrides: Partial<SerpApiFlightResult> = {}): SerpApiFlightResult {
  return {
    id: 'serpapi-best-test',
    flights: [
      {
        origin: 'BLR',
        originName: 'Kempegowda International Airport',
        destination: 'DEL',
        destinationName: 'Indira Gandhi International Airport',
        departureTime: '2026-11-27 06:00',
        arrivalTime: '2026-11-27 08:45',
        duration: 165,
        airline: 'IndiGo',
        airlineLogo: null,
        flightNumber: '6E 2135',
        airplane: 'Airbus A320neo',
        travelClass: 'Economy',
        legroom: '29 in',
        extensions: [],
        oftenDelayed: false,
      },
    ],
    layovers: [],
    totalDuration: 165,
    stops: 0,
    price: 4356,
    currency: 'INR',
    rank: 'best',
    airlineLogo: null,
    carbonEmissions: null,
    source: 'SERPAPI_FLIGHTS',
    observedAt: now.toISOString(),
    departureToken: null,
    googleFlightsUrl: null,
    ...overrides,
  };
}

describe('SerpApi adapter', () => {
  it('throws NOT_CONFIGURED when SERPAPI_API_KEY is missing', async () => {
    vi.stubEnv('SERPAPI_API_KEY', '');
    const db = await createLocalDatabase();
    try {
      await expect(searchGoogleFlights(db, intent())).rejects.toMatchObject({
        code: 'NOT_CONFIGURED',
      });
    } finally {
      await db.close();
    }
  });

  it('throws INTENT_INCOMPLETE when origin/destination/date is missing', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      await expect(searchGoogleFlights(db, intent({ origin: null }))).rejects.toMatchObject({
        code: 'INTENT_INCOMPLETE',
      });
      await expect(searchGoogleFlights(db, intent({ destination: null }))).rejects.toMatchObject({
        code: 'INTENT_INCOMPLETE',
      });
      await expect(searchGoogleFlights(db, intent({ departureDate: null }))).rejects.toMatchObject({
        code: 'INTENT_INCOMPLETE',
      });
    } finally {
      await db.close();
    }
  });

  it('handles provider timeout without fabricating results', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(async () => {
        throw new Error('network timeout');
      }) as unknown as typeof fetch;
      await expect(searchGoogleFlights(db, intent(), fetcher)).rejects.toMatchObject({
        code: 'PROVIDER_UNAVAILABLE',
      });
    } finally {
      await db.close();
    }
  });

  it('handles provider rate limit error', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(
        async () => new Response('{}', { status: 429 }),
      ) as unknown as typeof fetch;
      await expect(searchGoogleFlights(db, intent(), fetcher)).rejects.toMatchObject({
        code: 'PROVIDER_RATE_LIMIT',
        status: 429,
      });
    } finally {
      await db.close();
    }
  });

  it('handles provider HTTP error without inventing flights', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(
        async () => new Response('{}', { status: 500 }),
      ) as unknown as typeof fetch;
      await expect(searchGoogleFlights(db, intent(), fetcher)).rejects.toMatchObject({
        code: 'PROVIDER_ERROR',
        status: 502,
      });
    } finally {
      await db.close();
    }
  });

  it('handles malformed JSON from provider', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(
        async () => new Response('not-json', { status: 200 }),
      ) as unknown as typeof fetch;
      await expect(searchGoogleFlights(db, intent(), fetcher)).rejects.toMatchObject({
        code: 'PROVIDER_SCHEMA',
      });
    } finally {
      await db.close();
    }
  });

  it('normalizes Google Flights response with best and other flights', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(async () =>
        Response.json(serpApiResponse()),
      ) as unknown as typeof fetch;
      const result = await searchGoogleFlights(db, intent(), fetcher);
      expect(result.resultCount).toBe(2);
      expect(result.googleFlightsUrl).toBe('https://www.google.com/travel/flights?tfs=test');
      expect(result.results[0].source).toBe('SERPAPI_FLIGHTS');
      expect(result.results[0].price).toBe(4356);
      expect(result.results[0].flights[0].airline).toBe('IndiGo');
      expect(result.results[0].flights[0].flightNumber).toBe('6E 2135');
      expect(result.results[0].stops).toBe(0);
      expect(result.results[1].price).toBe(5890);
      expect(result.results[1].flights[0].airline).toBe('Air India');
      expect(result.priceInsights?.lowestPrice).toBe(3950);
      // Verify API key was included in URL but not leaked to response
      const calledUrl = String((fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
      expect(calledUrl).toContain('api_key=test-key-123');
      expect(JSON.stringify(result)).not.toContain('test-key-123');
    } finally {
      await db.close();
    }
  });

  it('returns empty results when no flights match without fabricating', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(async () =>
        Response.json(serpApiResponse({ best_flights: [], other_flights: [] })),
      ) as unknown as typeof fetch;
      const result = await searchGoogleFlights(db, intent(), fetcher);
      expect(result.resultCount).toBe(0);
      expect(result.results).toEqual([]);
    } finally {
      await db.close();
    }
  });

  it('handles SerpApi error field in response', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key-123');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(async () =>
        Response.json({ error: 'Invalid API key', best_flights: [], other_flights: [] }),
      ) as unknown as typeof fetch;
      await expect(searchGoogleFlights(db, intent(), fetcher)).rejects.toMatchObject({
        code: 'PROVIDER_ERROR',
      });
    } finally {
      await db.close();
    }
  });

  it('never exposes API key in response or errors', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'secret-serpapi-key-do-not-leak');
    const db = await createLocalDatabase();
    try {
      const fetcher = vi.fn(
        async () => new Response('timeout', { status: 503 }),
      ) as unknown as typeof fetch;
      try {
        await searchGoogleFlights(db, intent(), fetcher);
      } catch (e) {
        expect(String(e)).not.toContain('secret-serpapi-key-do-not-leak');
        expect(JSON.stringify(e)).not.toContain('secret-serpapi-key-do-not-leak');
      }
    } finally {
      await db.close();
    }
  });
});

describe('SerpApi ranking', () => {
  it('filters results exceeding strict budget', () => {
    const i = intent({ budget: 5000, budgetStrict: true });
    const results = [
      result({ id: 'a', price: 4500 }),
      result({ id: 'b', price: 5000 }), // strict: price >= budget → excluded
      result({ id: 'c', price: 6000 }),
    ];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].id).toBe('a');
  });

  it('excludes over-budget results for inclusive budget limits', () => {
    const i = intent({ budget: 5000, budgetStrict: false });
    const results = [result({ id: 'over', price: 6000 }), result({ id: 'under', price: 4000 })];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked[0].id).toBe('under');
    expect(ranked).toHaveLength(1);
  });

  it('ranks morning flights first when timing is MORNING', () => {
    const i = intent({ timing: 'MORNING' });
    const results = [
      result({
        id: 'afternoon',
        flights: [{ ...result().flights[0], departureTime: '2026-11-27 14:00' }],
      }),
      result({
        id: 'morning',
        flights: [{ ...result().flights[0], departureTime: '2026-11-27 08:00' }],
      }),
    ];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked[0].id).toBe('morning');
  });

  it('ranks nonstop first when nonstop is preferred', () => {
    const i = intent({ nonstop: true });
    const results = [
      result({ id: 'with-stop', stops: 1, price: 3000 }),
      result({ id: 'nonstop', stops: 0, price: 4000 }),
    ];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked[0].id).toBe('nonstop');
  });

  it('ranks best flights before other flights', () => {
    const i = intent();
    const results = [
      result({ id: 'other', rank: 'other', price: 3000 }),
      result({ id: 'best', rank: 'best', price: 3000 }),
    ];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked[0].id).toBe('best');
  });

  it('sorts by price within same rank', () => {
    const i = intent();
    const results = [
      result({ id: 'expensive', rank: 'best', price: 6000 }),
      result({ id: 'cheap', rank: 'best', price: 3000 }),
    ];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked[0].id).toBe('cheap');
  });

  it('keeps unknown prices only when no budget constraint exists', () => {
    const i = intent({ budget: null });
    const results = [
      result({ id: 'no-price', price: null }),
      result({ id: 'has-price', price: 5000 }),
    ];
    const ranked = rankSerpApiResults(results, i);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].id).toBe('has-price');
  });

  it('returns empty array for empty input without fabricating', () => {
    expect(rankSerpApiResults([], intent())).toEqual([]);
  });
});

describe('SerpApi key verification', () => {
  it('returns not verified when key is missing', async () => {
    vi.stubEnv('SERPAPI_API_KEY', '');
    const result = await verifySerpApiKey();
    expect(result.verified).toBe(false);
  });

  it('verifies key with account endpoint', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'test-key');
    const fetcher = vi.fn(async () =>
      Response.json({
        plan_id: 'free',
        plan_name: 'Free',
        searches_per_month: 100,
        total_searches_left: 80,
      }),
    ) as unknown as typeof fetch;
    const result = await verifySerpApiKey(fetcher);
    expect(result.verified).toBe(true);
    // Key should be in URL but not in result
    expect(String((fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0])).toContain(
      'api_key=test-key',
    );
  });

  it('handles verification failure', async () => {
    vi.stubEnv('SERPAPI_API_KEY', 'bad-key');
    const fetcher = vi.fn(
      async () => new Response('Unauthorized', { status: 401 }),
    ) as unknown as typeof fetch;
    const result = await verifySerpApiKey(fetcher);
    expect(result.verified).toBe(false);
    expect(result.error).toContain('401');
  });
});

it('rejects missing and over-budget fares for strict and inclusive budget constraints', () => {
  for (const budgetStrict of [true, false]) {
    expect(
      rankSerpApiResults(
        [result({ price: null }), result({ price: 9000 })],
        intent({ budget: 8000, budgetStrict }),
      ),
    ).toEqual([]);
  }
  expect(
    rankSerpApiResults([result({ price: 8000 })], intent({ budget: 8000, budgetStrict: false })),
  ).toHaveLength(1);
  expect(
    rankSerpApiResults([result({ price: 8000 })], intent({ budget: 8000, budgetStrict: true })),
  ).toHaveLength(0);
});
it('explains timing alternatives without inventing a preference match', () => {
  const ranked = rankSerpApiResults([result()], intent({ timing: 'EVENING' }));
  expect(ranked[0].preferenceWarnings).toEqual([
    'Departure is outside your requested time preference; shown as an alternative.',
  ]);
});

it('qualifies provider picks that violate nonstop and baggage preferences', () => {
  const ranked = rankSerpApiResults(
    [result({ rank: 'best', stops: 1 })],
    intent({ nonstop: true, baggage: 'CHECKED' }),
  );
  expect(ranked[0].preferenceWarnings).toEqual([
    'This itinerary has stops and does not match your nonstop preference.',
    'Checked baggage allowance is not verified; confirm it with the airline before booking.',
  ]);
});
it('does not admit unknown fares or incompatible currency into a budget-constrained list', () => {
  const wrongCurrency = { ...result(), currency: 'USD' } as unknown as SerpApiFlightResult;
  expect(rankSerpApiResults([result({ price: null }), wrongCurrency], intent())).toEqual([]);
});

it('excludes wrong routes, dates and disconnected itineraries instead of calling them matches', () => {
  const base = result();
  const bad = [
    result({ flights: [{ ...base.flights[0], origin: 'BOM' }] }),
    result({ flights: [{ ...base.flights[0], departureTime: '2026-11-28 06:00' }] }),
    result({
      flights: [
        { ...base.flights[0], destination: 'MAA' },
        { ...base.flights[0], origin: 'HYD' },
      ],
    }),
  ];
  expect(rankSerpApiResults(bad, intent())).toEqual([]);
  expect(rankSerpApiResults([base], intent())).toHaveLength(1);
});
