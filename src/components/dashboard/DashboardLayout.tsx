'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  MessageCircle,
  Search,
  Briefcase,
  ShieldCheck,
  Settings,
  Plane,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { ThemeToggle } from '../ui/ThemeToggle';
import styles from './dashboard.module.css';

type View = 'overview' | 'assistant' | 'flights' | 'trips' | 'recovery' | 'settings';

const NAV_ITEMS: { view: View; label: string; icon: typeof LayoutDashboard }[] = [
  { view: 'overview', label: 'Overview', icon: LayoutDashboard },
  { view: 'assistant', label: 'AI Assistant', icon: MessageCircle },
  { view: 'flights', label: 'Explore Flights', icon: Search },
  { view: 'trips', label: 'My Trips', icon: Briefcase },
  { view: 'recovery', label: 'Recovery Center', icon: ShieldCheck },
  { view: 'settings', label: 'Settings', icon: Settings },
];

const VIEW_TITLES: Record<View, string> = {
  overview: 'Overview',
  assistant: 'AI Travel Assistant',
  flights: 'Explore Flights',
  trips: 'My Trips',
  recovery: 'Recovery Center',
  settings: 'Settings',
};

export default function DashboardLayout({
  children,
  currentView,
  onNavigate,
  signedIn,
  onSignOut,
}: {
  children: React.ReactNode;
  currentView: View;
  onNavigate: (view: View) => void;
  signedIn?: boolean;
  onSignOut?: () => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        toggle.current?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);

  return (
    <div className={styles.shell}>
      <a href="#passenger-content" className={styles.skipLink}>
        Skip to content
      </a>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className={styles.overlay} onClick={() => setMobileOpen(false)} role="presentation" />
      )}

      {/* Sidebar */}
      <aside
        id="passenger-navigation"
        className={`${styles.sidebar} ${mobileOpen ? styles.sidebarOpen : ''}`}
      >
        <Link href="/" className={styles.brandArea}>
          <span className={styles.brandIcon}>
            <Plane size={18} />
          </span>
          <span>
            <span className={styles.brandName}>TripRescue</span>
            <span className={styles.brandBadge}> AI</span>
          </span>
        </Link>

        <button
          className={styles.mobileClose}
          onClick={() => {
            setMobileOpen(false);
            toggle.current?.focus();
          }}
        >
          Close navigation <X size={18} />
        </button>
        <nav className={styles.nav} aria-label="Passenger navigation">
          {NAV_ITEMS.map(({ view, label, icon: Icon }) => (
            <button
              key={view}
              aria-current={currentView === view ? 'page' : undefined}
              className={currentView === view ? styles.navItemActive : styles.navItem}
              onClick={() => {
                onNavigate(view);
                setMobileOpen(false);
              }}
            >
              <Icon size={20} />
              {label}
            </button>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <ShieldCheck size={14} /> Private demo session. Use fictional travel details only.
        </div>
      </aside>

      {/* Main content */}
      <div className={styles.contentArea}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              ref={toggle}
              aria-expanded={mobileOpen}
              aria-controls="passenger-navigation"
              className={styles.hamburger}
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            >
              {mobileOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
            <h1 className={styles.topbarTitle}>{VIEW_TITLES[currentView]}</h1>
          </div>
          <div className={styles.topbarActions}>
            <span className={styles.stageBadge}>Research · Simulated recovery</span>
            <ThemeToggle />
            {signedIn && onSignOut && (
              <button className={styles.quietBtn} onClick={onSignOut}>
                <LogOut size={16} /> End session
              </button>
            )}
          </div>
        </header>
        <main id="passenger-content" tabIndex={-1} className={styles.main}>
          {children}
        </main>
      </div>
    </div>
  );
}
