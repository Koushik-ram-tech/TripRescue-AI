import {
  airports,
  intentSchema,
  searchRequest,
  type IntakeState,
  type TravelIntent,
} from '../domain/travel-intent';
import { randomUUID } from 'node:crypto';
import { AppError, type Actor } from '../lib/types';
import { mapTrip } from './engine';
import type { Database } from './db';
import { assess } from '../domain/policy';
import type { Evidence } from './recovery-rag';

// ─── Synthetic Booking Demo ─────────────────────────────────────────────
// Creates a fictional reservation, monitors it with a durable schedule,
// auto-detects simulated cancellation, and triggers recovery.
//
// IMPORTANT:
// - Every reservation is clearly labeled SIMULATED — NOT A REAL AIRLINE TICKET.
// - Real SerpApi results are NEVER passed into the synthetic booking endpoint.
// - Missing SerpApi results are NOT interpreted as cancellations.
// - No real payments, ticket issuance, or external messages.

export type SyntheticReservation = {
  requirements?: TravelIntent; // Confirmed snapshot, never a provider offer.
  label: string;
  flightNumber: string;
  airline: string;
  origin: string;
  originCity: string;
  destination: string;
  destinationCity: string;
  departure: string; // ISO datetime
  arrival: string; // ISO datetime
  passengerName: string;
  pnr: string; // fictional PNR
  ticketNumber: string; // fictional ticket number
  price: number;
  currency: 'INR';
  bookingChannel: 'AIRLINE';
  simulated: true;
  disclaimer: string;
};

export type SyntheticScheduleEvent = {
  step: number;
  delaySeconds: number;
  status: 'SCHEDULED' | 'DELAYED' | 'CANCELLED';
  description: string;
};

export type DemoSession = {
  id: string;
  conversation_id: string;
  trip_id: string;
  case_id: string | null;
  status: string;
  reservation: SyntheticReservation;
  schedule: SyntheticScheduleEvent[];
  current_step: number;
  created_at: string;
  updated_at: string;
  automation?: { status: string; available_at: string; error_code: string | null }[];
};

// ─── Fictional flight generator ─────────────────────────────────────────

const FICTIONAL_AIRLINES = [
  { code: 'SY', name: 'SkyDemo Airways', prefix: 'SY' },
  { code: 'TD', name: 'TripDemo Airlines', prefix: 'TD' },
];

const FICTIONAL_ROUTES = [
  { origin: 'BLR', originCity: 'Bengaluru', destination: 'DEL', destinationCity: 'Delhi' },
  { origin: 'BOM', originCity: 'Mumbai', destination: 'DEL', destinationCity: 'Delhi' },
  { origin: 'DEL', originCity: 'Delhi', destination: 'BLR', destinationCity: 'Bengaluru' },
  { origin: 'HYD', originCity: 'Hyderabad', destination: 'BOM', destinationCity: 'Mumbai' },
  { origin: 'MAA', originCity: 'Chennai', destination: 'BLR', destinationCity: 'Bengaluru' },
];

function generatePNR(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function generateTicketNumber(): string {
  return `SIM-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9999)
    .toString()
    .padStart(4, '0')}`;
}

export function createFictionalReservation(
  now = new Date(),
  requirements?: TravelIntent,
): SyntheticReservation {
  const airline = FICTIONAL_AIRLINES[Math.floor(Math.random() * FICTIONAL_AIRLINES.length)];
  const route = requirements
    ? {
        origin: requirements.origin!,
        originCity: airports.find((a) => a[0] === requirements.origin)![1],
        destination: requirements.destination!,
        destinationCity: airports.find((a) => a[0] === requirements.destination)![1],
      }
    : FICTIONAL_ROUTES[Math.floor(Math.random() * FICTIONAL_ROUTES.length)];
  const flightNum = `${airline.prefix}${100 + Math.floor(Math.random() * 900)}`;

  // Confirmed dates use a fictional local time in the requested window; standalone demos use a future fixture.
  const hour = requirements
    ? { ANY: '12', MORNING: '09', AFTERNOON: '14', EVENING: '18', NIGHT: '22' }[requirements.timing]
    : '12';
  const departureMs = requirements
    ? Math.max(now.getTime(), Date.parse(`${requirements.departureDate}T${hour}:00:00+05:30`))
    : now.getTime() + (2 + Math.random() * 4) * 3600000;
  const departure = new Date(departureMs);
  const arrival = new Date(departureMs + (2 + Math.random()) * 3600000);

  return {
    requirements: requirements ? structuredClone(requirements) : undefined,
    label: `${route.originCity} → ${route.destinationCity} [SIMULATED]`,
    flightNumber: flightNum,
    airline: airline.name,
    origin: route.origin,
    originCity: route.originCity,
    destination: route.destination,
    destinationCity: route.destinationCity,
    departure: departure.toISOString(),
    arrival: arrival.toISOString(),
    passengerName: 'Demo Traveler (FICTIONAL)',
    pnr: generatePNR(),
    ticketNumber: generateTicketNumber(),
    price: 3000 + Math.floor(Math.random() * 7000),
    currency: 'INR',
    bookingChannel: 'AIRLINE' as const,
    simulated: true,
    disclaimer:
      '⚠️ SIMULATED — NOT A REAL AIRLINE TICKET. This reservation is entirely fictional. No airline booking exists. No payment was charged. This is a demonstration of the TripRescue recovery workflow.',
  };
}

// ─── Durable schedule ───────────────────────────────────────────────────
// Synthetic status events at known intervals:
// 1. SCHEDULED (immediately at creation)
// 2. DELAYED (after ~30 seconds)
// 3. CANCELLED (after ~60 seconds) — triggers automatic recovery

export function createSchedule(): SyntheticScheduleEvent[] {
  return [
    {
      step: 0,
      delaySeconds: 0,
      status: 'SCHEDULED',
      description: 'Flight is confirmed and on schedule.',
    },
    {
      step: 1,
      delaySeconds: 30,
      status: 'DELAYED',
      description: 'Flight has been delayed by approximately 2 hours.',
    },
    {
      step: 2,
      delaySeconds: 60,
      status: 'CANCELLED',
      description: 'Flight has been cancelled by the airline. Recovery case will be created.',
    },
  ];
}

// ─── Start a synthetic demo session ─────────────────────────────────────

async function startSyntheticDemoLocked(
  db: Database,
  actor: Actor,
  conversationId: string,
  now = new Date(),
): Promise<DemoSession> {
  // Verify no existing active demo for this conversation
  const existing = await db.as(actor, (tx) =>
    tx.query<DemoSession>('select * from synthetic_demo_sessions where conversation_id=$1', [
      conversationId,
    ]),
  );
  if (existing.rows.length)
    throw new AppError(
      'DEMO_ALREADY_ACTIVE',
      'A synthetic demo is already active for this conversation. Use a new conversation for another demonstration.',
      409,
    );

  const conversation = await db.as(
    actor,
    async (tx) =>
      (
        await tx.query<{ state: IntakeState }>(
          'select state from passenger_conversations where id=$1',
          [conversationId],
        )
      ).rows[0],
  );
  let requirements: TravelIntent | undefined;
  if (conversation.state.confirmed) {
    requirements = intentSchema.parse(conversation.state.intent);
    const prepared = searchRequest({ ...conversation.state, intent: requirements }, now);
    if (prepared.errors.length)
      throw new AppError(
        'INVALID_INTENT',
        'Review and confirm current travel requirements before starting your simulation.',
        422,
      );
  } else if (
    conversation.state.intent.origin ||
    conversation.state.intent.destination ||
    conversation.state.intent.departureDate
  ) {
    throw new AppError(
      'CONFIRM_REQUIRED',
      'Confirm your travel requirements before starting your simulation.',
      409,
    );
  }
  const reservation = createFictionalReservation(now, requirements);
  const schedule = createSchedule();
  const tripId = randomUUID();
  const sessionId = randomUUID();

  // Create the fictional trip using the engine (reuses existing infrastructure)
  await db.owner(async (tx) => {
    // Insert trip directly (bypasses writeAccess check since passenger is 'viewer')
    await tx.query(
      `insert into trips(id,workspace_id,label,flight_number,origin,destination,departure,arrival,
       domestic,carrier_country,codeshare,connection,mode,max_price,latest_arrival)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        tripId,
        actor.workspaceId,
        reservation.label,
        reservation.flightNumber,
        reservation.origin,
        reservation.destination,
        reservation.departure,
        reservation.arrival,
        true, // domestic
        'IN', // carrier country
        false, // codeshare
        false, // connection
        'SIMULATED',
        requirements?.budget ?? null, // confirmed budget, never a live fare
        null, // latestArrival
      ],
    );

    await tx.query(
      'insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,$4,$5)',
      [
        randomUUID(),
        actor.workspaceId,
        actor.id,
        'SYNTHETIC_DEMO_STARTED',
        JSON.stringify({
          sessionId,
          tripId,
          conversationId,
          mode: 'SIMULATED',
          disclaimer: reservation.disclaimer,
        }),
      ],
    );
  });

  // Create the demo session record
  await db.as(actor, (tx) =>
    tx.query(
      `insert into synthetic_demo_sessions(id,conversation_id,user_id,workspace_id,trip_id,status,reservation,schedule,created_at)
       values($1,$2,$3,$4,$5,'ACTIVE',$6,$7,$8)`,
      [
        sessionId,
        conversationId,
        actor.id,
        actor.workspaceId,
        tripId,
        JSON.stringify(reservation),
        JSON.stringify(schedule),
        now.toISOString(),
      ],
    ),
  );

  // Immediately ingest the first SCHEDULED observation
  const firstEvent = schedule[0];
  await db.owner(async (tx) => {
    const obsId = randomUUID();
    await tx.query(
      `insert into observations(id,workspace_id,trip_id,external_id,status,observed_at,source,mode,evidence)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        obsId,
        actor.workspaceId,
        tripId,
        `synthetic-demo-${sessionId}-step-0`,
        'SCHEDULED',
        now.toISOString(),
        'SyntheticScheduler',
        'SIMULATED',
        JSON.stringify({
          step: 0,
          source: 'SyntheticScheduler',
          mode: 'SIMULATED',
          description: firstEvent.description,
        }),
      ],
    );
    await tx.query('update trips set status=$1,observed_at=$2,observation_source=$3 where id=$4', [
      'SCHEDULED',
      now.toISOString(),
      'SyntheticScheduler',
      tripId,
    ]);
  });

  // Enqueue both future observations atomically with the reservation.
  for (const event of schedule.slice(1)) {
    await db.owner((tx) =>
      tx.query(
        `insert into jobs(id,workspace_id,trip_id,created_by,kind,dedupe_key,available_at)
       values($1,$2,$3,$4,'SYNTHETIC_MONITOR',$5,$6) on conflict(dedupe_key) do nothing`,
        [
          randomUUID(),
          actor.workspaceId,
          tripId,
          actor.id,
          `synthetic:${sessionId}:${event.step}`,
          new Date(now.getTime() + event.delaySeconds * 1000).toISOString(),
        ],
      ),
    );
  }

  // Update session step
  await db.owner((tx) =>
    tx.query('update synthetic_demo_sessions set current_step=1,updated_at=now() where id=$1', [
      sessionId,
    ]),
  );

  return (
    await db.as(actor, (tx) =>
      tx.query<DemoSession>('select * from synthetic_demo_sessions where id=$1', [sessionId]),
    )
  ).rows[0];
}

// ─── Advance the synthetic demo (called by worker or poll) ──────────────

async function advanceSyntheticDemoLocked(
  db: Database,
  actor: Actor,
  sessionId: string,
  now = new Date(),
): Promise<{ advanced: boolean; status: string; event?: SyntheticScheduleEvent }> {
  const session = (
    await db.as(actor, (tx) =>
      tx.query<DemoSession>('select * from synthetic_demo_sessions where id=$1', [sessionId]),
    )
  ).rows[0];

  if (!session) throw new AppError('NOT_FOUND', 'Synthetic demo session not found.', 404);
  if (session.status === 'COMPLETED') return { advanced: false, status: 'COMPLETED' };

  const schedule: SyntheticScheduleEvent[] =
    typeof session.schedule === 'string' ? JSON.parse(session.schedule) : session.schedule;
  const currentStep = session.current_step;

  if (currentStep >= schedule.length) return { advanced: false, status: session.status };

  const event = schedule[currentStep];
  const sessionCreatedAt = Date.parse(session.created_at);
  const eventDueAt = sessionCreatedAt + event.delaySeconds * 1000;

  // Don't advance if the event isn't due yet
  if (now.getTime() < eventDueAt) return { advanced: false, status: session.status };

  // Ingest the status observation
  const obsNow = new Date(Math.max(now.getTime(), eventDueAt));

  await db.owner(async (tx) => {
    const obsId = randomUUID();
    await tx.query(
      `insert into observations(id,workspace_id,trip_id,external_id,status,observed_at,source,mode,evidence)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9)
       on conflict(workspace_id,source,external_id) do nothing`,
      [
        obsId,
        actor.workspaceId,
        session.trip_id,
        `synthetic-demo-${sessionId}-step-${currentStep}`,
        event.status,
        obsNow.toISOString(),
        'SyntheticScheduler',
        'SIMULATED',
        JSON.stringify({
          step: currentStep,
          source: 'SyntheticScheduler',
          mode: 'SIMULATED',
          description: event.description,
        }),
      ],
    );

    await tx.query('update trips set status=$1,observed_at=$2,observation_source=$3 where id=$4', [
      event.status,
      obsNow.toISOString(),
      'SyntheticScheduler',
      session.trip_id,
    ]);

    // If cancellation, create a recovery case automatically
    if (event.status === 'CANCELLED') {
      await tx.query(
        'insert into recovery_cases(id,workspace_id,trip_id) values($1,$2,$3) on conflict(trip_id) do nothing',
        [randomUUID(), actor.workspaceId, session.trip_id],
      );

      // Auto-populate facts for the synthetic case
      const caseRow = (
        await tx.query<{ id: string }>('select id from recovery_cases where trip_id=$1', [
          session.trip_id,
        ])
      ).rows[0];

      if (caseRow) {
        const facts = {
          noticeAt: obsNow.toISOString(),
          cause: 'AIRLINE' as const,
          bookingChannel: 'AIRLINE' as const,
        };
        await tx.query(
          "update recovery_cases set facts=$1,status='UNDER_REVIEW',updated_at=now() where id=$2",
          [JSON.stringify(facts), caseRow.id],
        );
        await tx.query(
          "update synthetic_demo_sessions set case_id=$1,status='CANCELLATION_DETECTED',updated_at=now() where id=$2",
          [caseRow.id, sessionId],
        );

        // Run policy assessment
        const trip = mapTrip(
          (await tx.query('select * from trips where id=$1', [session.trip_id])).rows[0],
        );
        const assessment = assess(trip, facts, obsNow);
        await tx.query(
          'update recovery_cases set assessment=$1,updated_at=now(),version=version+1 where id=$2',
          [JSON.stringify(assessment), caseRow.id],
        );

        await tx.query(
          'insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,$4,$5)',
          [
            randomUUID(),
            actor.workspaceId,
            actor.id,
            'SYNTHETIC_CANCELLATION_DETECTED',
            JSON.stringify({
              sessionId,
              tripId: session.trip_id,
              caseId: caseRow.id,
              autoDetected: true,
              mode: 'SIMULATED',
            }),
          ],
        );
      }
    }

    // If delayed
    if (event.status === 'DELAYED') {
      await tx.query(
        'insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,$4,$5)',
        [
          randomUUID(),
          actor.workspaceId,
          actor.id,
          'SYNTHETIC_DELAY_DETECTED',
          JSON.stringify({
            sessionId,
            tripId: session.trip_id,
            mode: 'SIMULATED',
          }),
        ],
      );
    }
  });

  // Advance step
  const nextStep = currentStep + 1;
  const newStatus =
    event.status === 'CANCELLED'
      ? 'CANCELLATION_DETECTED'
      : nextStep >= schedule.length
        ? 'COMPLETED'
        : session.status;

  await db.owner((tx) =>
    tx.query(
      'update synthetic_demo_sessions set current_step=$1,status=$2,updated_at=now() where id=$3',
      [nextStep, newStatus, sessionId],
    ),
  );

  return { advanced: true, status: newStatus, event };
}

// ─── Get demo session status ────────────────────────────────────────────

export async function getDemoSession(
  db: Database,
  actor: Actor,
  conversationId: string,
): Promise<DemoSession | null> {
  const result = await db.as(actor, (tx) =>
    tx.query<DemoSession>(
      'select * from synthetic_demo_sessions where conversation_id=$1 order by created_at desc limit 1',
      [conversationId],
    ),
  );
  const session = result.rows[0];
  if (!session) return null;
  const jobs = await db.owner((tx) =>
    tx.query<{ status: string; available_at: string; error_code: string | null }>(
      `select status,available_at,error_code from jobs where trip_id=$1 and workspace_id=$2 and created_by=$3
     and kind='SYNTHETIC_MONITOR' order by available_at`,
      [session.trip_id, actor.workspaceId, actor.id],
    ),
  );
  return { ...session, automation: jobs.rows };
}

// ─── Generate recovery plan from a synthetic case ───────────────────────

export type RecoveryPlan = {
  investigation?: {
    id?: string;
    status: string;
    error_code?: string | null;
    available_at?: string;
    attempts?: number;
    analysis?: {
      llmInference: boolean;
      reviewStatus: string;
      explanation: string;
      reason?: string | null;
      provenance?: {
        model: string;
        requestId: string | null;
        tokens: number | null;
        latencyMs: number;
      };
      missingFacts: string[];
      nextActions: string[];
      evidence: Evidence[];
      selection?: { applicableClauseIds: string[]; exceptionClauseIds: string[]; abstain: boolean };
    };
  };
  caseId: string;
  tripId: string;
  status: string;
  assessment: {
    decision: string;
    missing: string[];
    explanation: string;
    citations: Array<{
      id: string;
      title: string;
      clause: string;
      revision: string;
      url: string;
      summary: string;
      evidenceStatus?: 'REVIEWED_REFERENCE' | 'UNVERIFIED_REFERENCE';
    }>;
  } | null;
  reservation: SyntheticReservation;
  recoveryOptions: Array<{
    id: string;
    type: 'DETERMINISTIC' | 'GENERAL_GUIDANCE' | 'POLICY_EVIDENCE';
    action: string;
    description: string;
    evidenceBasis: string;
    requiresTravelerAction: boolean;
  }>;
  missingEvidence: string[];
  timeline: Array<{
    action: string;
    timestamp: string;
    synthetic: boolean;
  }>;
  disclaimer: string;
};

export async function getRecoveryPlan(
  db: Database,
  actor: Actor,
  sessionId: string,
): Promise<RecoveryPlan | null> {
  const session = (
    await db.as(actor, (tx) =>
      tx.query<DemoSession>('select * from synthetic_demo_sessions where id=$1', [sessionId]),
    )
  ).rows[0];

  if (!session || !session.case_id) return null;

  const reservation: SyntheticReservation =
    typeof session.reservation === 'string' ? JSON.parse(session.reservation) : session.reservation;

  const caseRow = (
    await db.owner((tx) =>
      tx.query<{
        id: string;
        trip_id: string;
        status: string;
        assessment: unknown;
      }>(
        'select id,trip_id,status,assessment from recovery_cases where id=$1 and workspace_id=$2',
        [session.case_id, actor.workspaceId],
      ),
    )
  ).rows[0];

  if (!caseRow) return null;

  const stored = caseRow.assessment as RecoveryPlan['assessment'];
  const assessment = stored
    ? {
        ...stored,
        citations: await Promise.all(
          stored.citations.map(async (citation) => {
            const reviewed = await db.owner((tx) =>
              tx.query<{ reviewed_at: string }>(
                `select v.reviewed_at from policy_versions v join policy_sections s on s.version_id=v.id
       where v.status='ACTIVE' and v.reviewed_at is not null and v.reviewed_by is not null
       and v.sha256 ~ '^[0-9a-f]{64}$' and v.url=$1 and v.revision=$2
       and v.effective_date<=current_date and (s.clause=$3 or s.clause like $3||'.%') limit 1`,
                [citation.url, citation.revision, citation.clause],
              ),
            );
            return {
              ...citation,
              evidenceStatus: reviewed.rows.length
                ? ('REVIEWED_REFERENCE' as const)
                : ('UNVERIFIED_REFERENCE' as const),
            };
          }),
        ),
      }
    : null;
  if (assessment && assessment.citations.some((c) => c.evidenceStatus === 'UNVERIFIED_REFERENCE')) {
    assessment.decision = 'REVIEW_REQUIRED';
    assessment.missing = [
      ...new Set([
        ...assessment.missing,
        'Reviewed active policy text matching the cited version and clauses',
      ]),
    ];
    assessment.explanation =
      'These are potentially relevant educational references, not verified passenger entitlements. Current applicability and case evidence require review.';
  }

  // Build timeline from audit logs
  const auditLogs = (
    await db.owner((tx) =>
      tx.query<{ action: string; created_at: string }>(
        'select action,created_at from audit_logs where workspace_id=$1 and (detail::text like $2 or detail::text like $3) order by created_at',
        [actor.workspaceId, `%${session.trip_id}%`, `%${sessionId}%`],
      ),
    )
  ).rows;

  const timeline = auditLogs.map((log) => ({
    action: log.action,
    timestamp:
      typeof log.created_at === 'object'
        ? (log.created_at as Date).toISOString()
        : String(log.created_at),
    synthetic: true,
  }));

  // Generate recovery options (deterministic, based on policy assessment)
  const recoveryOptions: RecoveryPlan['recoveryOptions'] = [];
  const missingEvidence: string[] = [
    'Disruption, cause and notice facts are synthetic, not airline evidence.',
    'Airline offers, contact records and current policy applicability have not been independently verified.',
  ];

  if (assessment) {
    if (assessment.missing.length > 0) {
      missingEvidence.push(...assessment.missing);
    }

    // Deterministic options based on DGCA policy
    recoveryOptions.push({
      id: 'option-refund',
      type: 'DETERMINISTIC',
      action: 'Ask the airline about refund options',
      description:
        'DGCA CAR Section 3, Series M, Part IV (clause 3.3) references refund provisions for cancelled flights. Actual entitlement has not been verified — contact the airline with your PNR and booking confirmation.',
      evidenceBasis: 'DGCA CAR clause 3.3 — cancellation provisions',
      requiresTravelerAction: true,
    });

    recoveryOptions.push({
      id: 'option-rebook',
      type: 'DETERMINISTIC',
      action: 'Request alternate flight',
      description:
        'Discuss an acceptable alternate flight with the airline. Clause 3.3 has notice-dependent conditions; it does not establish a guaranteed next-available-flight entitlement here.',
      evidenceBasis: 'DGCA CAR clause 3.3 — alternate arrangements',
      requiresTravelerAction: true,
    });

    if (assessment.decision === 'POTENTIALLY_APPLICABLE') {
      recoveryOptions.push({
        id: 'option-compensation',
        type: 'POLICY_EVIDENCE',
        action: 'Assess compensation eligibility',
        description:
          'Compensation provisions have been identified as potentially applicable. The actual entitlement depends on notice timing, cause verification, and airline response.',
        evidenceBasis: 'DGCA CAR clauses 1.4–1.5 and 3.3 — compensation conditions',
        requiresTravelerAction: true,
      });
    }

    recoveryOptions.push({
      id: 'option-complaint',
      type: 'GENERAL_GUIDANCE',
      action: 'File DGCA complaint if unresolved',
      description:
        'General procedural guidance: consult the official AirSewa grievance process if the issue remains unresolved. This demo has not verified any mandatory waiting period. No complaint is submitted.',
      evidenceBasis:
        'DGCA AirSewa grievance redressal process (general knowledge, not individually verified)',
      requiresTravelerAction: true,
    });
  }

  const investigation = await db.as(actor, async (tx) => {
    const saved = await tx.query<{
      status: string;
      analysis: NonNullable<RecoveryPlan['investigation']>['analysis'];
    }>(
      'select status,analysis from recovery_investigations where session_id=$1 order by created_at desc limit 1',
      [sessionId],
    );
    return saved.rows[0];
  });
  const pending = investigation
    ? undefined
    : await db.owner(
        async (tx) =>
          (
            await tx.query<{
              id: string;
              status: string;
              error_code: string | null;
              available_at: string;
              attempts: number;
            }>(
              "select id,status,error_code,available_at,attempts from jobs where trip_id=$1 and workspace_id=$2 and created_by=$3 and kind='RECOVERY_RAG' order by created_at desc limit 1",
              [session.trip_id, actor.workspaceId, actor.id],
            )
          ).rows[0],
      );
  return {
    investigation: investigation ?? pending,
    caseId: caseRow.id,
    tripId: caseRow.trip_id,
    status: caseRow.status,
    assessment,
    reservation,
    recoveryOptions,
    missingEvidence,
    timeline,
    disclaimer:
      '⚠️ SIMULATED RECOVERY PLAN. This is a demonstration. No real airline action was taken. Policy citations are referenced for educational purposes. No entitlement or compensation amount is guaranteed.',
  };
}

// ─── Reset/complete a demo ──────────────────────────────────────────────

async function completeSyntheticDemoLocked(
  db: Database,
  actor: Actor,
  sessionId: string,
): Promise<void> {
  await db.owner((tx) =>
    tx.query("update synthetic_demo_sessions set status='COMPLETED',updated_at=now() where id=$1", [
      sessionId,
    ]),
  );
}

// Serialize starts/advances with ownership checked inside the same transaction as every write.
// The scoped facade is internal only; it is never returned to callers or clients.
async function ownedSyntheticTransaction<T>(
  db: Database,
  actor: Actor,
  kind: 'conversation' | 'session',
  id: string,
  action: (scoped: Database) => Promise<T>,
) {
  return db.owner(async (tx) => {
    const table = kind === 'conversation' ? 'passenger_conversations' : 'synthetic_demo_sessions';
    const found = await tx.query(
      `select id from ${table} where id=$1 and user_id=$2 and workspace_id=$3
   and exists(select 1 from workspace_members where user_id=$2 and workspace_id=$3) for update`,
      [id, actor.id, actor.workspaceId],
    );
    if (!found.rows.length)
      throw new AppError('NOT_FOUND', 'Synthetic demo or conversation not found.', 404);
    const scoped: Database = {
      owner: (fn) => fn(tx),
      as: (_actor, fn) => fn(tx),
      close: async () => {},
    };
    return action(scoped);
  });
}
export async function startSyntheticDemo(
  db: Database,
  actor: Actor,
  conversationId: string,
  now = new Date(),
) {
  return ownedSyntheticTransaction(db, actor, 'conversation', conversationId, (scoped) =>
    startSyntheticDemoLocked(scoped, actor, conversationId, now),
  );
}
export async function advanceSyntheticDemo(
  db: Database,
  actor: Actor,
  sessionId: string,
  now = new Date(),
) {
  return ownedSyntheticTransaction(db, actor, 'session', sessionId, (scoped) =>
    advanceSyntheticDemoLocked(scoped, actor, sessionId, now),
  );
}
export async function completeSyntheticDemo(db: Database, actor: Actor, sessionId: string) {
  return ownedSyntheticTransaction(db, actor, 'session', sessionId, (scoped) =>
    completeSyntheticDemoLocked(scoped, actor, sessionId),
  );
}
