import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getVaultAssetsRootDir } from '@/services/assetStoreService';

export const dynamic = 'force-dynamic';

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments = [] } = await context.params;
  const rawPath = segments.join('/');
  const vaultAssetsDir = getVaultAssetsRootDir();
  const root = process.cwd();

  // 1. Primary storage: .onespec-vault/assets/<projectSlug>/<filename>
  const targetVaultPath = path.resolve(vaultAssetsDir, rawPath);

  // Strict anti-path-traversal check
  if (!targetVaultPath.startsWith(vaultAssetsDir) || rawPath.includes('..')) {
    return NextResponse.json(
      { error: 'Access denied: Path traversal attempt blocked' },
      { status: 403 }
    );
  }

  if (fs.existsSync(targetVaultPath) && fs.statSync(targetVaultPath).isFile()) {
    const ext = path.extname(targetVaultPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'image/jpeg';
    const buffer = fs.readFileSync(targetVaultPath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  }

  // 2. Legacy fallback candidate locations
  const cleanSegments = segments.map((s) => path.basename(s));
  const relPath = cleanSegments.join('/');
  const fileName = cleanSegments[cleanSegments.length - 1] || 'asset.png';

  const candidates = [
    path.join(root, 'public', 'docs', 'screenshots', fileName),
    path.join(root, 'public', 'uploads', relPath),
    path.join(root, 'public', 'uploads', 'manual', fileName),
    path.join(root, 'public', relPath),
    path.join(root, 'uploads', relPath),
    path.join(root, 'uploads', 'manual', fileName),
    path.join(root, 'storage', relPath),
    path.join(root, '.onespec', 'screenshots', fileName),
  ];

  for (const candidate of candidates) {
    const resolvedCandidate = path.resolve(candidate);
    if (!resolvedCandidate.startsWith(root)) continue;

    if (fs.existsSync(resolvedCandidate) && fs.statSync(resolvedCandidate).isFile()) {
      const ext = path.extname(resolvedCandidate).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const buffer = fs.readFileSync(resolvedCandidate);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }
  }

  // T-20 (F-29): Return 404 when asset does not exist so <img> fires onError and renders EmptyState
  return new NextResponse(
    JSON.stringify({
      error: 'Asset not found',
      message: 'Screenshot belum ada. Jalankan Re-Capture Screenshots',
      fileName,
    }),
    {
      status: 404,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
}
