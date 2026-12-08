'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock3,
  Command,
  Compass,
  FileCheck2,
  Headphones,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MoreHorizontal,
  Plane,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { Actor, Case, Citation, Facts, Option, Trip } from '../lib/types';

type Proposal = {
  id: string;
  case_id: string;
  version: number;
  payload: { message: string; recipient: string; execution: string };
  payload_hash: string;
  status: string;
  created_at: string;
};
type Entry = {
  id: string;
  case_id: string | null;
  action: string;
  created_at: string;
  detail: Record<string, unknown>;
};
type Job = {
  id: string;
  status: string;
  attempts: number;
  kind: string;
  error_code: string | null;
  created_at: string;
};
type Run = {
  id: string;
  kind: string;
  status: string;
  latency_ms: number;
  tokens: number;
  created_at: string;
};
type Lead = {
  id: string;
  company: string;
  qualification: string;
  draft: string;
  volume: number;
  followup_due_at: string;
  followup_status: string;
};
type Followup = { id: string; case_id: string; reason: string; due_at: string; status: string };
type Snapshot = {
  workspaceName: string;
  workspaces: { id: string; name: string }[];
  actor: Actor;
  trips: Trip[];
  cases: Case[];
  proposals: Proposal[];
  audit_logs: Entry[];
  jobs: Job[];
  agent_runs: Run[];
  options: Record<string, Option[]>;
  leads: Lead[];
  followups: Followup[];
};
type Config = { localDemo: boolean; configured: boolean };
type SearchResult = { answer: string; mode: string; citations: Citation[] };
const nav = [
  { href: '/agency', name: 'Overview', icon: LayoutDashboard },
  { href: '/trips', name: 'Monitored trips', icon: Plane },
  { href: '/cases', name: 'Recovery cases', icon: Compass },
  { href: '/approvals', name: 'Approvals', icon: FileCheck2 },
  { href: '/policies', name: 'Policy library', icon: BookOpen },
];
const secondary = [
  { href: '/voice', name: 'Voice assistant', icon: AudioLines },
  { href: '/sales', name: 'Agency onboarding', icon: Users },
  { href: '/activity', name: 'Activity & runs', icon: Activity },
  { href: '/settings', name: 'Workspace settings', icon: Settings2 },
];
const date = (s: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(s));
const time = (s: string) =>
  new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  }).format(new Date(s));
const human = (s: string) => s.replaceAll('_', ' ').toLowerCase();
function Badge({ value }: { value: string }) {
  return (
    <span
      className={`badge ${['CANCELLED', 'FAILED', 'REJECTED'].includes(value) ? 'red' : ['NEEDS_INFORMATION', 'UNDER_REVIEW', 'PENDING', 'DELAYED', 'AWAITING_APPROVAL', 'REVIEW_REQUIRED'].includes(value) ? 'amber' : ['RESOLVED', 'APPROVED', 'SUCCESS', 'DONE', 'ARRIVED'].includes(value) ? 'green' : 'neutral'}`}
    >
      <span />
      {human(value)}
    </span>
  );
}
function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="empty">
      <Compass size={26} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
async function request<T = Record<string, unknown>>(path: string, data?: unknown): Promise<T> {
  const res = await fetch(`/api/v1/${path}`, {
    method: data === undefined ? 'GET' : 'POST',
    headers: data === undefined ? undefined : { 'content-type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
    cache: 'no-store',
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error?.message || 'Request failed.');
  return result;
}
export default function Workspace() {
  const pathname = usePathname();
  const path = pathname === '/agency' ? '/' : pathname;
  const router = useRouter();
  const [config, setConfig] = useState<Config | null>(null);
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedCase, setSelectedCase] = useState('');
  const [addTrip, setAddTrip] = useState(false);
  const [filter, setFilter] = useState('');
  const load = useCallback(async () => {
    const s = await request<Snapshot>('snapshot');
    setData(s);
    return s;
  }, []);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const c = await request<Config>('config');
        if (live) setConfig(c);
        if (c.configured) {
          const res = await fetch('/api/v1/snapshot', { cache: 'no-store' });
          if (res.ok) {
            const s = await res.json();
            if (live) setData(s);
          } else if (res.status !== 401) {
            const e = await res.json();
            if (live) setError(e.error?.message || 'Workspace unavailable.');
          }
        }
      } catch {
        if (live) setError('Could not reach the server. Check your connection and try again.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const act = async (path: string, input: unknown, success: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request(path, input);
      await load();
      setNotice(success);
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operation failed.');
      return null;
    } finally {
      setBusy(false);
    }
  };
  const simulate = async (trip: Trip, status = 'CANCELLED') => {
    setBusy(true);
    setError('');
    try {
      await request('observations', { tripId: trip.id, status });
      await request('jobs/run', {});
      const s = await load();
      const c = s.cases.find((x) => x.trip_id === trip.id);
      setSelectedCase(c?.id ?? '');
      router.push('/cases');
      setNotice('Synthetic disruption detected. The recovery case and evidence are saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Simulation failed.');
    } finally {
      setBusy(false);
    }
  };
  if (loading)
    return (
      <main className="login">
        <div className="loading">
          <LoaderCircle className="spin" /> Opening your recovery workspace…
        </div>
      </main>
    );
  if (!data)
    return (
      <Login
        config={config}
        error={error}
        onLogin={async (input) => {
          setError('');
          setBusy(true);
          try {
            await request('auth/login', input);
            await load();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Sign-in failed.');
          } finally {
            setBusy(false);
          }
        }}
        busy={busy}
      />
    );
  const title = [...nav, ...secondary].find((x) => x.href === path)?.name ?? 'Overview';
  const readonly = data.actor.role === 'viewer';
  const active = data.cases.filter((x) => x.status !== 'RESOLVED');
  const pending = data.proposals.filter((x) => x.status === 'PENDING');
  const resolved = data.cases.filter((x) => x.status === 'RESOLVED');
  const selected = data.cases.find((x) => x.id === selectedCase) ?? data.cases[0];
  const caseTrip = selected ? data.trips.find((t) => t.id === selected.trip_id) : undefined;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/agency" className="brand">
          <span className="brand-icon">
            <Plane size={21} />
          </span>
          <span>
            triprescue<span className="brand-ai">AI</span>
          </span>
        </Link>
        <div className="workspace-switch">
          <span className="workspace-avatar">AD</span>
          <span>
            <strong>{data.workspaceName.split(' · ')[0]}</strong>
            <select
              aria-label="Select workspace"
              value={data.actor.workspaceId}
              disabled={busy}
              onChange={(e) =>
                act('workspaces/select', { id: e.target.value }, 'Workspace switched.')
              }
            >
              {data.workspaces.map((w) => (
                <option value={w.id} key={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </span>
          <ChevronDown size={14} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map(({ href, name, icon: Icon }) => (
            <Link
              aria-label={name}
              className={`nav-item ${pathname === href ? 'active' : ''}`}
              href={href}
              key={href}
            >
              <Icon size={18} />
              <span>{name}</span>
              {href === '/approvals' && pending.length > 0 && (
                <span className="nav-count">{pending.length}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="nav-label second-label">AGENTS & TOOLS</div>
        <nav aria-label="Tools">
          {secondary.map(({ href, name, icon: Icon }) => (
            <Link
              aria-label={name}
              className={`nav-item ${pathname === href ? 'active' : ''}`}
              href={href}
              key={href}
            >
              <Icon size={18} />
              <span>{name}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="safe-card">
            <div>
              <ShieldCheck size={17} />
              <strong>You’re in control</strong>
            </div>
            <p>Every recovery action starts with your approval.</p>
            <span>Human-led. AI-assisted.</span>
          </div>
          <div className="profile">
            <span className="profile-avatar">
              {data.actor.label
                .split(' ')
                .map((x) => x[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div>
              <strong>{data.actor.label}</strong>
              <small>{human(data.actor.role)}</small>
            </div>
            <button
              aria-label="Sign out"
              className="icon-button"
              onClick={async () => {
                await request('auth/logout', {});
                setData(null);
              }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={13} />
            <span>{title}</span>
          </div>
          <div className="topbar-right">
            <span className="session-label">
              <span /> {config?.localDemo ? 'Local demo session' : 'Educational pilot'}
            </span>
            <Link href="/approvals" className="icon-button" aria-label="View pending approvals">
              <Bell size={19} />
              {pending.length > 0 && <i />}
            </Link>
            <span className="top-avatar">{data.actor.label[0]}</span>
          </div>
        </header>
        <main className="main-content" id="main-content">
          <div className="demo-banner">
            <Radio size={14} />
            <span>
              <strong>Educational evaluation</strong> · Synthetic passengers. Simulations are
              labeled. No bookings, refunds, or external messages are executed.
            </span>
            <span className="banner-tag">SAFE SANDBOX</span>
          </div>
          {error && (
            <div className="alert error" role="alert">
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => setError('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert success" role="status">
              <span>{notice}</span>
              <button aria-label="Dismiss notification" onClick={() => setNotice('')}>
                <X size={16} />
              </button>
            </div>
          )}
          <div className="page-heading">
            <div>
              <div className="eyebrow">YOUR RECOVERY WORKSPACE</div>
              <h1>{path === '/' ? 'A smoother way forward.' : title}</h1>
              <p>
                {path === '/'
                  ? 'Keep every trip in view. Give every disruption a clear next step.'
                  : path === '/cases'
                    ? 'Evidence, options, and decisions. One place to move a case forward.'
                    : path === '/trips'
                      ? 'Monitor itineraries with a clear record of every status change.'
                      : 'Everything you need for transparent, accountable recovery.'}
              </p>
            </div>
            <div className="heading-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  load()
                    .catch(() => setError('Could not refresh workspace.'))
                    .finally(() => setBusy(false));
                }}
              >
                <RefreshCw size={15} className={busy ? 'spin' : ''} />
                <span>Refresh</span>
              </button>
              {!readonly && (
                <button className="button primary" onClick={() => setAddTrip(true)}>
                  <Plus size={16} /> Add trip
                </button>
              )}
            </div>
          </div>
          {path === '/' && (
            <>
              <section className="hero">
                <div className="hero-copy">
                  <div className="hero-tag">
                    <Sparkles size={13} /> RECOVERY, WITH A PLAN
                  </div>
                  <h2>
                    When plans change,
                    <br />
                    stay one step ahead.
                  </h2>
                  <p>
                    Turn a flight disruption into a coordinated recovery.
                    <br />
                    Grounded guidance. Clear options. Your final say.
                  </p>
                  <button
                    className="button hero-button"
                    disabled={busy || readonly || !data.trips.some((t) => t.mode === 'SIMULATED')}
                    onClick={() => simulate(data.trips.find((t) => t.mode === 'SIMULATED')!)}
                  >
                    <span>Try a cancellation scenario</span>
                    <ArrowRight size={17} />
                  </button>
                  <span className="hero-footnote">
                    Uses synthetic flight data · About 2 minutes
                  </span>
                </div>
                <div className="route-illustration" aria-hidden="true">
                  <div className="orbit orbit-one" />
                  <div className="orbit orbit-two" />
                  <div className="route-line" />
                  <div className="route-airplane">
                    <Plane size={34} />
                  </div>
                  <div className="airport airport-start">
                    <span>BLR</span>
                    <small>Bengaluru</small>
                  </div>
                  <div className="airport airport-end">
                    <span>DEL</span>
                    <small>New Delhi</small>
                  </div>
                  <div className="floating-status">
                    <span className="floating-check">
                      <Check size={16} />
                    </span>
                    <div>
                      <strong>A clear next step</strong>
                      <small>Recovery stays in your hands</small>
                    </div>
                  </div>
                  <span className="illustration-caption">ILLUSTRATIVE ROUTE</span>
                </div>
              </section>
              <section className="metrics" aria-label="Workspace metrics">
                {[
                  {
                    label: 'Monitored trips',
                    value: data.trips.length,
                    note: 'Itineraries in this workspace',
                    icon: Plane,
                    color: 'mint',
                  },
                  {
                    label: 'Active recovery cases',
                    value: active.length,
                    note: active.length ? 'Ready for your next step' : 'No open disruptions',
                    icon: Compass,
                    color: 'orange',
                  },
                  {
                    label: 'Awaiting approval',
                    value: pending.length,
                    note: 'Human review required',
                    icon: FileCheck2,
                    color: 'purple',
                  },
                  {
                    label: 'Cases resolved',
                    value: resolved.length,
                    note: 'Recorded by an operator',
                    icon: CheckCheck,
                    color: 'blue',
                  },
                ].map(({ label, value, note, icon: Icon, color }) => (
                  <div className="metric-card" key={label}>
                    <div className="metric-top">
                      <span>{label}</span>
                      <span className={`metric-icon ${color}`}>
                        <Icon size={18} />
                      </span>
                    </div>
                    <strong className="metric-value">{String(value).padStart(2, '0')}</strong>
                    <small>{note}</small>
                  </div>
                ))}
              </section>
              <div className="dashboard-columns">
                <section className="panel trip-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>
                        Trips on your radar <span className="count-chip">{data.trips.length}</span>
                      </h2>
                      <p>Your upcoming departures, at a glance.</p>
                    </div>
                    <Link href="/trips" className="text-link">
                      View all <ArrowUpRight size={14} />
                    </Link>
                  </div>
                  <TripTable
                    trips={data.trips.slice(0, 4)}
                    readonly={readonly}
                    busy={busy}
                    simulate={simulate}
                  />
                  <div className="panel-footer">
                    <span className="small-dot" /> Status reflects recorded observations{' '}
                    <span>All times IST</span>
                  </div>
                </section>
                <section className="panel next-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Your next steps</h2>
                      <p>A little attention goes a long way.</p>
                    </div>
                    <MoreHorizontal size={19} />
                  </div>
                  <Link href="/approvals" className="next-step">
                    <span className="next-icon orange">
                      <FileCheck2 size={19} />
                    </span>
                    <div>
                      <strong>
                        {pending.length
                          ? `${pending.length} proposal${pending.length === 1 ? '' : 's'} to review`
                          : 'Approval queue is clear'}
                      </strong>
                      <p>
                        {pending.length
                          ? 'Review the exact draft before deciding.'
                          : 'New proposals will appear here.'}
                      </p>
                    </div>
                    <ChevronRight size={16} />
                  </Link>
                  <Link href="/policies" className="next-step">
                    <span className="next-icon mint">
                      <BookOpen size={19} />
                    </span>
                    <div>
                      <strong>Know the policy basis</strong>
                      <p>Explore official DGCA references.</p>
                    </div>
                    <ChevronRight size={16} />
                  </Link>
                  <div className="tip-card">
                    <Sparkles size={16} />
                    <div>
                      <strong>A useful first step</strong>
                      <p>Try the cancellation scenario to explore a complete recovery case.</p>
                    </div>
                  </div>
                </section>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent activity</h2>
                    <p>An accountable record of what happened.</p>
                  </div>
                  <Link href="/activity" className="text-link">
                    All activity <ArrowUpRight size={14} />
                  </Link>
                </div>
                <Timeline entries={data.audit_logs.slice(0, 4)} />
              </section>
            </>
          )}
          {path === '/trips' && (
            <section className="panel">
              <div className="panel-heading">
                <h2>Monitored itineraries</h2>
                <label className="search-field">
                  <Search size={16} />
                  <input
                    aria-label="Search trips"
                    placeholder="Search flight or airport"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  />
                </label>
              </div>
              <TripTable
                trips={data.trips.filter((t) =>
                  `${t.label} ${t.flightNumber} ${t.origin} ${t.destination}`
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
                )}
                readonly={readonly}
                busy={busy}
                simulate={simulate}
              />
              <div className="panel-footer">
                Provider checks are manual and quota-limited. “LIVE” describes the source, not
                guaranteed freshness.
              </div>
              {data.trips
                .filter((t) => t.mode === 'LIVE')
                .map((t) => (
                  <div className="provider-row" key={t.id}>
                    <span>
                      {t.flightNumber} · {t.origin} → {t.destination}
                    </span>
                    <button
                      className="button secondary"
                      disabled={busy || readonly}
                      onClick={() =>
                        act(
                          'providers/status',
                          { tripId: t.id },
                          'Status observation recorded. Run pending work to evaluate it.',
                        )
                      }
                    >
                      Check provider status
                    </button>
                  </div>
                ))}
            </section>
          )}
          {path === '/cases' &&
            (selected && caseTrip ? (
              <div className="case-layout">
                <section className="panel case-picker">
                  <div className="panel-heading">
                    <h2>Case queue</h2>
                    <span className="count-chip">{data.cases.length}</span>
                  </div>
                  {data.cases.map((c) => {
                    const t = data.trips.find((t) => t.id === c.trip_id);
                    return (
                      <button
                        className={`case-list-item ${c.id === selected.id ? 'selected' : ''}`}
                        key={c.id}
                        onClick={() => setSelectedCase(c.id)}
                      >
                        <div>
                          <strong>
                            {t?.origin} → {t?.destination}
                          </strong>
                          <small>
                            {t?.flightNumber} · {date(c.created_at)}
                          </small>
                        </div>
                        <Badge value={c.status} />
                      </button>
                    );
                  })}
                </section>
                <CaseDetail
                  key={`${selected.id}:${selected.version}`}
                  c={selected}
                  trip={caseTrip}
                  data={data}
                  readonly={readonly}
                  busy={busy}
                  act={act}
                />
              </div>
            ) : (
              <section className="panel">
                <Empty title="Ready when plans change">
                  Simulate a cancellation from the dashboard or a monitored trip to open your first
                  recovery case.
                </Empty>
                <div className="empty-action">
                  <Link href="/trips" className="button primary">
                    View monitored trips <ArrowRight size={16} />
                  </Link>
                </div>
              </section>
            ))}
          {path === '/approvals' && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Human approval queue</h2>
                  <p>Decisions are recorded against the exact draft and version shown.</p>
                </div>
                <span className="count-chip">{pending.length} pending</span>
              </div>
              {pending.length ? (
                pending.map((p) => (
                  <ProposalCard key={p.id} p={p} readonly={readonly} busy={busy} act={act} />
                ))
              ) : (
                <Empty title="All clear for now">
                  Draft a recovery request in a case to create a proposal. Nothing is sent
                  externally.
                </Empty>
              )}
              <div className="panel-footer">
                <ShieldCheck size={15} /> Approval records a decision only. External execution is
                disabled.
              </div>
            </section>
          )}
          {path === '/policies' && <PolicyExplorer busy={busy} onError={setError} />}
          {path === '/voice' && <VoiceAssistant data={data} onError={setError} />}
          {path === '/sales' && (
            <SalesPanel data={data} busy={busy} readonly={readonly} act={act} />
          )}
          {path === '/activity' && (
            <>
              <div className="dashboard-columns">
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Durable workflow jobs</h2>
                      <p>Retries and failures stay separate from case resolution.</p>
                    </div>
                    <button
                      className="button secondary"
                      disabled={busy || readonly}
                      onClick={() =>
                        act('jobs/run', {}, 'Checked the durable queue for pending work.')
                      }
                    >
                      <RefreshCw size={15} /> Run next job
                    </button>
                  </div>
                  {data.jobs.length ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Job</th>
                            <th>Status</th>
                            <th>Attempts</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {data.jobs.map((j) => (
                            <tr key={j.id}>
                              <td>
                                <strong>{human(j.kind)}</strong>
                                <small>{j.error_code ?? j.id.slice(0, 8)}</small>
                              </td>
                              <td>
                                <Badge value={j.status} />
                              </td>
                              <td>{j.attempts} / 3</td>
                              <td>
                                {j.status === 'FAILED' && data.actor.role === 'admin' && (
                                  <button
                                    className="text-link"
                                    disabled={busy}
                                    onClick={() =>
                                      act('jobs/replay', { id: j.id }, 'Job returned to the queue.')
                                    }
                                  >
                                    Replay
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty title="No jobs yet">
                      A disruption observation creates durable evaluation work.
                    </Empty>
                  )}
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Agent telemetry</h2>
                  </div>
                  {data.agent_runs.length ? (
                    <div className="run-list">
                      {data.agent_runs.map((r) => (
                        <div key={r.id}>
                          <span>
                            <strong>{human(r.kind)}</strong>
                            <small>{date(r.created_at)}</small>
                          </span>
                          <span>
                            {r.latency_ms} ms <Badge value={r.status} />
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty title="Measure as you go">
                      Actual run latency appears here after evaluation. Unreported token usage is
                      not estimated.
                    </Empty>
                  )}
                </section>
              </div>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Audit timeline</h2>
                </div>
                <Timeline entries={data.audit_logs} />
              </section>
            </>
          )}
          {path === '/settings' && (
            <SettingsPanel
              actor={data.actor}
              busy={busy}
              act={act}
              onSignOut={async () => {
                await request('auth/logout', {});
                setData(null);
                router.push('/');
              }}
            />
          )}
          <footer className="page-footer">
            <span>
              <ShieldCheck size={13} /> Built for considered decisions.
            </span>
            <span>TripRescue AI · Educational evaluation</span>
          </footer>
        </main>
      </div>
      {addTrip && (
        <AddTrip
          busy={busy}
          error={error}
          onClose={() => setAddTrip(false)}
          onSubmit={async (v) => {
            const result = await act('trips', v, 'Trip added to your workspace.');
            if (result) setAddTrip(false);
          }}
        />
      )}
    </div>
  );
}
function Login({
  config,
  error,
  busy,
  onLogin,
}: {
  config: Config | null;
  error: string;
  busy: boolean;
  onLogin: (v: unknown) => void;
}) {
  return (
    <main className="login">
      <div className="login-art">
        <div className="brand">
          <span className="brand-icon">
            <Plane size={23} />
          </span>
          triprescue<span className="brand-ai">AI</span>
        </div>
        <div>
          <span className="hero-tag">
            <Sparkles size={14} /> A CLEARER WAY THROUGH
          </span>
          <h1>
            Plans change.
            <br />
            Care doesn’t.
          </h1>
          <p>
            A thoughtful recovery workspace for the people
            <br />
            who keep travellers moving.
          </p>
        </div>
        <small>Human-led. Evidence-backed. Always transparent.</small>
      </div>
      <div className="login-card">
        <span className="eyebrow">TRIPRESCUE AI</span>
        <h1>Welcome to your desk.</h1>
        <p>
          {config?.localDemo
            ? 'Explore the educational workspace with synthetic trips and a local demo account.'
            : 'Sign in with your invited agency account.'}
        </p>
        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}
        {!config?.configured ? (
          <div className="alert error">
            Server configuration is required. Follow the setup instructions in README.md.
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              onLogin(
                config.localDemo
                  ? { role: f.get('role') }
                  : { email: f.get('email'), password: f.get('password') },
              );
            }}
          >
            {config.localDemo ? (
              <label>
                Demo role
                <select name="role" defaultValue="admin">
                  <option value="admin">Administrator · full demo access</option>
                  <option value="agent_operator">Operator · manage cases</option>
                  <option value="viewer">Viewer · read-only evaluation</option>
                </select>
              </label>
            ) : (
              <>
                <label>
                  Email
                  <input name="email" type="email" autoComplete="username" required />
                </label>
                <label>
                  Password
                  <input name="password" type="password" autoComplete="current-password" required />
                </label>
              </>
            )}
            <button className="button primary full-width" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={16} /> : <ArrowRight size={16} />}{' '}
              {config.localDemo ? 'Open demo workspace' : 'Sign in'}
            </button>
          </form>
        )}
        <div className="login-note">
          <ShieldCheck size={17} />
          <span>Synthetic passengers only. No real bookings or external messages.</span>
        </div>
      </div>
    </main>
  );
}
function TripTable({
  trips,
  readonly,
  busy,
  simulate,
}: {
  trips: Trip[];
  readonly: boolean;
  busy: boolean;
  simulate: (trip: Trip, status?: string) => void;
}) {
  return trips.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Flight / route</th>
            <th>Departure · IST</th>
            <th>Status</th>
            <th>Source</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {trips.map((t) => (
            <tr key={t.id}>
              <td>
                <div className="flight-cell">
                  <span className="flight-symbol">
                    <Plane size={18} />
                  </span>
                  <div>
                    <strong>
                      {t.origin}
                      <span className="route-arrow">→</span>
                      {t.destination}
                    </strong>
                    <small>
                      {t.flightNumber} · {t.label}
                    </small>
                  </div>
                </div>
              </td>
              <td>
                <strong>{time(t.departure)}</strong>
                <small>{date(t.departure).split(',')[0]}</small>
              </td>
              <td>
                <Badge value={t.status} />
              </td>
              <td>
                <span className="source-chip">
                  {t.mode === 'SIMULATED'
                    ? 'Simulated'
                    : t.mode === 'TEST_DATA'
                      ? 'Test data'
                      : 'Live source'}
                </span>
                <small>
                  {t.observed_at ? `Received ${time(t.observed_at)} IST` : 'No observation yet'}
                </small>
              </td>
              <td>
                {t.mode === 'SIMULATED' && !readonly ? (
                  <button
                    className="row-action"
                    disabled={busy}
                    onClick={() => simulate(t)}
                    aria-label={`Simulate cancellation for ${t.flightNumber}`}
                  >
                    Simulate <ArrowUpRight size={14} />
                  </button>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty title="No matching trips">Add a synthetic itinerary or adjust your search.</Empty>
  );
}
function Timeline({ entries }: { entries: Entry[] }) {
  return entries.length ? (
    <div className="timeline">
      {entries.map((e) => (
        <div className="timeline-item" key={e.id}>
          <span className="timeline-dot">
            <Check size={12} />
          </span>
          <div>
            <strong>{human(e.action)}</strong>
            <small>
              {e.case_id ? `Case ${e.case_id.slice(0, 8)}` : 'Workspace activity'} ·{' '}
              {date(e.created_at)} IST
            </small>
          </div>
          <span className="timeline-kind">
            {String(e.detail.mode ?? e.detail.execution ?? 'Recorded').replaceAll('_', ' ')}
          </span>
        </div>
      ))}
    </div>
  ) : (
    <div className="quiet-empty">
      <Clock3 size={18} />
      <span>Your activity timeline begins with your first action.</span>
    </div>
  );
}
type Act = (
  path: string,
  input: unknown,
  success: string,
) => Promise<Record<string, unknown> | null>;
function CaseDetail({
  c,
  trip,
  data,
  readonly,
  busy,
  act,
}: {
  c: Case;
  trip: Trip;
  data: Snapshot;
  readonly: boolean;
  busy: boolean;
  act: Act;
}) {
  const [facts, setFacts] = useState<Facts>(c.facts);
  const [draft, setDraft] = useState(
    `Please review the ${human(trip.status)} flight ${trip.flightNumber} (${trip.origin} to ${trip.destination}). Kindly confirm the documented cause, the passenger notification time, and available alternate travel or refund options under the applicable policy. This is a synthetic educational request; no message will be sent.`,
  );
  const [reason, setReason] = useState('');
  const options = data.options[c.id] ?? [];
  const proposal = data.proposals.find((p) => p.case_id === c.id && p.status === 'PENDING');
  const disabled = readonly || busy || c.status === 'RESOLVED';
  return (
    <div className="case-content">
      <section className="panel">
        <div className="case-heading">
          <div>
            <span className="eyebrow">CASE {c.id.slice(0, 8)}</span>
            <h2>
              {trip.origin} <span>→</span> {trip.destination}
            </h2>
            <p>
              {trip.flightNumber} · {date(trip.departure)} IST · {trip.mode}
            </p>
          </div>
          <Badge value={c.status} />
        </div>
        <div className="case-summary">
          <span>
            <Plane size={16} />
            <strong>{human(trip.status)}</strong>
          </span>
          <span>
            <Clock3 size={15} />{' '}
            {trip.observed_at ? `Observed ${date(trip.observed_at)}` : 'No evidence timestamp'}
          </span>
          <a
            className="text-link"
            href={`/api/v1/cases/${c.id}/report`}
            target="_blank"
            rel="noreferrer"
          >
            <ArrowDownToLine size={14} /> Case report
          </a>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              <BookOpen size={17} /> Policy & evidence
            </h2>
            <p>Conditional guidance for operator review. No guaranteed entitlement.</p>
          </div>
          {c.assessment && <Badge value={c.assessment.decision} />}
        </div>
        <div className="panel-body">
          {c.assessment ? (
            <>
              <p className="assessment-text">{c.assessment.explanation}</p>
              {c.assessment.missing.length > 0 && (
                <div className="missing-facts">
                  <strong>Information still needed</strong>
                  <ul>
                    {c.assessment.missing.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="citation-list">
                {c.assessment.citations.map((r) => (
                  <CitationCard key={r.id} citation={r} />
                ))}
              </div>
            </>
          ) : (
            <p>Evaluation is pending. Run queued work from Activity & runs.</p>
          )}
          <form
            className="facts-form"
            onSubmit={(e) => {
              e.preventDefault();
              act(
                'cases/evaluate',
                { id: c.id, facts },
                'Case facts saved and evaluation refreshed. Earlier approvals were invalidated.',
              );
            }}
          >
            <label>
              Passenger notification time · IST
              <input
                type="datetime-local"
                disabled={disabled}
                defaultValue={
                  facts.noticeAt
                    ? new Date(Date.parse(facts.noticeAt) + 5.5 * 3600000)
                        .toISOString()
                        .slice(0, 16)
                    : ''
                }
                onChange={(e) =>
                  setFacts({
                    ...facts,
                    noticeAt: e.target.value
                      ? new Date(`${e.target.value}+05:30`).toISOString()
                      : null,
                  })
                }
              />
            </label>
            <label>
              Documented cause
              <select
                value={facts.cause}
                disabled={disabled}
                onChange={(e) => setFacts({ ...facts, cause: e.target.value as Facts['cause'] })}
              >
                <option value="UNKNOWN">Unknown / unverified</option>
                <option value="AIRLINE">Airline-related · needs evidence</option>
                <option value="EXTRAORDINARY">Possible extraordinary circumstance</option>
              </select>
            </label>
            <label>
              Booking channel
              <select
                value={facts.bookingChannel}
                disabled={disabled}
                onChange={(e) =>
                  setFacts({ ...facts, bookingChannel: e.target.value as Facts['bookingChannel'] })
                }
              >
                <option value="UNKNOWN">Unknown</option>
                <option value="AIRLINE">Direct airline</option>
                <option value="OTA">Travel agent / OTA</option>
              </select>
            </label>
            <button className="button secondary" disabled={disabled}>
              <RefreshCw size={15} /> Save & reassess
            </button>
          </form>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              <Compass size={17} /> Recovery alternatives
            </h2>
            <p>Illustrative options, ranked by arrival time. Not bookable inventory.</p>
          </div>
          <span className="source-chip">
            {trip.mode === 'SIMULATED' ? 'SIMULATED' : 'NO VERIFIED INVENTORY'}
          </span>
        </div>
        {options.length ? (
          <div className="option-list">
            {options.map((o, i) => (
              <div className="option-card" key={o.id}>
                <span className="option-index">0{i + 1}</span>
                <div>
                  <strong>
                    {time(o.departure)} <span className="route-arrow">→</span> {time(o.arrival)}
                  </strong>
                  <small>
                    {o.origin} to {o.destination} · Nonstop · IST
                  </small>
                </div>
                <div>
                  <strong>
                    {o.price === null ? 'Unknown fare' : `₹${o.price.toLocaleString('en-IN')}`}
                  </strong>
                  <small>Illustrative · expires {time(o.expiresAt)}</small>
                </div>
                <span className="source-chip">SIMULATED</span>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="No feasible alternatives">
            No verified or simulated option satisfies this itinerary’s constraints. Continue with
            manual airline review.
          </Empty>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              <FileCheck2 size={17} /> Prepare the next step
            </h2>
            <p>Your draft is saved for human approval. Nothing is sent.</p>
          </div>
        </div>
        <div className="panel-body">
          <label>
            Airline request draft
            <textarea
              rows={5}
              maxLength={4000}
              value={draft}
              disabled={disabled}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <button
            className="button primary"
            disabled={disabled || draft.trim().length < 10}
            onClick={() =>
              act(
                'proposals',
                { caseId: c.id, message: draft },
                'New proposal saved. Review its exact contents before approving.',
              )
            }
          >
            <Plus size={15} />{' '}
            {proposal ? 'Replace proposal with new version' : 'Create approval proposal'}
          </button>
        </div>
        {proposal && <ProposalCard p={proposal} busy={busy} readonly={readonly} act={act} />}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Follow-up & resolution</h2>
        </div>
        <div className="panel-body">
          {data.followups
            .filter((f) => f.case_id === c.id)
            .map((f) => (
              <div className="followup" key={f.id}>
                <Clock3 size={16} />
                <span>
                  {f.reason} · due {date(f.due_at)} IST
                </span>
                <Badge value={f.status} />
              </div>
            ))}
          <label>
            Resolution, response, or reopening note
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Record what happened and the evidence reviewed"
              maxLength={500}
            />
          </label>
          <div className="button-row">
            {c.status === 'FOLLOW_UP' && trip.mode === 'SIMULATED' && (
              <button
                className="button secondary"
                disabled={busy || readonly || reason.trim().length < 5}
                onClick={() =>
                  act(
                    'cases/transition',
                    { id: c.id, action: 'SIMULATE_RESPONSE', reason },
                    'Synthetic airline response recorded. No airline was contacted.',
                  )
                }
              >
                Simulate airline response
              </button>
            )}
            <button
              className="button primary"
              disabled={busy || readonly || reason.trim().length < 5}
              onClick={() =>
                act(
                  'cases/transition',
                  { id: c.id, action: c.status === 'RESOLVED' ? 'REOPEN' : 'RESOLVE', reason },
                  c.status === 'RESOLVED'
                    ? 'Case reopened for review.'
                    : 'Case resolution recorded.',
                )
              }
            >
              <Check size={15} />
              {c.status === 'RESOLVED' ? 'Reopen case' : 'Mark resolved'}
            </button>
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Case timeline</h2>
        </div>
        <Timeline entries={data.audit_logs.filter((e) => e.case_id === c.id)} />
      </section>
    </div>
  );
}
function ProposalCard({
  p,
  readonly,
  busy,
  act,
}: {
  p: Proposal;
  readonly: boolean;
  busy: boolean;
  act: Act;
}) {
  return (
    <article className="proposal-card">
      <div className="proposal-heading">
        <strong>Airline request · version {p.version}</strong>
        <Badge value={p.status} />
      </div>
      <p className="muted">{p.payload.recipient}</p>
      <pre>{p.payload.message}</pre>
      <div className="proposal-meta">
        <span>SIMULATED EXECUTION ONLY</span>
        <code>SHA-256 {p.payload_hash.slice(0, 16)}…</code>
      </div>
      <div className="button-row">
        <button
          className="button primary"
          disabled={busy || readonly || p.status !== 'PENDING'}
          onClick={() =>
            act(
              'approvals',
              { id: p.id, version: p.version, payloadHash: p.payload_hash, decision: 'APPROVED' },
              'Decision recorded against this exact draft. No external action was executed.',
            )
          }
        >
          <Check size={16} /> Approve draft
        </button>
        <button
          className="button secondary"
          disabled={busy || readonly || p.status !== 'PENDING'}
          onClick={() =>
            act(
              'approvals',
              { id: p.id, version: p.version, payloadHash: p.payload_hash, decision: 'REJECTED' },
              'Proposal rejected. The case remains available for review.',
            )
          }
        >
          Reject
        </button>
      </div>
    </article>
  );
}
function CitationCard({ citation: c }: { citation: Citation }) {
  return (
    <a className="citation" href={c.url} target="_blank" rel="noreferrer">
      <span className="citation-icon">
        <BookOpen size={16} />
      </span>
      <div>
        <strong>
          {c.title} · §{c.clause}
        </strong>
        <small>
          {c.revision} · Effective {c.effectiveDate}
        </small>
        <p>{c.summary}</p>
      </div>
      <ArrowUpRight size={16} />
    </a>
  );
}
function PolicyExplorer({ busy, onError }: { busy: boolean; onError: (e: string) => void }) {
  const [question, setQuestion] = useState('What evidence is needed after a flight cancellation?');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [running, setRunning] = useState(false);
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>
            <BookOpen size={18} /> Passenger-rights reference desk
          </h2>
          <p>Official source references, with clause and revision provenance.</p>
        </div>
        <ShieldCheck size={21} />
      </div>
      <div className="panel-body">
        <form
          className="policy-search"
          onSubmit={async (e) => {
            e.preventDefault();
            setRunning(true);
            onError('');
            try {
              setResult(await request<SearchResult>('policy/search', { question }));
            } catch (e) {
              onError(e instanceof Error ? e.message : 'Search unavailable.');
            } finally {
              setRunning(false);
            }
          }}
        >
          <label>
            Policy question
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={1000}
              required
              minLength={3}
            />
          </label>
          <button className="button primary" disabled={busy || running}>
            {running ? <LoaderCircle size={16} className="spin" /> : <Search size={16} />} Find
            references
          </button>
        </form>
        <div className="policy-disclosure">
          <ShieldCheck size={18} />
          <p>
            Starter references support educational review. An activated, reviewed corpus and
            configured providers are required for hybrid agent retrieval. The model cannot invent a
            citation or determine compensation.
          </p>
        </div>
        {result && (
          <>
            <div className="search-answer">
              <span className="source-chip">{result.mode.replaceAll('_', ' ')}</span>
              <p>{result.answer}</p>
            </div>
            <div className="citation-list">
              {result.citations.map((c) => (
                <CitationCard key={c.id} citation={c} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
function VoiceAssistant({ data, onError }: { data: Snapshot; onError: (e: string) => void }) {
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
  useEffect(
    () => () => {
      recorder?.stream.getTracks().forEach((t) => t.stop());
    },
    [recorder],
  );
  const upload = async (audio: File) => {
    if (!consent) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set('audio', audio);
      form.set('consent', 'yes');
      const r = await fetch('/api/v1/voice/transcribe', { method: 'POST', body: form });
      const v = await r.json();
      if (!r.ok) throw new Error(v.error.message);
      setText(v.text);
      setLatency(v.latencyMs);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Transcription failed.');
    } finally {
      setBusy(false);
    }
  };
  const record = async () => {
    if (listening && recorder) {
      recorder.stop();
      setListening(false);
      return;
    }
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder)
        throw new Error(
          'Recording is unavailable in this browser. Use audio upload or the text interface.',
        );
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      let length = 0;
      r.ondataavailable = (e) => {
        chunks.push(e.data);
        length += e.data.size;
        if (length > 5 * 1024 * 1024 && r.state === 'recording') r.stop();
      };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setListening(false);
        if (length <= 5 * 1024 * 1024)
          void upload(new File(chunks, 'intake.webm', { type: r.mimeType }));
        else onError('Recording exceeded the 5 MB limit. Try a shorter clip.');
      };
      r.start(1000);
      setRecorder(r);
      setListening(true);
      setTimeout(() => {
        if (r.state === 'recording') r.stop();
      }, 60000);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Microphone access unavailable.');
    }
  };
  const speak = () => {
    if (!window.speechSynthesis) {
      onError('Speech playback is unavailable. The summary is available as text.');
      return;
    }
    const summary = `There are ${data.cases.filter((c) => c.status !== 'RESOLVED').length} active recovery cases and ${data.proposals.filter((p) => p.status === 'PENDING').length} proposals awaiting review. This is an educational workspace using synthetic passengers. No external action has been executed.`;
    setText(summary);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(summary));
  };
  return (
    <section className="panel voice-panel">
      <div className="voice-orb">
        <AudioLines size={36} />
      </div>
      <span className="eyebrow">YOUR VOICE, A CLEAR NEXT STEP</span>
      <h2>A helping hand at your desk.</h2>
      <p>
        Capture a synthetic support request or listen to your workspace summary.
        <br />
        Voice never authorizes approvals or financial actions.
      </p>
      <label className="checkbox-label">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I
        consent to sending this synthetic recording to Groq for transcription.
      </label>
      <div className="button-row centered">
        <button className="button primary" disabled={!consent || busy} onClick={record}>
          <Headphones size={17} />
          {listening ? 'Stop recording' : 'Record intake'}
        </button>
        <button className="button secondary" onClick={speak}>
          <AudioLines size={17} /> Read case summary
        </button>
      </div>
      <label className="audio-upload">
        Or upload synthetic audio · 5 MB maximum
        <input
          type="file"
          accept="audio/*"
          disabled={!consent || busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
        />
      </label>
      {busy && (
        <p role="status">
          <LoaderCircle className="spin" size={16} /> Transcribing…
        </p>
      )}
      {text && (
        <div className="voice-transcript">
          <strong>Transcript / summary</strong>
          <p>{text}</p>
          {latency !== null && (
            <small>Measured transcription: {latency} ms · No recording retained by this app</small>
          )}
        </div>
      )}
      <p className="voice-footnote">
        Text fallback is always available. Voice latency is measured, not guaranteed.
      </p>
    </section>
  );
}
function SalesPanel({
  data,
  busy,
  readonly,
  act,
}: {
  data: Snapshot;
  busy: boolean;
  readonly: boolean;
  act: Act;
}) {
  return (
    <div className="dashboard-columns">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Agency discovery & onboarding</h2>
            <p>Qualify inbound interest. Prepare a draft. Keep outreach human-led.</p>
          </div>
          <Users size={20} />
        </div>
        <form
          className="panel-body stacked-form"
          onSubmit={async (e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            const form = e.currentTarget;
            const f = new FormData(form);
            const r = await act(
              'leads',
              { company: f.get('company'), volume: Number(f.get('volume')), pain: f.get('pain') },
              'Lead qualified and outreach draft prepared. Nothing was sent.',
            );
            if (r) form.reset();
          }}
        >
          <label>
            Agency name · synthetic evaluation
            <input
              name="company"
              required
              minLength={2}
              maxLength={80}
              placeholder="Example Travel Desk"
              disabled={readonly}
            />
          </label>
          <label>
            Approximate trips handled per month
            <input
              type="number"
              name="volume"
              required
              min={0}
              max={100000}
              defaultValue={30}
              disabled={readonly}
            />
          </label>
          <label>
            Current disruption-handling challenge
            <textarea
              name="pain"
              rows={4}
              required
              minLength={5}
              maxLength={1000}
              disabled={readonly}
              placeholder="Use a synthetic example. Keep real interview details outside this prototype."
            />
          </label>
          <button className="button primary" disabled={busy || readonly}>
            <Sparkles size={16} /> Qualify & prepare draft
          </button>
        </form>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Inbound agency pipeline</h2>
          <span className="count-chip">{data.leads.length}</span>
        </div>
        {data.leads.length ? (
          <div className="lead-list">
            {data.leads.map((l) => (
              <article key={l.id}>
                <div className="proposal-heading">
                  <h3>{l.company}</h3>
                  <Badge value={l.qualification} />
                </div>
                <p>{l.volume} trips / month</p>
                <p>
                  Discovery follow-up · {date(l.followup_due_at)} IST · {human(l.followup_status)}
                </p>
                <pre>{l.draft}</pre>
                <span className="source-chip">DRAFT ONLY · NOT SENT</span>
                {l.followup_status !== 'DONE' && !readonly && (
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      act(
                        'leads/followup',
                        { id: l.id },
                        'Discovery follow-up reviewed. No outreach was sent.',
                      )
                    }
                  >
                    Mark follow-up reviewed
                  </button>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty title="Start with a conversation">
            Capture an inbound agency’s workflow to prepare a discovery follow-up. No invented
            traction.
          </Empty>
        )}
      </section>
    </div>
  );
}
function SettingsPanel({
  actor,
  busy,
  act,
  onSignOut,
}: {
  actor: Actor;
  busy: boolean;
  act: Act;
  onSignOut: () => Promise<void>;
}) {
  const [integrations, setIntegrations] = useState<{ name: string; enabled: boolean }[]>([]);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    request<{ integrations: { name: string; enabled: boolean }[] }>('integrations')
      .then((r) => setIntegrations(r.integrations))
      .catch(() => {});
  }, []);
  return (
    <div className="dashboard-columns">
      <section className="panel">
        <div className="panel-heading">
          <h2>Workspace & access</h2>
          <ShieldCheck size={20} />
        </div>
        <div className="panel-body">
          <div className="setting-row">
            <span>Current role</span>
            <Badge value={actor.role} />
          </div>
          <div className="setting-row">
            <span>Passenger data</span>
            <strong>Synthetic only</strong>
          </div>
          <div className="setting-row">
            <span>External execution</span>
            <strong>Disabled</strong>
          </div>
          <div className="setting-row">
            <span>Provider spending</span>
            <strong>Free tiers only</strong>
          </div>
          <div className="setting-row">
            <span>Application retention</span>
            <strong>30 days</strong>
          </div>
          <p className="muted">
            Membership is provisioned by the database owner. Browser clients cannot grant themselves
            access.
          </p>
          <button
            className="button secondary"
            onClick={async () => {
              await onSignOut();
            }}
          >
            <LogOut size={15} /> Sign out of workspace
          </button>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Provider readiness</h2>
          <Command size={19} />
        </div>
        <div className="panel-body">
          {integrations.map((i) => (
            <div className="setting-row" key={i.name}>
              <span>{i.name}</span>
              <span className={`connection-status ${i.enabled ? 'connected' : ''}`}>
                <span />
                {i.enabled ? 'Configured · unverified' : 'Not configured'}
              </span>
            </div>
          ))}
          <p className="muted">
            Keys stay on the server. Configuration does not prove provider coverage or a successful
            live request.
          </p>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Reset local demo</h2>
        </div>
        <div className="panel-body">
          <p>
            Remove synthetic trips and their dependent cases in this workspace. Audit history
            remains. Hosted reset is disabled.
          </p>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            I understand synthetic demo cases will be removed.
          </label>
          <button
            className="button danger"
            disabled={actor.role !== 'admin' || busy || !confirm}
            onClick={() =>
              act('demo/reset', {}, 'Synthetic trips reset. Audit history was retained.')
            }
          >
            <RefreshCw size={15} /> Reset synthetic trips
          </button>
        </div>
      </section>
    </div>
  );
}
function AddTrip({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (v: unknown) => void;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trip-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Tab') {
            const controls = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>(
                'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]',
              ),
            );
            const first = controls[0],
              last = controls[controls.length - 1];
            if (e.shiftKey && document.activeElement === first) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="panel-heading">
          <div>
            <h2 id="trip-title">Add a monitored trip</h2>
            <p>Use synthetic itinerary details only. All input times are IST.</p>
          </div>
          <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <form
          className="panel-body stacked-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            onSubmit({
              label: f.get('label'),
              flightNumber: String(f.get('flightNumber')).toUpperCase(),
              origin: String(f.get('origin')).toUpperCase(),
              destination: String(f.get('destination')).toUpperCase(),
              departure: new Date(`${f.get('departure')}+05:30`).toISOString(),
              arrival: new Date(`${f.get('arrival')}+05:30`).toISOString(),
              domestic: f.get('domestic') === 'on',
              carrierCountry: String(f.get('carrierCountry')).toUpperCase(),
              codeshare: f.get('codeshare') === 'on',
              connection: f.get('connection') === 'on',
              mode: f.get('mode'),
              maxPrice: f.get('maxPrice') ? Number(f.get('maxPrice')) : null,
              latestArrival: null,
            });
          }}
        >
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          <label>
            Trip label
            <input
              name="label"
              required
              minLength={2}
              maxLength={80}
              autoFocus
              placeholder="Example business trip"
            />
          </label>
          <div className="form-grid">
            <label>
              Flight number
              <input
                name="flightNumber"
                required
                pattern="[A-Za-z0-9]{2,3}[ -]?[0-9]{1,4}"
                placeholder="TR101"
              />
            </label>
            <label>
              Carrier country
              <input name="carrierCountry" required minLength={2} maxLength={2} defaultValue="IN" />
            </label>
            <label>
              From · IATA code
              <input name="origin" required pattern="[A-Za-z]{3}" defaultValue="BLR" />
            </label>
            <label>
              To · IATA code
              <input name="destination" required pattern="[A-Za-z]{3}" defaultValue="DEL" />
            </label>
            <label>
              Departure · IST
              <input type="datetime-local" name="departure" required />
            </label>
            <label>
              Arrival · IST
              <input type="datetime-local" name="arrival" required />
            </label>
            <label>
              Data environment
              <select name="mode">
                <option value="SIMULATED">Simulated · repeatable demo</option>
                <option value="LIVE">Live source · provider required</option>
                <option value="TEST_DATA">Test data · development only</option>
              </select>
            </label>
            <label>
              Maximum fare · INR
              <input
                name="maxPrice"
                type="number"
                min={0}
                max={1000000}
                placeholder="No hard budget"
              />
            </label>
          </div>
          <div className="button-row">
            <label className="checkbox-label">
              <input type="checkbox" name="domestic" defaultChecked />
              Domestic
            </label>
            <label className="checkbox-label">
              <input type="checkbox" name="codeshare" />
              Codeshare
            </label>
            <label className="checkbox-label">
              <input type="checkbox" name="connection" />
              Connection
            </label>
          </div>
          <button className="button primary" disabled={busy}>
            <Plus size={16} /> Save trip
          </button>
        </form>
      </section>
    </div>
  );
}
