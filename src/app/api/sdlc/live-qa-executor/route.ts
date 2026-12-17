import { NextResponse } from 'next/server';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { liveMultiToolExecutorService } from '@/services/liveMultiToolExecutorService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

function resolveActiveState(projectId?: string | null, scopeOrgId?: string): CompiledSdlcState | null {
  let state: CompiledSdlcState | null = null;
  if (projectId) {
    state = (workspaceVaultService.getProject(projectId, scopeOrgId)?.latestState as CompiledSdlcState) || null;
  }
  if (!state) {
    const all = workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined);
    if (all[0]) {
      state = (workspaceVaultService.getProject(all[0].projectId, scopeOrgId)?.latestState as CompiledSdlcState) || null;
    }
  }
  if (!state && !scopeOrgId) {
    const cacheFile = path.resolve(process.cwd(), '.onespec-workspace-cache.json');
    if (fs.existsSync(cacheFile)) {
      try {
        state = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as CompiledSdlcState;
      } catch {}
    }
  }
  return state;
}

export async function POST(request: Request) {
  try {
    const auth = getRequestAuth(request, { requiredPermission: 'RUN_TESTS' });
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    let bodyState: CompiledSdlcState | null = null;
    let projectId: string | null = null;
    let toolId: string | null = null;
    let locale: 'id' | 'en' = 'id';

    try {
      const body = await request.json();
      if (body) {
        if (body.compiledState) bodyState = body.compiledState as CompiledSdlcState;
        if (body.projectId) projectId = body.projectId;
        if (body.toolId) toolId = body.toolId;
        if (body.locale === 'en' || body.locale === 'id') locale = body.locale;
      }
    } catch {}

    const state = bodyState || resolveActiveState(projectId, scopeOrgId);
    if (!state) {
      return NextResponse.json(
        { error: 'No active project state found in Vault or workspace cache.' },
        { status: 404 }
      );
    }

    if (toolId) {
      const toolProbe = liveMultiToolExecutorService.executeToolProbe(toolId, state, locale);
      return NextResponse.json(
        { toolProbe },
        {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        }
      );
    }

    const report = await liveMultiToolExecutorService.executeInAppMultiToolSuite(state, projectId || undefined);

    return NextResponse.json(report, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Live QA Execution failed.' },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const auth = getRequestAuth(request, { requiredPermission: 'READ_ARTIFACTS' });
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    const { searchParams } = new URL(request.url);
    const projectId = searchParams.get('projectId');
    const cachedOnly = searchParams.get('cachedOnly') === 'true';

    const lastReport = liveMultiToolExecutorService.getLastExecutionReport();
    if (lastReport && (!projectId || lastReport.projectId === projectId)) {
      return NextResponse.json(lastReport, { status: 200 });
    }

    if (cachedOnly) {
      return NextResponse.json({ summary: null }, { status: 200 });
    }

    const state = resolveActiveState(projectId, scopeOrgId);
    if (!state) {
      return NextResponse.json(
        { error: 'No active project state available for live evaluation.' },
        { status: 404 }
      );
    }

    const report = await liveMultiToolExecutorService.executeInAppMultiToolSuite(state, projectId || undefined);
    return NextResponse.json(report, { status: 200 });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to retrieve live QA report.' },
      { status: 500 }
    );
  }
}
