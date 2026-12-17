import { NextRequest, NextResponse } from 'next/server';
import { workspaceVaultService, type VaultProjectType } from '@/services/workspaceVaultService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { ReleaseAuditSignatureRecord } from '@/types/sdlc';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export async function GET(req: NextRequest) {
  try {
    const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
    if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    const action = req.nextUrl.searchParams.get('action');
    const projectId = req.nextUrl.searchParams.get('projectId');

    if (action === 'execution-runs' && projectId) {
      if (scopeOrgId && !workspaceVaultService.getProject(projectId, scopeOrgId)) {
        return NextResponse.json({ success: false, error: 'Project not found in tenant scope' }, { status: 404 });
      }
      const runs = workspaceVaultService.listExecutionRuns(projectId);
      const baseline = workspaceVaultService.getActiveBaselineRun(projectId);
      return NextResponse.json({
        success: true,
        projectId,
        activeBaselineRunId: baseline?.runId ?? null,
        baselineRun: baseline,
        runs,
      });
    }

    if (projectId) {
      const record = workspaceVaultService.getProject(projectId, scopeOrgId);
      if (!record) {
        return NextResponse.json(
          { success: false, error: `Project "${projectId}" not found in vault` },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, data: record });
    }

    const projects = workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined);
    return NextResponse.json({ success: true, total: projects.length, data: projects });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to read workspace vault';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = getRequestAuth(req, { requiredPermission: 'WRITE_WORKSPACE' });
    if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    const body = (await req.json()) as {
      action?:
        | 'SAVE_PROJECT'
        | 'CREATE_SNAPSHOT'
        | 'APPEND_AUDIT_SIGNATURE'
        | 'approve-visual-baseline'
        | 'APPROVE_VISUAL_BASELINE'
        | 'set-regression-baseline';
      projectId?: string;
      projectName?: string;
      targetUrl?: string;
      projectType?: VaultProjectType;
      compiledState?: CompiledSdlcState;
      createSnapshot?: boolean;
      versionLabel?: string;
      signature?: ReleaseAuditSignatureRecord;
      prerequisites?: import('@/services/workspaceVaultService').ReleaseSignOffPrerequisites;
      routePath?: string;
      screenshotDataUrl?: string;
      approvedBy?: string;
      role?: string;
      runId?: string;
      executionRun?: import('@/types/sdlc').ExecutionRunRecord;
    };

    const requiresExistingProject =
      body.action === 'set-regression-baseline' ||
      body.action === 'approve-visual-baseline' ||
      body.action === 'APPROVE_VISUAL_BASELINE' ||
      body.action === 'APPEND_AUDIT_SIGNATURE';
    if (scopeOrgId && requiresExistingProject && body.projectId) {
      if (!workspaceVaultService.getProject(body.projectId, scopeOrgId)) {
        return NextResponse.json({ success: false, error: 'Project not found in tenant scope' }, { status: 404 });
      }
    }

    if (body.action === 'set-regression-baseline') {
      if (!body.projectId || (!body.runId && !body.executionRun)) {
        return NextResponse.json(
          {
            success: false,
            error: 'projectId and either runId or executionRun are required for set-regression-baseline',
          },
          { status: 400 }
        );
      }

      let baselineRun: import('@/types/sdlc').ExecutionRunRecord | null = null;
      if (body.executionRun) {
        baselineRun = workspaceVaultService.saveExecutionRun(
          body.projectId,
          { ...body.executionRun, projectId: body.projectId, isBaseline: true },
          { setAsBaseline: true }
        );
      } else if (body.runId) {
        baselineRun = workspaceVaultService.setActiveBaselineRun(body.projectId, body.runId);
      }

      if (!baselineRun) {
        return NextResponse.json(
          { success: false, error: `Execution run "${body.runId}" not found for project "${body.projectId}"` },
          { status: 404 }
        );
      }

      const runs = workspaceVaultService.listExecutionRuns(body.projectId);
      return NextResponse.json({
        success: true,
        projectId: body.projectId,
        activeBaselineRunId: baselineRun.runId,
        baselineRun,
        runs,
      });
    }

    if (
      body.action === 'approve-visual-baseline' ||
      body.action === 'APPROVE_VISUAL_BASELINE'
    ) {
      if (!body.projectId || !body.routePath || !body.screenshotDataUrl) {
        return NextResponse.json(
          {
            success: false,
            error:
              'projectId, routePath, and screenshotDataUrl are required for approve-visual-baseline',
          },
          { status: 400 }
        );
      }

      const approvalResult = workspaceVaultService.approveVisualBaseline({
        projectId: body.projectId,
        routePath: body.routePath,
        screenshotDataUrl: body.screenshotDataUrl,
        approvedBy: body.approvedBy,
        role: body.role,
      });

      if (!approvalResult) {
        return NextResponse.json(
          { success: false, error: `Project "${body.projectId}" not found in vault` },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        project: approvalResult.record,
        approval: approvalResult.approval,
      });
    }

    if (body.action === 'APPEND_AUDIT_SIGNATURE') {
      if (!body.projectId || !body.signature) {
        return NextResponse.json(
          { success: false, error: 'projectId and signature are required for APPEND_AUDIT_SIGNATURE' },
          { status: 400 }
        );
      }

      if (body.prerequisites) {
        const signOffRes = workspaceVaultService.recordReleaseSignOff(
          body.projectId,
          body.signature,
          body.prerequisites
        );
        if (!signOffRes.success) {
          return NextResponse.json(
            { success: false, error: signOffRes.error },
            { status: 400 }
          );
        }
        return NextResponse.json({
          success: true,
          data: signOffRes.record,
          certificate: signOffRes.certificate,
          projects: workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined),
        });
      }

      const saved = workspaceVaultService.appendAuditSignature(body.projectId, body.signature);
      if (!saved) {
        return NextResponse.json(
          { success: false, error: `Project "${body.projectId}" not found in vault` },
          { status: 404 }
        );
      }
      return NextResponse.json({
        success: true,
        data: saved,
        projects: workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined),
      });
    }

    if (!body?.compiledState) {
      return NextResponse.json(
        { success: false, error: 'compiledState payload is required' },
        { status: 400 }
      );
    }

    const saved = workspaceVaultService.saveProjectState({
      projectId: body.projectId,
      orgId: scopeOrgId,
      projectName: body.projectName,
      targetUrl: body.targetUrl,
      projectType: body.projectType,
      compiledState: body.compiledState,
      createSnapshot: body.action === 'CREATE_SNAPSHOT' ? true : body.createSnapshot ?? true,
      versionLabel: body.versionLabel,
    });

    return NextResponse.json({
      success: true,
      data: saved,
      projects: workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save workspace vault';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = getRequestAuth(req, { requiredPermission: 'WRITE_WORKSPACE' });
    if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    let projectId = req.nextUrl.searchParams.get('projectId') || '';
    if (!projectId) {
      try {
        const body = (await req.json()) as { projectId?: string };
        projectId = body?.projectId || '';
      } catch {}
    }

    if (!projectId) {
      return NextResponse.json({ success: false, error: 'projectId is required' }, { status: 400 });
    }

    const deleted = workspaceVaultService.deleteProject(projectId, scopeOrgId);
    return NextResponse.json({
      success: deleted,
      projects: workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete project from vault';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
