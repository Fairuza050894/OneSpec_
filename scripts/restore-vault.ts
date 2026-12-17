import path from 'node:path';
import { restoreBackup } from '../src/services/platform/backupService';

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const manifestPath = arg('manifest');
const targetDir = arg('target');
if (!manifestPath || !targetDir) {
  console.error('Usage: pnpm restore:vault --manifest <manifest.json> --target <empty-dir>');
  process.exit(1);
}
try {
  const result = restoreBackup({ manifestPath: path.resolve(manifestPath), targetDir: path.resolve(targetDir), encryptionKey: process.env.ONESPEC_BACKUP_ENCRYPTION_KEY });
  console.log(JSON.stringify({ status: 'RESTORE_VERIFIED', ...result }, null, 2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
