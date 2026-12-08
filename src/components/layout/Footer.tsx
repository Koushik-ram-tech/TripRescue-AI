import Link from 'next/link';

const footerLinks = {
  Product: [
    { label: 'AI Assistant', href: '/dashboard#assistant' },
    { label: 'Explore Flights', href: '/dashboard#flights' },
    { label: 'My Trips', href: '/dashboard#trips' },
    { label: 'Recovery Center', href: '/dashboard#recovery' },
  ],
  Learn: [
    { label: 'How it works', href: '#how-it-works' },
    { label: 'Questions & answers', href: '#faq' },
    { label: 'Photo credits & licenses', href: '/images/travel/manifest.json' },
  ],
  Prototype: [
    { label: 'Privacy & safety', href: '/dashboard#settings' },
    { label: 'Start a private demo', href: '/dashboard' },
  ],
};

export function Footer() {
  return (
    <footer
      style={{
        background: 'var(--footer-bg)',
        borderTop: '1px solid var(--line)',
        padding: '64px 24px 32px',
      }}
    >
      <div
        style={{
          maxWidth: 1200,
          margin: '0 auto',
          display: 'grid',
          gridTemplateColumns: '2fr 1fr 1fr 1fr',
          gap: 48,
        }}
        className="footer-grid"
      >
        {/* Brand column */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'var(--action)',
                display: 'grid',
                placeItems: 'center',
                transform: 'rotate(-8deg)',
                color: 'var(--on-action)',
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                style={{ transform: 'rotate(-25deg)' }}
              >
                <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
              </svg>
            </div>
            <span
              style={{
                fontWeight: 700,
                fontSize: 18,
                color: 'var(--ink)',
                letterSpacing: '-0.5px',
              }}
            >
              TripRescue AI
            </span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.7, maxWidth: 300 }}>
            AI-powered flight disruption recovery. Free, transparent, and built for Indian
            passengers.
          </p>
          <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 24 }}>
            Educational demonstration — not legal advice.
          </p>
        </div>

        {/* Link columns */}
        {Object.entries(footerLinks).map(([title, links]) => (
          <div key={title}>
            <h4
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '1.5px',
                textTransform: 'uppercase',
                color: 'var(--muted)',
                marginBottom: 20,
                marginTop: 0,
              }}
            >
              {title}
            </h4>
            <ul
              style={{
                listStyle: 'none',
                padding: 0,
                margin: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    style={{ fontSize: 13, color: 'var(--muted)', transition: 'color 0.2s' }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--ink)')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--muted)')}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Bottom bar */}
      <div
        style={{
          maxWidth: 1200,
          margin: '48px auto 0',
          paddingTop: 24,
          borderTop: '1px solid var(--line)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 11,
          color: 'var(--muted)',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <span>© {new Date().getFullYear()} TripRescue AI. All rights reserved.</span>
        <span>Built with 🛡️ for passenger rights</span>
      </div>

      <style>{`
        @media (max-width: 768px) {
          .footer-grid {
            grid-template-columns: 1fr 1fr !important;
            gap: 32px !important;
          }
        }
        @media (max-width: 480px) {
          .footer-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </footer>
  );
}
