import { NextRequest, NextResponse } from 'next/server';
import { runCrossBrowserSmokeSuite, type BrowserName } from '@/services/testing/crossBrowserRunner';
import { validateUrlForSsrf } from '@/lib/serverSecurity';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

function parseBrowsers(value: unknown): BrowserName[] {
  const requested = Array.isArray(value) ? value : ['chromium', 'firefox', 'webkit'];
  const valid: BrowserName[] = ['chromium', 'firefox', 'webkit'];
  return requested.filter((b): b is BrowserName => typeof b === 'string' && (valid as string[]).includes(b));
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'RUN_TESTS', requiredOrgId: req.headers.get('x-onespec-org-id') || undefined });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  const targetUrl = String(body.targetUrl || '');
  const ssrf = validateUrlForSsrf(targetUrl);
  if (!ssrf.isValid) return NextResponse.json({ success: false, error: ssrf.error }, { status: 422 });
  const browsers = parseBrowsers(body.browsers);
  if (browsers.length === 0) return NextResponse.json({ success: false, error: 'No valid browser specified.' }, { status: 400 });
  const results = await runCrossBrowserSmokeSuite({ url: targetUrl, browsers, timeoutMs: Number(body.timeoutMs) || undefined });
  const executed = results.filter((r) => r.status !== 'TOOL_NOT_INSTALLED');
  return NextResponse.json({
    success: true,
    provenance: executed.length > 0 ? 'EMPIRICAL_PLAYWRIGHT' : 'NOT_RUN',
    results,
    summary: {
      requested: browsers.length,
      passed: results.filter((r) => r.status === 'PASSED').length,
      failed: results.filter((r) => r.status === 'FAILED').length,
      notInstalled: results.filter((r) => r.status === 'TOOL_NOT_INSTALLED').length,
    },
  });
}
