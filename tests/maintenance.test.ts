import { it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createLocalDatabase } from '../src/server/db';
import { seed } from '../src/server/seed';
import { maintain } from '../src/server/maintenance';
import { DEMO_WORKSPACE } from '../src/lib/config';
it('expires old content while preserving current trips and marks overdue followups', async () => {
  const db = await createLocalDatabase();
  try {
    await seed(db);
    await db.owner(async (tx) => {
      await tx.query(
        "update trips set created_at=now()-interval '31 days' where flight_number='TR204'",
      );
      const caseId = randomUUID();
      await tx.query(
        "insert into recovery_cases(id,workspace_id,trip_id) values($1,$2,'30000000-0000-4000-8000-000000000001')",
        [caseId, DEMO_WORKSPACE],
      );
      await tx.query(
        "insert into followups(id,workspace_id,case_id,reason,due_at) values($1,$2,$3,'Test overdue',now()-interval '1 hour')",
        [randomUUID(), DEMO_WORKSPACE, caseId],
      );
      await tx.query(
        "insert into landing_interests values($1,'expired@example.invalid','Synthetic agency',now()-interval '31 days')",
        [randomUUID()],
      );
    });
    const result = await maintain(db);
    expect(result).toMatchObject({ overdue: 1, expiredTripsDeleted: 1 });
    expect((await db.owner((tx) => tx.query('select * from trips'))).rows).toHaveLength(2);
    expect((await db.owner((tx) => tx.query('select * from landing_interests'))).rows).toHaveLength(
      0,
    );
  } finally {
    await db.close();
  }
});
