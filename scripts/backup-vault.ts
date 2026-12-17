import path from 'node:path';
import { createBackup } from '../src/services/platform/backupService';

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const sourceDir = arg('source') || path.join(process.cwd(), '.onespec-vault');
const outputDir = arg('out') || path.join(process.cwd(), '.onespec-backups');
const retentionDays = Number(arg('retention-days') || process.env.ONESPEC_BACKUP_RETENTION_DAYS || 30);
const encryptionKey = process.env.ONESPEC_BACKUP_ENCRYPTION_KEY;

try {
  const result = createBackup({ sourceDir, outputDir, retentionDays, encryptionKey });
  console.log(JSON.stringify({ status: 'BACKUP_CREATED', ...result }, null, 2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
