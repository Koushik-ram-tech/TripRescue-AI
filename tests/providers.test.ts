import { afterEach, describe, it, expect, vi } from 'vitest';
import { airportInstant, normalizeTestOffers, fetchJson } from '../src/server/providers';
afterEach(() => vi.unstubAllGlobals());
describe('provider boundary', () => {
  it('normalizes Indian local timestamps without using the host time zone', () =>
    expect(airportInstant('2026-11-16T01:30:00', 'DEL')).toBe('2026-11-15T20:00:00.000Z'));
  it('refuses unknown airport zones', () =>
    expect(() => airportInstant('2026-11-16T01:30:00', 'JFK')).toThrow('time-zone mapping'));
  it('labels Amadeus data as test inventory with explicit source', () => {
    const result = normalizeTestOffers({
      data: [
        {
          id: '1',
          price: { currency: 'INR', total: '5500' },
          itineraries: [
            {
              segments: [
                {
                  departure: { iataCode: 'BLR', at: '2026-11-16T23:00:00' },
                  arrival: { iataCode: 'DEL', at: '2026-11-17T01:30:00' },
                },
              ],
            },
          ],
        },
      ],
    });
    expect(result[0]).toMatchObject({
      mode: 'TEST_DATA',
      price: 5500,
      departure: '2026-11-16T17:30:00.000Z',
      arrival: '2026-11-16T20:00:00.000Z',
    });
  });
  it('does not report provider rate limiting as success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 429 })),
    );
    await expect(fetchJson('https://provider.example')).rejects.toMatchObject({
      code: 'PROVIDER_RATE_LIMIT',
      status: 429,
    });
  });
  it('handles provider timeout without invented results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('sensitive URL must not escape');
      }),
    );
    await expect(fetchJson('https://provider.example')).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
  });
  it('rejects malformed JSON and missing offer structures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('bad-json')),
    );
    await expect(fetchJson('https://provider.example')).rejects.toMatchObject({
      code: 'PROVIDER_SCHEMA',
    });
    expect(() => normalizeTestOffers({ data: [{ id: 'broken' }] })).toThrow();
  });
});
