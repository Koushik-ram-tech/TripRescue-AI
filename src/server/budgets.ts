import { AppError } from '../lib/types';
import type { Database } from './db';
export async function reserve(
  db: Database,
  provider: string,
  limit: number,
  period = new Date().toISOString().slice(0, 7),
) {
  return db.owner(async (tx) => {
    const r = await tx.query(
      'insert into provider_usage(provider,period,used) values($1,$2,1) on conflict(provider,period) do update set used=provider_usage.used+1 where provider_usage.used<$3 returning used',
      [provider, period, limit],
    );
    if (!r.rows.length)
      throw new AppError(
        'QUOTA_EXHAUSTED',
        `${provider} free allowance reached. Continue manually or wait for reset.`,
        429,
      );
    return r.rows[0];
  });
}
export async function rateLimit(db: Database, bucket: string, limit = 30) {
  await db.owner(async (tx) => {
    const r = await tx.query(
      "insert into rate_limits(bucket,used,expires_at) values($1,1,now()+interval '1 minute') on conflict(bucket) do update set used=case when rate_limits.expires_at<=now() then 1 else rate_limits.used+1 end,expires_at=case when rate_limits.expires_at<=now() then now()+interval '1 minute' else rate_limits.expires_at end where rate_limits.expires_at<=now() or rate_limits.used<$2 returning used",
      [bucket, limit],
    );
    if (!r.rows.length)
      throw new AppError('RATE_LIMIT', 'Too many requests. Try again in a minute.', 429);
  });
}
export async function cached<T>(db: Database, cacheKey: string): Promise<T | null> {
  const r = await db.owner((tx) =>
    tx.query<{ data: T }>(
      'select data from provider_cache where cache_key=$1 and expires_at>now()',
      [cacheKey],
    ),
  );
  return r.rows[0]?.data ?? null;
}
export async function cache(db: Database, cacheKey: string, data: unknown, minutes = 5) {
  await db.owner((tx) =>
    tx.query(
      'insert into provider_cache(cache_key,data,expires_at) values($1,$2,now()+make_interval(mins=>$3)) on conflict(cache_key) do update set data=excluded.data,expires_at=excluded.expires_at',
      [cacheKey, JSON.stringify(data), minutes],
    ),
  );
}
