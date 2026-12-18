import { NextRequest, NextResponse } from 'next/server';
import {
  assertSafeReplayRequest,
  loadReplayBundle,
  matchReplayEntry,
} from '@/services/crawler/replayRecorder';

export const dynamic = 'force-dynamic';

async function handleReplayRequest(
  req: NextRequest,
  context: { params: Promise<{ projectSlug: string; path: string[] }> }
) {
  const { projectSlug, path: segments = [] } = await context.params;
  const safety = assertSafeReplayRequest(projectSlug, segments, req.url);
  if (!safety.valid) {
    return NextResponse.json(
      {
        error: safety.reason,
        projectSlug,
        provenance: 'RECORDED_REPLAY_FIXTURE',
      },
      {
        status: 400,
        headers: {
          'X-OneSpec-Replay': 'true',
          'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
        },
      }
    );
  }
  const targetPath = safety.normalizedPath;
  const method = req.method.toUpperCase();

  // Load recorded bundle for this project
  const bundle = loadReplayBundle(safety.cleanSlug);
  if (!bundle) {
    return NextResponse.json(
      {
        error: `Replay bundle not found for project "${projectSlug}"`,
        projectSlug,
        requestedMethod: method,
        requestedPath: targetPath,
        hint: 'Record a crawl baseline while on office Wi-Fi first.',
        provenance: 'RECORDED_REPLAY_FIXTURE',
      },
      {
        status: 404,
        headers: {
          'X-OneSpec-Replay': 'true',
          'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
        },
      }
    );
  }

  // Handle CORS Preflight OPTIONS
  if (method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
        'Access-Control-Allow-Headers': '*',
        'X-OneSpec-Replay': 'true',
        'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
      },
    });
  }

  // Find match (exact concrete path -> parameterized path -> regex pattern)
  const matched = matchReplayEntry(bundle, method, targetPath);

  if (matched) {
    const rawBody = matched.responseBody;
    const bodyText = typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody);

    return new NextResponse(bodyText, {
      status: matched.status > 0 ? matched.status : 502,
      headers: {
        'Content-Type': matched.contentType || 'application/json; charset=utf-8',
        'X-OneSpec-Replay': 'true',
        'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
        'X-OneSpec-Matched-Pattern': matched.parameterizedPath,
        'X-OneSpec-Concrete-Path': matched.concretePath,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
        'Access-Control-Allow-Headers': '*',
      },
    });
  }

  // Return honest 404 with fixture diagnostics
  return NextResponse.json(
    {
      error: 'Replay fixture not found for this path and method',
      projectSlug,
      requestedMethod: method,
      requestedPath: targetPath,
      availableEndpoints: bundle.entries.map((e) => `${e.method} ${e.parameterizedPath}`),
      provenance: 'RECORDED_REPLAY_FIXTURE',
    },
    {
      status: 404,
      headers: {
        'X-OneSpec-Replay': 'true',
        'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
      },
    }
  );
}

export async function GET(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}

export async function POST(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}

export async function PUT(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}

export async function PATCH(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}

export async function DELETE(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}

export async function OPTIONS(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}

export async function HEAD(req: NextRequest, ctx: any) {
  return handleReplayRequest(req, ctx);
}
