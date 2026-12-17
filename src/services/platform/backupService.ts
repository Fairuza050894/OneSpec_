import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

export interface BackupManifest {
  backupId: string;
  createdAt: string;
  sourceDir: string;
  archiveFile: string;
  encrypted: boolean;
  contentSha256: string;
  archiveSha256: string;
  sizeBytes: number;
  retentionDays: number;
  filesIncluded: number;
}

export interface BackupResult {
  manifest: BackupManifest;
  manifestPath: string;
  pruned: string[];
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function runTar(args: string[]): void {
  const result = spawnSync('tar', args, { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`tar failed (exit ${result.status}): ${(result.stderr || '').trim()}`);
  }
}

function encryptFile(inputPath: string, outputPath: string, keyMaterial: string): void {
  const key = crypto.createHash('sha256').update(keyMaterial, 'utf8').digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = fs.readFileSync(inputPath);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const magic = Buffer.from('OSPBAK1\n', 'utf8');
  fs.writeFileSync(outputPath, Buffer.concat([magic, iv, tag, ciphertext]));
}

function decryptFile(inputPath: string, outputPath: string, keyMaterial: string): void {
  const key = crypto.createHash('sha256').update(keyMaterial, 'utf8').digest();
  const raw = fs.readFileSync(inputPath);
  const magic = Buffer.from('OSPBAK1\n', 'utf8');
  if (raw.length < magic.length + 12 + 16 || !raw.subarray(0, magic.length).equals(magic)) {
    throw new Error('Encrypted backup has invalid format.');
  }
  const iv = raw.subarray(magic.length, magic.length + 12);
  const tag = raw.subarray(magic.length + 12, magic.length + 28);
  const ciphertext = raw.subarray(magic.length + 28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  fs.writeFileSync(outputPath, Buffer.concat([decipher.update(ciphertext), decipher.final()]));
}

function countFiles(dir: string): number {
  let count = 0;
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) count += 1;
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return count;
}

export function pruneExpiredBackups(outputDir: string, retentionDays: number, now: Date = new Date()): string[] {
  if (!Number.isFinite(retentionDays) || retentionDays < 1) throw new Error('retentionDays must be >= 1.');
  const cutoffMs = now.getTime() - retentionDays * 24 * 60 * 60 * 1000;
  const pruned: string[] = [];
  for (const file of fs.readdirSync(outputDir)) {
    if (!file.startsWith('manifest-') || !file.endsWith('.json')) continue;
    const manifestPath = path.join(outputDir, file);
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BackupManifest;
      if (Date.parse(manifest.createdAt) < cutoffMs) {
        const archivePath = path.join(outputDir, manifest.archiveFile);
        if (fs.existsSync(archivePath)) fs.unlinkSync(archivePath);
        fs.unlinkSync(manifestPath);
        pruned.push(manifest.backupId);
      }
    } catch {
      continue;
    }
  }
  return pruned;
}

export function createBackup(input: {
  sourceDir: string;
  outputDir: string;
  retentionDays?: number;
  encryptionKey?: string;
  now?: Date;
}): BackupResult {
  const sourceDir = path.resolve(input.sourceDir);
  const outputDir = path.resolve(input.outputDir);
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(`Backup sourceDir does not exist or is not a directory: ${sourceDir}`);
  }
  fs.mkdirSync(outputDir, { recursive: true });
  const now = input.now || new Date();
  const retentionDays = input.retentionDays ?? 30;
  if (!Number.isFinite(retentionDays) || retentionDays < 1) throw new Error('retentionDays must be >= 1.');
  const backupId = `${now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
  const plainArchive = path.join(outputDir, `.backup-${backupId}.tar.gz`);
  const archiveFile = `backup-${backupId}.tar.gz${input.encryptionKey ? '.enc' : ''}`;
  const archivePath = path.join(outputDir, archiveFile);
  const manifestPath = path.join(outputDir, `manifest-${backupId}.json`);
  try {
    runTar(['-czf', plainArchive, '-C', sourceDir, '.']);
    const contentSha256 = sha256File(plainArchive);
    const encrypted = Boolean(input.encryptionKey);
    if (encrypted) {
      encryptFile(plainArchive, archivePath, input.encryptionKey!);
      fs.unlinkSync(plainArchive);
    } else {
      fs.renameSync(plainArchive, archivePath);
    }
    const manifest: BackupManifest = {
      backupId,
      createdAt: now.toISOString(),
      sourceDir,
      archiveFile,
      encrypted,
      contentSha256,
      archiveSha256: sha256File(archivePath),
      sizeBytes: fs.statSync(archivePath).size,
      retentionDays,
      filesIncluded: countFiles(sourceDir),
    };
    const tempManifest = `${manifestPath}.tmp`;
    fs.writeFileSync(tempManifest, JSON.stringify(manifest, null, 2), 'utf8');
    fs.renameSync(tempManifest, manifestPath);
    const pruned = pruneExpiredBackups(outputDir, retentionDays, now);
    return { manifest, manifestPath, pruned };
  } catch (err) {
    if (fs.existsSync(plainArchive)) fs.unlinkSync(plainArchive);
    throw err;
  }
}

export function verifyBackupManifest(manifestPath: string): { valid: boolean; manifest?: BackupManifest; error?: string } {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BackupManifest;
    const archivePath = path.join(path.dirname(manifestPath), manifest.archiveFile);
    if (!fs.existsSync(archivePath)) return { valid: false, manifest, error: 'Archive file is missing.' };
    const actual = sha256File(archivePath);
    if (actual !== manifest.archiveSha256) return { valid: false, manifest, error: 'Archive SHA-256 mismatch.' };
    return { valid: true, manifest };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function restoreBackup(input: {
  manifestPath: string;
  targetDir: string;
  encryptionKey?: string;
}): { restored: boolean; manifest: BackupManifest; targetDir: string } {
  const verified = verifyBackupManifest(input.manifestPath);
  if (!verified.valid || !verified.manifest) throw new Error(verified.error || 'Invalid backup manifest.');
  const manifest = verified.manifest;
  const targetDir = path.resolve(input.targetDir);
  if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
    throw new Error('Restore targetDir must be empty or not exist.');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const archivePath = path.join(path.dirname(input.manifestPath), manifest.archiveFile);
  let restoreArchive = archivePath;
  let tempDecrypted: string | null = null;
  try {
    if (manifest.encrypted) {
      if (!input.encryptionKey) throw new Error('Encryption key is required for encrypted backup restore.');
      tempDecrypted = path.join(os.tmpdir(), `onespec-restore-${crypto.randomBytes(6).toString('hex')}.tar.gz`);
      decryptFile(archivePath, tempDecrypted, input.encryptionKey);
      const plainHash = sha256File(tempDecrypted);
      if (plainHash !== manifest.contentSha256) throw new Error('Decrypted archive SHA-256 mismatch.');
      restoreArchive = tempDecrypted;
    }
    runTar(['-xzf', restoreArchive, '-C', targetDir]);
    return { restored: true, manifest, targetDir };
  } finally {
    if (tempDecrypted && fs.existsSync(tempDecrypted)) fs.unlinkSync(tempDecrypted);
  }
}
