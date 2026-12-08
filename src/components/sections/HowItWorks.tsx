'use client';

import { ScrollReveal } from '../ui/ScrollReveal';

const steps = [
  {
    num: '01',
    title: 'Plan Your Trip',
    desc: 'Describe a route, date and preferences. Review and confirm the interpreted requirements.',
    icon: '✈️',
  },
  {
    num: '02',
    title: 'Search & Compare',
    desc: 'Request provider-backed flight research. Compare reported prices, times, stops and available fare details.',
    icon: '🔍',
  },
  {
    num: '03',
    title: 'Simulate & Monitor',
    desc: 'Start a fictional reservation. The running backend worker or n8n schedule advances simulated events.',
    icon: '📋',
  },
  {
    num: '04',
    title: 'Detect Disruptions',
    desc: 'A scheduled simulated cancellation opens a recovery case. Reopen the app to see its saved status.',
    icon: '⚠️',
  },
  {
    num: '05',
    title: 'Investigate & Cite',
    desc: 'The investigation retrieves stored DGCA evidence and validates model-selected citations. Unreviewed sources stay labeled.',
    icon: '📚',
  },
  {
    num: '06',
    title: 'Recovery Plan',
    desc: 'Review next steps and missing facts. Airline actions and policy applicability require further review; no refunds are submitted.',
    icon: '🛡️',
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" style={{ padding: '100px 24px', background: 'var(--landing-bg)' }}>
      <div style={{ maxWidth: 800, margin: '0 auto' }}>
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
              How It Works
            </span>
            <h2
              style={{
                fontSize: 'clamp(28px, 4vw, 44px)',
                fontWeight: 700,
                letterSpacing: '-1.5px',
                color: 'var(--ink)',
                margin: '16px 0',
              }}
            >
              From planning to simulated recovery
            </h2>
            <p style={{ fontSize: 16, color: 'var(--muted)', maxWidth: 500, margin: '0 auto' }}>
              A guided demonstration with a durable backend workflow.
            </p>
          </div>
        </ScrollReveal>

        {/* Timeline */}
        <div style={{ position: 'relative' }}>
          {/* Vertical line */}
          <div
            style={{
              position: 'absolute',
              left: 24,
              top: 0,
              bottom: 0,
              width: 2,
              background: 'var(--line)',
            }}
          />

          {steps.map((step, i) => (
            <ScrollReveal key={step.num} delay={i * 0.1}>
              <div
                style={{
                  display: 'flex',
                  gap: 24,
                  paddingBottom: i < steps.length - 1 ? 48 : 0,
                  position: 'relative',
                }}
              >
                {/* Dot */}
                <div
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: '50%',
                    background: 'var(--accent-subtle)',
                    border: '2px solid var(--accent)',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                    fontSize: 20,
                    zIndex: 1,
                  }}
                >
                  {step.icon}
                </div>

                {/* Content */}
                <div style={{ paddingTop: 4 }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '1.5px',
                      color: 'var(--accent)',
                      marginBottom: 6,
                    }}
                  >
                    STEP {step.num}
                  </div>
                  <h3
                    style={{
                      fontSize: 20,
                      fontWeight: 600,
                      color: 'var(--ink)',
                      margin: '0 0 8px',
                    }}
                  >
                    {step.title}
                  </h3>
                  <p
                    style={{
                      fontSize: 14,
                      color: 'var(--muted)',
                      lineHeight: 1.7,
                      margin: 0,
                    }}
                  >
                    {step.desc}
                  </p>
                </div>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
