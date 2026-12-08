import { DEMO_USERS, DEMO_WORKSPACE, OTHER_WORKSPACE } from '../lib/config';
import type { Database } from './db';
export async function seed(db: Database) {
  await db.owner(async (tx) => {
    await tx.query(
      "insert into workspaces values($1,'Aero Desk · Learning workspace'),($2,'Isolation test workspace') on conflict do nothing",
      [DEMO_WORKSPACE, OTHER_WORKSPACE],
    );
    for (const [role, id] of Object.entries(DEMO_USERS))
      await tx.query('insert into workspace_members values($1,$2,$3) on conflict do nothing', [
        DEMO_WORKSPACE,
        id,
        role,
      ]);
    await tx.query("insert into workspace_members values($1,$2,'admin') on conflict do nothing", [
      OTHER_WORKSPACE,
      '20000000-0000-4000-8000-000000000099',
    ]);
    const exists = await tx.query('select id from trips where workspace_id=$1', [DEMO_WORKSPACE]);
    if (exists.rows.length) return;
    const now = Date.now();
    const fixtures = [
      [
        '30000000-0000-4000-8000-000000000001',
        'Bengaluru client visit',
        'TR101',
        'BLR',
        'DEL',
        10,
        12.75,
      ],
      [
        '30000000-0000-4000-8000-000000000002',
        'Mumbai conference',
        'TR204',
        'BOM',
        'BLR',
        18,
        19.75,
      ],
      [
        '30000000-0000-4000-8000-000000000003',
        'Hyderabad connection',
        'TR308',
        'HYD',
        'DEL',
        25,
        27.5,
      ],
    ] as const;
    for (const [id, label, flight, origin, destination, dep, arr] of fixtures)
      await tx.query(
        "insert into trips(id,workspace_id,label,flight_number,origin,destination,departure,arrival,domestic,carrier_country,connection,mode) values($1,$2,$3,$4,$5,$6,$7,$8,true,'IN',$9,'SIMULATED')",
        [
          id,
          DEMO_WORKSPACE,
          label,
          flight,
          origin,
          destination,
          new Date(now + dep * 3600000).toISOString(),
          new Date(now + arr * 3600000).toISOString(),
          flight === 'TR308',
        ],
      );
  });
}
