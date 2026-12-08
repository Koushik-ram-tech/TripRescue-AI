'use client';
import { useEffect, useRef, type FormEvent, type RefObject } from 'react';
import { ArrowRight, Check, Compass, Plane, Plus, Send } from 'lucide-react';
import styles from './dashboard.module.css';
import { VoiceControls } from './VoiceControls';
import { RequirementEditor } from './RequirementEditor';

type Conversation = {
  id: string;
  version: number;
  state: {
    intent: {
      origin: string | null;
      destination: string | null;
      departureDate: string | null;
      returnDate: string | null;
      budget: number | null;
      budgetStrict: boolean;
      currency: string;
      timing: string;
      passengers: number;
      tripType: string;
      cabin: string;
      nonstop: boolean;
      baggage: string;
    };
    confirmed: boolean;
    messages: { role: string; text: string }[];
    mode: string;
    inference?: { model?: string; fallback?: string };
    referenceDate: string;
  };
  prepared?: { errors: string[]; request: Record<string, unknown> | null };
};

const EXAMPLE =
  'Find me a flight from Bengaluru to Mumbai this Saturday morning for less than ₹5,000.';

export default function AssistantPage({
  signedIn,
  available,
  busy,
  text,
  setText,
  current,
  error,
  onStart,
  onSend,
  onConfirm,
  onNewConversation,
  onSelectConversation,
  conversations,
  composerRef,
  onExplore,
}: {
  onExplore: () => void;
  signedIn: boolean;
  available: boolean;
  busy: boolean;
  text: string;
  setText: (t: string) => void;
  current: Conversation | null;
  error: string;
  onStart: () => void;
  onSend: (e: FormEvent) => void;
  onConfirm: () => void;
  onNewConversation: () => void;
  onSelectConversation: (c: Conversation) => void;
  conversations: Conversation[];
  composerRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const tail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tail.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [current?.state.messages.length]);

  if (!signedIn) {
    return (
      <div className={styles.welcomeScreen}>
        <div className={styles.welcomeIcon}>
          <Plane size={34} />
        </div>
        <h2 className={styles.welcomeTitle}>Where would you like to go?</h2>
        <p className={styles.welcomeDesc}>
          Start a private, synthetic traveler session. I can interpret supported Indian routes,
          dates and preferences, then prepare a request for your review.
        </p>
        <button className={styles.buttonPrimary} disabled={!available || busy} onClick={onStart}>
          Start private demo <ArrowRight size={18} />
        </button>
        {!available && (
          <p style={{ marginTop: 16, fontSize: 13, color: 'var(--muted)' }}>
            This demo is available only on a locally configured application. Hosted passenger
            accounts are not enabled.
          </p>
        )}
        <p className={styles.welcomeSmall}>
          No account registration. Test search and approved sandbox orders require configured
          providers.
        </p>
      </div>
    );
  }

  const i = current?.state.intent;
  const complete = Boolean(current?.prepared?.request);

  return (
    <div className={styles.assistantLayout}>
      {/* Conversation List */}
      <div className={styles.conversationList}>
        <button className={styles.newConvoBtn} disabled={busy} onClick={onNewConversation}>
          <Plus size={16} /> New conversation
        </button>
        {conversations.slice(0, 10).map((c) => (
          <button
            key={c.id}
            className={c.id === current?.id ? styles.conversationBtnActive : styles.conversationBtn}
            disabled={busy}
            onClick={() => onSelectConversation(c)}
          >
            {c.state.intent.origin ?? 'New'} → {c.state.intent.destination ?? 'journey'}
            <span className={styles.conversationMeta}>
              {c.state.intent.departureDate ?? 'Details to explore'}
            </span>
          </button>
        ))}
      </div>

      {/* Chat Area */}
      <div className={styles.chatArea}>
        {/* Status bar */}
        <div
          style={{
            padding: '10px 20px',
            borderBottom: '1px solid var(--line)',
            fontSize: 11,
            color: 'var(--muted)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: 'var(--accent)',
              display: 'inline-block',
            }}
          />
          {current?.state.mode === 'OPENROUTER' ? 'OpenRouter inference' : 'Limited local parser'}
          <span style={{ marginLeft: 'auto', fontSize: 10 }}>
            {current?.state.mode === 'OPENROUTER'
              ? current.state.inference?.model
              : 'No LLM inference'}{' '}
            · Research, not booking
          </span>
        </div>

        {/* Messages */}
        <div className={styles.chatMessages} aria-live="polite" aria-relevant="additions text">
          {/* Initial greeting */}
          <div className={styles.chatBubbleAI}>
            <span className={styles.chatAvatar}>
              <Compass size={16} />
            </span>
            <div className={styles.chatContent}>
              <strong>Let&apos;s plan your next trip.</strong>
              <p>
                Share your departure city, destination and travel date. Add a budget or time
                preference if you have one.
              </p>
              <button
                className={styles.chatSuggestion}
                disabled={busy}
                onClick={() => setText(EXAMPLE)}
              >
                Try Bengaluru → Mumbai this Saturday <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Conversation messages */}
          {current?.state.messages.map((m, n) =>
            m.role === 'traveler' ? (
              <div key={`${current.id}-${n}`} className={styles.chatBubbleUser}>
                <p>{m.text}</p>
              </div>
            ) : (
              <div key={`${current.id}-${n}`} className={styles.chatBubbleAI}>
                <span className={styles.chatAvatar}>
                  <Compass size={16} />
                </span>
                <div className={styles.chatContent}>
                  <p>{m.text}</p>
                </div>
              </div>
            ),
          )}
          <div ref={tail} />
        </div>

        {/* Travel Requirements Card */}
        {i && current && current.state.messages.length > 0 && (
          <div style={{ padding: '0 20px 12px' }}>
            <section className={styles.card} aria-label="Interpreted travel requirements">
              <div className={styles.cardHeader}>
                <span className={styles.eyebrow} style={{ margin: 0 }}>
                  Your Request
                </span>
                <span className={styles.cardMeta}>
                  {current.state.confirmed && complete
                    ? 'Confirmed · not searched'
                    : 'Review before confirming'}
                </span>
              </div>
              <div
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  letterSpacing: '0.5px',
                  color: 'var(--ink)',
                  margin: '8px 0 16px',
                }}
              >
                {i.origin ?? 'Departure?'}{' '}
                <ArrowRight size={20} style={{ color: 'var(--muted)' }} />{' '}
                {i.destination ?? 'Destination?'}
              </div>
              <div className={styles.detailGrid}>
                <div>
                  <div className={styles.detailLabel}>Departure</div>
                  <div className={styles.detailValue}>{i.departureDate ?? 'Not specified'}</div>
                </div>
                <div>
                  <div className={styles.detailLabel}>Time preference</div>
                  <div className={styles.detailValue}>{i.timing.toLowerCase()} · IST</div>
                </div>
                <div>
                  <div className={styles.detailLabel}>Total budget (INR)</div>
                  <div className={styles.detailValue}>
                    {i.budget === null
                      ? 'No limit set'
                      : `${i.budgetStrict ? 'Less than' : 'Up to'} ₹${i.budget.toLocaleString('en-IN')}`}
                  </div>
                </div>
                <div>
                  <div className={styles.detailLabel}>Travelers & cabin</div>
                  <div className={styles.detailValue}>
                    {i.passengers} adult(s) · {i.cabin.toLowerCase().replaceAll('_', ' ')}
                  </div>
                </div>
                <div>
                  <div className={styles.detailLabel}>Trip type</div>
                  <div className={styles.detailValue}>
                    {i.tripType === 'ONE_WAY'
                      ? 'One-way'
                      : `Return · ${i.returnDate ?? 'date needed'}`}
                  </div>
                </div>
                <div>
                  <div className={styles.detailLabel}>Preferences</div>
                  <div className={styles.detailValue}>
                    {i.nonstop ? 'Prefer nonstop' : 'No stop preference'}
                    {i.baggage === 'CHECKED' ? ' · checked baggage required' : ''}
                  </div>
                </div>
              </div>
              <p className={styles.context}>
                Relative dates use Asia/Kolkata. Interpreted on {current.state.referenceDate}.
                &quot;This&quot; weekday includes today; &quot;next&quot; is the following
                occurrence, at least 7 days away. Morning means 06:00–12:00 IST.
              </p>
              <p className={styles.context}>
                Unless you specify otherwise: 1 adult, economy, one-way, INR total budget. These are
                visible defaults, not inferred facts.
              </p>
              {current.prepared?.errors && current.prepared.errors.length > 0 && (
                <p className={styles.blocked}>
                  More details or a supported request are needed before confirmation.
                </p>
              )}
              <RequirementEditor
                key={current.version}
                date={i.departureDate}
                budget={i.budget}
                strict={i.budgetStrict}
                timing={i.timing}
                onDraft={(draft) => {
                  setText(draft);
                  composerRef.current?.focus();
                }}
              />
              <button
                className={styles.buttonPrimary}
                disabled={busy || !complete || current.state.confirmed}
                onClick={onConfirm}
              >
                <Check size={16} />
                {current.state.confirmed && complete
                  ? 'Requirements confirmed'
                  : 'Confirm travel requirements'}
              </button>
              {current.state.confirmed && complete && (
                <>
                  <button className={styles.buttonGhost} onClick={onExplore}>
                    Explore matching flights <ArrowRight size={16} />
                  </button>
                  <p role="status" className={styles.success}>
                    Your structured request is ready for the flight-search tool in Explore Flights.
                    Confirming requirements does not create an order.
                  </p>
                  <details style={{ marginTop: 12 }}>
                    <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--accent)' }}>
                      View structured request
                    </summary>
                    <pre className={styles.codeBlock}>
                      {JSON.stringify(current.prepared?.request, null, 2)}
                    </pre>
                  </details>
                </>
              )}
            </section>
          </div>
        )}

        {/* Inference fallback notice */}
        {current?.state.inference?.fallback && (
          <p className={styles.context} style={{ padding: '0 20px' }}>
            {current.state.inference.fallback}
          </p>
        )}

        {/* Error */}
        {error && (
          <div className={styles.error} style={{ margin: '0 20px 12px' }}>
            {error} <button onClick={() => window.location.reload()}>Reload conversation</button>
          </div>
        )}
        {busy && <p className={styles.saving}>Saving your request…</p>}

        {current && (
          <VoiceControls
            key={current.id}
            id={current.id}
            version={current.version}
            messages={current.state.messages}
            busy={busy}
            onDraft={(draft) => {
              setText(draft);
              composerRef.current?.focus();
            }}
          />
        )}
        {/* Composer */}
        <form className={styles.chatComposer} onSubmit={onSend}>
          <label className={styles.chatLabel} htmlFor="travel-message">
            Your travel request or correction
          </label>
          <div className={styles.chatInput}>
            <textarea
              id="travel-message"
              className={styles.chatTextarea}
              ref={composerRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1200}
              rows={2}
              placeholder="From Bengaluru to Mumbai this Saturday morning, under ₹5,000…"
              disabled={busy}
            />
            <button
              className={styles.chatSend}
              aria-label="Send travel request"
              type="submit"
              disabled={busy || !text.trim()}
            >
              <Send size={18} />
            </button>
          </div>
          <p className={styles.chatHint}>
            Interpretation mode shown above · Indian airports · YYYY-MM-DD or relative dates · No
            real passenger information
          </p>
        </form>
      </div>
    </div>
  );
}
