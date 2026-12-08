'use client';

import { ScrollReveal } from '../ui/ScrollReveal';

const stats = [
  { value: 3, suffix: '', label: 'Journey steps', desc: 'Plan, research, simulate recovery' },
  { value: 0, suffix: '', label: 'Real purchases', desc: 'No tickets or payments processed' },
  {
    value: 1,
    suffix: '',
    label: 'Passenger in control',
    desc: 'Review requirements and approve retries',
  },
];

export function Stats() {
  return (
    <section
      id="stats"
      style={{
        padding: '100px 24px',
        background: 'var(--stat-bg)',
        color: 'var(--stat-text)',
      }}
    >
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <ScrollReveal>
          <div style={{ textAlign: 'center', marginBottom: 64 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '2px',
                textTransform: 'uppercase',
                color: 'var(--accent)',
              }}
            >
              By The Numbers
            </span>
            <h2
              style={{
                fontSize: 'clamp(28px, 4vw, 44px)',
                fontWeight: 700,
                letterSpacing: '-1.5px',
                color: 'inherit',
                margin: '16px 0',
              }}
            >
              Built to be trusted
            </h2>
          </div>
        </ScrollReveal>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 32,
          }}
        >
          {stats.map((stat, i) => (
            <ScrollReveal key={stat.label} delay={i * 0.1}>
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontSize: 'clamp(36px, 5vw, 56px)',
                    fontWeight: 700,
                    letterSpacing: '-2px',
                    color: 'var(--accent)',
                    lineHeight: 1.1,
                  }}
                >
                  {stat.value}
                  {stat.suffix}
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 600,
                    marginTop: 8,
                    color: 'inherit',
                  }}
                >
                  {stat.label}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--stat-text)',
                    marginTop: 4,
                  }}
                >
                  {stat.desc}
                </div>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
