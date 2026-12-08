/**
 * OneSpec SDLC Studio - Asset Store Service
 * 
 * Capabilities:
 * - Externalizes heavy inline base64 screenshots from state objects to disk assets (.onespec-vault/assets/<projectSlug>/<hash>.<ext>)
 * - Automatic SHA-256 deduplication (16-char fingerprint): identical screenshots share 1 physical file on disk
 * - Resolves /api/manual-assets/... URLs back to base64 for standalone offline exports (.docx, offline HTML)
 * - Anti-path-traversal protection on all file resolution
 */

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export const VAULT_ASSETS_DIR = path.resolve(process.cwd(), '.onespec-vault', 'assets');

export function getVaultAssetsRootDir(): string {
  return VAULT_ASSETS_DIR;
}

export function sanitizeProjectSlug(slug?: string): string {
  const clean = (slug || 'default')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'default';
}

/**
 * Persists a base64 image data URL to disk under .onespec-vault/assets/<projectSlug>/<hash>.<ext>
 * If dataUrl is already an asset URL (/api/manual-assets/...), returns as-is.
 * Deduplicates identical images via 16-char SHA-256 hash.
 */
export function persistBase64ScreenshotToDisk(
  dataUrl: string,
  projectSlug: string,
  _routeKey?: string
): string {
  if (!dataUrl || typeof dataUrl !== 'string') return dataUrl;
  const trimmed = dataUrl.trim();

  // If already an asset URL or external URL, return as-is
  if (
    trimmed.startsWith('/api/manual-assets/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }

  // Check if it is a base64 image data URL
  const match = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/i.exec(trimmed);
  if (!match) {
    return trimmed;
  }

  const rawMime = match[1].toLowerCase();
  const b64Data = match[2];

  let ext = 'jpg';
  if (rawMime.includes('png')) ext = 'png';
  else if (rawMime.includes('webp')) ext = 'webp';
  else if (rawMime.includes('svg')) ext = 'svg';
  else if (rawMime.includes('gif')) ext = 'gif';
  else if (rawMime.includes('jpeg') || rawMime.includes('jpg')) ext = 'jpg';

  let buffer: Buffer;
  try {
    buffer = Buffer.from(b64Data, 'base64');
  } catch {
    return trimmed;
  }

  if (buffer.length === 0) return trimmed;

  // 16-char SHA-256 hash for deduplication
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  const cleanSlug = sanitizeProjectSlug(projectSlug);
  const projectAssetDir = path.join(VAULT_ASSETS_DIR, cleanSlug);

  try {
    if (!fs.existsSync(projectAssetDir)) {
      fs.mkdirSync(projectAssetDir, { recursive: true });
    }
    const fileName = `${hash}.${ext}`;
    const targetFile = path.join(projectAssetDir, fileName);

    if (!fs.existsSync(targetFile)) {
      fs.writeFileSync(targetFile, buffer);
    }

    return `/api/manual-assets/${cleanSlug}/${fileName}`;
  } catch (err) {
    console.warn('[AssetStoreService] Failed to persist screenshot to disk:', err);
    return trimmed;
  }
}

/**
 * Recursively traverses state to externalize all base64 screenshot data URLs to disk.
 * Detects keys like screenshotDataUrl, screenshotUrl, verifiedScreenshot, screenshot,
 * or any string value that is a raster base64 data URL.
 */
export function externalizeStateScreenshots<T>(state: T, projectSlug: string): T {
  if (!state || typeof state !== 'object') return state;

  const cleanSlug = sanitizeProjectSlug(projectSlug);
  const visited = new WeakSet<object>();

  function walk(node: any): any {
    if (!node || typeof node !== 'object') return node;
    if (visited.has(node)) return node;
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const item = node[i];
        if (typeof item === 'string' && item.startsWith('data:image/') && item.includes(';base64,')) {
          node[i] = persistBase64ScreenshotToDisk(item, cleanSlug);
        } else if (item && typeof item === 'object') {
          walk(item);
        }
      }
      return node;
    }

    for (const [key, val] of Object.entries(node)) {
      if (typeof val === 'string') {
        const isScreenshotKey =
          key === 'screenshotDataUrl' ||
          key === 'screenshotUrl' ||
          key === 'verifiedScreenshot' ||
          key === 'screenshot' ||
          key === 'rawScreenshot';

        if (
          (isScreenshotKey && val.startsWith('data:image/')) ||
          (val.startsWith('data:image/') && val.length > 500 && val.includes(';base64,'))
        ) {
          node[key] = persistBase64ScreenshotToDisk(val, cleanSlug, key);
        }
      } else if (val && typeof val === 'object') {
        walk(val);
      }
    }

    return node;
  }

  let target: any = state;
  try {
    target = structuredClone(state);
  } catch {
    target = state;
  }

  return walk(target);
}

/**
 * Resolves an asset URL (/api/manual-assets/...) or data URL to an embedded data:image/... base64 string.
 * Used for standalone offline exports (.docx, standalone HTML/PDF).
 */
export function resolveAssetToBase64(urlOrDataUrl: string | undefined | null): string | undefined {
  if (!urlOrDataUrl || typeof urlOrDataUrl !== 'string') return undefined;
  const trimmed = urlOrDataUrl.trim();

  // If already a data URL, return as-is
  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }

  // If it's an asset URL: /api/manual-assets/<projectSlug>/<filename>
  const prefix = '/api/manual-assets/';
  if (!trimmed.startsWith(prefix)) {
    return undefined;
  }

  const subpath = trimmed.slice(prefix.length).replace(/^\/+/, '');
  // Anti-path-traversal check
  const resolvedPath = path.resolve(VAULT_ASSETS_DIR, subpath);
  if (!resolvedPath.startsWith(VAULT_ASSETS_DIR)) {
    console.warn('[AssetStoreService] Path traversal attempt blocked:', subpath);
    return undefined;
  }

  if (fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
    try {
      const buffer = fs.readFileSync(resolvedPath);
      const ext = path.extname(resolvedPath).toLowerCase();
      let mime = 'image/jpeg';
      if (ext === '.png') mime = 'image/png';
      else if (ext === '.webp') mime = 'image/webp';
      else if (ext === '.svg') mime = 'image/svg+xml';
      else if (ext === '.gif') mime = 'image/gif';

      return `data:${mime};base64,${buffer.toString('base64')}`;
    } catch (err) {
      console.warn('[AssetStoreService] Failed to read asset from disk:', resolvedPath, err);
      return undefined;
    }
  }

  // Check fallback paths in public/uploads or storage
  const root = process.cwd();
  const fallbackCandidates = [
    path.join(root, 'public', 'uploads', subpath),
    path.join(root, 'public', subpath),
    path.join(root, 'uploads', subpath),
    path.join(root, 'storage', subpath),
    path.join(root, '.onespec', 'screenshots', path.basename(subpath)),
  ];

  for (const candidate of fallbackCandidates) {
    const resolvedCandidate = path.resolve(candidate);
    if (!resolvedCandidate.startsWith(root)) continue;
    if (fs.existsSync(resolvedCandidate) && fs.statSync(resolvedCandidate).isFile()) {
      try {
        const buffer = fs.readFileSync(resolvedCandidate);
        const ext = path.extname(resolvedCandidate).toLowerCase();
        let mime = 'image/jpeg';
        if (ext === '.png') mime = 'image/png';
        else if (ext === '.webp') mime = 'image/webp';
        else if (ext === '.svg') mime = 'image/svg+xml';
        return `data:${mime};base64,${buffer.toString('base64')}`;
      } catch {}
    }
  }

  return undefined;
}
