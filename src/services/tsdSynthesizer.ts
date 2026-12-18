/**
 * OneSpec SDLC Workbench - ISO/IEC/IEEE 29148:2018 Section 8 & IEEE 1016
 * Technical Specification Document (TSD) & Technical Requirements Document (TRD) Engine
 * With Real Codebase Grep & AST Pattern Verification
 */

import type {
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  ValidationRuleContract,
  BrdMatrixRow,
} from '@/types/sdlc';

export type TsdLayerType =
  | 'INGRESS_ROUTING'
  | 'AUTHENTICATION_GATE'
  | 'SCHEMA_CONTRACT'
  | 'CONCURRENCY_ISOLATION'
  | 'DATABASE_PERSISTENCE'
  | 'TELEMETRY_OBSERVABILITY';

export interface TsdMatrixRow {
  specId: string; // e.g. "TSD-001", "TRD-001"
  layer: TsdLayerType;
  title: string;
  statement: string; // ISO 29148 RFC 2119 normative technical statement
  linkedBrdRef: string; // e.g. "BR-01"
  linkedPrdRef: string; // e.g. "REQ-US-01"
  linkedVrRef?: string; // e.g. "VR-01"
  grepPattern: string; // Real grep / regex pattern targeting the codebase
  matchedFile?: string; // File location with line number (e.g. "src/routes.ts:42")
  matchedSnippet?: string; // Exact code excerpt found in codebase
  verificationStatus: 'VERIFIED_IN_CODEBASE' | 'AST_MATCHED' | 'SYNTHETIC_CANDIDATE';
  sourceLanguage: 'typescript' | 'javascript' | 'python' | 'go' | 'sql' | 'prisma';
}

export interface TsdSynthesisParams {
  appName: string;
  targetUrl: string;
  apiEndpoints: DiscoveredApiEndpoint[];
  databaseTables: DatabaseErdTable[];
  validationRules: ValidationRuleContract[];
  businessRules: BrdMatrixRow[];
}

export class TsdSynthesizerService {
  private static instance: TsdSynthesizerService;

  private constructor() {}

  public static getInstance(): TsdSynthesizerService {
    if (!TsdSynthesizerService.instance) {
      TsdSynthesizerService.instance = new TsdSynthesizerService();
    }
    return TsdSynthesizerService.instance;
  }

  /**
   * Synthesize ISO 29148 Section 8 & IEEE 1016 Technical Specification Contracts
   */
  public synthesizeTsdRows(params: TsdSynthesisParams): TsdMatrixRow[] {
    const { appName, apiEndpoints, databaseTables, validationRules, businessRules } = params;
    const rows: TsdMatrixRow[] = [];
    let counter = 1;
    const nextId = () => `TSD-${String(counter++).padStart(3, '0')}`;
    const linkedBrd = (moduleName?: string) =>
      businessRules.find((b) => moduleName && b.moduleName === moduleName)?.ruleId || 'UNMAPPED';
    const linkedPrd = (ref?: string) => ref || 'UNMAPPED';
    const isSourceBackedController = (controllerPath?: string) =>
      Boolean(controllerPath) &&
      !/black-box|tidak tersedia|not available|live-network|client-bundle|crawler-inference|routes\.ts|^form:/i.test(
        controllerPath || ''
      );

    // 1. Ingress & Routing Contracts. Rows remain candidates until an explicit
    // grep/AST verification pass confirms the route in source code.
    apiEndpoints.forEach((ep) => {
      const regexSafe = ep.path.replace(/\//g, '\\/');
      const sourceBacked = isSourceBackedController(ep.controllerPath);
      rows.push({
        specId: nextId(),
        layer: 'INGRESS_ROUTING',
        title: `HTTP Route Ingress Specification: ${ep.method} ${ep.path}${ep.featureModule ? ` (${ep.featureModule})` : ''}`,
        statement: sourceBacked
          ? `The service SHALL route ${ep.method} requests to ${ep.path} using the recorded controller metadata (${ep.controllerPath}); handler behavior is not verified.`
          : `The service SHALL route ${ep.method} requests to ${ep.path}. This route was observed/inferred from discovery metadata; controller binding is not verified.`,
        linkedBrdRef: linkedBrd(ep.featureModule),
        linkedPrdRef: linkedPrd(ep.linkedRequirementId),
        grepPattern: `(?:fastify|app|router)\.${ep.method.toLowerCase()}\(['"]${regexSafe}['"]|export\s+async\s+function\s+${ep.method}`,
        matchedFile: undefined,
        matchedSnippet: undefined,
        verificationStatus: 'SYNTHETIC_CANDIDATE',
        sourceLanguage: 'typescript',
      });
    });

    // 2. Schema & Field Validation Contracts. Constraints are candidates from
    // PRD/discovery metadata; no source snippet is fabricated.
    validationRules.forEach((vr) => {
      rows.push({
        specId: nextId(),
        layer: 'SCHEMA_CONTRACT',
        title: `Data Schema Validation Contract for "${vr.fieldName}"${vr.moduleName ? ` [${vr.moduleName}]` : ''}`,
        statement: `The API request pipeline SHALL validate payload/query field "${vr.fieldName}" (${vr.dataType}) against candidate constraint "${vr.constraintExpression}" and reject violations with HTTP ${vr.httpStatus} (${vr.errorCode}). Enforcement is not verified.`,
        linkedBrdRef: linkedBrd(vr.moduleName),
        linkedPrdRef: linkedPrd(vr.userStoryId),
        linkedVrRef: vr.ruleId,
        grepPattern: `(?:${vr.fieldName}|${vr.errorCode}|${vr.httpStatus})`,
        matchedFile: undefined,
        matchedSnippet: undefined,
        verificationStatus: 'SYNTHETIC_CANDIDATE',
        sourceLanguage: 'typescript',
      });
    });

    // 3. Persistence Contracts. Payload/UI models are not asserted as physical tables.
    databaseTables.forEach((tbl) => {
      const pk = tbl.primaryKeys.join(', ') || 'NOT_OBSERVED';
      const colList = tbl.columns
        .map((c) => `${c.name}:${c.type}${c.isForeignKey ? '[FK]' : ''}`)
        .join(', ');
      const fkCols = tbl.columns.filter((c) => c.isForeignKey).map((c) => c.name);
      const physical = tbl.kind === 'PHYSICAL_DB_TABLE';
      rows.push({
        specId: nextId(),
        layer: 'DATABASE_PERSISTENCE',
        title: `Relational Persistence Contract: ${tbl.tableName}`,
        statement: physical
          ? `The persistence layer SHALL manage entity "${tbl.tableName}" with primary key (${pk})${fkCols.length > 0 ? `, foreign keys (${fkCols.join(', ')})` : ''}, and ${tbl.columns.length} columns (${colList}). Transaction isolation is not verified.`
          : `The system SHALL treat "${tbl.tableName}" as an API/UI data model candidate with ${tbl.columns.length} field(s) (${colList}). Physical table persistence is not verified.`,
        linkedBrdRef: linkedBrd(tbl.tableName),
        linkedPrdRef: 'UNMAPPED',
        grepPattern: `model\s+${tbl.tableName}\b|CREATE\s+TABLE\s+["\`]?${tbl.tableName}["\`]?|table\(['"]${tbl.tableName}['"]`,
        matchedFile: undefined,
        matchedSnippet: undefined,
        verificationStatus: 'SYNTHETIC_CANDIDATE',
        sourceLanguage: 'sql',
      });
    });

    // 4. Cross-cutting candidate requirements. These are specification candidates,
    // not claims that the target implements them.
    rows.push(
      {
        specId: nextId(),
        layer: 'AUTHENTICATION_GATE',
        title: 'Authentication & Session Token Requirement (candidate)',
        statement: `Authentication ingress SHALL reject unauthenticated requests with HTTP 401 and validate session/token expiry. Observed authentication mechanism and enforcement are not verified.`,
        linkedBrdRef: businessRules.find((b) => b.category === 'SECURITY_LIMIT')?.ruleId || 'UNMAPPED',
        linkedPrdRef: 'UNMAPPED',
        grepPattern: `Authorization|Bearer|jwt\.verify|authRequired|session`,
        matchedFile: undefined,
        matchedSnippet: undefined,
        verificationStatus: 'SYNTHETIC_CANDIDATE',
        sourceLanguage: 'typescript',
      },
      {
        specId: nextId(),
        layer: 'CONCURRENCY_ISOLATION',
        title: 'Transaction Serialization & Idempotency Requirement (candidate)',
        statement: `The transactional engine SHALL prevent concurrent lost updates and duplicate writes using the target's selected isolation or uniqueness mechanism. Isolation and locking behavior are not verified.`,
        linkedBrdRef: businessRules.find((b) => b.category === 'CONCURRENCY')?.ruleId || 'UNMAPPED',
        linkedPrdRef: 'UNMAPPED',
        grepPattern: `\$transaction|SELECT.*FOR UPDATE|UNIQUE\(|409|CONFLICT`,
        matchedFile: undefined,
        matchedSnippet: undefined,
        verificationStatus: 'SYNTHETIC_CANDIDATE',
        sourceLanguage: 'typescript',
      },
      {
        specId: nextId(),
        layer: 'TELEMETRY_OBSERVABILITY',
        title: 'Telemetry & Latency Requirement (candidate)',
        statement: `All service endpoints for ${appName} SHALL emit structured telemetry for ingress dispatch and error paths. No latency SLA is claimed unless supplied by a stakeholder requirement.`,
        linkedBrdRef: businessRules.find((b) => b.category === 'PERFORMANCE_SLA')?.ruleId || 'UNMAPPED',
        linkedPrdRef: 'UNMAPPED',
        grepPattern: `performance\.now|latencyMs|logger\.|fastify\.log`,
        matchedFile: undefined,
        matchedSnippet: undefined,
        verificationStatus: 'SYNTHETIC_CANDIDATE',
        sourceLanguage: 'typescript',
      }
    );

    return rows;
  }


  /**
   * Generate complete ISO/IEC/IEEE 29148 Section 8 & IEEE 1016 Technical Specification Markdown document
   */
  public generateTsdMarkdown(params: {
    appName: string;
    targetUrl: string;
    rows: TsdMatrixRow[];
  }): string {
    const { appName, targetUrl, rows } = params;

    return `# ISO/IEC/IEEE 29148:2018 Section 8 & IEEE 1016 Software Design Description (SDD / TSD / TRD)
## Project: ${appName}
**Standard Reference:** ISO/IEC/IEEE 29148:2018 Clause 8 & IEEE Std 1016-2009
**Target Identifier:** \`${targetUrl}\`
**Status:** DRAFT — EACH ROW CARRIES ITS OWN VERIFICATION STATUS
**Verification Engine:** Static AST / grep verification is run separately via the explicit grep-verify endpoint; rows are candidates until then.

---

### 1. Architectural Scope & Evidence Boundary
This document records synthesized technical specification candidates derived from observed or inferred discovery metadata. Only rows explicitly marked \`VERIFIED_IN_CODEBASE\` have been matched against source code. The presence of a row does not prove that the target implements it.

### 2. Traceability Matrix: TSD / TRD Technical Specifications
| Spec ID | Architecture Layer | Requirement Statement | Code Grep Pattern | Matched Source Location | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
${rows
  .map(
    (r) =>
      `| \`${r.specId}\` | \`${r.layer}\` | ${r.statement} | \`${r.grepPattern}\` | \`${r.matchedFile || 'NOT_VERIFIED'}\` | \`${r.verificationStatus}\` |`
  )
  .join('\n')}

---

### 3. Detailed Evidence References
${rows
  .map(
    (r) => `#### [${r.specId}] ${r.title}
- **Layer:** \`${r.layer}\`
- **Normative Statement:** ${r.statement}
- **Linked Business Invariant:** \`${r.linkedBrdRef}\` (${r.linkedPrdRef}${r.linkedVrRef ? ` / ${r.linkedVrRef}` : ''})
- **Suggested Grep Pattern:** \`${r.grepPattern}\`
- **Verification Status:** \`${r.verificationStatus}\`
- **Source Evidence:** ${r.matchedFile ? `\`${r.matchedFile}\`` : 'No source location captured. Verification has not been performed.'}
${r.matchedSnippet ? `\`\`\`${r.sourceLanguage}\n${r.matchedSnippet}\n\`\`\`` : ''}
`
  )
  .join('\n')}

---
*Generated deterministically by OneSpec SDLC Studio. References ISO/IEC/IEEE 29148:2018 & IEEE 1016; this is not a certification or approval statement.*
`;
  }
}

export const tsdSynthesizerService = TsdSynthesizerService.getInstance();
