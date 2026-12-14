import { NextRequest, NextResponse } from 'next/server';
import { validateUrlForSsrf } from '@/lib/serverSecurity';
import {
  runMobileTouchBehaviorSuite,
  runMaestroMobileCli,
  validateMaestroYaml,
} from '@/services/testing/multiPlatformAppRunner';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  let body: {
    mode?: 'MOBILE_TOUCH' | 'MAESTRO_VALIDATE' | 'MAESTRO_RUN';
    targetUrl?: string;
    deviceProfile?: 'iPhone-14' | 'Pixel-7';
    yamlContent?: string;
  } = {};

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const mode = body.mode || 'MOBILE_TOUCH';

  if (mode === 'MOBILE_TOUCH') {
    const targetUrl = String(body.targetUrl || '').trim();
    const ssrf = validateUrlForSsrf(targetUrl);
    if (!ssrf.isValid) {
      return NextResponse.json(
        { success: false, error: ssrf.error || 'Target URL rejected by SSRF guard.' },
        { status: 400 }
      );
    }
    const report = await runMobileTouchBehaviorSuite(targetUrl, {
      deviceProfile: body.deviceProfile || 'iPhone-14',
    });
    return NextResponse.json({ success: true, mode, report });
  }

  if (mode === 'MAESTRO_VALIDATE') {
    const check = validateMaestroYaml(String(body.yamlContent || ''));
    return NextResponse.json({ success: true, mode, ...check });
  }

  if (mode === 'MAESTRO_RUN') {
    const execResult = await runMaestroMobileCli(String(body.yamlContent || ''));
    return NextResponse.json({ success: true, mode, result: execResult });
  }

  return NextResponse.json({ success: false, error: `Unsupported mode: ${mode}` }, { status: 400 });
}
