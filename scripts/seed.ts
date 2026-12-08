import './env';
import { randomUUID } from 'node:crypto';
import { database } from '../src/server/db';
import { localDemo } from '../src/lib/config';
const db = await database();
try {
  if (localDemo()) console.log('Local synthetic workspace initialized.');
  else {
    const user = process.env.PILOT_ADMIN_USER_ID;
    if (!user || !/^[0-9a-f-]{36}$/i.test(user))
      throw new Error(
        'Set PILOT_ADMIN_USER_ID to an existing invited Supabase user UUID. No demo users are created in a hosted database.',
      );
    await db.owner(async (tx) => {
      const existing = await tx.query(
        'select workspace_id from workspace_members where user_id=$1',
        [user],
      );
      if (existing.rows.length) {
        console.log('User already provisioned.');
        return;
      }
      const id = randomUUID();
      await tx.query("insert into workspaces values($1,'Agency educational evaluation')", [id]);
      await tx.query("insert into workspace_members values($1,$2,'admin')", [id, user]);
      console.log('Provisioned invitation-only workspace. Add synthetic trips in the UI.');
    });
  }
} finally {
  await db.close();
}
