import { NextRequest, NextResponse } from 'next/server';
import { importTestAccinoArtifact } from '@/services/integrations/testaccinoImportService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({
    success: true,
    acceptedArtifacts: ['.spec.ts', '.feature', '.csv'],
    maxBytes: 2 * 1024 * 1024,
    acquisitionMode: 'EXPORT_ONLY_NO_BINARY_EMBEDDING',
    licenseBoundary: 'No Testaccino binaries, source archives, or proprietary runtime are accepted or embedded.',
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'CURATE_DOCS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  try {
    const summary = importTestAccinoArtifact({
      filename: String(body.filename || ''),
      content: String(body.content || ''),
    });
    return NextResponse.json({ success: true, summary });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
