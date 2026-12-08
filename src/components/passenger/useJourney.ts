'use client';
import { useEffect, useState } from 'react';
import type { DemoSession, RecoveryPlan } from '../../server/synthetic';
import { passengerApi as api } from './api';
export function useJourney(id: string | undefined) {
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    id: string;
    session: DemoSession | null;
    plan: RecoveryPlan | null;
    error: string;
  }>();
  useEffect(() => {
    if (!id) return;
    let active = true;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const { session } = await api<{ session: DemoSession | null }>(
          `demo-session?conversationId=${id}`,
          undefined,
          controller.signal,
        );
        const plan = session?.case_id
          ? await api<RecoveryPlan>('demo-plan', { sessionId: session.id }, controller.signal)
          : null;
        if (active) setSnapshot({ id, session, plan, error: '' });
      } catch (e) {
        if (active)
          setSnapshot((old) => ({
            id,
            session: old?.id === id ? old.session : null,
            plan: old?.id === id ? old.plan : null,
            error: e instanceof Error ? e.message : 'Could not refresh journey.',
          }));
      } finally {
        if (active) timer = setTimeout(read, 5000);
      }
    };
    void read();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, revision]);
  return {
    demoSession: snapshot && snapshot.id === id ? snapshot.session : null,
    recoveryPlan: snapshot && snapshot.id === id ? snapshot.plan : null,
    error: snapshot && snapshot.id === id ? snapshot.error : '',
    refresh: () => setRevision((n) => n + 1),
  };
}
