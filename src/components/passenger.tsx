'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { IntakeState } from '../domain/travel-intent';
import { useJourney } from './passenger/useJourney';
import { passengerApi as api } from './passenger/api';
import DashboardLayout from './dashboard/DashboardLayout';
import OverviewPage from './dashboard/OverviewPage';
import AssistantPage from './dashboard/AssistantPage';
import FlightsPage from './dashboard/FlightsPage';
import TripsPage from './dashboard/TripsPage';
import RecoveryPage from './dashboard/RecoveryPage';
import SettingsPage from './dashboard/SettingsPage';

type Conversation = {
  id: string;
  version: number;
  state: IntakeState;
  prepared?: { errors: string[]; request: Record<string, unknown> | null };
};

type View = 'overview' | 'assistant' | 'flights' | 'trips' | 'recovery' | 'settings';

export default function Passenger() {
  const [ready, setReady] = useState(false),
    [available, setAvailable] = useState(false);
  const [signedIn, setSignedIn] = useState(false),
    [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Conversation[]>([]),
    [current, setCurrent] = useState<Conversation | null>(null);
  const [text, setText] = useState(''),
    [error, setError] = useState('');
  const tail = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // View state
  const [view, setView] = useState<View>('overview');
  useEffect(() => {
    const restore = () => {
      const v = window.location.hash.slice(1);
      if (['overview', 'assistant', 'flights', 'trips', 'recovery', 'settings'].includes(v))
        setView(v as View);
    };
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, []);
  function navigate(next: View) {
    setView(next);
    window.history.pushState(null, '', `#${next}`);
  }

  const {
    demoSession,
    recoveryPlan,
    refresh: refreshJourney,
    error: journeyError,
  } = useJourney(signedIn ? current?.id : undefined);
  // ─── Init: config + conversations ───
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const config = await api<{ available: boolean }>('config');
        if (!active) return;
        setAvailable(config.available);
        if (config.available) {
          const r = await fetch('/api/passenger/conversations', { cache: 'no-store' });
          if (r.ok) {
            const data = await r.json();
            if (active) {
              setSignedIn(true);
              setItems(data.conversations);
              setCurrent(data.conversations[0] ?? null);
            }
          } else if (r.status !== 401)
            throw new Error('Could not restore your conversation. Please reload.');
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Service unavailable.');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // ─── Auto-scroll chat ───
  useEffect(() => {
    tail.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [current?.state.messages.length]);

  // ─── Action helpers (identical to original) ───
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  function save(c: Conversation) {
    setCurrent(c);
    setItems((old) => [c, ...old.filter((x) => x.id !== c.id)]);
  }
  async function start() {
    await api('session', {});
    setSignedIn(true);
    save(await api<Conversation>('conversations', {}));
    navigate('assistant');
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    await run(async () => {
      const c = current ?? (await api<Conversation>('conversations', {}));
      save(await api<Conversation>('message', { id: c.id, version: c.version, text }));
      setText('');
    });
  }

  // ─── Loading state ───
  if (!ready) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: 'var(--bg)',
          color: 'var(--muted)',
          fontFamily: 'var(--font-body)',
        }}
      >
        Opening your travel space…
      </div>
    );
  }

  const complete = Boolean(current?.prepared?.request);

  function renderView() {
    switch (view) {
      case 'overview':
        return (
          <>
            {!signedIn && (
              <button
                className="passenger-start"
                disabled={!available || busy}
                onClick={() => run(start)}
              >
                Start private demo
              </button>
            )}
            <OverviewPage
              conversations={items}
              currentConversation={current}
              demoSession={demoSession}
              onNavigate={(v) => navigate(v as View)}
            />
          </>
        );
      case 'assistant':
        return (
          <AssistantPage
            signedIn={signedIn}
            available={available}
            busy={busy}
            text={text}
            setText={setText}
            current={current}
            error={error}
            onStart={() => run(start)}
            onSend={send}
            onConfirm={() =>
              run(async () =>
                save(
                  await api<Conversation>('confirm', {
                    id: current!.id,
                    version: current!.version,
                  }),
                ),
              )
            }
            onNewConversation={() =>
              run(async () => save(await api<Conversation>('conversations', {})))
            }
            onSelectConversation={(c) => {
              setCurrent(c as Conversation);
              setError('');
            }}
            conversations={items}
            composerRef={composer}
            onExplore={() => navigate('flights')}
          />
        );
      case 'flights':
        return current ? (
          <FlightsPage
            key={current.id}
            conversationId={current.id}
            version={current.version}
            confirmed={current.state.confirmed && complete}
            onReviseTiming={() => {
              setText('Change departure time to any time');
              navigate('assistant');
              requestAnimationFrame(() => composer.current?.focus());
            }}
          />
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: 48,
              color: 'var(--muted)',
            }}
          >
            Start a conversation with the AI Assistant first, then search for flights here.
          </div>
        );
      case 'trips':
        return (
          <TripsPage
            key={current?.id ?? 'none'}
            conversationId={current?.id ?? ''}
            conversations={items}
            currentConversation={current}
            demoSession={demoSession}
            onDemoChange={refreshJourney}
            onRecovery={() => navigate('recovery')}
            onSelectConversation={(c) => {
              setCurrent(c as Conversation);
              setError('');
            }}
          />
        );
      case 'recovery':
        return (
          <RecoveryPage
            key={demoSession?.id ?? current?.id ?? 'none'}
            conversationId={current?.id ?? ''}
            demoSession={demoSession}
            recoveryPlan={recoveryPlan}
            busy={busy}
            onRetryInvestigation={async (sessionId, jobId, availableAt) => {
              await api('demo-retry-investigation', {
                sessionId,
                jobId,
                availableAt,
                approved: true,
              });
              refreshJourney();
            }}
            onRefreshRecovery={refreshJourney}
            onExplore={() => navigate('flights')}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            signedIn={signedIn}
            available={available}
            onSignOut={() =>
              run(async () => {
                await api('logout', {});
                setSignedIn(false);
                setCurrent(null);
                setItems([]);
                navigate('overview');
              })
            }
            busy={busy}
          />
        );
    }
  }

  return (
    <DashboardLayout
      currentView={view}
      onNavigate={navigate}
      signedIn={signedIn}
      onSignOut={() =>
        run(async () => {
          await api('logout', {});
          setSignedIn(false);
          setCurrent(null);
          setItems([]);
          navigate('overview');
        })
      }
    >
      {error && view !== 'assistant' && <p role="alert">{error}</p>}
      {journeyError && (
        <p role="status">
          Saved journey could not refresh. <button onClick={refreshJourney}>Retry refresh</button>
        </p>
      )}
      {renderView()}
    </DashboardLayout>
  );
}
