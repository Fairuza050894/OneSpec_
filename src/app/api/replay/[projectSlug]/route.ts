import { NextRequest, NextResponse } from 'next/server';
import {
  assertSafeReplayRequest,
  loadReplayBundle,
  matchReplayEntry,
} from '@/services/crawler/replayRecorder';

export const dynamic = 'force-dynamic';

async function handleRootReplay(
  req: NextRequest,
  context: { params: Promise<{ projectSlug: string }> }
) {
  const { projectSlug } = await context.params;
  const safety = assertSafeReplayRequest(projectSlug, [], req.url);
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
  const bundle = loadReplayBundle(safety.cleanSlug);
  const method = req.method.toUpperCase();

  if (!bundle) {
    return NextResponse.json(
      {
        error: `Replay bundle not found for project "${projectSlug}"`,
        projectSlug,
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

  // If inspection query ?meta=true or client asking for bundle overview
  const url = new URL(req.url);
  if (url.searchParams.get('meta') === 'true' || url.searchParams.get('inspect') === 'true') {
    return NextResponse.json({
      success: true,
      projectSlug: bundle.projectSlug,
      recordedOrigin: bundle.recordedOrigin,
      recordedAt: bundle.recordedAt,
      endpointCount: bundle.endpointCount,
      provenance: bundle.provenance,
      endpoints: bundle.entries.map((e) => ({
        method: e.method,
        parameterizedPath: e.parameterizedPath,
        status: e.status,
      })),
    }, {
      headers: {
        'X-OneSpec-Replay': 'true',
        'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
      },
    });
  }

  // Check if root '/' was recorded
  const matched = matchReplayEntry(bundle, method, '/');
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
      },
    });
  }

  // Default root response when root '/' wasn't specifically recorded
  return NextResponse.json(
    {
      status: 'ONLINE_OFFLINE_REPLAY',
      projectSlug: bundle.projectSlug,
      recordedOrigin: bundle.recordedOrigin,
      recordedAt: bundle.recordedAt,
      endpointCount: bundle.endpointCount,
      provenance: bundle.provenance,
      message: 'Local Offline Replay server active and ready for remote testing',
    },
    {
      status: 200,
      headers: {
        'X-OneSpec-Replay': 'true',
        'X-OneSpec-Provenance': 'RECORDED_REPLAY_FIXTURE',
      },
    }
  );
}

export async function GET(req: NextRequest, ctx: any) {
  return handleRootReplay(req, ctx);
}

export async function POST(req: NextRequest, ctx: any) {
  return handleRootReplay(req, ctx);
}

export async function OPTIONS() {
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
