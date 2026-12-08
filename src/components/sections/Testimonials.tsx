'use client';

import { useState } from 'react';
import { ScrollReveal } from '../ui/ScrollReveal';

const testimonials = [
  {
    quote:
      'Describe a Bengaluru to Mumbai trip. Confirm the date, budget and departure window before researching provider offers.',
    author: 'Plan with clarity',
    role: 'Illustrative demo scenario — not a customer testimonial',
  },
  {
    quote:
      'Run a fictional journey and see a scheduled simulated cancellation become a saved recovery case, even with the browser closed.',
    author: 'Understand what happens next',
    role: 'Requires the application and backend scheduler to remain running',
  },
  {
    quote:
      'Inspect the policy references and model provenance, or explicitly retry a failed investigation. Human policy review remains required.',
    author: 'Keep the evidence in view',
    role: 'Educational guidance — no entitlement is guaranteed',
  },
];

export function Testimonials() {
  const [active, setActive] = useState(0);

  return (
    <section style={{ padding: '100px 24px', background: 'var(--landing-bg)' }}>
      <div style={{ maxWidth: 800, margin: '0 auto' }}>
        <ScrollReveal>
          <div style={{ textAlign: 'center', marginBottom: 48 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '2px',
                textTransform: 'uppercase',
                color: 'var(--accent)',
              }}
            >
              Demonstration scenarios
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
              Three ways to explore TripRescue
            </h2>
          </div>
        </ScrollReveal>

        <ScrollReveal>
          <div
            style={{
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: 16,
              padding: 'clamp(32px, 5vw, 48px)',
              textAlign: 'center',
              minHeight: 240,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
            }}
          >
            <svg
              width="40"
              height="40"
              viewBox="0 0 24 24"
              fill="var(--accent)"
              style={{ margin: '0 auto 24px', opacity: 0.3 }}
            >
              <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
            </svg>
            <p
              style={{
                fontSize: 'clamp(16px, 2.5vw, 20px)',
                lineHeight: 1.7,
                color: 'var(--ink)',
                fontWeight: 400,
                margin: '0 0 32px',
                fontStyle: 'italic',
              }}
            >
              &ldquo;{testimonials[active].quote}&rdquo;
            </p>
            <div>
              <strong style={{ fontSize: 15, color: 'var(--ink)' }}>
                {testimonials[active].author}
              </strong>
              <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 0' }}>
                {testimonials[active].role}
              </p>
            </div>
          </div>
        </ScrollReveal>

        {/* Dots */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: 8,
            marginTop: 24,
          }}
        >
          {testimonials.map((_, i) => (
            <button
              key={i}
              onClick={() => setActive(i)}
              aria-label={`Show scenario ${i + 1}`}
              style={{
                width: active === i ? 32 : 10,
                height: 10,
                borderRadius: 5,
                background: active === i ? 'var(--accent)' : 'var(--line)',
                border: 'none',
                transition: 'all 0.3s',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        <p
          style={{
            fontSize: 11,
            color: 'var(--muted)',
            textAlign: 'center',
            marginTop: 24,
            fontStyle: 'italic',
          }}
        >
          Illustrative workflows, not customer feedback.
        </p>
      </div>
    </section>
  );
}
