export const dynamic = 'force-dynamic';
export const maxDuration = 120;

import { NextRequest, NextResponse } from 'next/server';
import { validateUrlForSsrf, verifyInternalOriginOrToken } from '@/lib/serverSecurity';
import { detectEnvironment } from '@/lib/environmentDetector';
import {
  detectSchemathesisAvailability,
  runSchemathesisFuzz,
} from '@/services/testing/schemathesisAdapter';
import { generateOpenApi31SpecClient } from '@/services/discoveryDefaults';
import type { DiscoveredApiEndpoint, TargetEnvironmentMode } from '@/types/sdlc';

export async function GET(req: NextRequest) {
  const targetUrl = req.nextUrl.searchParams.get('targetUrl') || 'http://127.0.0.1:3000';
  const availability = detectSchemathesisAvailability();
  const environment = detectEnvironment(targetUrl);
  return NextResponse.json({
    success: true,
    availability,
    environment,
  });
}

export async function POST(req: NextRequest) {
  const auth = verifyInternalOriginOrToken(req);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.reason || 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      targetUrl?: string;
      openApiSpec?: Record<string, unknown>;
      apiEndpoints?: DiscoveredApiEndpoint[];
      requestedMode?: TargetEnvironmentMode;
      maxExamples?: number;
      allowMutating?: boolean;
      mutationConfirmed?: boolean;
      targetRecoverable?: boolean;
      authHeaders?: Record<string, string>;
      cookies?: string[];
      rateLimit?: string;
    };

    const targetUrl = (body.targetUrl || '').trim();
    if (!targetUrl) {
      return NextResponse.json({ success: false, error: 'targetUrl is required' }, { status: 400 });
    }

    const ssrf = validateUrlForSsrf(targetUrl, ['localhost', '127.0.0.1']);
    if (!ssrf.isValid) {
      return NextResponse.json({ success: false, error: ssrf.error || 'Target URL blocked' }, { status: 403 });
    }

    const openApiSpec =
      body.openApiSpec ||
      generateOpenApi31SpecClient(body.apiEndpoints || [], targetUrl);

    const result = await runSchemathesisFuzz({
      targetUrl,
      openApiSpec,
      requestedMode: body.requestedMode || 'AUTO_DETECT',
      maxExamples: body.maxExamples ?? 10,
      allowMutating: body.allowMutating === true,
      mutationConfirmed: body.mutationConfirmed === true,
      targetRecoverable: body.targetRecoverable === true,
      testHeader: req.headers.get('x-onespec-test') || undefined,
      authHeaders: body.authHeaders,
      cookies: body.cookies,
      rateLimit: body.rateLimit,
    });

    return NextResponse.json({ success: true, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Schemathesis execution error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
