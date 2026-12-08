import { it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { migrateLocal, type Database } from '../src/server/db';
import {
  createPassenger,
  passengerActor,
  newConversation,
  changeConversation,
  conversations,
} from '../src/server/passenger';

it('upgrades an already-applied early 005 without losing a session or conversation or weakening audit access', async () => {
  const pg = new PGlite();
  const db: Database = {
    owner: (fn) => pg.transaction((tx) => fn(tx)),
    as: (a, fn) =>
      pg.transaction(async (tx) => {
        await tx.exec('set local role authenticated');
        await tx.query(
          "select set_config('app.actor_id',$1,true),set_config('app.workspace_id',$2,true)",
          [a.id, a.workspaceId],
        );
        return fn(tx);
      }),
    close: () => pg.close(),
  };
  try {
    await pg.exec('create role authenticated; create role anon;');
    await migrateLocal(pg);
    // Reconstruct the observed existing database: 005 marked applied, policy absent.
    await pg.exec(
      "drop policy passenger_intake_audit on audit_logs; delete from schema_migrations where version='006_passenger_audit_policy';",
    );
    const token = await createPassenger(db),
      actor = await passengerActor(db, token);
    const now = new Date('2026-11-16T05:00:00Z');
    const c = await newConversation(db, actor, now);
    const input =
      'Find me a flight from Bengaluru to Mumbai this Saturday morning for less than ₹5,000.';
    await expect(changeConversation(db, actor, c.id, 0, input, now)).rejects.toMatchObject({
      code: '42501',
      message: 'new row violates row-level security policy for table "audit_logs"',
    });
    expect((await conversations(db, actor, c.id))[0]).toMatchObject({
      version: 0,
      state: { messages: [] },
    });

    // The real startup runner skips 005 but applies 006. Retry uses the same session/version.
    await migrateLocal(pg);
    expect(await passengerActor(db, token)).toEqual(actor);
    const saved = await changeConversation(db, actor, c.id, 0, input, now);
    expect(saved).toMatchObject({
      version: 1,
      state: {
        intent: { origin: 'BLR', destination: 'BOM', budget: 5000, departureDate: '2026-11-21' },
      },
    });
    expect(saved.prepared.errors).toEqual([]);
    const confirmed = await changeConversation(db, actor, c.id, 1, null, now);
    expect(confirmed.state.confirmed).toBe(true);
    await expect(changeConversation(db, actor, c.id, 0, input, now)).rejects.toMatchObject({
      status: 409,
    });
    expect((await pg.query('select action from audit_logs order by created_at')).rows).toEqual([
      { action: 'TRAVEL_INTENT_UPDATED' },
      { action: 'TRAVEL_INTENT_CONFIRMED' },
    ]);
    const other = await passengerActor(db, await createPassenger(db));
    await expect(conversations(db, other, c.id)).rejects.toMatchObject({ status: 404 });
    for (const [workspaceId, actorId, action] of [
      [actor.workspaceId, actor.id, 'APPROVED'],
      [other.workspaceId, actor.id, 'TRAVEL_INTENT_UPDATED'],
      [actor.workspaceId, other.id, 'TRAVEL_INTENT_UPDATED'],
    ]) {
      await expect(
        db.as(actor, (tx) =>
          tx.query('insert into audit_logs(id,workspace_id,actor_id,action) values($1,$2,$3,$4)', [
            randomUUID(),
            workspaceId,
            actorId,
            action,
          ]),
        ),
      ).rejects.toMatchObject({ code: '42501' });
    }
    // Repeated startup is a no-op; existing records and exactly one policy remain.
    await migrateLocal(pg);
    expect(
      (
        await pg.query(
          "select policyname from pg_policies where tablename='audit_logs' and policyname='passenger_intake_audit'",
        )
      ).rows,
    ).toHaveLength(1);
    expect((await conversations(db, actor, c.id))[0].version).toBe(2);
  } finally {
    await db.close();
  }
});
