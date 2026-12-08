import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createLocalDatabase, type Database } from '../src/server/db';
import {
  createPassenger,
  passengerActor,
  newConversation,
  changeConversation,
} from '../src/server/passenger';
const state = vi.hoisted(() => ({ db: null as unknown, token: '' }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (state.token ? { value: state.token } : undefined) }),
}));
vi.mock('../src/server/db', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  database: async () => state.db,
}));
import { POST } from '../src/app/api/passenger/[...path]/route';
let db: Database;
beforeAll(async () => {
  db = await createLocalDatabase();
  state.db = db;
});
afterAll(async () => db.close());
beforeEach(() => {
  vi.stubEnv('LOCAL_DEMO', '1');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('DATABASE_URL', '');
  vi.stubEnv('APP_ORIGIN', 'http://127.0.0.1:3000');
  vi.stubEnv('SARVAM_API_KEY', 'fixture');
  vi.stubEnv('SARVAM_FREE_CREDITS_CONFIRMED', '1');
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '0');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  state.token = '';
});
async function call(path: string, body: BodyInit, headers: Record<string, string> = {}) {
  return POST(
    new Request(`http://127.0.0.1:3000/api/passenger/${path}`, {
      method: 'POST',
      headers: {
        origin: 'http://127.0.0.1:3000',
        'x-voice-consent': '1',
        'content-type': 'application/json',
        ...headers,
      },
      body,
    }),
    { params: Promise.resolve({ path: [path.split('?')[0]] }) },
  );
}
async function journey() {
  const token = await createPassenger(db);
  state.token = token;
  const actor = await passengerActor(db, token);
  const c = await newConversation(db, actor);
  const updated = await changeConversation(db, actor, c.id, 0, 'from BLR to BOM tomorrow');
  return { actor, c: updated };
}
it('voice routes enforce session, origin and explicit speech consent before provider calls', async () => {
  const f = vi.fn();
  vi.stubGlobal('fetch', f);
  expect((await call('voice-speak', '{}')).status).toBe(401);
  await journey();
  expect((await call('voice-speak', '{}', { origin: 'https://evil.test' })).status).toBe(403);
  expect((await call('voice-speak', '{}', { 'x-voice-consent': '0' })).status).toBe(400);
  expect(f).not.toHaveBeenCalled();
});
it('ownership/RLS protects transcription and playback, including stale versions and user messages', async () => {
  const { c } = await journey();
  const input = { id: c.id, version: c.version, index: 1 };
  const f = vi.fn();
  vi.stubGlobal('fetch', f);
  expect((await call('voice-speak', JSON.stringify({ ...input, version: 999 }))).status).toBe(409);
  expect((await call('voice-speak', JSON.stringify({ ...input, index: 0 }))).status).toBe(400);
  state.token = await createPassenger(db);
  expect((await call('voice-speak', JSON.stringify(input))).status).toBe(404);
  expect(
    (
      await call(
        `voice-transcribe?conversationId=${c.id}`,
        new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]),
        { 'content-type': 'audio/webm' },
      )
    ).status,
  ).toBe(404);
  expect(f).not.toHaveBeenCalled();
});
it('reads an owned assistant message only, preserving state and shared quota', async () => {
  const { c } = await journey();
  const f = vi
    .fn()
    .mockResolvedValue(
      Response.json({ audios: [Buffer.from('RIFF0000WAVEdata').toString('base64')] }),
    );
  vi.stubGlobal('fetch', f);
  const response = await call(
    'voice-speak',
    JSON.stringify({ id: c.id, version: c.version, index: 1 }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(JSON.parse(f.mock.calls[0][1].body).text).toBe(c.state.messages[1].text);
  const stored = await db.owner((tx) =>
    tx.query('select version from passenger_conversations where id=$1', [c.id]),
  );
  expect(stored.rows[0].version).toBe(c.version);
  await db.owner((tx) =>
    tx.query(
      "update provider_usage set used=20 where provider='sarvam-voice' and period='free-credit-mvp'",
    ),
  );
  expect(
    (await call('voice-speak', JSON.stringify({ id: c.id, version: c.version, index: 1 }))).status,
  ).toBe(429);
  expect(f).toHaveBeenCalledTimes(1);
});
