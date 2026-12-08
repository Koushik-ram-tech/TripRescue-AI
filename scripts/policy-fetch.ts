import './env';
import { database } from '../src/server/db';
import { watchPolicies } from '../src/server/policy-sources';
const db = await database();
try {
  console.log(JSON.stringify(await watchPolicies(db, true), null, 2));
} finally {
  await db.close();
}
