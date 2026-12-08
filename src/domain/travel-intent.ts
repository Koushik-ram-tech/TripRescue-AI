import { z } from 'zod';

export const TIME_ZONE = 'Asia/Kolkata';
export const airports = [
  ['BLR', 'Bengaluru', 'bangalore'],
  ['BOM', 'Mumbai', 'bombay'],
  ['DEL', 'Delhi', 'new delhi'],
  ['MAA', 'Chennai', 'madras'],
  ['HYD', 'Hyderabad'],
  ['CCU', 'Kolkata', 'calcutta'],
  ['COK', 'Kochi', 'cochin'],
  ['PNQ', 'Pune'],
  ['AMD', 'Ahmedabad'],
  ['GOI', 'Dabolim'],
  ['GOX', 'Mopa'],
] as const;
export const intentSchema = z.object({
  origin: z.string().nullable(),
  destination: z.string().nullable(),
  departureDate: z.string().nullable(),
  returnDate: z.string().nullable(),
  budget: z.number().positive().max(10000000).nullable(),
  budgetStrict: z.boolean(),
  currency: z.literal('INR'),
  timing: z.enum(['ANY', 'MORNING', 'AFTERNOON', 'EVENING', 'NIGHT']),
  passengers: z.number().int().min(1).max(9),
  tripType: z.enum(['ONE_WAY', 'RETURN']),
  cabin: z.enum(['ECONOMY', 'BUSINESS', 'PREMIUM_ECONOMY', 'FIRST']),
  nonstop: z.boolean(),
  baggage: z.enum(['UNSPECIFIED', 'CHECKED']),
});
export type TravelIntent = z.infer<typeof intentSchema>;
export type Message = { role: 'traveler' | 'assistant'; text: string };
type DateField = 'departureDate' | 'returnDate';
type DateEvidence = { expression: string; referenceDate: string };
export type IntakeState = {
  dateEvidence?: Partial<Record<DateField, DateEvidence>>;
  dateIssues?: Partial<Record<DateField, string>>;
  intent: TravelIntent;
  messages: Message[];
  issues: string[];
  pending: string[];
  confirmed: boolean;
  referenceDate: string;
  mode: 'LOCAL_RULES' | 'OPENROUTER';
  inference?: {
    model?: string;
    tokens?: number;
    latencyMs: number;
    fallback?: string;
    diagnostic?: { code: string; stage: string; httpStatus: number | null };
    tool?: string;
  };
  searchRequested?: boolean;
};
export function localDate(now: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function initialState(now = new Date()): IntakeState {
  return {
    intent: {
      origin: null,
      destination: null,
      departureDate: null,
      returnDate: null,
      budget: null,
      budgetStrict: false,
      currency: 'INR',
      timing: 'ANY',
      passengers: 1,
      tripType: 'ONE_WAY',
      cabin: 'ECONOMY',
      nonstop: false,
      baggage: 'UNSPECIFIED',
    },
    messages: [],
    issues: [],
    pending: ['origin', 'destination', 'departureDate'],
    confirmed: false,
    referenceDate: localDate(now),
    mode: 'LOCAL_RULES',
  };
}
function plusDays(day: string, days: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function validDate(day: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    !Number.isNaN(Date.parse(day)) &&
    new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) === day
  );
}
export function resolveDate(text: string, now: Date): string | null {
  text = text.toLowerCase();
  const today = localDate(now);
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (iso) return iso[0];
  if (/\bday after tomorrow\b/.test(text)) return plusDays(today, 2);
  if (/\btomorrow\b/.test(text)) return plusDays(today, 1);
  if (/\btoday\b/.test(text)) return today;
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const match = text.match(
    /\b(?:(this|next)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/,
  );
  if (!match) return null;
  const current = new Date(`${today}T12:00:00Z`).getUTCDay();
  const target = weekdays.indexOf(match[2]);
  // "Next" means the following occurrence, at least seven days from today.
  let offset = (target - current + 7) % 7;
  if (match[1] === 'next') offset += 7;
  return plusDays(today, offset);
}
const weekdayPattern =
  /\b(?:(?:this|next)\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/gi;
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dateProblem =
  'Date clarification: choose one unambiguous valid date; any weekday and calendar date must agree. Use YYYY-MM-DD or one relative date.';
function dateExpression(text: string, now: Date) {
  const lower = text.toLowerCase();
  const days = [...lower.matchAll(weekdayPattern)].map((m) => m[0]);
  const iso = lower.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  const relative = lower.match(/\b(?:day after tomorrow|tomorrow|today)\b/g) ?? [];
  const mentioned = days.length + iso.length + relative.length > 0;
  if (!mentioned) return { mentioned, date: null, error: '' };
  if (
    days.length > 1 ||
    iso.length > 1 ||
    relative.length > 1 ||
    (days.length && relative.length) ||
    /\b(?:not|except|avoid)\s+(?:(?:this|next)\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tomorrow)\b/.test(
      lower,
    )
  )
    return { mentioned, date: null, error: dateProblem };
  const date = resolveDate(lower, now);
  if (!date || !validDate(date)) return { mentioned, date: null, error: dateProblem };
  if (days.length) {
    const weekday = days[0].split(/\s+/).at(-1)!;
    if (
      new Date(`${date}T12:00:00Z`).getUTCDay() !== weekdays.indexOf(weekday) ||
      (iso.length && /^(this|next) /.test(days[0]) && resolveDate(days[0], now) !== date) ||
      /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d/.test(
        lower,
      )
    )
      return { mentioned, date: null, error: dateProblem };
  }
  if (iso.length && relative.length && resolveDate(relative[0]!, now) !== date)
    return { mentioned, date: null, error: dateProblem };
  return { mentioned, date, error: '' };
}
function dateClauses(text: string, pending: string[] = []) {
  const returning = /\b(?:return(?:ing)?(?: date)?(?: on| to)?|back(?: on)?)\s+(.+)/i.exec(text);
  const field: DateField =
    pending[0] === 'returnDate' && !/\b(?:depart|departure|leave|outbound)\b/i.test(text)
      ? 'returnDate'
      : 'departureDate';
  const clauses: Partial<Record<DateField, string>> = {
    [field]: returning ? text.slice(0, returning.index) : text,
  };
  if (returning) clauses.returnDate = returning[1];
  return clauses;
}
// Calendar arithmetic and preservation of unchanged dates belong to code, not the model.
export function reconcileDates(
  previous: IntakeState,
  candidate: TravelIntent,
  text: string,
  now: Date,
) {
  const intent = {
    ...candidate,
    departureDate: previous.intent.departureDate,
    returnDate: previous.intent.returnDate,
  };
  const dateEvidence = { ...previous.dateEvidence },
    dateIssues = { ...previous.dateIssues };
  const clauses = dateClauses(text, previous.pending);
  for (const field of ['departureDate', 'returnDate'] as const) {
    const clause = clauses[field];
    if (!clause) continue;
    const parsed = dateExpression(clause, now);
    if (parsed.mentioned) {
      intent[field] = parsed.date;
      dateEvidence[field] = { expression: clause, referenceDate: localDate(now) };
      if (parsed.error) dateIssues[field] = parsed.error;
      else delete dateIssues[field];
    } else if (
      /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|\b\d{1,2}[/-]\d{1,2}\b/i.test(
        clause,
      )
    ) {
      // Preserve existing model support for calendar wording; normal date validation still applies.
      intent[field] = candidate[field];
      if (candidate[field])
        dateEvidence[field] = { expression: candidate[field], referenceDate: localDate(now) };
      else delete dateEvidence[field];
      delete dateIssues[field];
    }
  }
  if (/\bone[ -]?way\b/i.test(text)) {
    intent.returnDate = null;
    delete dateEvidence.returnDate;
    delete dateIssues.returnDate;
  }
  return { intent, dateEvidence, dateIssues };
}
export function validateDateConsistency(state: IntakeState) {
  const errors = Object.values(state.dateIssues ?? {});
  for (const field of ['departureDate', 'returnDate'] as const) {
    const evidence = state.dateEvidence?.[field];
    if (evidence) {
      const parsed = dateExpression(
        evidence.expression,
        new Date(`${evidence.referenceDate}T12:00:00+05:30`),
      );
      if (parsed.error || parsed.date !== state.intent[field]) errors.push(dateProblem);
    } else {
      // Older saved conversations lack per-date reference dates. Check weekday agreement without
      // reinterpreting an old relative expression against today's clock or changing stored records.
      for (const message of [...state.messages].reverse()) {
        if (message.role !== 'traveler') continue;
        const clause = dateClauses(message.text)[field];
        if (!clause) continue;
        if (/\b\d{4}-\d{2}-\d{2}\b/.test(clause) && !clause.match(weekdayPattern)) break;
        const days = clause.toLowerCase().match(weekdayPattern);
        if (days?.length) {
          const date = state.intent[field];
          if (
            date &&
            (days.length !== 1 ||
              !validDate(date) ||
              new Date(`${date}T12:00:00Z`).getUTCDay() !==
                weekdays.indexOf(days[0].split(/\s+/).at(-1)!))
          )
            errors.push(dateProblem);
          break;
        }
        if (/\b(?:today|tomorrow)\b/i.test(clause)) break;
      }
    }
  }
  return [...new Set(errors)];
}
function airport(text: string): string | null {
  const matches = airports.filter((row) =>
    row.some((alias) => new RegExp(`\\b${alias.toLowerCase()}\\b`).test(text)),
  );
  return matches.length === 1 ? matches[0][0] : null;
}
export function validateIntent(intent: TravelIntent, now = new Date()): string[] {
  const errors: string[] = [];
  if (!intent.origin) errors.push('Which city or airport are you departing from?');
  for (const code of [intent.origin, intent.destination])
    if (code && !airports.some((a) => a[0] === code))
      errors.push('Use a supported Indian airport.');
  if (!intent.destination) errors.push('Which city or airport are you traveling to?');
  if (intent.origin && intent.origin === intent.destination)
    errors.push('Departure and destination must be different.');
  if (!intent.departureDate)
    errors.push('What is the departure date? Use YYYY-MM-DD or a weekday such as this Saturday.');
  for (const [label, date] of [
    ['Departure', intent.departureDate],
    ['Return', intent.returnDate],
  ]) {
    if (date && (!validDate(date) || date < localDate(now)))
      errors.push(`${label} date must be a valid date today or later.`);
  }
  if (intent.departureDate === localDate(now) && intent.timing !== 'ANY') {
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: TIME_ZONE,
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(now),
    );
    const end = { MORNING: 12, AFTERNOON: 17, EVENING: 21, NIGHT: 24 }[intent.timing];
    if (hour >= end)
      errors.push(
        'That departure time window has already passed today. Choose another time or date.',
      );
  }
  if (intent.tripType === 'RETURN') {
    if (!intent.returnDate) errors.push('What is the return date?');
    if (intent.returnDate && intent.departureDate && intent.returnDate < intent.departureDate)
      errors.push('Return date must not precede departure.');
    errors.push(
      'Round-trip search is not supported in the first search slice. Your return request is saved; use one-way to prepare a supported request.',
    );
  }
  if (intent.passengers !== 1)
    errors.push('The first search slice supports one adult only. Your passenger count is saved.');
  if (intent.cabin !== 'ECONOMY')
    errors.push('The first search slice supports economy only. Your cabin preference is saved.');
  return errors;
}
export function updateIntent(previous: IntakeState, input: string, now = new Date()): IntakeState {
  const text = input.toLowerCase().trim();
  const intent = { ...previous.intent };
  const issues: string[] = [];
  let recognized = false;
  const from = text.match(/\bfrom\s+(.+?)(?=\s+to\b|\s+on\b|[.!?]|$)/)?.[1];
  const to = text.match(
    /\bto\s+(.+?)(?=\s+(?:on|this|next|tomorrow|today|for|under|with|in|return)\b|[.!?]|$)/,
  )?.[1];
  for (const [field, value] of [
    ['origin', from],
    ['destination', to],
  ] as const) {
    if (
      value &&
      !(
        field === 'destination' &&
        (/^(?:₹|rs\.?|inr|\d)/.test(value) ||
          (!airport(value) && dateExpression(value, now).mentioned))
      )
    ) {
      intent[field] = airport(value);
      recognized = true;
      if (!intent[field])
        issues.push(
          `I cannot resolve the ${field}. Use a supported Indian airport, such as BLR, BOM or DEL. Goa needs GOI or GOX.`,
        );
    }
  }
  const direct = airport(text);
  if (!from && !to && direct) {
    const field = previous.pending.find((x) => x === 'origin' || x === 'destination');
    if (field === 'origin' || field === 'destination') {
      intent[field] = direct;
      recognized = true;
    } else issues.push('To change an airport, say “from Delhi” or “to Delhi”.');
  }
  const returning = text.match(/\b(?:return(?:ing)?(?: on)?|back(?: on)?)\s+(.+)/);
  const date = resolveDate(returning ? text.slice(0, returning.index) : text, now);
  if (date) {
    if (previous.pending[0] === 'returnDate' && !/\b(?:depart|leave|outbound)\b/.test(text))
      intent.returnDate = date;
    else intent.departureDate = date;
    recognized = true;
  }
  if (
    !returning &&
    ((text.match(/\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g)?.length ??
      0) > 1 ||
      (text.match(/\b\d{4}-\d{2}-\d{2}\b/g)?.length ?? 0) > 1)
  ) {
    intent.departureDate = null;
    issues.push('Choose one departure date for this first search slice.');
    recognized = true;
  }
  if (/\b(?:round[ -]?trip|return|returning)\b/.test(text)) {
    intent.tripType = 'RETURN';
    recognized = true;
  }
  if (returning) {
    intent.returnDate = resolveDate(returning[1], now);
    recognized = true;
  }
  if (/\bone[ -]?way\b/.test(text)) {
    intent.tripType = 'ONE_WAY';
    intent.returnDate = null;
    recognized = true;
  }
  if (/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(text) && !/\b\d{4}-\d{2}-\d{2}\b/.test(text)) {
    intent.departureDate = null;
    issues.push('Numeric dates can be ambiguous. Please use YYYY-MM-DD.');
    recognized = true;
  }
  const budget = [
    ...text.matchAll(
      /(?:under|below|less than|budget(?: of| is| to)?|up to|at most)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(k)?/g,
    ),
  ].at(-1);
  if (budget) {
    const value = Number(budget[1].replaceAll(',', '')) * (budget[2] ? 1000 : 1);
    intent.budget = value > 0 && value <= 10000000 ? value : null;
    if (/^(under|below|less than)/.test(budget[0])) intent.budgetStrict = true;
    else if (/^(up to|at most)/.test(budget[0])) intent.budgetStrict = false;
    if (!intent.budget) issues.push('Use a positive budget no greater than ₹10,000,000.');
    recognized = true;
  }
  if (/\b(?:no budget|any budget|remove budget)\b/.test(text)) {
    intent.budget = null;
    recognized = true;
  }
  if (/[$€£]|\b(?:usd|eur|gbp|dollars)\b/.test(text)) {
    intent.budget = null;
    issues.push('This local demo supports INR budgets only. Please restate the budget in INR.');
    recognized = true;
  }
  for (const timing of ['morning', 'afternoon', 'evening', 'night'] as const) {
    if (text.includes(timing)) {
      intent.timing = timing.toUpperCase() as TravelIntent['timing'];
      recognized = true;
    }
  }
  if ((text.match(/\b(?:morning|afternoon|evening|night)\b/g)?.length ?? 0) > 1)
    issues.push('Choose one time window, or say “any time”.');
  if (/\b(?:any time|anytime|no time preference)\b/.test(text)) {
    intent.timing = 'ANY';
    recognized = true;
  }
  const numberWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const count = text.match(
    /\b(\d+|one|two|three|four|five)\s+(?:adults?|passengers?|people|travelers?)\b/,
  );
  if (count) {
    const n = numberWords[count[1]] ?? Number(count[1]);
    if (n < 1 || n > 9) issues.push('Passenger count must be between 1 and 9.');
    else intent.passengers = n;
    recognized = true;
  }
  if (/\b(?:just me|only me)\b/.test(text)) {
    intent.passengers = 1;
    recognized = true;
  }
  if (/\b(?:child|children|infant|baby|kids)\b/.test(text)) {
    issues.push(
      'Children and infants are not supported in this first slice. Use a synthetic adult-only request.',
    );
    recognized = true;
  }
  if (/\bpremium economy\b/.test(text)) {
    intent.cabin = 'PREMIUM_ECONOMY';
    recognized = true;
  } else if (/\beconomy\b/.test(text)) {
    intent.cabin = 'ECONOMY';
    recognized = true;
  }
  if (/\bbusiness\b/.test(text)) {
    intent.cabin = 'BUSINESS';
    recognized = true;
  }
  if (/\bfirst class\b/.test(text)) {
    intent.cabin = 'FIRST';
    recognized = true;
  }
  if (/\b(?:non[ -]?stop|direct flight)\b/.test(text)) {
    intent.nonstop = true;
    recognized = true;
  }
  if (/\bno stops\b/.test(text)) {
    intent.nonstop = true;
    recognized = true;
  }
  if (/\b(?:not nonstop|not direct|no nonstop preference)\b/.test(text)) {
    intent.nonstop = false;
    recognized = true;
  }
  if (/\b(?:stops are ok|any stops|allow stops)\b/.test(text)) {
    intent.nonstop = false;
    recognized = true;
  }
  if (/\b(?:checked bag|checked baggage|check-in baggage)\b/.test(text)) {
    intent.baggage = 'CHECKED';
    recognized = true;
  }
  if (/\b(?:no checked bag|no baggage|remove baggage)\b/.test(text)) {
    intent.baggage = 'UNSPECIFIED';
    recognized = true;
  }
  if (/\b(?:before|after|between)\s+\d|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/.test(text)) {
    issues.push(
      'Exact clock-time constraints are not supported by the local parser. Restate as morning, afternoon, evening, night or any time.',
    );
    recognized = true;
  }
  if (/\b(?:via|then fly|multi[ -]?city)\b/.test(text)) {
    issues.push(
      'Multi-city or via-airport routing is unsupported. Restate a single origin and destination with “one-way”.',
    );
    recognized = true;
  }
  if (/\b(?:not|except|avoid)\s+(?:morning|afternoon|evening|night)\b/.test(text)) {
    issues.push('Negated time preferences need clarification. State the time window you do want.');
    recognized = true;
  }
  if (/\b(?:multi[ -]?city|passport|visa|book it|pay now|cancel my)\b/.test(text)) {
    issues.push(
      'This stage only prepares travel requirements. Booking, payment, cancellations and multi-city travel are unavailable.',
    );
    recognized = true;
  }
  if (!recognized)
    issues.push(
      'The limited local parser could not safely interpret that. Try “from Bengaluru to Mumbai this Saturday morning under ₹5,000”, or a short correction such as “to Delhi”.',
    );
  const guarded = reconcileDates(previous, intent, input, now);
  Object.assign(intent, guarded.intent);
  const pending = [
    !intent.origin && 'origin',
    !intent.destination && 'destination',
    !intent.departureDate && 'departureDate',
    intent.tripType === 'RETURN' && !intent.returnDate && 'returnDate',
  ].filter(Boolean) as string[];
  // Unresolved limitations must not disappear on an unrelated follow-up.
  const persistent = previous.issues.filter((x) =>
    /Children|INR budgets|Passenger count|positive budget|Exact clock|Multi-city or|Negated time|Choose one time/.test(
      x,
    ),
  );
  if (/\b(?:adult|adults|just me|only me)\b/.test(text))
    persistent.splice(
      0,
      persistent.length,
      ...persistent.filter((x) => !/Children|Passenger count/.test(x)),
    );
  if (budget && !/[$€£]|\b(?:usd|eur|gbp|dollars)\b/.test(text))
    persistent.splice(0, persistent.length, ...persistent.filter((x) => !/INR budgets/.test(x)));
  if (budget || /\b(?:no budget|any budget|remove budget)\b/.test(text))
    persistent.splice(
      0,
      persistent.length,
      ...persistent.filter((x) => !/positive budget/.test(x)),
    );
  if (/\b(?:morning|afternoon|evening|night|any time|anytime)\b/.test(text))
    persistent.splice(
      0,
      persistent.length,
      ...persistent.filter((x) => !/Exact clock|Negated time|Choose one time/.test(x)),
    );
  if (/\bone[ -]?way\b/.test(text))
    persistent.splice(0, persistent.length, ...persistent.filter((x) => !/Multi-city or/.test(x)));
  const combined = [...new Set([...persistent, ...issues])];
  const errors = [
    ...combined,
    ...Object.values(guarded.dateIssues),
    ...validateIntent(intent, now),
  ];
  const reply = errors.length
    ? errors.join(' ')
    : 'I have the details. Review the request card and confirm it. No flight search has run, and no availability or fare has been checked.';
  return {
    ...guarded,
    intent: intentSchema.parse(intent),
    issues: combined,
    pending,
    confirmed: false,
    referenceDate: localDate(now),
    mode: 'LOCAL_RULES',
    messages: [
      ...previous.messages,
      { role: 'traveler', text: input },
      { role: 'assistant', text: reply },
    ],
  };
}
export function searchRequest(state: IntakeState, now = new Date()) {
  const errors = [
    ...state.issues,
    ...validateDateConsistency(state),
    ...validateIntent(state.intent, now),
  ];
  if (errors.length) return { errors, request: null };
  const i = state.intent;
  return {
    errors: [],
    request: {
      origin: i.origin!,
      destination: i.destination!,
      departureDate: i.departureDate!,
      returnDate: i.returnDate,
      adults: i.passengers,
      cabin: i.cabin,
      tripType: i.tripType,
      currency: i.currency,
      maxTotalPrice: i.budget,
      priceLimitExclusive: i.budgetStrict,
      departureWindow: i.timing,
      timeZone: TIME_ZONE,
      nonstopPreferred: i.nonstop,
      checkedBaggageRequired: i.baggage === 'CHECKED',
      providerSearchExecuted: false,
    },
  };
}
