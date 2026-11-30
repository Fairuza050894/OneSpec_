import { NextRequest, NextResponse } from 'next/server';
import { sandboxMirrorManager } from '@/services/sandbox/sandboxMirrorServer';
import { verifyInternalOriginOrToken } from '@/lib/serverSecurity';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const sandboxes = sandboxMirrorManager.listSandboxes();
    const activeServers = sandboxMirrorManager.getActiveServers();

    return NextResponse.json(
      {
        success: true,
        count: sandboxes.length,
        sandboxes,
        activeServers,
      },
      {
        headers: {
          'Cache-Control': 'no-store, must-revalidate',
        },
      }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    // 1. Verify internal origin or session token
    const authCheck = verifyInternalOriginOrToken(req);
    if (!authCheck.authorized) {
      return NextResponse.json(
        { success: false, error: authCheck.reason || 'Unauthorized' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { action, projectSlug, port } = body;

    if (!action || typeof action !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Parameter "action" is required' },
        { status: 400 }
      );
    }

    // 2. Anti-path traversal guard on projectSlug (raw & encoded tokens)
    if (projectSlug) {
      if (
        typeof projectSlug !== 'string' ||
        /\.\.|%2e|%2f|%5c|[\\/\0]/i.test(projectSlug)
      ) {
        return NextResponse.json(
          { success: false, error: 'Invalid project slug / Path traversal attempt rejected' },
          { status: 400 }
        );
      }
      try {
        const decodedSlug = decodeURIComponent(projectSlug);
        if (/\.\.|[\\/\0]/.test(decodedSlug)) {
          return NextResponse.json(
            { success: false, error: 'Invalid encoded project slug rejected' },
            { status: 400 }
          );
        }
      } catch {
        return NextResponse.json(
          { success: false, error: 'Malformed encoding in project slug' },
          { status: 400 }
        );
      }
    }

    if (action === 'start') {
      if (!projectSlug) {
        return NextResponse.json(
          { success: false, error: 'Project slug is required for action "start"' },
          { status: 400 }
        );
      }

      const serverInfo = await sandboxMirrorManager.startMirror(projectSlug, port);
      return NextResponse.json({
        success: true,
        action: 'start',
        server: serverInfo,
      });
    }

    if (action === 'stop') {
      if (!projectSlug) {
        return NextResponse.json(
          { success: false, error: 'Project slug is required for action "stop"' },
          { status: 400 }
        );
      }

      const stopped = await sandboxMirrorManager.stopMirror(projectSlug);
      return NextResponse.json({
        success: true,
        action: 'stop',
        projectSlug,
        stopped,
      });
    }

    if (action === 'stop-all') {
      await sandboxMirrorManager.stopAll();
      return NextResponse.json({
        success: true,
        action: 'stop-all',
      });
    }

    return NextResponse.json(
      { success: false, error: `Unsupported action: "${action}"` },
      { status: 400 }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
