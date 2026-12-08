import './env';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { database } from '../src/server/db';
import { exportBackup, restoreEmpty } from '../src/server/backup';
const db = await database();
try {
  const restore = process.argv.indexOf('--restore');
  if (restore >= 0) {
    if (process.env.CONFIRM_EMPTY_RESTORE !== '1')
      throw new Error(
        'Set CONFIRM_EMPTY_RESTORE=1 and point DATABASE_URL to an empty migrated database.',
      );
    const file = process.argv[restore + 1];
    if (!file) throw new Error('Supply a backup path.');
    await restoreEmpty(db, JSON.parse(await readFile(file, 'utf8')));
    console.log('Restored backup into empty database.');
  } else {
    await mkdir('backups', { recursive: true, mode: 0o700 });
    const p = `backups/triprescue-${new Date().toISOString().replaceAll(':', '-')}.json`;
    await writeFile(p, JSON.stringify(await exportBackup(db)), { mode: 0o600 });
    console.log(`Backup saved: ${p}. Contains private records; do not commit or upload.`);
  }
} finally {
  await db.close();
}
