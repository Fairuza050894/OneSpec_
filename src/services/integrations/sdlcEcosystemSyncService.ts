import crypto from 'node:crypto';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { BrdMatrixRow } from '@/types/sdlc';
import type { IacTopologyReport } from '@/services/ast/iacArchitectureAnalyzer';
import { guardedFetch } from '@/lib/guardedFetch';

export type IssueTrackerProvider = 'JIRA' | 'LINEAR' | 'TESTRAIL';

export interface PrQualityCommentInput {
  projectName: string;
  commitSha?: string;
  releaseDecision: 'APPROVED_FOR_PRODUCTION' | 'BLOCKED_BY_QUALITY_GATE' | 'CONDITIONAL_GO';
  passRatePercent: number;
  executedCount: number;
  totalCases: number;
  criticalFindings: number;
  iacTopology?: IacTopologyReport | null;
  auditSealHash: string;
}

export interface TrackerSyncResult {
  provider: IssueTrackerProvider;
  status: 'DRY_RUN_PAYLOAD_READY' | 'SYNCED_REMOTE' | 'ERROR';
  itemCount: number;
  payloads: Array<Record<string, unknown>>;
  remoteResponseStatus?: number;
  errorMessage?: string;
}

export interface InboundRequirementTicket {
  sourceSystem: 'JIRA' | 'LINEAR';
  ticketKey: string;
  summary: string;
  description?: string;
  acceptanceCriteria?: string[];
  priority?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  moduleName?: string;
}

export interface IngestedRequirementArtifacts {
  brdRow: Omit<BrdMatrixRow, 'provenance'> & { provenance: 'SOURCE_DOCUMENT' };
  gherkinFeature: string;
}

export function buildPullRequestQualityComment(input: PrQualityCommentInput): string {
  const icon =
    input.releaseDecision === 'APPROVED_FOR_PRODUCTION'
      ? 'PASS'
      : input.releaseDecision === 'CONDITIONAL_GO'
      ? 'CONDITIONAL'
      : 'BLOCKED';
  const iacLines = input.iacTopology
    ? [
        `- **Cloud IaC Topology (STATIC_ANALYSIS)**: ${input.iacTopology.resources.length} resource(s), ${input.iacTopology.exposedPorts.length} port(s), **${input.iacTopology.misconfigurations.length}** misconfiguration(s)`,
      ]
    : [];

  return [
    `## OneSpec SDLC Quality Gate — ${icon} (${input.releaseDecision})`,
    '',
    `- **Project**: ${input.projectName}${input.commitSha ? ` (\`${input.commitSha.slice(0, 8)}\`)` : ''}`,
    `- **Empirical QA Execution**: ${input.executedCount}/${input.totalCases} executed · **${input.passRatePercent}% pass rate**`,
    `- **Critical Security / Defect Findings**: ${input.criticalFindings}`,
    ...iacLines,
    `- **Audit Seal (SHA-256)**: \`${input.auditSealHash}\``,
    '',
    '> Provenance: Metrics above reflect empirically executed tests and static analysis only (`NOT_RUN` items never count as `PASSED`).',
  ].join('\n');
}

export function verifyGitHubWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;
  const normalized = signatureHeader.trim();
  if (!normalized.startsWith('sha256=')) return false;
  const providedHex = normalized.slice(7);
  const expectedHex = crypto.createHmac('sha256', webhookSecret).update(rawBody, 'utf8').digest('hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function buildIssueTrackerPayloads(
  state: Pick<CompiledSdlcState, 'appName' | 'rtmRows' | 'owaspDastSummary'>,
  provider: IssueTrackerProvider,
  options: { projectKey?: string; teamId?: string; runId?: number } = {}
): TrackerSyncResult {
  const failedRtm = (state.rtmRows || []).filter((r) => r.executionVerdict === 'FAILED');
  const highDast = (state.owaspDastSummary?.findings || []).filter(
    (f) => f.status === 'VULNERABLE' && (f.severity === 'CRITICAL' || f.severity === 'HIGH')
  );

  const payloads: Array<Record<string, unknown>> = [];

  if (provider === 'JIRA') {
    const projectKey = options.projectKey || 'ONESPEC';
    for (const row of failedRtm) {
      const r = row as unknown as {
        testId: string;
        title?: string;
        scenarioTitle?: string;
        moduleName?: string;
        expectedResult?: string;
        expectedOutcome?: string;
        actualObservedResult?: string;
      };
      const rowTitle = r.title || r.scenarioTitle || r.moduleName || 'Failed Test Case';
      const rowExpected = r.expectedResult || r.expectedOutcome || '-';
      payloads.push({
        fields: {
          project: { key: projectKey },
          issuetype: { name: 'Bug' },
          summary: `[OneSpec QA] ${r.testId}: ${rowTitle}`,
          description: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: `App: ${state.appName} | Test ID: ${r.testId} | Expected: ${rowExpected} | Actual: ${r.actualObservedResult || 'FAILED'}`,
                  },
                ],
              },
            ],
          },
          labels: ['onespec-qa', 'automated-regression'],
        },
      });
    }
    for (const finding of highDast) {
      payloads.push({
        fields: {
          project: { key: projectKey },
          issuetype: { name: 'Bug' },
          summary: `[OneSpec DAST ${finding.severity}] ${finding.owaspCategory} on ${finding.endpoint}`,
          description: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: `${finding.categoryName}: ${finding.observedResponse}` }],
              },
            ],
          },
          labels: ['onespec-security', 'owasp-dast'],
        },
      });
    }
  } else if (provider === 'LINEAR') {
    const teamId = options.teamId || 'TEAM-ONESPEC';
    for (const row of failedRtm) {
      const r = row as unknown as {
        testId: string;
        title?: string;
        scenarioTitle?: string;
        moduleName?: string;
        expectedResult?: string;
        expectedOutcome?: string;
        actualObservedResult?: string;
      };
      payloads.push({
        query:
          'mutation CreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier } } }',
        variables: {
          input: {
            teamId,
            title: `[OneSpec QA] ${r.testId}: ${r.title || r.scenarioTitle || 'Failed Test Case'}`,
            description: `Module: ${r.moduleName || '-'}\nExpected: ${r.expectedResult || r.expectedOutcome || '-'}\nActual: ${r.actualObservedResult || 'FAILED'}`,
            priority: 2,
          },
        },
      });
    }
  } else if (provider === 'TESTRAIL') {
    const results = (state.rtmRows || [])
      .filter((r) => r.executionVerdict === 'PASSED' || r.executionVerdict === 'FAILED')
      .map((row, idx) => ({
        case_id: idx + 1,
        status_id: row.executionVerdict === 'PASSED' ? 1 : 5,
        comment: `[OneSpec] ${row.testId}: ${row.actualObservedResult || row.executionVerdict}`,
      }));
    if (results.length > 0) {
      payloads.push({
        run_id: options.runId || 1,
        results,
      });
    }
  }

  return {
    provider,
    status: 'DRY_RUN_PAYLOAD_READY',
    itemCount: payloads.length,
    payloads,
  };
}

export async function dispatchPullRequestComment(params: {
  provider: 'GITHUB' | 'GITLAB';
  apiUrl: string;
  token?: string;
  markdownBody: string;
}): Promise<{ status: 'DRY_RUN_PAYLOAD_READY' | 'SYNCED_REMOTE' | 'ERROR'; httpStatus?: number; error?: string }> {
  if (!params.token || !params.apiUrl) {
    return { status: 'DRY_RUN_PAYLOAD_READY' };
  }
  try {
    const headers: Record<string, string> =
      params.provider === 'GITHUB'
        ? {
            Authorization: `Bearer ${params.token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          }
        : {
            'PRIVATE-TOKEN': params.token,
            'Content-Type': 'application/json',
          };
    const res = await guardedFetch(params.apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ body: params.markdownBody }),
      signal: AbortSignal.timeout(10_000),
    });
    return {
      status: res.ok ? 'SYNCED_REMOTE' : 'ERROR',
      httpStatus: res.status,
      ...(res.ok ? {} : { error: `Remote ${params.provider} API returned HTTP ${res.status}.` }),
    };
  } catch (err) {
    return {
      status: 'ERROR',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function ingestInboundRequirementTicket(ticket: InboundRequirementTicket): IngestedRequirementArtifacts {
  const cleanKey = ticket.ticketKey.trim().toUpperCase();
  const criteria = (ticket.acceptanceCriteria || []).filter((c) => c.trim().length > 0);
  const moduleName = ticket.moduleName || 'Imported Requirement';

  const brdRow: Omit<BrdMatrixRow, 'provenance'> & { provenance: 'SOURCE_DOCUMENT' } = {
    ruleId: `BR-${cleanKey}`,
    category: 'BUSINESS_LOGIC',
    statement: `${ticket.summary.trim()}${ticket.description ? ` — ${ticket.description.trim()}` : ''}`,
    targetKpi: '—',
    sourceMoMLine: `${ticket.sourceSystem} ${cleanKey}`,
    priority: ticket.priority === 'CRITICAL' ? 'HIGH' : (ticket.priority || 'HIGH'),
    moduleName,
    origin: 'STAKEHOLDER_SOURCE',
    provenance: 'SOURCE_DOCUMENT',
  };

  const gherkinSteps =
    criteria.length > 0
      ? criteria.map((line, i) => (i === 0 ? `    Given ${line}` : `    Then ${line}`))
      : [`    Given user accesses ${moduleName}`, `    Then ${ticket.summary.trim()} is satisfied`];

  const gherkinFeature = [
    `@${ticket.sourceSystem.toLowerCase()} @${cleanKey}`,
    `Feature: ${ticket.summary.trim()}`,
    `  Scenario: ${cleanKey} Acceptance Verification`,
    ...gherkinSteps,
    '',
  ].join('\n');

  return { brdRow, gherkinFeature };
}
