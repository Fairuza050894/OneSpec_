import { NextRequest, NextResponse } from 'next/server';
import { getCollaborationService, type DefectSeverity, type DefectStatus, type TranslationLocale, type TranslationStatus } from '@/services/collaboration/collaborationService';
import { getRequestAuth } from '@/lib/requestAuth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getRequestAuth(req, { requiredPermission: 'READ_ARTIFACTS' });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const resource = req.nextUrl.searchParams.get('resource') || 'comments';
  const projectId = req.nextUrl.searchParams.get('projectId') || 'default';
  const service = getCollaborationService();
  if (resource === 'comments') {
    return NextResponse.json({ success: true, comments: service.listComments(auth.context.orgId, projectId, req.nextUrl.searchParams.get('artifactRef') || undefined) });
  }
  if (resource === 'defects') {
    return NextResponse.json({ success: true, defects: service.listDefects(auth.context.orgId, projectId) });
  }
  if (resource === 'translations') {
    return NextResponse.json({ success: true, translations: service.listTranslations(auth.context.orgId, projectId) });
  }
  return NextResponse.json({ success: false, error: `Unknown collaboration resource: ${resource}` }, { status: 400 });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }
  const action = String(body.action || '');
  const permission = action === 'ADD_COMMENT' || action === 'RESOLVE_COMMENT'
    ? 'WRITE_WORKSPACE'
    : action === 'UPSERT_TRANSLATION' || action === 'TRANSITION_TRANSLATION'
    ? 'CURATE_DOCS'
    : 'RUN_TESTS';
  const auth = getRequestAuth(req, { requiredPermission: permission });
  if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  const service = getCollaborationService();
  const orgId = auth.context.orgId;
  try {
    if (action === 'ADD_COMMENT') {
      const comment = service.addComment({
        orgId,
        projectId: String(body.projectId || 'default'),
        artifactRef: String(body.artifactRef || ''),
        locale: (body.locale === 'en' ? 'en' : 'id') as TranslationLocale,
        authorEmail: auth.context.email,
        authorRole: auth.context.role,
        body: String(body.body || ''),
        parentId: typeof body.parentId === 'string' ? body.parentId : null,
      });
      return NextResponse.json({ success: true, comment }, { status: 201 });
    }
    if (action === 'RESOLVE_COMMENT') {
      const comment = service.resolveComment(orgId, String(body.commentId || ''), auth.context.email);
      return comment ? NextResponse.json({ success: true, comment }) : NextResponse.json({ success: false, error: 'Comment not found or already resolved.' }, { status: 404 });
    }
    if (action === 'CREATE_DEFECT') {
      const defect = service.createDefect({
        orgId,
        projectId: String(body.projectId || 'default'),
        title: String(body.title || ''),
        description: String(body.description || ''),
        severity: String(body.severity || 'MAJOR') as DefectSeverity,
        assignee: typeof body.assignee === 'string' ? body.assignee : null,
        externalKey: typeof body.externalKey === 'string' ? body.externalKey : null,
        linkedTestId: typeof body.linkedTestId === 'string' ? body.linkedTestId : null,
        createdBy: auth.context.email,
      });
      return NextResponse.json({ success: true, defect }, { status: 201 });
    }
    if (action === 'UPDATE_DEFECT') {
      const defect = service.updateDefectStatus({
        orgId,
        defectId: String(body.defectId || ''),
        status: String(body.status || '') as DefectStatus,
        assignee: typeof body.assignee === 'string' ? body.assignee : undefined,
        externalKey: typeof body.externalKey === 'string' ? body.externalKey : undefined,
      });
      return defect ? NextResponse.json({ success: true, defect }) : NextResponse.json({ success: false, error: 'Defect not found.' }, { status: 404 });
    }
    if (action === 'UPSERT_TRANSLATION') {
      const translation = service.upsertTranslation({
        orgId,
        projectId: String(body.projectId || 'default'),
        artifactRef: String(body.artifactRef || ''),
        locale: (body.locale === 'en' ? 'en' : 'id') as TranslationLocale,
        content: String(body.content || ''),
        updatedBy: auth.context.email,
      });
      return NextResponse.json({ success: true, translation }, { status: 201 });
    }
    if (action === 'TRANSITION_TRANSLATION') {
      const translation = service.transitionTranslation({
        orgId,
        translationId: String(body.translationId || ''),
        status: String(body.status || '') as TranslationStatus,
        actor: auth.context.email,
      });
      return NextResponse.json({ success: true, translation });
    }
    return NextResponse.json({ success: false, error: `Unknown collaboration action: ${action}` }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
