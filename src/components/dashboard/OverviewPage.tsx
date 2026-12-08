'use client';
import { MessageCircle, Search, ShieldCheck, ArrowRight, Plane } from 'lucide-react';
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
    };
    confirmed: boolean;
    messages: { role: string; text: string }[];
  };
  prepared?: { errors: string[]; request: Record<string, unknown> | null };
};

type DemoSessionInfo = {
  id: string;
  status: string;
  case_id: string | null;
};

export default function OverviewPage({
  conversations,
  currentConversation,
  demoSession,
  onNavigate,
}: {
  conversations: Conversation[];
  currentConversation: Conversation | null;
  demoSession: DemoSessionInfo | null;
  onNavigate: (view: string) => void;
}) {
  const i = currentConversation?.state.intent;

  return (
    <div>
      {/* Welcome */}
      <div className="journey-welcome">
        <div>
          <p className={styles.eyebrow}>Your Travel Companion</p>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(32px,4vw,52px)',
              fontWeight: 700,
              letterSpacing: '-0.5px',
              color: 'var(--ink)',
              margin: '0 0 8px',
            }}
          >
            A little less uncertainty. A better next step.
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: 15, maxWidth: 500, margin: 0 }}>
            Plan trips, search flights, and get support when things go wrong — with clear sources
            and you in control. Monitoring events are simulated.
          </p>
        </div>

        <figure className="journey-welcome-photo">
          <TravelImage scene="clouds" sizes="(max-width: 760px) 100vw, 35vw" />
          <figcaption>Travel inspiration · not a booked flight</figcaption>
        </figure>
      </div>

      <div className={styles.journeyStrip}>
        <span>
          <strong>01</strong> Describe your trip
        </span>
        <span>
          <strong>02</strong> Compare research
        </span>
        <span>
          <strong>03</strong> Simulate & recover
        </span>
      </div>
      {demoSession?.case_id && (
        <div role="status" className={styles.recoveryBanner}>
          A simulated disruption needs your attention.{' '}
          <button className={styles.buttonGhost} onClick={() => onNavigate('recovery')}>
            Review recovery
          </button>
        </div>
      )}
      {/* Quick Actions */}
      <div className={styles.grid3} style={{ marginBottom: 28 }}>
        <button className={styles.quickAction} onClick={() => onNavigate('assistant')}>
          <span className={styles.quickActionIcon}>
            <MessageCircle size={22} />
          </span>
          <span className={styles.quickActionLabel}>Start Planning</span>
          <span className={styles.quickActionDesc}>Describe your trip to the AI assistant</span>
        </button>
        <button className={styles.quickAction} onClick={() => onNavigate('flights')}>
          <span className={styles.quickActionIcon}>
            <Search size={22} />
          </span>
          <span className={styles.quickActionLabel}>Search Flights</span>
          <span className={styles.quickActionDesc}>Compare provider-backed flight options</span>
        </button>
        <button className={styles.quickAction} onClick={() => onNavigate('recovery')}>
          <span className={styles.quickActionIcon}>
            <ShieldCheck size={22} />
          </span>
          <span className={styles.quickActionLabel}>Recovery Center</span>
          <span className={styles.quickActionDesc}>Get help when flights are disrupted</span>
        </button>
      </div>

      {/* Active Journey */}
      {currentConversation && i && (i.origin || i.destination) && (
        <div className={`${styles.card} ${styles.cardHover}`} style={{ marginBottom: 20 }}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>Active Journey</span>
            <span
              className={
                currentConversation.state.confirmed ? styles.badgeAccent : styles.badgeMuted
              }
            >
              {currentConversation.state.confirmed ? 'Requirements confirmed' : 'Draft'}
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              fontSize: 20,
              fontWeight: 600,
              color: 'var(--ink)',
              marginBottom: 8,
            }}
          >
            {i.origin ?? 'Departure?'} <ArrowRight size={18} style={{ color: 'var(--muted)' }} />{' '}
            {i.destination ?? 'Destination?'}
          </div>
          {i.departureDate && (
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 16px' }}>
              Departure: {i.departureDate}
            </p>
          )}
          <button className={styles.buttonPrimary} onClick={() => onNavigate('assistant')}>
            Continue Planning <ArrowRight size={16} />
          </button>
        </div>
      )}

      {/* Demo Status */}
      {demoSession && (
        <div className={`${styles.card} ${styles.cardHover}`} style={{ marginBottom: 20 }}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>Synthetic Demo</span>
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
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 12px' }}>
            A fictional flight simulation is{' '}
            {demoSession.status === 'COMPLETED' ? 'complete' : 'in progress'}.
          </p>
          {demoSession.case_id && (
            <button className={styles.buttonGhost} onClick={() => onNavigate('recovery')}>
              View Recovery <ArrowRight size={14} />
            </button>
          )}
        </div>
      )}

      {/* Recent Conversations */}
      {conversations.length > 0 && (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>Recent Conversations</span>
            <span className={styles.cardMeta}>{conversations.length} total</span>
          </div>
          {conversations.slice(0, 5).map((c) => (
            <div
              key={c.id}
              style={{
                padding: '10px 0',
                borderBottom: '1px solid var(--line)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 13,
              }}
            >
              <span style={{ color: 'var(--ink)' }}>
                <Plane
                  size={14}
                  style={{ verticalAlign: 'middle', marginRight: 8, color: 'var(--accent)' }}
                />
                {c.state.intent.origin ?? 'New'} → {c.state.intent.destination ?? 'journey'}
              </span>
              <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                {c.state.intent.departureDate ?? 'Details pending'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Empty state when no conversations */}
      {conversations.length === 0 && !currentConversation && (
        <div className={styles.emptyState} style={{ marginTop: 20 }}>
          <div className={styles.emptyIcon}>
            <Plane size={28} />
          </div>
          <h3
            style={{
              color: 'var(--ink)',
              margin: '0 0 8px',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
            }}
          >
            No trips yet
          </h3>
          <p style={{ maxWidth: 320, margin: '0 auto 16px' }}>
            Start your first conversation with the AI assistant to begin planning a trip.
          </p>
          <button className={styles.buttonPrimary} onClick={() => onNavigate('assistant')}>
            Start Planning <ArrowRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
