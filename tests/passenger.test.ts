import { beforeAll, afterAll, it, expect, vi } from 'vitest';
import { createLocalDatabase, type Database } from '../src/server/db';
import {
  createPassenger,
  passengerActor,
  newConversation,
  conversations,
  changeConversation,
  endPassenger,
} from '../src/server/passenger';
import { createTrip } from '../src/server/engine';
let db: Database;
const now = new Date('2026-11-16T05:00:00Z');
beforeAll(async () => {
  db = await createLocalDatabase();
});
afterAll(async () => {
  await db.close();
});
it('isolates two random traveler identities at application and database layers', async () => {
  const a = await passengerActor(db, await createPassenger(db));
  const b = await passengerActor(db, await createPassenger(db));
  const c = await newConversation(db, a, now);
  await changeConversation(
    db,
    a,
    c.id,
    0,
    'from Bengaluru to Mumbai this Saturday morning under ₹5,000',
    now,
  );
  expect((await conversations(db, a, c.id))[0].state.intent.origin).toBe('BLR');
  expect(await conversations(db, b)).toHaveLength(0);
  await expect(conversations(db, b, c.id)).rejects.toMatchObject({ status: 404 });
  await expect(changeConversation(db, b, c.id, 1, 'to Delhi', now)).rejects.toMatchObject({
    status: 404,
  });
  const direct = await db.as(b, (tx) =>
    tx.query('update passenger_conversations set version=999 where id=$1 returning id', [c.id]),
  );
  expect(direct.rows).toHaveLength(0);
  await expect(
    db.as(b, (tx) =>
      tx.query(
        'insert into passenger_conversations(id,user_id,workspace_id,state) values(gen_random_uuid(),$1,$2,$3)',
        [a.id, a.workspaceId, '{}'],
      ),
    ),
  ).rejects.toBeDefined();
  await expect(createTrip(db, a, {})).rejects.toBeDefined();
});
it('persists state and confirms only validated versions without executing search', async () => {
  const token = await createPassenger(db),
    a = await passengerActor(db, token);
  const c = await newConversation(db, a, now);
  await expect(changeConversation(db, a, c.id, 0, null, now)).rejects.toMatchObject({
    status: 422,
  });
  const updated = await changeConversation(db, a, c.id, 0, 'from BLR to BOM tomorrow', now);
  const confirmed = await changeConversation(db, a, c.id, updated.version, null, now);
  expect(confirmed.state.confirmed).toBe(true);
  expect(confirmed.prepared.request?.providerSearchExecuted).toBe(false);
  await expect(changeConversation(db, a, c.id, 0, 'to Delhi', now)).rejects.toMatchObject({
    status: 409,
  });
  const restored = await conversations(db, await passengerActor(db, token), c.id);
  expect(restored[0].state.confirmed).toBe(true);
  const edited = await changeConversation(db, a, c.id, confirmed.version, 'to Delhi', now);
  expect(edited.state.confirmed).toBe(false);
});
it('revocation and session expiry fail closed', async () => {
  const token = await createPassenger(db),
    a = await passengerActor(db, token);
  const c = await newConversation(db, a, now);
  await db.owner((tx) => tx.query('delete from workspace_members where user_id=$1', [a.id]));
  await expect(passengerActor(db, token)).rejects.toMatchObject({ status: 401 });
  await expect(conversations(db, a, c.id)).rejects.toMatchObject({ status: 404 });
  const other = await createPassenger(db);
  await endPassenger(db, other);
  await expect(passengerActor(db, other)).rejects.toMatchObject({ status: 401 });
  await expect(passengerActor(db, 'fake')).rejects.toMatchObject({ status: 401 });
  const expired = await createPassenger(db);
  const expiredActor = await passengerActor(db, expired);
  await db.owner((tx) =>
    tx.query(
      "update passenger_sessions set expires_at=now()-interval '1 minute' where user_id=$1",
      [expiredActor.id],
    ),
  );
  await expect(passengerActor(db, expired)).rejects.toMatchObject({ status: 401 });
});
it('stores session token hashes only and rejects contact information', async () => {
  const token = await createPassenger(db),
    a = await passengerActor(db, token);
  const rows = await db.owner((tx) =>
    tx.query('select token_hash from passenger_sessions where user_id=$1', [a.id]),
  );
  expect(rows.rows[0].token_hash).not.toBe(token);
  const c = await newConversation(db, a, now);
  await expect(
    changeConversation(db, a, c.id, 0, 'email me at synthetic@example.invalid', now),
  ).rejects.toMatchObject({ code: 'PERSONAL_DATA' });
});

it('persists the exact multifield correction across session reload', async () => {
  const token = await createPassenger(db),
    a = await passengerActor(db, token);
  const c = await newConversation(db, a, now);
  const first = await changeConversation(
    db,
    a,
    c.id,
    0,
    'Find me a flight from Bengaluru to Mumbai this Saturday morning for less than ₹5,000.',
    now,
  );
  await changeConversation(
    db,
    a,
    c.id,
    first.version,
    'Change my destination to Delhi and my budget to ₹6,000.',
    now,
  );
  const restored = (await conversations(db, await passengerActor(db, token), c.id))[0];
  expect(restored.state.intent).toEqual({
    ...first.state.intent,
    destination: 'DEL',
    budget: 6000,
  });
  expect(restored.version).toBe(2);
});

it('persists deterministic model-date corrections and rejects legacy weekday mismatch confirmation', async () => {
  const reference = new Date('2026-11-17T05:00:00Z');
  const token = await createPassenger(db),
    a = await passengerActor(db, token);
  const c = await newConversation(db, a, reference);
  const original = await changeConversation(
    db,
    a,
    c.id,
    0,
    'from BLR to BOM this Saturday morning',
    reference,
  );
  vi.stubEnv('FREE_PROVIDERS_CONFIRMED', '1');
  vi.stubEnv('OPENROUTER_MODEL', 'openrouter/free');
  vi.stubEnv('OPENROUTER_API_KEY', 'fixture');
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/models'))
        return Response.json({
          data: [
            {
              id: 'openrouter/free',
              pricing: { prompt: '0', completion: '0' },
              supported_parameters: ['tools', 'structured_outputs', 'tool_choice'],
            },
          ],
        });
      const prior = JSON.parse(JSON.parse(init!.body as string).messages[1].content).previous;
      return Response.json({
        model: 'fixture',
        choices: [
          {
            message: {
              tool_calls: [
                {
                  type: 'function',
                  function: {
                    name: 'update_travel_intent',
                    arguments: JSON.stringify({
                      intent: {
                        ...prior,
                        destination: 'DEL',
                        departureDate: '2026-11-21',
                        budget: 7000,
                        timing: 'EVENING',
                        nonstop: true,
                      },
                      needsClarification: false,
                      clarification: '',
                      requestSearch: true,
                    }),
                  },
                },
              ],
            },
          },
        ],
      });
    }),
  );
  try {
    const corrected = await changeConversation(
      db,
      a,
      c.id,
      original.version,
      'I want to fly from Bengaluru to Delhi next Friday evening. My budget is ₹7,000, and I prefer a nonstop flight.',
      reference,
    );
    expect(corrected.state.mode).toBe('OPENROUTER');
    expect(corrected.state.intent.departureDate).toBe('2026-11-27');
    const restored = (await conversations(db, await passengerActor(db, token), c.id))[0];
    expect(restored.state.dateEvidence?.departureDate?.referenceDate).toBe('2026-11-17');
    const edited = await changeConversation(
      db,
      a,
      c.id,
      restored.version,
      'budget to ₹7000',
      new Date('2026-11-21T05:00:00Z'),
    );
    expect(edited.state.intent.departureDate).toBe('2026-11-27');
    expect(
      (
        await changeConversation(
          db,
          a,
          c.id,
          edited.version,
          null,
          new Date('2026-11-22T05:00:00Z'),
        )
      ).prepared.request?.departureDate,
    ).toBe('2026-11-27');
    const legacy = {
      ...corrected.state,
      intent: { ...corrected.state.intent, departureDate: '2026-11-21' },
      dateEvidence: undefined,
      dateIssues: undefined,
    };
    await db.as(a, (tx) =>
      tx.query('update passenger_conversations set state=$1 where id=$2', [
        JSON.stringify(legacy),
        c.id,
      ]),
    );
    await expect(
      changeConversation(db, a, c.id, edited.version + 1, null, reference),
    ).rejects.toMatchObject({ code: 'INTENT_INCOMPLETE' });
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
