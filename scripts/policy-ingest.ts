import './env';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { database } from '../src/server/db';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { Pinecone } from '@pinecone-database/pinecone';
import { providerEnabled } from '../src/lib/config';
import { reserve } from '../src/server/budgets';
const schema = z.object({
  versionId: z.string(),
  pdfPath: z.string(),
  reviewedBy: z.string().min(3),
  title: z.string(),
  url: z.url(),
  revision: z.string(),
  effectiveDate: z.iso.date(),
  sections: z
    .array(z.object({ id: z.string(), clause: z.string(), body: z.string().min(10).max(12000) }))
    .min(1),
});
const file = process.argv[2];
if (!file) throw new Error('Usage: npm run policy:ingest -- reviewed-corpus.json [--activate]');
const input = schema.parse(JSON.parse(await readFile(file, 'utf8')));
if (new URL(input.url).hostname !== 'www.dgca.gov.in')
  throw new Error('Only the reviewed official DGCA corpus is supported in v1.');
const sha = createHash('sha256')
  .update(await readFile(input.pdfPath))
  .digest('hex');
const db = await database();
try {
  await db.owner(async (tx) => {
    const version = (
      await tx.query<{ sha256: string; status: string }>(
        'select sha256,status from policy_versions where id=$1 for update',
        [input.versionId],
      )
    ).rows[0];
    if (!version || version.sha256 !== sha)
      throw new Error(
        'Fetch the source first. Reviewed PDF hash must match its registered version.',
      );
    if (version.status === 'ACTIVE')
      throw new Error('Active versions are immutable. Register a new version for amendments.');
    await tx.query('delete from policy_sections where version_id=$1', [input.versionId]);
    for (const section of input.sections) {
      // Keep clause metadata, split lengthy sections with ~15% overlap. No model rewrites the source.
      const words = section.body.split(/\s+/);
      const size = 375;
      const step = 319;
      for (let i = 0; i < words.length; i += step) {
        const chunk = words.slice(i, i + size).join(' ');
        const id =
          words.length <= size ? section.id : `${section.id}-chunk-${Math.floor(i / step) + 1}`;
        await tx.query(
          'insert into policy_sections(id,version_id,clause,body) values($1,$2,$3,$4)',
          [id, input.versionId, section.clause, chunk],
        );
        if (i + size >= words.length) break;
      }
    }
    await tx.query(
      'update policy_versions set title=$2,url=$3,revision=$4,effective_date=$5,reviewed_at=now(),reviewed_by=$6 where id=$1',
      [
        input.versionId,
        input.title,
        input.url,
        input.revision,
        input.effectiveDate,
        input.reviewedBy,
      ],
    );
  });
  if (process.argv.includes('--activate')) {
    if (
      !providerEnabled('GEMINI_API_KEY') ||
      !providerEnabled('PINECONE_API_KEY') ||
      !process.env.PINECONE_INDEX
    )
      throw new Error(
        'Index providers must be configured before corpus activation. Draft content remains saved.',
      );
    const sections = (
      await db.owner((tx) =>
        tx.query<{ id: string; body: string }>(
          'select id,body from policy_sections where version_id=$1',
          [input.versionId],
        ),
      )
    ).rows;
    const workspaces = (
      await db.owner((tx) => tx.query<{ id: string }>('select id from workspaces'))
    ).rows;
    const embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001',
    });
    const index = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! }).index(
      process.env.PINECONE_INDEX,
    );
    for (const section of sections) {
      await reserve(db, 'Gemini', 100, new Date().toISOString().slice(0, 10));
      const vector = await embeddings.embedDocuments([section.body]);
      for (const w of workspaces)
        await index
          .namespace(`workspace-${w.id}`)
          .upsert([
            {
              id: section.id,
              values: vector[0],
              metadata: { versionId: input.versionId, sha256: sha },
            },
          ]);
    }
    await db.owner((tx) =>
      tx.query("update policy_versions set status='ACTIVE' where id=$1", [input.versionId]),
    );
  }
  console.log(
    JSON.stringify({
      versionId: input.versionId,
      status: process.argv.includes('--activate') ? 'ACTIVE' : 'DRAFT',
      reviewedBy: input.reviewedBy,
      sha256: sha,
    }),
  );
} finally {
  await db.close();
}
