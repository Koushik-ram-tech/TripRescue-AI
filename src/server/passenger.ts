import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Database } from './db';
import { AppError, type Actor } from '../lib/types';
import { initialState, searchRequest, type IntakeState } from '../domain/travel-intent';

import { interpret } from './openrouter';

export const PASSENGER_COOKIE = 'triprescue-passenger';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export async function createPassenger(db: Database) {
  const userId = randomUUID(),
    workspaceId = randomUUID(),
    token = randomBytes(32).toString('hex');
  await db.owner(async (tx) => {
    await tx.query('insert into workspaces(id,name) values($1,$2)', [
      workspaceId,
      'Synthetic traveler',
    ]);
    // Viewer in legacy domain: passenger tables explicitly allow only their own intake writes.
    await tx.query("insert into workspace_members values($1,$2,'viewer')", [workspaceId, userId]);
    await tx.query('insert into passenger_profiles(user_id,workspace_id) values($1,$2)', [
      userId,
      workspaceId,
    ]);
    await tx.query("insert into passenger_sessions values($1,$2,now()+interval '30 days')", [
      digest(token),
      userId,
    ]);
  });
  return token;
}
export async function passengerActor(db: Database, token: string): Promise<Actor> {
  if (!/^[a-f0-9]{64}$/.test(token))
    throw new AppError('UNAUTHENTICATED', 'Start a private demo session.', 401);
  const r = await db.owner((tx) =>
    tx.query<{ user_id: string; workspace_id: string }>(
      `select p.user_id,p.workspace_id from passenger_sessions s
     join passenger_profiles p on p.user_id=s.user_id
     join workspace_members m on m.user_id=p.user_id and m.workspace_id=p.workspace_id
     where s.token_hash=$1 and s.expires_at>now()`,
      [digest(token)],
    ),
  );
  const p = r.rows[0];
  if (!p)
    throw new AppError('UNAUTHENTICATED', 'Your demo session expired. Start a new session.', 401);
  return { id: p.user_id, workspaceId: p.workspace_id, role: 'viewer', label: 'Demo traveler' };
}
export async function endPassenger(db: Database, token: string) {
  await db.owner((tx) =>
    tx.query('delete from passenger_sessions where token_hash=$1', [digest(token)]),
  );
}
export type Conversation = { id: string; state: IntakeState; version: number };
export const messageInput = z
  .object({
    id: z.uuid(),
    version: z.number().int().nonnegative(),
    text: z.string().trim().min(1).max(1200),
  })
  .strict();
export async function newConversation(db: Database, actor: Actor, now = new Date()) {
  const id = randomUUID(),
    state = initialState(now);
  await db.as(actor, (tx) =>
    tx.query(
      'insert into passenger_conversations(id,user_id,workspace_id,state) values($1,$2,$3,$4)',
      [id, actor.id, actor.workspaceId, JSON.stringify(state)],
    ),
  );
  return { id, state, version: 0 };
}
export async function conversations(db: Database, actor: Actor, id?: string) {
  return db.as(actor, async (tx) => {
    const result = await tx.query<Conversation>(
      `select id,state,version from passenger_conversations ${id ? 'where id=$1' : ''} order by updated_at desc limit 20`,
      id ? [id] : [],
    );
    if (id && !result.rows.length) throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    return result.rows;
  });
}
export async function changeConversation(
  db: Database,
  actor: Actor,
  id: string,
  version: number,
  text: string | null,
  now = new Date(),
) {
  // Validate ownership/version before any external work; recheck under lock afterwards.
  const snapshot = (await conversations(db, actor, id))[0];
  if (snapshot.version !== version)
    throw new AppError(
      'VERSION_CONFLICT',
      'This conversation changed. Reload before sending again.',
      409,
    );
  if (text && /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\d[\d -]{9,}\d\b/.test(text))
    throw new AppError(
      'PERSONAL_DATA',
      'Use synthetic travel requirements only; do not enter contact, card or identity information.',
    );
  if (text !== null && snapshot.state.messages.length >= 80)
    throw new AppError('CONVERSATION_LIMIT', 'Start a new conversation after 40 messages.', 409);
  const interpreted = text === null ? null : await interpret(db, snapshot.state, text, now);
  return db.as(actor, async (tx) => {
    const result = await tx.query<Conversation>(
      'select id,state,version from passenger_conversations where id=$1 for update',
      [id],
    );
    const c = result.rows[0];
    if (!c) throw new AppError('NOT_FOUND', 'Conversation not found.', 404);
    if (c.version !== version)
      throw new AppError(
        'VERSION_CONFLICT',
        'This conversation changed. Reload before sending again.',
        409,
      );
    if (text !== null && c.state.messages.length >= 80)
      throw new AppError('CONVERSATION_LIMIT', 'Start a new conversation after 40 messages.', 409);
    // Defense in depth for the synthetic-only intake.
    if (text && /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|\b\d[\d -]{9,}\d\b/.test(text))
      throw new AppError(
        'PERSONAL_DATA',
        'Use synthetic travel requirements only; do not enter contact, card or identity information.',
      );
    const state = text === null ? { ...c.state, confirmed: true } : interpreted!;
    const prepared = searchRequest(state, now);
    if (text === null && prepared.errors.length)
      throw new AppError('INTENT_INCOMPLETE', prepared.errors.join(' '), 422);
    await tx.query(
      'update passenger_conversations set state=$1,version=version+1,updated_at=now() where id=$2',
      [JSON.stringify(state), id],
    );
    // Deliberately omit conversation content and travel details from audit logs.
    await tx.query(
      'insert into audit_logs(id,workspace_id,actor_id,action,detail) values($1,$2,$3,$4,$5)',
      [
        randomUUID(),
        actor.workspaceId,
        actor.id,
        text === null ? 'TRAVEL_INTENT_CONFIRMED' : 'TRAVEL_INTENT_UPDATED',
        JSON.stringify({
          conversationId: id,
          version: version + 1,
          mode: state.mode,
          inference: state.inference,
          providerSearchExecuted: false,
        }),
      ],
    );
    return { id, state, version: version + 1, prepared };
  });
}
