'use client';
import { useTheme, setTheme, type Theme } from '../ui/ThemeProvider';
import { Sun, Moon, Monitor, LogOut, ShieldCheck } from 'lucide-react';
import styles from './dashboard.module.css';

export default function SettingsPage({
  signedIn,
  onSignOut,
  busy,
}: {
  signedIn: boolean;
  available: boolean;
  onSignOut: () => void;
  busy: boolean;
}) {
  const theme = useTheme();

  function selectTheme(t: Theme) {
    setTheme(t);
  }

  const themeOptions: { value: Theme; label: string; icon: typeof Sun; preview: string }[] = [
    { value: 'light', label: 'Light', icon: Sun, preview: 'var(--theme-light-preview)' },
    { value: 'dark', label: 'Dark', icon: Moon, preview: 'var(--theme-dark-preview)' },
    {
      value: 'system',
      label: 'System',
      icon: Monitor,
      preview:
        'linear-gradient(135deg, var(--theme-light-preview) 50%, var(--theme-dark-preview) 50%)',
    },
  ];

  return (
    <div style={{ maxWidth: 600 }}>
      {/* Appearance */}
      <section className={styles.card} style={{ marginBottom: 20 }}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>Appearance</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
          Choose your preferred theme. Your selection is saved to this browser.
        </p>
        <div style={{ display: 'grid', gap: 8 }}>
          {themeOptions.map(({ value, label, icon: Icon, preview }) => (
            <button
              key={value}
              className={theme === value ? styles.themeOptionActive : styles.themeOption}
              onClick={() => selectTheme(value)}
              aria-pressed={theme === value}
            >
              <span className={styles.themePreview} style={{ background: preview }} />
              <Icon size={18} />
              <span style={{ fontWeight: 500 }}>{label}</span>
              {theme === value && (
                <span className={styles.badgeAccent} style={{ marginLeft: 'auto' }}>
                  Active
                </span>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Demo Session */}
      {signedIn && (
        <section className={styles.card} style={{ marginBottom: 20 }}>
          <div className={styles.cardHeader}>
            <span className={styles.cardTitle}>Demo Session</span>
            <span className={styles.badgeAccent}>Active</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>
            You are in a private synthetic demo session. Your session gives access to saved demo
            records on this application. Ending the session does not delete those records.
          </p>
          <button className={styles.buttonDanger} disabled={busy} onClick={onSignOut}>
            <LogOut size={16} /> End Session
          </button>
        </section>
      )}

      {/* About */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>About TripRescue AI</span>
          <span className={styles.stageBadge}>Educational demo</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 12 }}>
          TripRescue AI is an educational passenger experience demonstrating AI-powered flight
          disruption recovery. Real bookings, payments and airline messaging are disabled.
        </p>
        <div
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'flex-start',
            padding: 14,
            background: 'var(--bg)',
            borderRadius: 10,
            border: '1px solid var(--line)',
          }}
        >
          <ShieldCheck size={18} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
            <strong style={{ color: 'var(--ink)', display: 'block', marginBottom: 4 }}>
              Privacy & Safety
            </strong>
            Private to this demo session. Use fictional travel details only. No names, contact
            details, or payment information. When configured, synthetic requests are sent to
            OpenRouter and flight-search parameters to SerpApi. Do not enter personal or payment
            information.
          </div>
        </div>
      </section>
    </div>
  );
}
