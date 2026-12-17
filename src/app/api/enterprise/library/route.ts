import { NextRequest, NextResponse } from 'next/server';
import { workspaceVaultService, type SavedProjectRecord } from '@/services/workspaceVaultService';
import { enterpriseLibraryPortalService } from '@/services/enterpriseLibraryPortalService';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export async function GET(req: NextRequest) {
  try {
    const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
    if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    const query = req.nextUrl.searchParams.get('q') || '';
    const includeFixtures = req.nextUrl.searchParams.get('includeFixtures') === 'true';
    const indexEntries = workspaceVaultService.listProjects({ includeFixtures, orgId: scopeOrgId });
    const records: SavedProjectRecord[] = indexEntries
      .map((entry) => workspaceVaultService.getProject(entry.projectId, scopeOrgId))
      .filter((r): r is SavedProjectRecord => Boolean(r));

    if (query.trim().length >= 2) {
      const results = enterpriseLibraryPortalService.searchAcrossProjects(records, query, { includeFixtures });
      return NextResponse.json({
        success: true,
        query,
        totalHits: results.length,
        results,
      });
    }

    const portfolio = enterpriseLibraryPortalService.buildEnterprisePortfolioSummary(records, null, { includeFixtures });
    const docControls = Object.fromEntries(
      records.map((rec) => [rec.projectId, enterpriseLibraryPortalService.buildIsoDocumentControlSheet(rec)])
    );

    return NextResponse.json({
      success: true,
      portfolio,
      docControls,
      records,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Enterprise library error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
