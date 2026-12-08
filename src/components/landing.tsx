'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  FileCheck2,
  Plane,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
export default function Landing() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void fetch('/api/v1/landing/view', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    }).catch(() => {});
  }, []);
  return (
    <div className="landing">
      <header>
        <Link href="/welcome" className="brand">
          <span className="brand-icon">
            <Plane size={22} />
          </span>
          triprescue<span className="brand-ai">AI</span>
        </Link>
        <Link className="button secondary" href="/">
          Open workspace <ArrowRight size={15} />
        </Link>
      </header>
      <main>
        <section className="landing-hero">
          <span className="hero-tag">
            <Sparkles size={14} /> FOR THE PEOPLE WHO KEEP TRAVELLERS MOVING
          </span>
          <h1>
            Plans change.
            <br />
            Find a clearer way forward.
          </h1>
          <p>
            An evidence-based recovery workspace for travel agencies.
            <br />
            Bring disruption monitoring, policy references, and human decisions together.
          </p>
          <a href="#evaluation" className="button primary">
            Request an educational evaluation <ArrowRight size={16} />
          </a>
          <small>Synthetic passenger cases · No booking or refund execution</small>
        </section>
        <div className="landing-features">
          {[
            {
              icon: Compass,
              title: 'Notice what changed',
              text: 'Turn a recorded cancellation or delay into a persistent recovery case.',
            },
            {
              icon: BookOpen,
              title: 'Start with the evidence',
              text: 'Review official policy sources, missing facts, and clearly labeled alternatives.',
            },
            {
              icon: FileCheck2,
              title: 'Keep the final say',
              text: 'Review a versioned draft, record your decision, and track the follow-up.',
            },
          ].map(({ icon: Icon, title, text }) => (
            <article key={title}>
              <Icon size={23} />
              <h2>{title}</h2>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <section id="evaluation" className="evaluation-card">
          <div>
            <span className="eyebrow">HELP US TEST THE WORKFLOW</span>
            <h2>Built with agency feedback.</h2>
            <p>
              We are seeking agency staff to evaluate a college project using synthetic cases.
              Interviews, pilots, time savings, and willingness to pay are still being validated.
            </p>
            <div className="landing-privacy">
              <ShieldCheck size={18} />
              <span>
                Your contact stays out of AI prompts. Interest records are retained for 30 days. No
                message is sent automatically.
              </span>
            </div>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              const f = new FormData(e.currentTarget);
              try {
                const r = await fetch('/api/v1/landing/interest', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({
                    email: f.get('email'),
                    agency: f.get('agency'),
                    consent: f.get('consent') === 'on',
                  }),
                });
                const v = await r.json();
                setMessage(r.ok ? v.message : v.error.message);
              } catch {
                setMessage('Could not save your interest. Please try again.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Agency / travel desk
              <input name="agency" required minLength={2} maxLength={80} />
            </label>
            <label>
              Contact email
              <input name="email" type="email" autoComplete="email" required maxLength={254} />
            </label>
            <label className="checkbox-label">
              <input name="consent" type="checkbox" required />I agree to store these details for
              the educational evaluation.
            </label>
            <button className="button primary full-width" disabled={busy}>
              {busy ? 'Saving…' : 'Register interest'} <ArrowRight size={15} />
            </button>
            {message && (
              <p role="status" className="form-message">
                {message}
              </p>
            )}
          </form>
        </section>
        <section className="pricing-hypothesis">
          <h2>Pricing is a hypothesis to test.</h2>
          <p>
            The educational evaluation is free. Future seat-based and usage-based pricing will
            depend on agency interviews and measured operating costs. No payment is collected.
          </p>
        </section>
      </main>
      <footer>
        TripRescue AI · College educational project · No airline or regulator affiliation
      </footer>
    </div>
  );
}
