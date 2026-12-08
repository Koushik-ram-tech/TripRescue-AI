import { z } from 'zod';
export const flightStatus = z.enum(['SCHEDULED', 'DELAYED', 'CANCELLED', 'DEPARTED', 'ARRIVED']);
export const sourceMode = z.enum(['SIMULATED', 'TEST_DATA', 'LIVE']);
export const tripInput = z
  .object({
    label: z.string().trim().min(2).max(80),
    flightNumber: z.string().regex(/^[A-Z0-9]{2,3}[ -]?\d{1,4}$/),
    origin: z.string().regex(/^[A-Z]{3}$/),
    destination: z.string().regex(/^[A-Z]{3}$/),
    departure: z.iso.datetime({ offset: true }),
    arrival: z.iso.datetime({ offset: true }),
    domestic: z.boolean(),
    carrierCountry: z.string().length(2),
    codeshare: z.boolean().default(false),
    connection: z.boolean().default(false),
    mode: sourceMode.default('SIMULATED'),
    maxPrice: z.number().int().nonnegative().max(1000000).nullable().default(null),
    latestArrival: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .refine((v) => v.origin !== v.destination, {
    message: 'Departure and arrival airports must differ.',
  })
  .refine((v) => Date.parse(v.arrival) > Date.parse(v.departure), {
    message: 'Arrival must follow departure.',
  });
export const factsInput = z.object({
  noticeAt: z.iso.datetime({ offset: true }).nullable(),
  cause: z.enum(['UNKNOWN', 'AIRLINE', 'EXTRAORDINARY']),
  bookingChannel: z.enum(['UNKNOWN', 'AIRLINE', 'OTA']),
});
export type Facts = z.infer<typeof factsInput>;
export const observationInput = z.object({
  tripId: z.uuid(),
  externalId: z.string().min(1).max(120),
  status: flightStatus,
  observedAt: z.iso.datetime({ offset: true }),
  source: z.enum(['MockFlightProvider', 'Aviationstack', 'SyntheticScheduler']),
  mode: sourceMode,
});
export type Observation = z.infer<typeof observationInput>;
export type Actor = {
  id: string;
  workspaceId: string;
  role: 'admin' | 'agent_operator' | 'viewer';
  label: string;
};
export type Trip = z.infer<typeof tripInput> & {
  id: string;
  workspace_id: string;
  status: z.infer<typeof flightStatus>;
  observed_at: string | null;
  created_at: string;
};
export type CaseStatus =
  'OPEN' | 'NEEDS_INFORMATION' | 'UNDER_REVIEW' | 'AWAITING_APPROVAL' | 'FOLLOW_UP' | 'RESOLVED';
export type Case = {
  id: string;
  trip_id: string;
  workspace_id: string;
  status: CaseStatus;
  facts: Facts;
  assessment: Assessment | null;
  created_at: string;
  updated_at: string;
  version: number;
};
export type Citation = {
  id: string;
  title: string;
  clause: string;
  revision: string;
  url: string;
  effectiveDate: string;
  summary: string;
};
export type Assessment = {
  decision: 'NEEDS_INFORMATION' | 'REVIEW_REQUIRED' | 'POTENTIALLY_APPLICABLE';
  missing: string[];
  explanation: string;
  citations: Citation[];
};
export type Option = {
  id: string;
  origin: string;
  destination: string;
  departure: string;
  arrival: string;
  stops: number;
  price: number | null;
  expiresAt: string;
  mode: 'SIMULATED' | 'TEST_DATA';
  source: string;
};
export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

// SerpApi Google Flights display types (research results, not bookable offers)
export type SerpApiSegment = {
  origin: string;
  originName: string;
  destination: string;
  destinationName: string;
  departureTime: string; // "YYYY-MM-DD HH:MM" airport local
  arrivalTime: string;
  duration: number; // minutes
  airline: string;
  airlineLogo: string | null;
  flightNumber: string;
  airplane: string | null;
  travelClass: string;
  legroom: string | null;
  extensions: string[]; // includes baggage info
  oftenDelayed: boolean;
};

export type SerpApiLayover = {
  airport: string;
  airportName: string;
  duration: number; // minutes
  overnight: boolean;
};

export type SerpApiFlightResult = {
  preferenceWarnings?: string[];
  id: string; // generated hash
  flights: SerpApiSegment[];
  layovers: SerpApiLayover[];
  totalDuration: number; // minutes
  stops: number;
  price: number | null; // INR
  currency: 'INR';
  rank: 'best' | 'other';
  airlineLogo: string | null;
  carbonEmissions: {
    thisFlightKg: number;
    typicalKg: number;
    differencePercent: number;
  } | null;
  source: 'SERPAPI_FLIGHTS';
  observedAt: string;
  departureToken: string | null;
  googleFlightsUrl: string | null;
};
