import { describe, it, expect } from 'vitest';
import { assess, rankOptions, syntheticOptions, lookInConditions } from '../src/domain/policy';
import { tripInput, type Trip, type Facts } from '../src/lib/types';
const now = new Date('2026-11-15T06:00:00Z');
const trip: Trip = {
  id: '30000000-0000-4000-8000-000000000001',
  workspace_id: '10000000-0000-4000-8000-000000000001',
  label: 'Synthetic',
  flightNumber: 'TR101',
  origin: 'BLR',
  destination: 'DEL',
  departure: '2026-11-15T16:00:00Z',
  arrival: '2026-11-15T18:45:00Z',
  domestic: true,
  carrierCountry: 'IN',
  codeshare: false,
  connection: false,
  mode: 'SIMULATED',
  status: 'CANCELLED',
  observed_at: now.toISOString(),
  created_at: now.toISOString(),
  maxPrice: null,
  latestArrival: null,
};
const facts: Facts = {
  noticeAt: '2026-11-15T05:00:00Z',
  cause: 'AIRLINE',
  bookingChannel: 'AIRLINE',
};
describe('conservative policy assessment', () => {
  it.each([
    { domestic: false },
    { carrierCountry: 'GB' },
    { codeshare: true },
    { connection: true },
  ])('routes unsupported itinerary %j to review', (change) =>
    expect(assess({ ...trip, ...change }, facts, now).decision).toBe('REVIEW_REQUIRED'),
  );
  it('requires notification, cause and booking channel', () =>
    expect(
      assess(trip, { noticeAt: null, cause: 'UNKNOWN', bookingChannel: 'UNKNOWN' }, now).missing,
    ).toHaveLength(3));
  it('rejects a future notification timestamp', () =>
    expect(assess(trip, { ...facts, noticeAt: '2026-11-16T00:00:00Z' }, now).decision).toBe(
      'REVIEW_REQUIRED',
    ));
  it('requires human review of extraordinary circumstances', () =>
    expect(assess(trip, { ...facts, cause: 'EXTRAORDINARY' }, now).decision).toBe(
      'REVIEW_REQUIRED',
    ));
  it('does not turn complete facts into a guaranteed entitlement', () => {
    const a = assess(trip, facts, now);
    expect(a.decision).toBe('POTENTIALLY_APPLICABLE');
    expect(a.citations).toHaveLength(2);
    expect(a).not.toHaveProperty('compensation');
  });
  it('flags stale or absent evidence', () => {
    expect(assess({ ...trip, observed_at: '2026-11-15T05:00:00Z' }, facts, now).decision).toBe(
      'REVIEW_REQUIRED',
    );
    expect(assess({ ...trip, observed_at: null }, facts, now).decision).toBe('REVIEW_REQUIRED');
  });
  it('uses delay references for a delayed flight', () =>
    expect(assess({ ...trip, status: 'DELAYED' }, facts, now).citations[0].clause).toBe('3.4'));
  it('does not treat status reversal as an active cancellation', () =>
    expect(assess({ ...trip, status: 'SCHEDULED' }, facts, now).decision).toBe('REVIEW_REQUIRED'));
});
describe('recovery ranking', () => {
  const options = syntheticOptions(trip, now);
  it('returns deterministic, visibly synthetic alternatives', () => {
    const ranked = rankOptions(trip, options, now);
    expect(ranked).toHaveLength(3);
    expect(ranked.every((o) => o.mode === 'SIMULATED')).toBe(true);
    expect(ranked[0].id).toBe('option-1');
  });
  it('rejects expired offers and routes that do not match', () =>
    expect(
      rankOptions(
        trip,
        [
          { ...options[0], expiresAt: now.toISOString() },
          { ...options[1], origin: 'BOM' },
        ],
        now,
      ),
    ).toHaveLength(0));
  it('does not assume an unknown price fits a hard budget', () => {
    const results = rankOptions({ ...trip, maxPrice: 5500 }, options, now);
    expect(results).toHaveLength(1);
    expect(results[0].price).toBe(5400);
  });
  it('enforces arrival deadline and direct-flight restriction', () =>
    expect(
      rankOptions({ ...trip, latestArrival: '2026-11-15T17:00:00Z' }, options, now),
    ).toHaveLength(0));
  it('does not insert synthetic inventory into a live case', () =>
    expect(syntheticOptions({ ...trip, mode: 'LIVE' }, now)).toHaveLength(0));
  it('handles arrival after midnight using absolute instants', () => {
    const result = rankOptions(
      trip,
      [
        {
          ...options[0],
          departure: '2026-11-15T23:00:00+05:30',
          arrival: '2026-11-16T01:30:00+05:30',
        },
      ],
      now,
    );
    expect(result).toHaveLength(1);
  });
  it('rejects impossible chronology and connecting suggestions', () =>
    expect(
      rankOptions(
        trip,
        [
          { ...options[0], arrival: options[0].departure },
          { ...options[1], stops: 1 },
        ],
        now,
      ),
    ).toHaveLength(0));
});
describe('unactivated look-in condition checker', () => {
  const x = {
    channel: 'AIRLINE_WEBSITE',
    domestic: true,
    carrierCountry: 'IN',
    bookedAt: '2026-11-01T00:00:00Z',
    departure: '2026-11-08T00:00:00Z',
    requestedAt: '2026-11-03T00:00:00Z',
  };
  it('handles exact 48-hour and seven-day boundaries', () =>
    expect(lookInConditions(x)).toBe('CONDITIONS_MET'));
  it('excludes just beyond 48 hours', () =>
    expect(lookInConditions({ ...x, requestedAt: '2026-11-03T00:00:00.001Z' })).toBe('EXCLUDED'));
  it('excludes domestic departures less than seven days from booking', () =>
    expect(lookInConditions({ ...x, departure: '2026-11-07T23:59:59Z' })).toBe('EXCLUDED'));
  it('requires fifteen days for international flights', () =>
    expect(lookInConditions({ ...x, domestic: false })).toBe('EXCLUDED'));
  it('does not grant the direct website option to OTA bookings', () =>
    expect(lookInConditions({ ...x, channel: 'OTA' })).toBe('EXCLUDED'));
  it('routes foreign carriers and impossible timestamps to review', () => {
    expect(lookInConditions({ ...x, carrierCountry: 'US' })).toBe('REVIEW_REQUIRED');
    expect(lookInConditions({ ...x, requestedAt: '2026-10-30T00:00:00Z' })).toBe('REVIEW_REQUIRED');
  });
  it('requires missing facts rather than guessing', () =>
    expect(lookInConditions({ ...x, bookedAt: 'invalid' })).toBe('NEEDS_INFORMATION'));
});
describe('input boundary', () => {
  it('rejects identical origin/destination and backwards arrivals', () => {
    expect(tripInput.safeParse({ ...trip, origin: 'DEL' }).success).toBe(false);
    expect(tripInput.safeParse({ ...trip, arrival: '2026-11-14T00:00:00Z' }).success).toBe(false);
  });
});
