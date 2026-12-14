import { NextRequest, NextResponse } from 'next/server';
import {
  buildIssueTrackerPayloads,
  buildPullRequestQualityComment,
  dispatchPullRequestComment,
  ingestInboundRequirementTicket,
  verifyGitHubWebhookSignature,
  type InboundRequirementTicket,
  type IssueTrackerProvider,
} from '@/services/integrations/sdlcEcosystemSyncService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(rawBody || '{}') as Record<string, unknown>;
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const action = String(body.action || '');

  if (action === 'VERIFY_GITHUB_WEBHOOK') {
    const sig = req.headers.get('x-hub-signature-256') || String(body.signature || '');
    const secret = process.env.ONESPEC_GITHUB_WEBHOOK_SECRET || String(body.secret || '');
    const payloadRaw = typeof body.rawPayload === 'string' ? body.rawPayload : rawBody;
    const verified = verifyGitHubWebhookSignature(payloadRaw, sig, secret);
    return NextResponse.json(
      { success: verified, verified },
      { status: verified ? 200 : 401 }
    );
  }

  if (action === 'FORMAT_PR_COMMENT') {
    const markdown = buildPullRequestQualityComment({
      projectName: String(body.projectName || 'OneSpec Project'),
      commitSha: typeof body.commitSha === 'string' ? body.commitSha : undefined,
      releaseDecision: (body.releaseDecision as 'APPROVED_FOR_PRODUCTION' | 'BLOCKED_BY_QUALITY_GATE' | 'CONDITIONAL_GO') || 'BLOCKED_BY_QUALITY_GATE',
      passRatePercent: Number(body.passRatePercent || 0),
      executedCount: Number(body.executedCount || 0),
      totalCases: Number(body.totalCases || 0),
      criticalFindings: Number(body.criticalFindings || 0),
      auditSealHash: String(body.auditSealHash || 'unsealed'),
    });
    const dispatch = await dispatchPullRequestComment({
      provider: body.provider === 'GITLAB' ? 'GITLAB' : 'GITHUB',
      apiUrl: typeof body.apiUrl === 'string' ? body.apiUrl : '',
      token: typeof body.token === 'string' ? body.token : undefined,
      markdownBody: markdown,
    });
    return NextResponse.json({ success: true, markdown, dispatch });
  }

  if (action === 'SYNC_TRACKER') {
    const provider = String(body.provider || 'JIRA').toUpperCase() as IssueTrackerProvider;
    const state = (body.compiledState || { appName: 'OneSpec Target', rtmRows: [] }) as CompiledSdlcState;
    const sync = buildIssueTrackerPayloads(state, provider, {
      projectKey: typeof body.projectKey === 'string' ? body.projectKey : undefined,
      teamId: typeof body.teamId === 'string' ? body.teamId : undefined,
    });
    return NextResponse.json({ success: true, sync });
  }

  if (action === 'INGEST_REQUIREMENT') {
    const ticket = body.ticket as InboundRequirementTicket | undefined;
    if (!ticket?.ticketKey || !ticket?.summary) {
      return NextResponse.json({ success: false, error: 'ticket.ticketKey and ticket.summary are required.' }, { status: 400 });
    }
    const ingested = ingestInboundRequirementTicket(ticket);
    return NextResponse.json({ success: true, ...ingested });
  }

  return NextResponse.json({ success: false, error: `Unsupported integration sync action: ${action}` }, { status: 400 });
}
