'use client';

import { ScrollReveal } from '../ui/ScrollReveal';
import { MagneticButton } from '../ui/MagneticButton';
import Link from 'next/link';

export function CTA() {
  return (
    <section style={{ padding: '100px 24px', background: 'var(--landing-bg)' }}>
      <div style={{ maxWidth: 800, margin: '0 auto', textAlign: 'center' }}>
        <ScrollReveal>
          <div
            style={{
              background: 'var(--action)',
              borderRadius: 24,
              padding: 'clamp(48px, 8vw, 80px) clamp(32px, 5vw, 64px)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Decorative circle */}
            <div
              style={{
                position: 'absolute',
                width: 300,
                height: 300,
                borderRadius: '50%',
                border: '1px solid rgba(4,4,10,0.08)',
                top: '-100px',
                right: '-50px',
                pointerEvents: 'none',
              }}
            />

            <h2
              style={{
                fontSize: 'clamp(28px, 4vw, 48px)',
                fontWeight: 700,
                letterSpacing: '-1.5px',
                color: 'var(--on-action)',
                margin: '0 0 16px',
                position: 'relative',
              }}
            >
              Ready to rescue your journey?
            </h2>
            <p
              style={{
                fontSize: 'clamp(14px, 2vw, 18px)',
                color: 'var(--on-action)',
                lineHeight: 1.7,
                maxWidth: 480,
                margin: '0 auto 32px',
                position: 'relative',
              }}
            >
              Free, transparent, and built for passengers. No sign-up required for the demo.
            </p>
            <MagneticButton>
              <Link
                href="/dashboard"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 16,
                  fontWeight: 700,
                  padding: '18px 36px',
                  borderRadius: 12,
                  background: 'var(--panel)',
                  color: 'var(--ink)',
                  position: 'relative',
                  transition: 'transform 0.2s',
                }}
              >
                Launch TripRescue AI
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </Link>
            </MagneticButton>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
