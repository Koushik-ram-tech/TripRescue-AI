'use client';
import { useState } from 'react';
import {
  AlertTriangle,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
  Plane,
  Wallet,
  MessageCircle,
} from 'lucide-react';
import type { DemoSession, RecoveryPlan } from '../../server/synthetic';
import styles from './dashboard.module.css';

function Expandable({
  title,
  children,
  defaultOpen,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  return (
    <div className={styles.expandable}>
      <button
        className={styles.expandableHeader}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {title} {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>
      {open && <div className={styles.expandableContent}>{children}</div>}
    </div>
  );
}

export default function RecoveryPage({
  demoSession,
  recoveryPlan,
  busy,
  onRetryInvestigation,
  onRefreshRecovery,
  onExplore,
}: {
  onExplore: () => void;
  conversationId: string;
  demoSession: DemoSession | null;
  recoveryPlan: RecoveryPlan | null;
  busy: boolean;
  onRetryInvestigation: (sessionId: string, jobId: string, availableAt: string) => Promise<void>;
  onRefreshRecovery: () => void;
}) {
  const [retryApproved, setRetryApproved] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');

  const reservation = demoSession?.reservation
    ? typeof demoSession.reservation === 'string'
      ? JSON.parse(demoSession.reservation)
      : demoSession.reservation
    : null;

  if (!recoveryPlan || !demoSession?.case_id) {
    return (
      <div>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <ShieldCheck size={28} />
          </div>
          <h3
            style={{
              color: 'var(--ink)',
              margin: '0 0 8px',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
            }}
          >
            No active recovery cases
          </h3>
          <p style={{ maxWidth: 400, margin: '0 auto 16px', fontSize: 14 }}>
            Recovery cases are created when a simulated flight is cancelled during the synthetic
            booking demo. Start a demo from the My Trips page to see recovery in action.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Recovery plan" className={styles.recoveryLayout}>
      <h2 className={styles.sectionHeading}>What happened?</h2>
      {/* What happened */}
      <section className={styles.recoveryBanner} aria-label="Cancellation explanation">
        <div className={styles.recoveryBannerTitle}>
          <AlertTriangle size={18} /> Your simulated flight was cancelled
        </div>
        {reservation && (
          <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '0 0 8px' }}>
            {reservation.originCity} → {reservation.destinationCity}: we opened a recovery case for
            this fictional journey. No real airline flight was cancelled by TripRescue.
          </p>
        )}
        <p className={styles.context}>
          Simulation only · No airline action taken. Refund eligibility and compensation are not
          confirmed.
        </p>
      </section>

      <section className={styles.card} aria-label="Your available options">
        <h2 className={styles.sectionHeading}>Your available options</h2>
        <div className={styles.optionGrid}>
          <div>
            <Plane size={20} aria-hidden="true" />
            <h3>Alternative flights</h3>
            <p>Research another flight. No seat is reserved.</p>
            <button className={styles.buttonGhost} onClick={onExplore}>
              Explore alternative flights
            </button>
          </div>
          <div>
            <Wallet size={20} aria-hidden="true" />
            <h3>Refund review</h3>
            <p>
              Check fare rules with your airline or seller. Eligibility is not confirmed; no refund
              requested.
            </p>
          </div>
          <div>
            <MessageCircle size={20} aria-hidden="true" />
            <h3>Contact the airline</h3>
            <p>
              Ask about the disruption and rebooking. You must contact them yourself; no message
              sent.
            </p>
          </div>
        </div>
        <p className={styles.context}>
          REVIEW_REQUIRED · Suggested options, not confirmed entitlements. No payments or airline
          actions occur here.
        </p>
      </section>
      {/* Next Steps */}
      <section className={styles.card} style={{ marginBottom: 20 }}>
        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 18,
            fontWeight: 600,
            color: 'var(--ink)',
            marginBottom: 16,
          }}
        >
          Recommended next steps
        </h2>

        <div className={styles.recoveryStep}>
          <span className={styles.recoveryNum}>1</span>
          <div className={styles.recoveryContent}>
            <div className={styles.recoveryTitle}>Contact the airline.</div>
            <div className={styles.recoveryDesc}>
              Confirm the cancellation reason and your booking channel. Keep the airline notice.
            </div>
          </div>
        </div>
        <div className={styles.recoveryStep}>
          <span className={styles.recoveryNum}>2</span>
          <div className={styles.recoveryContent}>
            <div className={styles.recoveryTitle}>Investigate alternative flights.</div>
            <div className={styles.recoveryDesc}>
              Review dates and budget, confirm changes, then compare flights. Purchases need your
              separate approval with the seller.
            </div>
          </div>
        </div>
        <div className={styles.recoveryStep}>
          <span className={styles.recoveryNum}>3</span>
          <div className={styles.recoveryContent}>
            <div className={styles.recoveryTitle}>Review refund options.</div>
            <div className={styles.recoveryDesc}>
              Compare the airline’s rebooking and refund terms before deciding. Human review is
              still needed.
            </div>
          </div>
        </div>
      </section>
      <section className={styles.card} aria-label="Recovery progress">
        <h2 className={styles.sectionHeading}>Recovery progress</h2>
        <dl className={styles.progressList}>
          <div>
            <dt>Disruption detected</dt>
            <dd>Simulated cancellation</dd>
          </div>
          <div>
            <dt>Recovery case saved</dt>
            <dd>{recoveryPlan.status.replaceAll('_', ' ').toLowerCase()}</dd>
          </div>
          <div>
            <dt>Policy investigation</dt>
            <dd>
              {recoveryPlan.investigation?.analysis?.llmInference
                ? 'Evidence selected · human review required'
                : recoveryPlan.investigation?.status === 'FAILED'
                  ? 'Needs attention · no validated AI result'
                  : recoveryPlan.investigation?.status === 'PENDING'
                    ? 'Pending · no validated AI result'
                    : 'No validated AI result available'}
            </dd>
          </div>
          <div>
            <dt>Airline action</dt>
            <dd>Not performed by TripRescue</dd>
          </div>
        </dl>
        <p className={styles.context}>
          Review policy evidence below for missing facts, investigation status and retry controls.
        </p>
      </section>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {/* Recovery Options */}
      {recoveryPlan.recoveryOptions.length > 0 && (
        <Expandable title="Recovery suggestions and their basis">
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', marginBottom: 12 }}>
            Proposed Recovery Options
          </h3>
          {recoveryPlan.recoveryOptions.map((opt) => (
            <div key={opt.id} className={styles.card} style={{ margin: '8px 0', padding: 16 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  marginBottom: 8,
                }}
              >
                <strong style={{ color: 'var(--ink)' }}>{opt.action}</strong>
                <span
                  className={
                    opt.type === 'DETERMINISTIC'
                      ? styles.badgeAccent
                      : opt.type === 'POLICY_EVIDENCE'
                        ? styles.badgeSuccess
                        : styles.badgeMuted
                  }
                >
                  {opt.type.replace(/_/g, ' ')}
                </span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 4 }}>
                {opt.description}
              </p>
              <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                Basis: {opt.evidenceBasis}
                {opt.requiresTravelerAction ? ' · Requires traveler action' : ''}
              </p>
            </div>
          ))}
        </Expandable>
      )}

      {/* Policy Evidence & Investigation */}
      <Expandable title="Policy evidence and investigation details">
        <p className={styles.context}>{recoveryPlan.disclaimer}</p>
        {recoveryPlan.investigation && (
          <section aria-label="Grounded policy investigation">
            <h4 style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink)', marginBottom: 8 }}>
              Policy investigation · {recoveryPlan.investigation.status}
            </h4>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>
              {recoveryPlan.investigation.analysis?.llmInference
                ? 'Actual OpenRouter inference: bounded evidence selection, not verified entitlement.'
                : 'No validated LLM investigation yet. Deterministic assessment remains available.'}
            </p>

            {/* Failed investigation retry */}
            {recoveryPlan.investigation.status === 'FAILED' &&
              recoveryPlan.investigation.id &&
              recoveryPlan.investigation.available_at && (
                <div
                  style={{
                    padding: 14,
                    background: 'var(--bg)',
                    borderRadius: 10,
                    border: '1px solid var(--line)',
                    marginBottom: 12,
                  }}
                >
                  <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>
                    The investigation stopped safely. Invalid output stops immediately; temporary
                    failures have bounded retries. Your existing recovery case remains saved. A
                    retry uses the free AI quota and may still fail; it does not contact an airline.
                  </p>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 13,
                      color: 'var(--ink)',
                      marginBottom: 8,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={retryApproved}
                      onChange={(e) => setRetryApproved(e.target.checked)}
                    />
                    I approve up to three more investigation attempts for this simulated case.
                  </label>
                  <button
                    className={styles.buttonGhost}
                    disabled={busy || retrying || !retryApproved}
                    onClick={async () => {
                      setRetrying(true);
                      setError('');
                      try {
                        await onRetryInvestigation(
                          demoSession.id,
                          recoveryPlan.investigation!.id!,
                          recoveryPlan.investigation!.available_at!,
                        );
                        setRetryApproved(false);
                        onRefreshRecovery();
                      } catch (e) {
                        setError(
                          e instanceof Error ? e.message : 'Retry failed. Your case remains saved.',
                        );
                      } finally {
                        setRetrying(false);
                      }
                    }}
                  >
                    Retry policy investigation
                  </button>
                </div>
              )}

            {/* Error codes */}
            {recoveryPlan.investigation.error_code && (
              <div style={{ marginBottom: 12 }}>
                <p style={{ fontSize: 13, color: 'var(--danger)' }}>
                  Failure code: {recoveryPlan.investigation.error_code}
                </p>
                {['UNSUPPORTED_CITATION', 'MISSING_APPLICABLE_CITATION'].includes(
                  recoveryPlan.investigation.error_code,
                ) && (
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                    The model selection did not pass citation checks. No policy conclusion was
                    accepted.
                  </p>
                )}
                {recoveryPlan.investigation.error_code === 'OPENROUTER_RATE_LIMITED' && (
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                    OpenRouter returned HTTP 429 (rate limited). No validated model answer was
                    saved.
                  </p>
                )}
                {recoveryPlan.investigation.error_code === 'OPENROUTER_UNAVAILABLE' && (
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                    The provider request failed. Do not infer a specific cause from this code alone.
                  </p>
                )}
                <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Attempts: {recoveryPlan.investigation.attempts ?? 'unknown'} ·{' '}
                  {recoveryPlan.investigation.status === 'PENDING' &&
                  recoveryPlan.investigation.available_at
                    ? `Retry eligible after ${new Date(recoveryPlan.investigation.available_at).toLocaleString()}`
                    : 'Operator review/replay required after correcting the cause.'}
                </p>
              </div>
            )}

            {/* Analysis */}
            {recoveryPlan.investigation.analysis && (
              <>
                <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                  {recoveryPlan.investigation.analysis.explanation}
                </p>
                <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                  {recoveryPlan.investigation.analysis.reviewStatus} ·{' '}
                  {recoveryPlan.investigation.analysis.reason}
                </p>
                {recoveryPlan.investigation.analysis.provenance && (
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Model: {recoveryPlan.investigation.analysis.provenance.model} · Tokens:{' '}
                    {recoveryPlan.investigation.analysis.provenance.tokens ?? 'unknown'}
                  </p>
                )}
                {recoveryPlan.investigation.analysis.selection?.abstain && (
                  <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                    The model abstained from applicability conclusions.
                  </p>
                )}
                <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Missing/needs verification:{' '}
                  {recoveryPlan.investigation.analysis.missingFacts.join(', ')}
                </p>
                <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Suggested next steps (no action executed):{' '}
                  {recoveryPlan.investigation.analysis.nextActions.join(', ')}
                </p>

                {/* Evidence clauses */}
                {recoveryPlan.investigation.analysis.evidence
                  .filter((e) => {
                    const sel = recoveryPlan.investigation?.analysis?.selection;
                    return (
                      sel && [...sel.applicableClauseIds, ...sel.exceptionClauseIds].includes(e.id)
                    );
                  })
                  .map((e) => (
                    <Expandable
                      key={e.id}
                      title={`${e.title} · ${e.revision} · clause ${e.clause} · page ${e.page_number} · UNVERIFIED_REFERENCE`}
                    >
                      <p>{e.body}</p>
                      <a
                        href={e.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'var(--accent)', fontSize: 13 }}
                      >
                        Official source
                      </a>
                      <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                        Extraction: {e.extraction_method}. Human review and latest-amendment
                        verification pending.
                      </p>
                    </Expandable>
                  ))}
              </>
            )}
          </section>
        )}

        {/* Assessment */}
        {recoveryPlan.assessment && (
          <>
            <h3
              style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', margin: '16px 0 8px' }}
            >
              Policy Assessment
            </h3>
            <p>
              <strong style={{ color: 'var(--ink)' }}>Decision:</strong>{' '}
              {recoveryPlan.assessment.decision}
            </p>
            <p style={{ color: 'var(--ink-secondary)' }}>{recoveryPlan.assessment.explanation}</p>
            {recoveryPlan.assessment.citations.map((c) => (
              <p key={c.id} style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0' }}>
                📄 {c.title} · {c.clause} · {c.revision} ·{' '}
                {c.evidenceStatus ?? 'UNVERIFIED_REFERENCE'}
                <br />
                <em>{c.summary}</em>
              </p>
            ))}
          </>
        )}

        {/* Missing Evidence */}
        {recoveryPlan.missingEvidence.length > 0 && (
          <>
            <h3
              style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', margin: '16px 0 8px' }}
            >
              Missing Evidence
            </h3>
            <ul style={{ paddingLeft: 20 }}>
              {recoveryPlan.missingEvidence.map((e, i) => (
                <li key={i} style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>
                  {e}
                </li>
              ))}
            </ul>
          </>
        )}
      </Expandable>

      {/* Activity Timeline */}
      {recoveryPlan.timeline.length > 0 && (
        <Expandable title="Activity timeline">
          <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink)', marginBottom: 12 }}>
            Activity Timeline
          </h3>
          {recoveryPlan.timeline.map((t, i) => (
            <p key={i} style={{ fontSize: 13, color: 'var(--ink-secondary)', marginBottom: 4 }}>
              {new Date(t.timestamp).toLocaleTimeString()} · {t.action.replace(/_/g, ' ')}
              {t.synthetic && <span style={{ color: 'var(--muted)' }}> · synthetic</span>}
            </p>
          ))}
        </Expandable>
      )}
    </section>
  );
}
