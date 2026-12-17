import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { enterpriseQualityFacade } from '@/services/enterpriseQualityFacade';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

function isPathAllowedForAudit(realTarget: string, scopeOrgId?: string): boolean {
  const workspaceRoot = fs.realpathSync(process.cwd());
  if (realTarget === workspaceRoot || realTarget.startsWith(workspaceRoot + path.sep)) {
    return true;
  }
  const projects = workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined);
  for (const proj of projects) {
    const rec = workspaceVaultService.getProject(proj.projectId, scopeOrgId);
    const candidatePath = (rec?.latestState as { localRepoPath?: string } | undefined)?.localRepoPath;
    if (candidatePath && fs.existsSync(candidatePath)) {
      try {
        const realAllowed = fs.realpathSync(candidatePath);
        if (realTarget === realAllowed || realTarget.startsWith(realAllowed + path.sep)) {
          return true;
        }
      } catch {
        // Ignore invalid vault paths
      }
    }
  }
  return false;
}

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const summary = enterpriseQualityFacade.readLatestBenchmarkReport();
  return NextResponse.json({
    success: true,
    provenance: summary.provenance,
    checkedAt: summary.checkedAt,
    benchmark: summary.benchmark,
    enterprisePillars: summary.benchmark?.enterprisePillars ?? null,
  });
}

export async function POST(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'RUN_TESTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const scopeOrgId = getTenantScopeOrgId(auth);
  let body: {
    repoDir?: string;
    semgrepConfig?: string;
    skipProjectTests?: boolean;
    skipSecurityTools?: boolean;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {};
  }

  const rawDir = typeof body.repoDir === 'string' && body.repoDir.trim() ? body.repoDir.trim() : process.cwd();
  const resolvedTarget = path.resolve(rawDir);
  if (!fs.existsSync(resolvedTarget)) {
    return NextResponse.json(
      { success: false, error: 'Repository directory not found.' },
      { status: 404 }
    );
  }

  const realTarget = fs.realpathSync(resolvedTarget);
  if (!isPathAllowedForAudit(realTarget, scopeOrgId)) {
    return NextResponse.json(
      { success: false, error: 'Repository path outside allowed workspace boundary.' },
      { status: 403 }
    );
  }

  const repoQuality = await enterpriseQualityFacade.runUnifiedRepoQualityAudit(realTarget, {
    semgrepConfig: typeof body.semgrepConfig === 'string' ? body.semgrepConfig : undefined,
    skipProjectTests: Boolean(body.skipProjectTests),
    skipSecurityTools: Boolean(body.skipSecurityTools),
  });
  const summary = enterpriseQualityFacade.readLatestBenchmarkReport();

  return NextResponse.json({
    success: true,
    repoQuality,
    benchmark: summary.benchmark,
    enterprisePillars: summary.benchmark?.enterprisePillars ?? null,
  });
}
