import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError, type Actor } from '../lib/types';
import { DEMO_USERS, DEMO_WORKSPACE, localDemo } from '../lib/config';
import { database } from './db';
const g = globalThis as typeof globalThis & { demoSigningKey?: Buffer };
const key = () => g.demoSigningKey ?? (g.demoSigningKey = randomBytes(32));
function sign(s: string) {
  return createHmac('sha256', key()).update(s).digest('hex');
}
export function makeDemoToken(role: keyof typeof DEMO_USERS) {
  const payload = Buffer.from(JSON.stringify({ role, expires: Date.now() + 8 * 3600000 })).toString(
    'base64url',
  );
  return `${payload}.${sign(payload)}`;
}
export function readDemoToken(token: string): keyof typeof DEMO_USERS | null {
  try {
    const [payload, sig] = token.split('.');
    const expected = sign(payload);
    if (
      !sig ||
      sig.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    )
      return null;
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return value.expires > Date.now() && Object.hasOwn(DEMO_USERS, value.role) ? value.role : null;
  } catch {
    return null;
  }
}
export async function supabase() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY)
    throw new AppError('NOT_CONFIGURED', 'Supabase authentication is not configured.', 503);
  const jar = await cookies();
  return createServerClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        for (const { name, value, options } of values)
          jar.set(name, value, {
            ...options,
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
          });
      },
    },
  });
}
export async function currentActor(request?: Request): Promise<Actor> {
  const jar = await cookies();
  if (jar.has('triprescue-passenger'))
    throw new AppError('PASSENGER_ONLY', 'Passenger sessions cannot access agency operations.', 403);
  let userId: string;
  let label: string;
  if (localDemo()) {
    const role = readDemoToken(jar.get('triprescue-demo')?.value ?? '');
    if (!role) throw new AppError('UNAUTHENTICATED', 'Sign in to your workspace.', 401);
    userId = DEMO_USERS[role];
    label =
      role === 'admin' ? 'Alex Morgan' : role === 'viewer' ? 'Agency reviewer' : 'Demo operator';
  } else {
    const token = request?.headers.get('authorization')?.replace(/^Bearer /, '');
    const client = token
      ? createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
          auth: { persistSession: false },
        })
      : await supabase();
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user)
      throw new AppError('UNAUTHENTICATED', 'Your session expired. Sign in again.', 401);
    userId = data.user.id;
    label = 'Agency operator';
  }
  const db = await database();
  const workspace = jar.get('triprescue-workspace')?.value;
  const rows = await db.owner((tx) =>
    tx.query<{ workspace_id: string; role: Actor['role'] }>(
      'select workspace_id,role from workspace_members where user_id=$1 order by workspace_id',
      [userId],
    ),
  );
  const member = rows.rows.find((x) => x.workspace_id === workspace) ?? rows.rows[0];
  if (!member)
    throw new AppError(
      'INVITATION_REQUIRED',
      'An administrator must invite you to a workspace.',
      403,
    );
  return { id: userId, workspaceId: member.workspace_id, role: member.role, label };
}
export function assertLocalRequest(request: Request) {
  if (localDemo() && !['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname))
    throw new AppError(
      'DEMO_LOCAL_ONLY',
      'Demo authentication is available only on loopback.',
      403,
    );
}
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const expected = process.env.APP_ORIGIN || new URL(request.url).origin;
  if (!origin || origin !== expected)
    throw new AppError('INVALID_ORIGIN', 'Request origin did not match this application.', 403);
}
export const localWorkspace = DEMO_WORKSPACE;
