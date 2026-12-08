import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { AppError } from '../lib/types';
import { reserve } from './budgets';
import type { Database } from './db';
export const policySources = [
  {
    id: 'dgca-m4',
    title: 'DGCA CAR Section 3 Series M Part IV',
    url: 'https://www.dgca.gov.in/digigov-portal/Upload?attachId=we1PSlOuQhYdHcwKKrm7ew%3D%3D&flag=iframeAttachView',
    revision: 'Rev. 4 · 25 Jan 2023',
    effectiveDate: '2023-02-15',
  },
  {
    id: 'dgca-m2',
    title: 'DGCA CAR Section 3 Series M Part II',
    url: 'https://www.dgca.gov.in/digigov-portal/Upload?attachId=gt0eDcR4GBzhttbf9z2l4g%3D%3D&baseLocale=en_US&flag=iframeAttachView',
    revision: 'Rev. 3 · 24 Feb 2026',
    effectiveDate: '2026-03-26',
  },
];
export async function watchPolicies(db: Database, saveFiles = false) {
  await reserve(db, 'Official-policy-fetch', 2, new Date().toISOString().slice(0, 10));
  const results = [];
  for (const s of policySources) {
    const r = await fetch(s.url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!r.ok)
      throw new AppError(
        'POLICY_FETCH_FAILED',
        'Official policy source could not be retrieved.',
        502,
      );
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length > 10 * 1024 * 1024 || !bytes.subarray(0, 5).equals(Buffer.from('%PDF-')))
      throw new AppError(
        'POLICY_FORMAT',
        'The official source did not return an acceptable PDF.',
        502,
      );
    const sha = createHash('sha256').update(bytes).digest('hex');
    const id = `${s.id}-${sha.slice(0, 16)}`;
    const result = await db.owner((tx) =>
      tx.query(
        "insert into policy_versions(id,title,url,revision,effective_date,sha256,status) values($1,$2,$3,$4,$5,$6,'DRAFT') on conflict(id) do nothing returning id",
        [
          id,
          s.title,
          s.url,
          `${s.revision} · metadata pending re-verification`,
          s.effectiveDate,
          sha,
        ],
      ),
    );
    if (saveFiles) {
      await mkdir('artifacts/policies', { recursive: true });
      await writeFile(`artifacts/policies/${id}.pdf`, bytes);
    }
    results.push({
      source: s.id,
      sha256: sha,
      changed: result.rows.length > 0,
      status: 'DRAFT',
      reviewRequired: true,
    });
  }
  return results;
}
