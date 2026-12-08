import type { Assessment, Citation, Facts, Trip, Option } from '../lib/types';
const url =
  'https://www.dgca.gov.in/digigov-portal/Upload?attachId=we1PSlOuQhYdHcwKKrm7ew%3D%3D&flag=iframeAttachView';
export const citations: Citation[] = [
  {
    id: 'dgca-m4-r4-3.3',
    title: 'DGCA CAR · Section 3, Series M, Part IV',
    clause: '3.3',
    revision: 'Rev. 4 · 25 Jan 2023',
    effectiveDate: '2023-02-15',
    url,
    summary:
      'Cancellation review requires notice timing and the applicable conditions; cancellation alone does not establish compensation.',
  },
  {
    id: 'dgca-m4-r4-1.4',
    title: 'DGCA CAR · Section 3, Series M, Part IV',
    clause: '1.4–1.5',
    revision: 'Rev. 4 · 25 Jan 2023',
    effectiveDate: '2023-02-15',
    url,
    summary:
      'Extraordinary circumstances and specified causes can exclude compensation; verify the evidence and applicability.',
  },
  {
    id: 'dgca-m4-r4-3.4',
    title: 'DGCA CAR · Section 3, Series M, Part IV',
    clause: '3.4',
    revision: 'Rev. 4 · 25 Jan 2023',
    effectiveDate: '2023-02-15',
    url,
    summary:
      'Delay assistance depends on the documented waiting time, flight duration, and other applicable conditions.',
  },
];
export function assess(trip: Trip, facts: Facts, now = new Date()): Assessment {
  const refs = [citations[trip.status === 'DELAYED' ? 2 : 0], citations[1]];
  const review = (explanation: string): Assessment => ({
    decision: 'REVIEW_REQUIRED',
    missing: [],
    explanation,
    citations: refs,
  });
  if (!trip.domestic || trip.carrierCountry !== 'IN' || trip.codeshare || trip.connection)
    return review(
      'This itinerary needs specialist review. Domestic single-flight rules are not applied automatically.',
    );
  if (trip.mode === 'LIVE')
    return review(
      'Provider receipt time does not establish upstream freshness. Verify the flight status and timestamp with the airline before relying on this assessment.',
    );
  if (!['CANCELLED', 'DELAYED'].includes(trip.status))
    return review(
      'The latest status does not confirm an active cancellation or delay. Reconcile the evidence before proceeding.',
    );
  if (!trip.observed_at || now.getTime() - Date.parse(trip.observed_at) > 15 * 60000)
    return review(
      'Flight evidence is stale or missing. Refresh status before relying on this assessment.',
    );
  const missing: string[] = [];
  if (!facts.noticeAt) missing.push('Passenger notification time');
  else if (Date.parse(facts.noticeAt) > now.getTime())
    return review('Notification time is in the future. Correct the case facts.');
  if (facts.cause === 'UNKNOWN') missing.push('Documented disruption cause');
  if (facts.bookingChannel === 'UNKNOWN') missing.push('Booking channel');
  if (missing.length)
    return {
      decision: 'NEEDS_INFORMATION',
      missing,
      explanation:
        'Collect the missing evidence before assessing passenger options. No compensation amount has been determined.',
      citations: refs,
    };
  if (facts.cause === 'EXTRAORDINARY')
    return review(
      'Possible extraordinary circumstances require evidence review. Do not promise compensation; review assistance and refund options separately.',
    );
  return {
    decision: 'POTENTIALLY_APPLICABLE',
    missing: [],
    explanation:
      'Relevant provisions have been identified for operator review. Airline offers, contact records, actual notice, and policy applicability still need verification. No entitlement or compensation amount is guaranteed.',
    citations: refs,
  };
}
export function rankOptions(trip: Trip, options: Option[], now = new Date()): Option[] {
  return options
    .filter(
      (o) =>
        o.origin === trip.origin &&
        o.destination === trip.destination &&
        Date.parse(o.departure) > now.getTime() &&
        Date.parse(o.arrival) > Date.parse(o.departure) &&
        Date.parse(o.expiresAt) > now.getTime() &&
        o.stops === 0 &&
        (trip.maxPrice === null || (o.price !== null && o.price <= trip.maxPrice)) &&
        (!trip.latestArrival || Date.parse(o.arrival) <= Date.parse(trip.latestArrival)),
    )
    .sort(
      (a, b) =>
        Date.parse(a.arrival) - Date.parse(b.arrival) ||
        a.stops - b.stops ||
        (a.price ?? Infinity) - (b.price ?? Infinity) ||
        a.id.localeCompare(b.id),
    );
}
export function syntheticOptions(trip: Trip, now = new Date()): Option[] {
  if (trip.mode !== 'SIMULATED') return [];
  const base = Math.max(Date.parse(trip.departure), now.getTime() + 3600000);
  return [0, 1, 2].map((i) => ({
    id: `option-${i + 1}`,
    origin: trip.origin,
    destination: trip.destination,
    departure: new Date(base + (i + 1) * 3600000).toISOString(),
    arrival: new Date(base + (i + 3.75) * 3600000).toISOString(),
    stops: 0,
    price: [6200, 5400, null][i],
    expiresAt: new Date(now.getTime() + 15 * 60000).toISOString(),
    mode: 'SIMULATED',
    source: 'Synthetic recovery fixture',
  }));
}
// A narrow condition checker, not an entitlement determination. A reviewed current
// refund source is required before exposing this as an activated production rule.
export function lookInConditions(input: {
  channel: string;
  domestic: boolean;
  carrierCountry: string;
  bookedAt: string;
  departure: string;
  requestedAt: string;
}): 'NEEDS_INFORMATION' | 'REVIEW_REQUIRED' | 'EXCLUDED' | 'CONDITIONS_MET' {
  const b = Date.parse(input.bookedAt),
    d = Date.parse(input.departure),
    r = Date.parse(input.requestedAt);
  if ([b, d, r].some(Number.isNaN) || !input.channel || input.channel === 'UNKNOWN')
    return 'NEEDS_INFORMATION';
  if (input.carrierCountry !== 'IN' || d < b || r < b) return 'REVIEW_REQUIRED';
  if (
    input.channel !== 'AIRLINE_WEBSITE' ||
    r - b > 48 * 3600000 ||
    d - b < (input.domestic ? 7 : 15) * 86400000
  )
    return 'EXCLUDED';
  return 'CONDITIONS_MET';
}
