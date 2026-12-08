'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ScrollReveal } from '../ui/ScrollReveal';

const faqs = [
  {
    q: 'Is TripRescue AI really free?',
    a: 'Yes. TripRescue uses only free-tier APIs (OpenRouter free models, SerpApi). There are no premium tiers, no hidden charges, and no paywalls. It is an educational demonstration project.',
  },
  {
    q: 'Does it collect my personal data?',
    a: 'Use fictional travel details only. Saved demo conversations are stored by the application. Configured providers receive synthetic requests and search parameters; do not enter personal or payment information.',
  },
  {
    q: 'What happens when my flight is cancelled?',
    a: 'In the synthetic demonstration, the running backend scheduler detects simulated events and opens a saved recovery case. It can investigate retrieved policy snapshots. This is not real flight-status monitoring.',
  },
  {
    q: 'Are the DGCA policies accurate?',
    a: 'Source excerpts retain their citations, but human review and current-amendment verification remain required. A successful model response does not establish a passenger entitlement.',
  },
  {
    q: 'What if the AI model is unavailable?',
    a: 'Intake uses an identified local fallback when inference fails. Recovery investigations have bounded retries and backoff, then stop. You can explicitly request a new bounded attempt from Recovery Center.',
  },
  {
    q: 'Can I use this for real flight disruptions?',
    a: 'TripRescue is an educational demonstration. While the DGCA policies and recovery logic are based on real regulations, the system uses synthetic bookings and free AI models. For actual legal claims, consult a legal professional.',
  },
];

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section id="faq" style={{ padding: '100px 24px', background: 'var(--section-alt-bg)' }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <ScrollReveal>
          <div style={{ textAlign: 'center', marginBottom: 56 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '2px',
                textTransform: 'uppercase',
                color: 'var(--accent)',
              }}
            >
              FAQ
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
              Common questions
            </h2>
          </div>
        </ScrollReveal>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {faqs.map((faq, i) => (
            <ScrollReveal key={i} delay={i * 0.05}>
              <div
                style={{
                  background: 'var(--card-bg)',
                  border: '1px solid var(--card-border)',
                  borderRadius: 12,
                  overflow: 'hidden',
                }}
              >
                <button
                  onClick={() => setOpenIndex(openIndex === i ? null : i)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '20px 24px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    color: 'var(--ink)',
                    fontSize: 15,
                    fontWeight: 600,
                    gap: 16,
                  }}
                >
                  {faq.q}
                  <motion.svg
                    animate={{ rotate: openIndex === i ? 45 : 0 }}
                    transition={{ duration: 0.2 }}
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    style={{ flexShrink: 0 }}
                  >
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </motion.svg>
                </button>
                <AnimatePresence>
                  {openIndex === i && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      style={{ overflow: 'hidden' }}
                    >
                      <p
                        style={{
                          padding: '0 24px 20px',
                          fontSize: 14,
                          color: 'var(--muted)',
                          lineHeight: 1.7,
                          margin: 0,
                        }}
                      >
                        {faq.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
