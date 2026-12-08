import { it, expect } from 'vitest';
import { createLocalDatabase } from '../src/server/db';
import { seed } from '../src/server/seed';
import { exportBackup, restoreEmpty } from '../src/server/backup';
import { createPassenger, passengerActor, newConversation } from '../src/server/passenger';
it('restores a portable backup into an empty database and refuses overwrite', async () => {
  const a = await createLocalDatabase();
  const b = await createLocalDatabase();
  try {
    await seed(a);
    const backup = await exportBackup(a);
    await restoreEmpty(b, JSON.parse(JSON.stringify(backup)));
    const restored = await exportBackup(b);
    expect(restored.tables.trips).toHaveLength(3);
    expect(restored.tables.workspace_members).toHaveLength(4);
    await expect(restoreEmpty(b, backup)).rejects.toThrow('empty database');
  } finally {
    await a.close();
    await b.close();
  }
});
it('restores passenger content without restoring bearer sessions', async () => {
  const a = await createLocalDatabase(),
    b = await createLocalDatabase();
  try {
    const token = await createPassenger(a),
      actor = await passengerActor(a, token);
    await newConversation(a, actor);
    const backup = await exportBackup(a);
    expect(backup.tables.passenger_sessions).toBeUndefined();
    await restoreEmpty(b, JSON.parse(JSON.stringify(backup)));
    expect((await exportBackup(b)).tables.passenger_conversations).toHaveLength(1);
    await expect(passengerActor(b, token)).rejects.toMatchObject({ status: 401 });
  } finally {
    await a.close();
    await b.close();
  }
});
it('accepts a pre-passenger backup without introducing passenger records', async () => {
  const a = await createLocalDatabase(),
    b = await createLocalDatabase();
  try {
    await seed(a);
    const backup = await exportBackup(a);
    delete backup.tables.passenger_profiles;
    delete backup.tables.passenger_conversations;
    await restoreEmpty(b, JSON.parse(JSON.stringify(backup)));
    expect((await exportBackup(b)).tables.trips).toHaveLength(3);
    expect((await exportBackup(b)).tables.passenger_profiles).toHaveLength(0);
  } finally {
    await a.close();
    await b.close();
  }
});
it('restores synthetic schedules and pending jobs then resumes recovery without sessions', async () => {
  const { startSyntheticDemo } = await import('../src/server/synthetic');
  const { runSyntheticJobs } = await import('../src/server/synthetic-worker');
  const a = await createLocalDatabase(),
    b = await createLocalDatabase();
  try {
    const actor = await passengerActor(a, await createPassenger(a));
    const conversation = await newConversation(a, actor);
    const demo = await startSyntheticDemo(a, actor, conversation.id, new Date(Date.now() - 120000));
    await restoreEmpty(b, JSON.parse(JSON.stringify(await exportBackup(a))));
    await runSyntheticJobs(b);
    const restored = await exportBackup(b);
    expect(restored.tables.synthetic_demo_sessions[0].status).toBe('CANCELLATION_DETECTED');
    expect(restored.tables.recovery_cases.filter((c) => c.trip_id === demo.trip_id)).toHaveLength(
      1,
    );
    expect(
      restored.tables.jobs
        .filter((j) => j.kind === 'SYNTHETIC_MONITOR')
        .every((j) => j.status === 'DONE'),
    ).toBe(true);
  } finally {
    await a.close();
    await b.close();
  }
});
