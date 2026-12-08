'use client';
import { passengerApi as api } from '../passenger/api';
import { useEffect, useState } from 'react';
import { ArrowRight, Plane } from 'lucide-react';
import type { Search, Checkout, Attempt } from '../../server/booking';
import type { DemoSession } from '../../server/synthetic';
import { personas, type FlightOffer, type Persona } from '../../domain/flight';
import { TravelImage } from '../ui/TravelImage';
import styles from './dashboard.module.css';

type Conversation = {
  id: string;
  version: number;
  state: {
    intent: {
      origin?: string | null;
      destination?: string | null;
      departureDate?: string | null;
      timing: string;
      budget: number | null;
      passengers: number;
      cabin: string;
      tripType: string;
      returnDate?: string | null;
    };
    confirmed: boolean;
    messages: { role: string; text: string }[];
  };
  prepared?: { errors: string[]; request: Record<string, unknown> | null };
};

function Offer({ offer: o }: { offer: FlightOffer }) {
  return (
    <>
      <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)' }}>
        {o.currency} {o.amount} total · {o.segments.length - 1} stop(s)
      </h3>
      <p style={{ fontSize: 11, color: 'var(--muted)' }}>
        TEST DATA · Duffel test API · observed {o.observedAt} · expires {o.expiresAt}
      </p>
      {o.segments.map((s, n) => (
        <p key={n} style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
          {s.origin} → {s.destination} · {s.departingAt} → {s.arrivingAt} (airport local times) ·{' '}
          {s.carrier} {s.flight} · {s.duration ?? 'duration unknown'}
        </p>
      ))}
      <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
        Total duration: {o.duration ?? 'not supplied'}. Baggage:{' '}
        {o.baggage.length
          ? o.baggage.map((b) => `segment ${b.segment + 1}: ${b.quantity} ${b.type}`).join('; ')
          : 'not supplied; no allowance assumed'}
        .
      </p>
      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--accent)' }}>
          Provider fare conditions
        </summary>
        <pre className={styles.codeBlock}>
          {o.conditions
            ? JSON.stringify(o.conditions, null, 2)
            : 'Not supplied. Refundability and changes are unknown.'}
        </pre>
      </details>
    </>
  );
}

export default function TripsPage({
  conversationId,
  conversations,
  currentConversation,
  demoSession,
  onDemoChange,
  onRecovery,
  onSelectConversation,
}: {
  conversationId: string;
  conversations: Conversation[];
  currentConversation: Conversation | null;
  demoSession: DemoSession | null;
  onDemoChange: () => void;
  onRecovery: () => void;
  onSelectConversation: (c: Conversation) => void;
}) {
  const [clock, setClock] = useState(() => Date.now());
  const [search, setSearch] = useState<Search | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [persona, setPersona] = useState<Persona>('AVERY');
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!conversationId) return;
    let active = true;
    api<{ searches: Search[]; checkouts: Checkout[]; attempts: Attempt[] }>(
      `booking-history?id=${conversationId}`,
    )
      .then((h) => {
        if (active) {
          const ver = currentConversation?.version;
          setSearch(h.searches.find((s) => s.conversation_version === ver) ?? null);
          setCheckout(null);
          setApproved(false);
          setAttempts(h.attempts);
        }
      })
      .catch(() => {
        if (active) setError('Could not restore booking history.');
      });
    return () => {
      active = false;
    };
  }, [conversationId, currentConversation?.version]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  }
  function saveAttempt(a: Attempt) {
    setAttempts((old) => [a, ...old.filter((x) => x.id !== a.id)]);
    setCheckout(null);
    setApproved(false);
  }

  const reservation = demoSession?.reservation
    ? typeof demoSession.reservation === 'string'
      ? JSON.parse(demoSession.reservation)
      : demoSession.reservation
    : null;

  const confirmed =
    currentConversation?.state.confirmed && Boolean(currentConversation?.prepared?.request);
  const demoPolling = !!(demoSession && demoSession.status !== 'COMPLETED');

  const confirmedTrips = conversations.filter((c) => c.state.confirmed);

  return (
    <div>
      <div className="trip-photo-strip">
        <figure>
          <TravelImage scene="clouds" sizes="140px" />
        </figure>
        <div>
          <strong>Your plans, in one place.</strong>
          <p>
            Saved requirements and fictional demos. Research results are never airline reservations.
          </p>
        </div>
      </div>
      {/* Confirmed Trips */}
      <h2
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 18,
          fontWeight: 600,
          color: 'var(--ink)',
          marginBottom: 16,
        }}
      >
        Saved travel plans
      </h2>

      {confirmedTrips.length > 0 ? (
        <div style={{ display: 'grid', gap: 12, marginBottom: 24 }}>
          {confirmedTrips.map((c) => (
            <div
              key={c.id}
              className={`${styles.card} ${styles.cardHover}`}
              style={{ cursor: 'pointer' }}
            >
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 16,
                    fontWeight: 600,
                    color: 'var(--ink)',
                  }}
                >
                  <Plane size={16} style={{ color: 'var(--accent)' }} />
                  {c.state.intent.origin ?? '?'} <ArrowRight size={14} />{' '}
                  {c.state.intent.destination ?? '?'}
                </div>
                <span className={styles.badgeMuted}>Requirements saved</span>
              </div>
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                {c.state.intent.departureDate ?? 'Date pending'} · {c.state.intent.passengers}{' '}
                traveler(s) · {c.state.intent.cabin.toLowerCase().replaceAll('_', ' ')}
              </p>
              <p className={styles.context}>
                Travel plan · not an airline reservation.{' '}
                {c.id === conversationId && demoSession
                  ? 'See the selected simulation below for status and monitoring.'
                  : 'Select this journey to check its saved simulation status.'}
              </p>
              <button className={styles.buttonGhost} onClick={() => onSelectConversation(c)}>
                View journey <ArrowRight size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.emptyState} style={{ marginBottom: 24 }}>
          <div className={styles.emptyIcon}>
            <Plane size={24} />
          </div>
          <p>
            No confirmed trips yet. Use the AI Assistant to plan and confirm travel requirements.
          </p>
        </div>
      )}

      {/* Synthetic Demo Reservation */}
      {demoSession && reservation && (
        <section
          className={styles.card}
          style={{ marginBottom: 20 }}
          aria-label="Synthetic booking demo"
        >
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 18,
              fontWeight: 600,
              color: 'var(--ink)',
              marginBottom: 12,
            }}
          >
            Synthetic Booking Demo
          </h2>
          <div className={styles.simWarning}>
            <strong>⚠️ SIMULATED — NOT A REAL AIRLINE TICKET</strong>
            <p>Fictional reservation. No airline booking exists and no payment was charged.</p>
          </div>
          <h3 className={styles.itineraryRoute}>
            {reservation.origin} <ArrowRight size={18} aria-hidden="true" />{' '}
            {reservation.destination}
          </h3>
          <div className={styles.journeyFacts}>
            <div>
              <span>Departure · IST</span>
              <strong>
                {new Date(reservation.departure).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </strong>
            </div>
            <div>
              <span>Reservation type</span>
              <strong>Fictional simulation</strong>
            </div>
            <div>
              <span>Flight status</span>
              <strong>
                {demoSession.case_id || demoSession.current_step >= 3
                  ? 'Simulated cancellation'
                  : demoSession.current_step >= 2
                    ? 'Simulated delay'
                    : 'Simulated scheduled flight'}
              </strong>
            </div>
            <div>
              <span>Monitoring progress</span>
              <strong>
                {demoSession.automation?.filter((job) => job.status === 'DONE').length ?? 0} /{' '}
                {demoSession.automation?.length ?? 0} saved tasks completed
              </strong>
            </div>
          </div>
          <p className={styles.context}>
            {demoSession.status === 'COMPLETED'
              ? 'Demo ended. Saved history remains available.'
              : 'Backend monitoring requires the app and worker to remain running; this tab may be closed.'}
          </p>
          <details className={styles.secondaryDetails}>
            <summary>Itinerary, fictional reference and saved preferences</summary>
            <p className={styles.context}>{reservation.disclaimer}</p>
            {reservation.requirements && (
              <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                Based on your confirmed requirements: {reservation.requirements.passengers}{' '}
                traveler(s), {reservation.requirements.cabin},{' '}
                {reservation.requirements.timing.toLowerCase()} departure.
                {reservation.requirements.tripType === 'RETURN'
                  ? ' This simulation covers the outbound leg only; your return date remains saved.'
                  : ''}{' '}
                Preferences are saved for context; simulated prices, timings and baggage are not
                provider offers.
              </p>
            )}
            <div className={styles.detailGrid}>
              <div>
                <div className={styles.detailLabel}>Flight</div>
                <div className={styles.detailValue}>
                  {reservation.airline} {reservation.flightNumber}
                </div>
              </div>
              <div>
                <div className={styles.detailLabel}>Route</div>
                <div className={styles.detailValue}>
                  {reservation.origin} ({reservation.originCity}) → {reservation.destination} (
                  {reservation.destinationCity})
                </div>
              </div>
              <div>
                <div className={styles.detailLabel}>Departure</div>
                <div className={styles.detailValue}>
                  {new Date(reservation.departure).toLocaleString()}
                </div>
              </div>
              <div>
                <div className={styles.detailLabel}>Arrival</div>
                <div className={styles.detailValue}>
                  {new Date(reservation.arrival).toLocaleString()}
                </div>
              </div>
              <div>
                <div className={styles.detailLabel}>Passenger</div>
                <div className={styles.detailValue}>{reservation.passengerName}</div>
              </div>
              <div>
                <div className={styles.detailLabel}>PNR</div>
                <div className={styles.detailValue}>{reservation.pnr} (fictional)</div>
              </div>
              <div>
                <div className={styles.detailLabel}>Ticket</div>
                <div className={styles.detailValue}>{reservation.ticketNumber} (fictional)</div>
              </div>
              <div>
                <div className={styles.detailLabel}>Price</div>
                <div className={styles.detailValue}>
                  ₹{reservation.price?.toLocaleString('en-IN')} INR (simulated)
                </div>
              </div>
              <div>
                <div className={styles.detailLabel}>Demo Status</div>
                <div className={styles.detailValue}>
                  <span
                    className={
                      demoSession.status === 'CANCELLATION_DETECTED'
                        ? styles.badgeWarning
                        : demoSession.status === 'COMPLETED'
                          ? styles.badgeSuccess
                          : styles.badgeAccent
                    }
                  >
                    {demoSession.status.replace(/_/g, ' ')}
                  </span>
                  {demoPolling && demoSession.status === 'ACTIVE' && (
                    <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--muted)' }}>
                      ⏳ Backend monitoring ·{' '}
                      {demoSession.current_step >= 2 ? 'DELAYED' : 'SCHEDULED'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </details>
          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--accent)' }}>
              Simulation automation status
            </summary>
            <div style={{ padding: '8px 0' }}>
              {demoSession.automation?.map((job, index) => (
                <p key={index} style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Simulated task {index + 1}: {job.status} · due{' '}
                  {new Date(job.available_at).toLocaleString()}
                  {job.error_code ? ` · ${job.error_code}; operator attention required` : ''}
                </p>
              ))}
            </div>
          </details>

          {demoSession.status !== 'COMPLETED' && (
            <button
              className={styles.buttonGhost}
              style={{ marginTop: 12 }}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('demo-complete', { sessionId: demoSession.id });
                  onDemoChange();
                  setNotice('Synthetic demo completed.');
                })
              }
            >
              End synthetic demo
            </button>
          )}
        </section>
      )}

      {demoSession?.case_id && (
        <button className={styles.buttonPrimary} onClick={onRecovery}>
          Open Recovery Center
        </button>
      )}
      {/* Start Demo button (when no demo exists) */}
      {!demoSession && conversationId && (
        <section
          className={styles.card}
          style={{ marginBottom: 20 }}
          aria-label="Synthetic booking demo"
        >
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 18,
              fontWeight: 600,
              color: 'var(--ink)',
              marginBottom: 8,
            }}
          >
            Synthetic Booking Demo
          </h2>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>
            {confirmed
              ? 'Use your confirmed route, date and preferences for a fictional outbound journey. Research offers are never converted into reservations.'
              : 'Confirm your travel requirements to use them here. An empty conversation can run a standalone fictional example.'}
          </p>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
            Run a fictional reservation and disruption scenario. The backend worker processes
            scheduled events even when this page is closed. Keep the application server and worker
            running.
          </p>
          <button
            className={styles.buttonPrimary}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api<DemoSession>('demo-start', { conversationId });
                onDemoChange();
                setNotice(
                  'Synthetic demo started! A fictional flight has been created and is being monitored.',
                );
              })
            }
          >
            Enter Synthetic Booking Demo
          </button>
        </section>
      )}

      {/* Legacy Duffel Section */}
      <details style={{ marginTop: 16 }}>
        <summary
          style={{ cursor: 'pointer', fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}
        >
          Legacy: Duffel test search (disabled)
        </summary>
        <section className={styles.card} aria-label="Flight search and sandbox booking">
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 16,
              fontWeight: 600,
              color: 'var(--ink)',
              marginBottom: 8,
            }}
          >
            Duffel test flights (legacy)
          </h2>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
            Duffel test provider is preserved but disabled. Only Duffel test offers can appear here;
            they are not live availability. No fixture fallback.
          </p>
          <button
            className={styles.buttonPrimary}
            disabled={busy || !confirmed}
            onClick={() =>
              run(async () => {
                setCheckout(null);
                setApproved(false);
                setSearch(
                  await api<Search>('search', {
                    id: conversationId,
                    version: currentConversation?.version,
                  }),
                );
                setNotice(
                  'Search complete. Only offers satisfying your date, time, budget and required baggage are shown.',
                );
              })
            }
          >
            Search Duffel test flights
          </button>

          {search && (
            <>
              <p style={{ fontSize: 13, color: 'var(--muted)', margin: '12px 0' }}>
                {search.offers.length} matching test offers. Prices and availability require refresh
                before approval.
              </p>
              <label
                style={{
                  fontSize: 13,
                  color: 'var(--ink-secondary)',
                  display: 'block',
                  marginBottom: 12,
                }}
              >
                Synthetic adult for checkout{' '}
                <select
                  value={persona}
                  onChange={(e) => {
                    setPersona(e.target.value as Persona);
                    setCheckout(null);
                    setApproved(false);
                  }}
                  disabled={busy}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--line)',
                    background: 'var(--bg)',
                    color: 'var(--ink)',
                  }}
                >
                  <option value="AVERY">Avery Example · 1995-01-01</option>
                  <option value="ROBIN">Robin Example · 1996-02-02</option>
                </select>
              </label>
              {search.offers.map((o) => (
                <article key={o.id} className={styles.card} style={{ margin: '8px 0' }}>
                  <Offer offer={o} />
                  <button
                    className={styles.buttonGhost}
                    style={{ marginTop: 8 }}
                    disabled={busy || !confirmed || Date.parse(o.expiresAt) <= clock}
                    onClick={() =>
                      run(async () => {
                        const c = await api<Checkout & { changed: boolean }>('checkout', {
                          searchId: search.id,
                          offerId: o.id,
                          persona,
                        });
                        setCheckout(c);
                        setApproved(false);
                        setNotice(
                          c.changed
                            ? 'The refreshed offer changed. Review every detail before approving.'
                            : 'Offer refreshed. Review the exact details.',
                        );
                      })
                    }
                  >
                    Refresh and select {o.id}
                  </button>
                  {Date.parse(o.expiresAt) <= clock && (
                    <p style={{ fontSize: 12, color: 'var(--danger)' }}>Expired. Search again.</p>
                  )}
                </article>
              ))}
            </>
          )}

          {checkout && (
            <section
              className={styles.card}
              style={{ margin: '12px 0' }}
              aria-label="Review sandbox approval"
            >
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 16,
                  fontWeight: 600,
                  color: 'var(--ink)',
                  marginBottom: 8,
                }}
              >
                Approve a sandbox order
              </h2>
              <Offer offer={checkout.offer} />
              <p style={{ fontSize: 13, color: 'var(--muted)', margin: '8px 0' }}>
                Synthetic passenger: {personas[checkout.persona].given_name}{' '}
                {personas[checkout.persona].family_name}, born {personas[checkout.persona].born_on}.
                Test contact: {personas[checkout.persona].email},{' '}
                {personas[checkout.persona].phone_number}. No real passenger data is accepted.
              </p>
              <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
                Test balance only. No real payment, ticket purchase, cancellation or airline
                messaging. This approval is bound to these exact details.
              </p>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  color: 'var(--ink)',
                  marginBottom: 12,
                }}
              >
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                  disabled={busy}
                />
                I approve this exact Duffel TEST order for this synthetic passenger.
              </label>
              <button
                className={styles.buttonPrimary}
                disabled={busy || !approved || !confirmed}
                onClick={() =>
                  run(async () =>
                    saveAttempt(
                      await api<Attempt>('book', {
                        checkoutId: checkout.id,
                        payloadHash: checkout.payload_hash,
                        approved: true,
                      }),
                    ),
                  )
                }
              >
                Create approved test order
              </button>
            </section>
          )}

          {attempts.map((a) => (
            <section key={a.id} className={styles.card} style={{ margin: '8px 0' }}>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>
                {a.status === 'CONFIRMED'
                  ? 'Verified sandbox order — NOT a real ticket'
                  : 'Booking outcome unresolved — do not book again'}
              </h3>
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                Attempt {a.id} · {a.status}
              </p>
              {a.result ? (
                <>
                  <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                    Provider order {a.result.id} · reference{' '}
                    {a.result.bookingReference ?? 'not supplied'} · {a.result.currency}{' '}
                    {a.result.amount}
                  </p>
                  <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                    {a.result.documents.length} provider test document(s). These do not establish
                    real airline ticket issuance.
                  </p>
                  <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                    Itinerary saved for the next monitoring stage. Monitoring is not active.
                  </p>
                </>
              ) : (
                <>
                  <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                    A timeout or interruption may have occurred. Reconciliation only looks up an
                    existing order.
                  </p>
                  <button
                    className={styles.buttonGhost}
                    disabled={busy}
                    onClick={() =>
                      run(async () =>
                        saveAttempt(await api<Attempt>('reconcile', { attemptId: a.id })),
                      )
                    }
                  >
                    Reconcile existing attempt
                  </button>
                </>
              )}
            </section>
          ))}
        </section>
      </details>

      {busy && (
        <p className={styles.saving}>Contacting the provider… Do not repeat a booking request.</p>
      )}
      {error && <div className={styles.error}>{error}</div>}
      {notice && <p style={{ marginTop: 12, fontSize: 13, color: 'var(--accent)' }}>{notice}</p>}
    </div>
  );
}
