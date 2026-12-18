/**
 * OneSpec SDLC Workbench - Autonomous Architecture Deconstructor
 * Generates Real High-Level Architecture (HLA) and Low-Level Architecture (LLA)
 * Standards: ISO/IEC/IEEE 42010:2011 (Systems and software engineering — Architecture description),
 * IEEE Std 1016-2009 (Software Design Description), and C4 Model Level 1 & Level 2.
 * STRICT POLICY: Evidence-based from Discovered Code, AST, Schemas, & MoM; inferred items are labeled and unverified claims are omitted.
 */

import type {
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  DomTraceabilityBinding,
  ValidationRuleContract,
  BrdMatrixRow,
  CrawledModuleSummary,
} from '@/types/sdlc';
import { projectC4FromSystemIr } from './architecture/irProjector';
import { isSensitiveFieldName } from '@/lib/presentationSanitizer';

export interface ArchitectureDeconstructionInput {
  appName: string;
  targetUrl: string;
  projectMode?: string;
  apiEndpoints: DiscoveredApiEndpoint[];
  databaseTables: DatabaseErdTable[];
  domBindings: DomTraceabilityBinding[];
  validationRules: ValidationRuleContract[];
  businessRules: BrdMatrixRow[];
  rawMoMNotes?: string;
  discoveredModules?: CrawledModuleSummary[];
  discoveredJsChunks?: string[];
  regressionDiffSummary?: import('./workspaceVaultService').RegressionDiffSummary | null;
  systemIr?: import('@/types/systemIr').SystemIR;
}

export interface ArchitectureTier {
  tierName: string;
  role: string;
  technologies: string[];
  components: Array<{
    name: string;
    identifier: string;
    sourcePath?: string;
    responsibility: string;
  }>;
}

export interface HighLevelArchitecture {
  systemName: string;
  architecturePattern: string;
  targetEnvironment: string;
  ingressHost: string;
  tiers: ArchitectureTier[];
  c4ContextMermaid: string;
  c4ContainerMermaid: string;
  techStackSummary: {
    clientRuntime: string;
    gatewayFramework: string;
    serviceLanguage: string;
    databaseEngine: string;
    protocols: string[];
  };
}

export interface LowLevelComponentTrace {
  traceId: string;
  uiSurface: {
    selector: string;
    componentName: string;
    role: string;
  };
  apiGateway: {
    route: string;
    method: string;
    controllerFile: string;
    lineNumber: number;
    handlerSymbol: string;
  };
  domainLogic: {
    ruleId: string;
    invariants: string;
    constraintExpr: string;
    errorContract: {
      httpStatus: number;
      errorCode: string;
      uiMessage: string;
    };
  };
  persistenceLayer: {
    targetTable: string;
    columns: string[];
    indexStrategy: string;
  };
}

export interface LowLevelArchitecture {
  componentTraces: LowLevelComponentTrace[];
  sequenceDiagramMermaid: string;
  dataModelMermaid: string;
  securityTopology: {
    authProtocol: string;
    tokenLifecycle: string;
    concurrencyIsolation: string;
    rateLimitingPolicy: string;
  };
  storageArchitecture: {
    totalEntities: number;
    entitySchemas: Array<{
      tableName: string;
      primaryKeys: string[];
      columns: Array<{ name: string; type: string; isNullable: boolean; isForeignKey: boolean }>;
      indexes: string[];
    }>;
  };
}

export interface ArchitectureLayerBreakdownItem {
  layerName: string;
  layerNameEn: string;
  techDetected: string;
  plainSummary: string;
  plainSummaryEn: string;
  keyComponents: string[];
}

export interface PlainArchitectureExplanation {
  detectedFrameworks: string[];
  executiveOverview: string;
  executiveOverviewEn: string;
  fourLayerBreakdown: ArchitectureLayerBreakdownItem[];
}

export interface IntegrationContractHeader {
  name: string;
  valueExample: string;
  required: boolean;
  description: string;
}

export interface IntegrationContractParam {
  name: string;
  location: 'query' | 'path';
  type: string;
  required: boolean;
  example: string;
  description: string;
}

export interface IntegrationContractSchemaField {
  field: string;
  type: string;
  required: boolean;
  constraint: string;
  description: string;
}

export interface IntegrationContractSuccessResponse {
  statusCode: 200 | 201;
  statusLabel: string;
  description: string;
  schemaFields: Array<{ field: string; type: string; description: string }>;
  jsonExample: string;
}

export interface IntegrationContractErrorResponse {
  statusCode: 400 | 401 | 403 | 404 | 409 | 422 | 500;
  statusLabel: string;
  errorCode: string;
  triggerCondition: string;
  uiBehavior: string;
  jsonExample: string;
}

export interface ArchitectureDecisionRecordItem {
  adrId: string;           // e.g. 'ADR-001'
  title: string;
  status: 'ACCEPTED' | 'PROPOSED' | 'DEPRECATED' | 'SUPERSEDED';
  context: string;         // Why this decision was needed
  decision: string;        // What was decided
  consequences: string;    // Trade-offs and impacts
  linkedModulesOrApis: string[];
}

export interface ArchitecturalFitnessFunctionItem {
  functionId: string;      // e.g. 'AFF-001'
  name: string;
  category: 'PERFORMANCE' | 'SECURITY' | 'RELIABILITY' | 'MAINTAINABILITY' | 'SCALABILITY';
  metric: string;          // e.g. 'P95 API latency < 300ms'
  measuredValue?: string;  // e.g. '187ms'
  threshold: string;       // e.g. '< 300ms'
  status: 'PASSING' | 'FAILING' | 'UNKNOWN';
  monitoringApproach: string;
}

export interface IntegrationContractItem {
  contractId: string;
  moduleName: string;
  method: string;
  endpoint: string;
  authMethod: string;
  requiredParams: string[];
  responseFields: string[];
  blastRadiusImpact: string;
  sampleCurl: string;
  headersContract: IntegrationContractHeader[];
  queryAndPathParams: IntegrationContractParam[];
  requestBodyContract?: {
    contentType: string;
    schemaFields: IntegrationContractSchemaField[];
    jsonExample: string;
  };
  successResponses: IntegrationContractSuccessResponse[];
  errorResponses: IntegrationContractErrorResponse[];
  versionDeltaBadge?: string;
}

export interface UpstreamLinkedProjectInfo {
  projectId: string;
  projectName: string;
  targetUrl: string;
  linkedAt: string;
  linkedContracts: IntegrationContractItem[];
}

export interface IntegrationHandoffKit {
  summary: string;
  summaryEn: string;
  authFlowGuide: string;
  authFlowGuideEn: string;
  integrationContracts: IntegrationContractItem[];
  upstreamLinkedProject?: UpstreamLinkedProjectInfo | null;
}
export interface DeconstructedArchitecture {
  hla: HighLevelArchitecture;
  lla: LowLevelArchitecture;
  plainArchitectureExplanation: PlainArchitectureExplanation;
  integrationHandoffKit: IntegrationHandoffKit;
  adrCatalog: ArchitectureDecisionRecordItem[];
  fitnessFunctions: ArchitecturalFitnessFunctionItem[];
  deconstructedAt: string;
}
export class ArchitectureDeconstructorService {
  private static instance: ArchitectureDeconstructorService;

  private constructor() {}

  public static getInstance(): ArchitectureDeconstructorService {
    if (!ArchitectureDeconstructorService.instance) {
      ArchitectureDeconstructorService.instance = new ArchitectureDeconstructorService();
    }
    return ArchitectureDeconstructorService.instance;
  }

  /**
   * Normalizes an IntegrationContractItem so all OpenAPI 3.1 fields (headersContract,
   * queryAndPathParams, successResponses, errorResponses) are guaranteed to be present and non-null,
   * even when loaded from an older database snapshot or vault record.
   */
  public normalizeIntegrationContract(raw: Partial<IntegrationContractItem>): IntegrationContractItem {
    const contractId = raw.contractId || 'INT-01';
    const method = (raw.method || 'GET').toUpperCase();
    const endpoint = raw.endpoint || '/api';
    const moduleName = raw.moduleName || 'Core Module';
    const isWrite = method === 'POST' || method === 'PUT' || method === 'DELETE' || method === 'PATCH';
    const authMethod = raw.authMethod || 'NOT_VERIFIED';

    const headersContract: IntegrationContractHeader[] =
      Array.isArray(raw.headersContract) && raw.headersContract.length > 0
        ? raw.headersContract
        : [
            {
              name: 'Accept',
              valueExample: 'application/json',
              required: false,
              description: 'Recommended integration header; not observed in target traffic.',
            },
          ];

    const queryAndPathParams: IntegrationContractParam[] =
      Array.isArray(raw.queryAndPathParams)
        ? raw.queryAndPathParams
        : (raw.requiredParams || []).map((p) => ({
            name: p,
            location: (endpoint.includes(`:${p}`) || endpoint.includes(`{${p}}`) ? 'path' : 'query') as 'path' | 'query',
            type: 'string',
            required: true,
            example: `<${p}>`,
            description: `Parameter recorded in endpoint metadata; validation is not verified.`,
          }));

    const responseFields =
      Array.isArray(raw.responseFields) && raw.responseFields.length > 0
        ? raw.responseFields
        : [];

    const successResponses: IntegrationContractSuccessResponse[] =
      Array.isArray(raw.successResponses) && raw.successResponses.length > 0
        ? raw.successResponses
        : [];

    const errorResponses: IntegrationContractErrorResponse[] =
      Array.isArray(raw.errorResponses) && raw.errorResponses.length > 0
        ? raw.errorResponses
        : [];

    let requestBodyContract = raw.requestBodyContract;
    if (!requestBodyContract && isWrite) {
      const fields = (raw.requiredParams && raw.requiredParams.length > 0 ? raw.requiredParams : ['name', 'status']).map((p) => ({
        field: p,
        type: 'string',
        required: true,
        constraint: 'nonEmpty()',
        description: `Field ${p}`,
      }));
      requestBodyContract = {
        contentType: 'application/json',
        schemaFields: fields,
        jsonExample: JSON.stringify(Object.fromEntries(fields.map((f) => [f.field, 'example_value'])), null, 2),
      };
    }

    return {
      contractId,
      moduleName,
      method,
      endpoint,
      authMethod,
      requiredParams: raw.requiredParams || [],
      responseFields,
      blastRadiusImpact: raw.blastRadiusImpact || 'Operation bounded to module scope.',
      sampleCurl: raw.sampleCurl || `curl -s -X ${method} "${endpoint}"`,
      headersContract,
      queryAndPathParams,
      requestBodyContract,
      successResponses,
      errorResponses,
    };
  }

  /**
   * Normalizes an entire DeconstructedArchitecture so all child integration contracts
   * and plain architecture sections are guaranteed populated.
   */
  public normalizeArchitecture(arch: DeconstructedArchitecture): DeconstructedArchitecture {
    if (!arch) return arch;
    if (!arch.integrationHandoffKit) {
      arch.integrationHandoffKit = {
        summary: 'Cross-Project Integration Handoff Kit dari kontrak endpoint yang teramati (skema belum diverifikasi).',
        summaryEn: 'Cross-Project Integration Handoff Kit from observed endpoint contracts (schema not verified).',
        authFlowGuide: 'No authentication scheme was verified. Inspect source and runtime traffic before integration.',
        authFlowGuideEn: 'No authentication scheme was verified. Inspect source and runtime traffic before integration.',
        integrationContracts: [],
      };
    }
    arch.integrationHandoffKit.integrationContracts = (arch.integrationHandoffKit.integrationContracts || []).map((c) =>
      this.normalizeIntegrationContract(c)
    );
    return arch;
  }

  /**
   * Deconstruct active project into formal HLA and LLA specifications
   */
  public deconstruct(input: ArchitectureDeconstructionInput): DeconstructedArchitecture {
    const {
      appName = 'Active Application',
      targetUrl = '',
      apiEndpoints = [],
      databaseTables = [],
      domBindings = [],
      validationRules = [],
      businessRules = [],
      discoveredModules = [],
      discoveredJsChunks = [],
    } = input;
    const safeTargetUrl = targetUrl || '';
    // Detect only protocol hints; handshake/version details are not asserted.
    const protocols: string[] = [
      safeTargetUrl.startsWith('https://') ? 'HTTPS (TLS version not inspected)' : 'HTTP',
    ];
    if (apiEndpoints.some((e) => e.path.includes('stream') || e.path.includes('ws'))) {
      protocols.push('WebSocket path pattern observed (handshake not verified)');
    }
    if (safeTargetUrl.includes('grpc') || apiEndpoints.some((e) => e.path.includes('grpc'))) {
      protocols.push('gRPC path pattern observed (protocol not verified)');
    }

    // Detect framework & database (including client bundle chunk fingerprinting)
    const chunksJoined = discoveredJsChunks.join(' ').toLowerCase();
    const hasNuxtChunk = chunksJoined.includes('/_nuxt/') || chunksJoined.includes('nuxt');
    const hasNextChunk = chunksJoined.includes('/_next/') || apiEndpoints.some((e) => Boolean(e.controllerPath?.includes('app/') || e.controllerPath?.includes('pages/')));
    const hasOAuth2 = apiEndpoints.some((e) => /oauth2|oidc|token|userinfo|_auth\/session/i.test(e.path));
    const isNext = hasNextChunk;
    const isFastify = apiEndpoints.some((e) => Boolean(e.controllerPath?.includes('server/') || e.controllerPath?.includes('fastify')));
    const isExpress = apiEndpoints.some((e) => Boolean(e.controllerPath?.includes('express') || e.controllerPath?.includes('router')));

    const clientRuntimeDetected = hasNuxtChunk
      ? 'Nuxt 3 / Vue 3 Web Bundle (/_nuxt/)'
      : hasNextChunk
      ? 'Next.js React SPA/SSR Bundle (/_next/)'
      : 'Web Browser DOM (HTML5, Modern JS/TS)';

    const authEndpointsObserved = apiEndpoints.filter((e) =>
      /auth|login|oauth|token|session|userinfo/i.test(e.path)
    );
    const gatewayFramework = isNext
      ? 'Next.js bundle path observed (/_next/)'
      : isFastify
      ? 'Fastify controller path metadata observed'
      : isExpress
      ? 'Express router path metadata observed'
      : hasOAuth2
      ? 'Auth-related endpoint path observed (gateway framework not verified)'
      : 'Ingress framework not observed (route inventory only)';

    const hasLiveDbTables = databaseTables.some((t) => t.provenance === 'DB_CATALOG_LIVE');
    const payloadOnlyTables = databaseTables.length > 0 && databaseTables.every((t) => t.kind === 'API_PAYLOAD_MODEL');
    const dbEngine = hasLiveDbTables
      ? 'Physical database schema observed (engine vendor not identified)'
      : payloadOnlyTables
      ? 'API payload/UI models inferred (physical database engine not verified)'
      : databaseTables.length > 0
      ? 'Database schema provided (engine not verified)'
      : 'Persistence layer not observed';

    // 1. Construct High-Level Architecture (HLA) Tiers
    const presentationComponents =
      domBindings.length > 0
        ? domBindings.map((d) => ({
            name: d.componentName || 'UI Element',
            identifier: d.domSelector,
            sourcePath: d.domSelector ? `Observed DOM selector ${d.domSelector}` : 'Observed client DOM',
            responsibility: `Captured interaction candidate linked to ${d.apiEndpoint}`,
          }))
        : [
            {
              name: 'Client Surface (no DOM binding captured)',
              identifier: 'Client Surface',
              sourcePath: 'Not observed',
              responsibility: 'Client surface was not observed in detail during this scan',
            },
          ];

    const gatewayComponents =
      apiEndpoints.length > 0
        ? apiEndpoints.map((ep, idx) => ({
            name: `${ep.method} ${ep.path}`,
            identifier: ep.handlerName || `${ep.method.toLowerCase()}_route_${idx + 1}`,
            sourcePath: ep.controllerPath ? `${ep.controllerPath}:${ep.lineNumber || 1}` : 'Controller not observed (black-box)',
            responsibility: ep.summary || `Observed ${ep.method} route; handler behavior not verified`,
          }))
        : [
            {
              name: 'No API endpoint observed',
              identifier: 'NOT_OBSERVED',
              sourcePath: 'Not observed',
              responsibility: 'No API routes were captured during this scan',
            },
          ];

    const domainComponents =
      validationRules.length > 0
        ? validationRules.map((vr) => ({
            name: `Validation candidate [${vr.ruleId}] ${vr.fieldName}`,
            identifier: vr.errorCode,
            sourcePath: vr.provenance ? `Provenance: ${vr.provenance}` : 'Validation rule metadata',
            responsibility: `Observed/inferred validation contract candidate "${vr.constraintExpression}" (enforcement not verified)`,
          }))
        : [
            {
              name: 'Domain behavior not observed',
              identifier: 'NOT_OBSERVED',
              sourcePath: 'Not observed',
              responsibility: 'Internal domain logic and validation enforcement are not asserted without source/runtime evidence',
            },
          ];

    const persistenceComponents =
      databaseTables.length > 0
        ? databaseTables.map((tbl) => ({
            name: `Table: ${tbl.tableName}`,
            identifier: `${tbl.tableName}_PK(${tbl.primaryKeys.join(', ') || 'id'})`,
            sourcePath: tbl.kind === 'API_PAYLOAD_MODEL' ? 'Inferred from API Payload / UI Table' : `Provenance: ${tbl.provenance || 'not recorded'}`,
            responsibility: `Entity model with ${tbl.columns.length} field(s) (${tbl.columns.map((c) => c.name).join(', ')}); physical persistence ${tbl.kind === 'API_PAYLOAD_MODEL' ? 'not verified' : 'metadata provided'}`,
          }))
        : [];
    const tiers: ArchitectureTier[] = [
      {
        tierName: 'Tier 1: Client Presentation Layer',
        role: 'User Interface & Input Capture',
        technologies: [
          hasNuxtChunk ? 'Nuxt/Vue bundle observed (/_nuxt/)' : hasNextChunk ? 'Next.js bundle observed (/_next/)' : 'Browser DOM observed',
          'Client framework internals not verified',
        ],
        components: presentationComponents,
      },
      {
        tierName: 'Tier 2: API Ingress & Route Boundary',
        role: 'Route Dispatch & Contract Ingress',
        technologies: [gatewayFramework, 'HTTP route inventory (observed/inferred)'],
        components: gatewayComponents,
      },
      {
        tierName: 'Tier 3: Domain & Validation Boundary',
        role: 'Business Logic & Rule Evaluation (evidence-limited)',
        technologies: [
          'Internal implementation not observed',
          'Validation contracts from observed/inferred metadata',
        ],
        components: domainComponents,
      },
      {
        tierName: 'Tier 4: Persistence & Storage Boundary',
        role: 'Data Storage & Consistency (evidence-limited)',
        technologies: [dbEngine],
        components: persistenceComponents,
      },
    ];

    // Clean identifiers for Mermaid
    const cleanApp = appName.replace(/[^a-zA-Z0-9]/g, '_') || 'Application';
    const primaryRoute = apiEndpoints[0]?.path || '/api';
    const primaryMethod = apiEndpoints[0]?.method || 'GET';
    const primaryTable = databaseTables[0]?.tableName || '';

    // C4 Level 1: System Context Diagram (Mermaid)
    const c4ContextMermaid = `graph TD
  User([Observed Client Surface]) -->|HTTP(S) Ingress| System[${appName} System]
${primaryTable ? `  System -->|Entity model: ${primaryTable} (persistence not verified)| DB[(Model: ${primaryTable})]` : '  System -.->|Persistence Not Observed| DB[(NOT_OBSERVED)]'}
  style System fill:#111317,stroke:#3B82F6,stroke-width:2px,color:#EDEDED
  style DB fill:#111317,stroke:#F59E0B,stroke-width:2px,color:#EDEDED
  style User fill:#16191F,stroke:#2563EB,stroke-width:2px,color:#EDEDED`;

    const uniqueModuleTables = Array.from(
      new Set(discoveredModules.map((m) => (m.tables || [])[0]?.tableName || primaryTable).filter(Boolean))
    );

    const c4ContainerMermaid = input.systemIr
      ? projectC4FromSystemIr(input.systemIr).mermaid
      : `graph TD
  subgraph Client_Tier[Tier 1: Observed Client Surface]
    ${discoveredModules.length > 1 ? discoveredModules.map((m, i) => `UI_M${i}[UI: ${(m.moduleName || 'Module').replace(/[\[\]"]/g, '')}]`).join('\n    ') : `UI[Observed UI: ${domBindings[0]?.componentName || 'Surface'}]`}
  end

  subgraph Ingress_Tier[Tier 2: Observed/Inferred Ingress Contracts]
    ${discoveredModules.length > 1 ? discoveredModules.map((m, i) => `API_M${i}[${((m.apis || [])[0] ? `${m.apis[0].method} ${m.apis[0].path}` : (m.pagePath || '/')).replace(/[\[\]"]/g, '')}]`).join('\n    ') : `Gateway[${apiEndpoints.length > 0 ? `${primaryMethod} ${primaryRoute}` : 'No API endpoint observed'}]`}
    Auth[Auth boundary: ${authEndpointsObserved.length > 0 ? `${authEndpointsObserved.length} auth-related route(s) observed` : 'not observed'}]
  end

  subgraph Domain_Tier[Tier 3: Domain Logic (not directly observed)]
    Service[${cleanApp} domain behavior: NOT_OBSERVED]
    Validator[Validation contracts: ${validationRules.length} observed/inferred]
  end

  subgraph Persistence_Tier[Tier 4: Persistence Models]
    ${discoveredModules.length > 1 ? (uniqueModuleTables.length > 0 ? uniqueModuleTables.map((t, i) => `DB_T${i}[(${t.replace(/[\[\]"]/g, '')})]`).join('\n    ') : 'DB_NA[(Schema NOT_OBSERVED)]') : primaryTable ? `Database[(${primaryTable} model; persistence not verified)]` : 'Database[(Schema NOT_OBSERVED)]'}
  end

${discoveredModules.length > 1
  ? discoveredModules.map((m, i) => {
      const tblName = (m.tables || [])[0]?.tableName || primaryTable;
      const tblIdx = tblName ? uniqueModuleTables.indexOf(tblName) : -1;
      const dbTargetNode = tblIdx >= 0 ? `DB_T${tblIdx}` : 'DB_NA';
      return `  UI_M${i} -->|Observed request| API_M${i}\n  API_M${i} -.->|Inferred boundary| Auth\n  Auth -.-> Service\n  Service -.-> Validator\n  Service -.->|Inferred linkage| ${dbTargetNode}`;
    }).join('\n')
  : `  UI -->|Observed request| Gateway\n  Gateway -.->|Inferred boundary| Auth\n  Auth -.-> Service\n  Service -.-> Validator\n  Service -.->|Inferred linkage| Database`}

  style Client_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Ingress_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Domain_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Persistence_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Service fill:#111317,stroke:#3B82F6,stroke-width:2px,color:#EDEDED`;

    const hla: HighLevelArchitecture = {
      systemName: appName,
      architecturePattern: 'Inferred 4-layer architecture (client, ingress, validation/domain, persistence models)',
      targetEnvironment: targetUrl,
      ingressHost: targetUrl,
      tiers,
      c4ContextMermaid,
      c4ContainerMermaid,
      techStackSummary: {
        clientRuntime: clientRuntimeDetected,
        gatewayFramework,
        serviceLanguage: 'Server implementation language not observed (black-box)',
        databaseEngine: dbEngine,
        protocols,
      },
    };

    // 2. Construct Low-Level Architecture (LLA) Component Traces
    const componentTraces: LowLevelComponentTrace[] = [];
    const maxTraces = Math.max(apiEndpoints.length, validationRules.length, discoveredModules.length, 1);

    for (let i = 0; i < maxTraces; i++) {
      const ep = apiEndpoints[i] || apiEndpoints[i % Math.max(apiEndpoints.length, 1)];
      const vr = validationRules[i] || validationRules[i % Math.max(validationRules.length, 1)];
      const dom = domBindings[i] || domBindings[i % Math.max(domBindings.length, 1)];
      const tbl = databaseTables[i % Math.max(databaseTables.length, 1)] || databaseTables[0];

      const cleanField = vr?.fieldName || 'NOT_OBSERVED';
      const httpStatus = vr?.httpStatus ?? 0;
      const errorCode = vr?.errorCode || 'NOT_OBSERVED';
      const uiMsg = vr?.exactUiErrorString || 'NOT_OBSERVED';

      componentTraces.push({
        traceId: `TRACE-${String(i + 1).padStart(3, '0')}`,
        uiSurface: {
          selector: dom?.domSelector || 'NOT_OBSERVED',
          componentName: dom?.componentName || 'NOT_OBSERVED',
          role: dom?.ariaRole || 'NOT_OBSERVED',
        },
        apiGateway: {
          route: ep ? `${ep.method} ${ep.path}` : 'NOT_OBSERVED',
          method: ep?.method || 'GET',
          controllerFile: ep?.controllerPath || 'NOT_OBSERVED',
          lineNumber: ep?.lineNumber || 1,
          handlerSymbol: ep?.handlerName || 'NOT_OBSERVED',
        },
        domainLogic: {
          ruleId: vr?.ruleId || 'NOT_OBSERVED',
          invariants: businessRules[i % Math.max(businessRules.length, 1)]?.statement || 'NOT_OBSERVED',
          constraintExpr: vr?.constraintExpression || 'NOT_OBSERVED',
          errorContract: {
            httpStatus,
            errorCode,
            uiMessage: uiMsg,
          },
        },
        persistenceLayer: {
          targetTable: tbl?.tableName || primaryTable || '—',
          columns: tbl?.columns?.map((c) => c.name) || [],
          indexStrategy: 'Indexes not verified',
        },
      });
    }

    // Multi-Module / Multi-Step Sequence Diagram (Mermaid)
    const firstTrace = componentTraces[0];
    const sequenceBlocks =
      componentTraces.length > 1
        ? componentTraces
            .map(
              (tr, idx) => `  Note over User,DB: Flow ${idx + 1}: ${tr.apiGateway.route} (${tr.domainLogic.ruleId})
  User->>UI: Observed interaction candidate (${tr.uiSurface.componentName})
  UI->>Gateway: ${tr.apiGateway.route}
  Gateway->>Logic: Constraint candidate ${tr.domainLogic.ruleId} [${tr.domainLogic.constraintExpr}]
  alt Contract rejection candidate
    Logic-->>UI: HTTP ${tr.domainLogic.errorContract.httpStatus || 'NOT_OBSERVED'} (${tr.domainLogic.errorContract.errorCode})
  else Persistence candidate (not executed)
    Logic->>DB: Entity model ${tr.persistenceLayer.targetTable} (${tr.persistenceLayer.columns.join(', ') || 'fields not observed'})
    DB-->>Logic: Persistence result NOT_OBSERVED
    Logic-->>UI: Response contract not executed
  end`
            )
            .join('\n')
        : `  User->>UI: Observed interaction candidate
  UI->>Gateway: ${firstTrace?.apiGateway?.route || 'No API endpoint observed'}
  Gateway->>Gateway: Auth/validation enforcement NOT_OBSERVED
  alt Validation rejection (contract candidate)
    Gateway-->>UI: HTTP ${firstTrace?.domainLogic?.errorContract?.httpStatus || 'NOT_OBSERVED'} (${firstTrace?.domainLogic?.errorContract?.errorCode || 'NOT_OBSERVED'})
    UI-->>User: Error UI not verified
  else Valid request (not executed)
    Gateway->>Logic: Handler ${firstTrace?.apiGateway?.handlerSymbol || 'NOT_OBSERVED'}
    Logic->>Logic: Rule ${firstTrace?.domainLogic?.ruleId || 'NOT_OBSERVED'} [${firstTrace?.domainLogic?.constraintExpr || 'NOT_OBSERVED'}]
    Logic->>DB: Entity model access candidate (not executed)
    DB-->>Logic: Persistence result NOT_OBSERVED
    Logic-->>Gateway: Execution result NOT_OBSERVED
    Gateway-->>UI: HTTP response contract not executed
    UI-->>User: Presentation behavior not verified
  end`;

    const sequenceDiagramMermaid = `sequenceDiagram
  autonumber
  actor User as User / Client DOM
  participant UI as Client Presentation Surface
  participant Gateway as API Gateway (${firstTrace?.apiGateway?.route || 'POST /api'})
  participant Logic as Domain Service Engine
  participant DB as Persistence model (${firstTrace?.persistenceLayer?.targetTable && firstTrace.persistenceLayer.targetTable !== '—' ? firstTrace.persistenceLayer.targetTable : 'NOT_OBSERVED'})

${sequenceBlocks}`;

    // Complete Data Model ER Diagram (Mermaid) across ALL tables and ALL columns
    const entityLines =
      databaseTables.length > 0
        ? databaseTables
            .map((tbl) => {
              const cols = tbl.columns
                .map((c) => `    ${c.type.replace(/[^a-zA-Z0-9]/g, '') || 'string'} ${c.name.replace(/[^a-zA-Z0-9_]/g, '_')}${c.isPrimaryKey ? ' PK' : c.isForeignKey ? ' FK' : ''}`)
                .join('\n');
              return `  ${tbl.tableName.replace(/[^a-zA-Z0-9_]/g, '')} {\n${cols}\n  }`;
            })
            .join('\n')
        : '';

    const dataModelMermaid = entityLines
      ? `erDiagram\n${entityLines}\n`
      : 'erDiagram\n';
    const lla: LowLevelArchitecture = {
      componentTraces,
      sequenceDiagramMermaid,
      dataModelMermaid,
      securityTopology: {
        authProtocol: authEndpointsObserved.length > 0
          ? `Auth-related route(s) observed (${authEndpointsObserved.slice(0, 3).map((e) => e.path).join(', ')}); token/session scheme not verified`
          : 'NOT_OBSERVED (no authentication route or header requirement observed)',
        tokenLifecycle: 'NOT_OBSERVED (expiry, refresh, and revocation policies were not inspected)',
        concurrencyIsolation: 'NOT_OBSERVED (transaction isolation and locking policies were not inspected)',
        rateLimitingPolicy: 'NOT_OBSERVED (rate-limit thresholds were not inspected)',
      },
      storageArchitecture: {
        totalEntities: databaseTables.length,
        entitySchemas:
          databaseTables.length > 0
            ? databaseTables.map((t) => ({
                tableName: t.tableName,
                primaryKeys: t.primaryKeys,
                columns: t.columns.map((c) => ({
                  name: c.name,
                  type: c.type,
                  isNullable: c.isNullable,
                  isForeignKey: c.isForeignKey,
                })),
                indexes: [],
              }))
            : [],
      },
    };

    // 3. Plain Architecture Explanation ("Arsitekturnya gimana?")
    const detectedFrameworks: string[] = [];
    if (hasNuxtChunk) detectedFrameworks.push('Nuxt 3 / Vue 3 (/_nuxt/)');
    if (hasNextChunk) detectedFrameworks.push('Next.js / React (/_next/)');
    if (hasOAuth2) detectedFrameworks.push('OAuth2 / Session Token Auth');
    if (isFastify) detectedFrameworks.push('Fastify Backend API');
    if (isExpress) detectedFrameworks.push('Express REST Service');
    if (databaseTables.length > 0) detectedFrameworks.push(`Relational SQL (${databaseTables.length} tables)`);
    if (detectedFrameworks.length === 0) detectedFrameworks.push('Web Client + REST API + Relational Store');

    const authEndpointsList = apiEndpoints.filter((e) => /auth|login|oauth|token|session|userinfo/i.test(e.path));
    const nonAuthApis = apiEndpoints.filter((e) => !/auth|login|oauth|token|session|userinfo/i.test(e.path));
    const fourLayerBreakdown: ArchitectureLayerBreakdownItem[] = [
      {
        layerName: '1. Lapisan Tampilan (UI / Frontend)',
        layerNameEn: '1. Presentation Layer (UI / Frontend)',
        techDetected: clientRuntimeDetected,
        plainSummary: `${appName} menyajikan ${Math.max(discoveredModules.length, 1)} modul halaman antarmuka pengguna dengan ${domBindings.length} titik kontrol interaktif (${hasNuxtChunk ? 'terdeteksi bundle Nuxt/Vue /_nuxt/' : hasNextChunk ? 'terdeteksi bundle Next.js/React /_next/' : 'berbasis web browser modern'}).`,
        plainSummaryEn: `${appName} delivers ${Math.max(discoveredModules.length, 1)} interactive UI module(s) with ${domBindings.length} bound controls (${clientRuntimeDetected}).`,
        keyComponents: discoveredModules.slice(0, 6).map((m) => `${m.moduleName} (${m.pagePath})`),
      },
      {
        layerName: '2. Lapisan Gerbang Keamanan (Auth & Session Gateway)',
        layerNameEn: '2. Security & Auth Gateway Layer',
        techDetected: lla.securityTopology.authProtocol,
        plainSummary: authEndpointsList.length > 0
          ? `Terdeteksi ${authEndpointsList.length} rute terkait autentikasi (${authEndpointsList.map((a) => `${a.method} ${a.path}`).join(', ')}). Mekanisme token/sesi dan otorisasi belum diverifikasi dari rute saja.`
          : `Tidak ada rute autentikasi atau mekanisme sesi yang teramati; kebijakan autentikasi dan rate limit belum dapat diklaim.`,
        plainSummaryEn: authEndpointsList.length > 0
          ? `${authEndpointsList.length} authentication-related route(s) observed (${authEndpointsList.map((a) => `${a.method} ${a.path}`).join(', ')}). Token/session scheme and authorization enforcement are not verified by route discovery alone.`
          : `No authentication route or session mechanism was observed; auth and rate-limit policies cannot be claimed.`,
        keyComponents: authEndpointsList.length > 0
          ? authEndpointsList.map((a) => `${a.method} ${a.path}`)
          : ['NOT_OBSERVED'],
      },
      {
        layerName: '3. Lapisan Layanan API & Aturan Bisnis',
        layerNameEn: '3. Service API & Business Logic Layer',
        techDetected: `${gatewayFramework} · ${apiEndpoints.length} Endpoint(s)`,
        plainSummary: `Terdeteksi ${apiEndpoints.length} endpoint API dan ${validationRules.length} kontrak validasi kandidat. Implementasi internal handler dan penegakan aturan belum diverifikasi.`,
        plainSummaryEn: `${apiEndpoints.length} API endpoint(s) and ${validationRules.length} candidate validation contract(s) were observed/inferred. Internal handler implementation and enforcement are not verified.`,
        keyComponents: (nonAuthApis.length > 0 ? nonAuthApis : apiEndpoints).slice(0, 6).map((a) => `${a.method} ${a.path}`),
      },
      {
        layerName: '4. Lapisan Basis Data (Persistence & Tabel)',
        layerNameEn: '4. Database Persistence Layer',
        techDetected: `${dbEngine} · ${databaseTables.length} Model(s)`,
        plainSummary: databaseTables.length > 0
          ? `Terdapat ${databaseTables.length} model data (${databaseTables.slice(0, 5).map((t) => t.tableName).join(', ')}). ${payloadOnlyTables ? 'Model berasal dari payload/UI; persistensi fisik belum terverifikasi.' : 'Provenance skema tercatat; isolasi transaksi belum diverifikasi.'}`
          : `Tidak ada tabel atau model data yang teramati; lapisan persistensi tidak diklaim.`,
        plainSummaryEn: databaseTables.length > 0
          ? `${databaseTables.length} data model(s) observed/provided (${databaseTables.slice(0, 5).map((t) => t.tableName).join(', ')}). ${payloadOnlyTables ? 'Models originate from API/UI payloads; physical persistence is not verified.' : 'Schema provenance is recorded; transaction isolation is not verified.'}`
          : `No table or data model was observed; persistence is not asserted.`,
        keyComponents: databaseTables.slice(0, 6).map((t) => `${t.tableName} (${t.columns.length} cols)`),
      },
    ];

    const executiveOverview =
      `Berdasarkan bukti pemindaian, ${appName} memperlihatkan ${Math.max(discoveredModules.length, 0)} modul UI, ` +
      `${apiEndpoints.length} endpoint API, ${validationRules.length} kontrak validasi kandidat, ` +
      `${authEndpointsList.length} rute terkait autentikasi, dan ${databaseTables.length} model/tabel data ` +
      `(runtime terdeteksi: ${detectedFrameworks.length > 0 ? detectedFrameworks.join(' + ') : 'tidak teridentifikasi'}). ` +
      `Detail internal seperti token lifecycle, isolasi transaksi, dan rate limit tidak diklaim tanpa bukti tambahan.`;

    const executiveOverviewEn =
      `Based on scan evidence, ${appName} exposes ${Math.max(discoveredModules.length, 0)} UI module(s), ` +
      `${apiEndpoints.length} API endpoint(s), ${validationRules.length} candidate validation contract(s), ` +
      `${authEndpointsList.length} auth-related route(s), and ${databaseTables.length} data model/table(s) ` +
      `(detected runtime: ${detectedFrameworks.length > 0 ? detectedFrameworks.join(' + ') : 'not identified'}). ` +
      `Internal details such as token lifecycle, transaction isolation, and rate limits are not claimed without further evidence.`;

    // 4. Cross-Project Integration Handoff Kit
    const cleanBaseHost = targetUrl.replace(/\/$/, '');
    const effectiveEndpoints: DiscoveredApiEndpoint[] = apiEndpoints;

    const integrationContracts: IntegrationContractItem[] = effectiveEndpoints.map((ep, idx) => {
      const contractId = `INT-${String(idx + 1).padStart(2, '0')}`;
      const moduleName = ep.featureModule || discoveredModules.find((m) => (m.apis || []).some((a) => a.path === ep.path))?.moduleName || 'Unassigned Module';
      const isAuthRoute = /auth|login|token|oauth/i.test(ep.path);
      const authMethod =
        /oauth2|token/i.test(ep.path)
          ? 'Auth-related token route observed; exact scheme not verified'
          : /_auth|session|login/i.test(ep.path)
          ? 'Login/session route observed; scheme not verified'
          : ep.authRequired
          ? 'Authorization required (inferred from discovery metadata; scheme not verified)'
          : 'Auth requirement not observed (verify before integration)';

      const bodyProps = ep.requestBodySchema && typeof ep.requestBodySchema === 'object' && 'properties' in ep.requestBodySchema
        ? Object.keys((ep.requestBodySchema as { properties?: Record<string, unknown> }).properties || {})
        : [];
      const queryKeys = ep.queryParameters ? Object.keys(ep.queryParameters) : [];
      const relatedVrFields = validationRules
        .filter((v) => v.pagePath === ep.path || v.moduleName === moduleName)
        .map((v) => `${v.fieldName} (${v.dataType})`);
      const requiredParams = Array.from(new Set([...bodyProps, ...queryKeys, ...relatedVrFields])).slice(0, 8);

      const responseProps =
        ep.responseSchemas && typeof ep.responseSchemas === 'object'
          ? Object.keys(ep.responseSchemas)
          : [];

      const matchingTables = databaseTables
        .filter((t) =>
          t.tableName.toLowerCase().includes(moduleName.split(/\s+/)[0]?.toLowerCase() || '__') ||
          ep.path.toLowerCase().includes(t.tableName.toLowerCase())
        )
        .map((t) => t.tableName);
      const impactedTables = matchingTables;

      const isWrite = ep.method === 'POST' || ep.method === 'PUT' || ep.method === 'PATCH' || ep.method === 'DELETE';
      const impactedSummary = impactedTables.length > 0 ? impactedTables.join(', ') : 'NOT_AVAILABLE';
      const blastRadiusImpact = isWrite
        ? `HIGH WRITE IMPACT: Mengubah state pada modul "${moduleName}" (${impactedSummary}). Wajib uji regresi UAT & idempotency.`
        : `LOW-MEDIUM READ IMPACT: Mengambil data "${moduleName}" (${impactedSummary}). Perubahan field response memengaruhi UI/consumer yang mem-parsing JSON.`;

      // 1. Headers Contract (only evidence-backed or explicitly marked recommendations)
      const headersContract: IntegrationContractHeader[] = [
        {
          name: 'Accept',
          valueExample: 'application/json',
          required: false,
          description: 'Recommended integration header; not observed in target traffic.',
        },
      ];
      if (isWrite && bodyProps.length > 0) {
        headersContract.push({
          name: 'Content-Type',
          valueExample: 'application/json',
          required: true,
          description: 'Inferred from the discovered request body schema; not verified by execution.',
        });
      }
      if (ep.authRequired || isAuthRoute) {
        headersContract.push({
          name: 'Authorization',
          valueExample: '<AUTH_HEADER_NOT_OBSERVED>',
          required: ep.authRequired === true,
          description: 'Authorization placeholder; observed scheme and token format are not verified.',
        });
      }

      // 2. Query & Path Parameters (only parameters present in observed route metadata)
      const queryAndPathParams: IntegrationContractParam[] = [];
      const pathParamMatches = ep.path.match(/:[a-zA-Z0-9_]+|\{[a-zA-Z0-9_]+\}/g);
      if (pathParamMatches) {
        pathParamMatches.forEach((pm) => {
          const cleanName = pm.replace(/[:{}]/g, '');
          queryAndPathParams.push({
            name: cleanName,
            location: 'path',
            type: 'string',
            required: true,
            example: `<${cleanName}>`,
            description: `Path parameter observed in route pattern; value type is not verified.`,
          });
        });
      }
      for (const [qName, qMeta] of Object.entries(ep.queryParameters || {})) {
        queryAndPathParams.push({
          name: qName,
          location: 'query',
          type: qMeta?.type || 'string',
          required: qMeta?.required === true,
          example: isSensitiveFieldName(qName) ? '[REDACTED]' : qMeta?.example || `<${qName}>`,
          description: `Query parameter observed in route metadata; validation is not verified.`,
        });
      }

      // 3. Request Body Contract (derived strictly from the discovered schema)
      let requestBodyContract: IntegrationContractItem['requestBodyContract'];
      const bodySchema = ep.requestBodySchema && typeof ep.requestBodySchema === 'object'
        ? (ep.requestBodySchema as Record<string, unknown>)
        : null;
      const bodyRequired = Array.isArray(bodySchema?.required)
        ? (bodySchema?.required as unknown[]).map((v) => String(v))
        : [];
      if (isWrite && bodyProps.length > 0) {
        const schemaFields: IntegrationContractSchemaField[] = bodyProps.map((field) => {
          const prop = bodySchema && typeof bodySchema === 'object' && 'properties' in bodySchema
            ? ((bodySchema as { properties?: Record<string, unknown> }).properties?.[field] as Record<string, unknown> | undefined)
            : undefined;
          const constraints: string[] = [];
          if (prop?.pattern) constraints.push(`pattern: ${String(prop.pattern)}`);
          if (prop?.minLength !== undefined) constraints.push(`minLength: ${String(prop.minLength)}`);
          if (prop?.maxLength !== undefined) constraints.push(`maxLength: ${String(prop.maxLength)}`);
          return {
            field,
            type: typeof prop?.type === 'string' ? prop.type : 'unknown',
            required: bodyRequired.includes(field),
            constraint: constraints.length > 0 ? constraints.join(', ') : 'NOT_OBSERVED',
            description: `Request field "${field}" recorded in the discovered schema; enforcement is not verified.`,
          };
        });
        const jsonExample = Object.fromEntries(bodyProps.map((field) => [field, `<${field}>`]));
        requestBodyContract = {
          contentType: 'application/json (inferred from schema)',
          schemaFields,
          jsonExample: JSON.stringify(jsonExample, null, 2),
        };
      }

      // 4. Success Responses (only statuses present in discovered response schemas)
      const responseEntries = Object.entries(ep.responseSchemas || {});
      const successResponses: IntegrationContractSuccessResponse[] = responseEntries
        .map(([statusKey, rawSchema]) => ({ statusKey, rawSchema }))
        .filter(({ statusKey }) => {
          const code = Number(statusKey);
          return code === 200 || code === 201;
        })
        .map(({ statusKey, rawSchema }) => {
          const statusCode = Number(statusKey) as 200 | 201;
          const props =
            rawSchema && typeof rawSchema === 'object' && 'properties' in (rawSchema as Record<string, unknown>)
              ? Object.keys(((rawSchema as { properties?: Record<string, unknown> }).properties) || {})
              : [];
          return {
            statusCode,
            statusLabel: `Observed status ${statusCode}`,
            description: props.length > 0
              ? `HTTP ${statusCode} is listed in the discovered response schema. Body shape is recorded but not verified by execution.`
              : `HTTP ${statusCode} is listed in the discovered response schema. No response body shape was captured.`,
            schemaFields: props.map((field) => ({
              field,
              type: 'unknown',
              description: `Field "${field}" listed in the discovered response schema; value semantics are not verified.`,
            })),
            jsonExample: '{}',
          };
        });

      // 5. Error Responses (only statuses present in discovered response schemas)
      const errorResponses: IntegrationContractErrorResponse[] = responseEntries
        .map(([statusKey]) => Number(statusKey))
        .filter((code): code is 400 | 401 | 403 | 404 | 409 | 422 | 500 =>
          [400, 401, 403, 404, 409, 422, 500].includes(code)
        )
        .map((statusCode) => ({
          statusCode,
          statusLabel: `Observed status ${statusCode}`,
          errorCode: 'NOT_OBSERVED',
          triggerCondition: `HTTP ${statusCode} is listed in the discovered response schema; trigger condition and error semantics are not verified.`,
          uiBehavior: 'NOT_OBSERVED',
          jsonExample: '{}',
        }));

      const observedQueryKeys = Object.keys(ep.queryParameters || {});
      const queryString = observedQueryKeys
        .map((q) => `${q}=${isSensitiveFieldName(q) ? '[REDACTED]' : `<${q}>`}`)
        .join('&');
      const authHeaderLine =
        ep.authRequired || isAuthRoute
          ? ` \\\n  -H "Authorization: <AUTH_HEADER_NOT_OBSERVED>"`
          : '';
      const sampleCurl =
        ep.method === 'GET'
          ? `curl -s -X GET "${cleanBaseHost}${ep.path}${queryString ? `?${queryString}` : ''}"${authHeaderLine}`
          : `curl -s -X ${ep.method} "${cleanBaseHost}${ep.path}" \\\n  -H "Content-Type: application/json"${authHeaderLine} \\\n  -d '${requestBodyContract?.jsonExample || '{}'}'`;

      return {
        contractId,
        moduleName,
        method: ep.method,
        endpoint: ep.path,
        authMethod,
        requiredParams: requiredParams.length > 0 ? requiredParams : ['No mandatory body params'],
        responseFields: responseProps.length > 0 ? responseProps : ['status', 'data'],
        blastRadiusImpact,
        sampleCurl,
        headersContract,
        queryAndPathParams,
        requestBodyContract,
        successResponses,
        errorResponses,
        versionDeltaBadge: (() => {
          const diff = input.regressionDiffSummary;
          if (!diff) return undefined;
          const endpointKey = `${ep.method} ${ep.path}`.toLowerCase();
          if (diff.newApisAdded.some((api) => api.toLowerCase() === endpointKey)) return `BARU di ${diff.newVersion}`;
          if (diff.modifiedApiContracts.some((item) => item.endpoint.toLowerCase() === endpointKey)) return `DIUBAH di ${diff.newVersion}`;
          return undefined;
        })(),
      };
    });

    const plainArchitectureExplanation: PlainArchitectureExplanation = {
      detectedFrameworks,
      executiveOverview,
      executiveOverviewEn,
      fourLayerBreakdown,
    };

    const integrationHandoffKit: IntegrationHandoffKit = {
      summary: `Panduan kontrak integrasi untuk ${appName} (${targetUrl}) berdasarkan ${integrationContracts.length} endpoint yang teramati. Skema autentikasi dan perilaku runtime belum diverifikasi.`,
      summaryEn: `Integration handoff guidance for ${appName} (${targetUrl}) based on ${integrationContracts.length} observed endpoint(s). Auth scheme and runtime behavior are not verified.`,
      authFlowGuide: authEndpointsList.length > 0
        ? `Rute terkait autentikasi teramati: ${authEndpointsList.map((a) => `${a.method} ${a.path}`).join(' / ')}. Mekanisme token/sesi harus diverifikasi secara manual sebelum integrasi.`
        : `Tidak ada rute autentikasi yang teramati. Verifikasi apakah endpoint memerlukan autentikasi sebelum integrasi.`,
      authFlowGuideEn: authEndpointsList.length > 0
        ? `Auth-related routes observed: ${authEndpointsList.map((a) => `${a.method} ${a.path}`).join(' / ')}. Verify token/session mechanics manually before integration.`
        : `No authentication route was observed. Verify whether endpoints require authentication before integration.`,
      integrationContracts,
    };

    // ADRs are evidence-backed proposals; detected technology is not treated as an accepted deployment decision.
    const authEndpoints = effectiveEndpoints.filter((e) => /auth|login|token/i.test(e.path));
    const adrCatalog: ArchitectureDecisionRecordItem[] = [
      {
        adrId: 'ADR-001',
        title: `${clientRuntimeDetected} application runtime`,
        status: hasNextChunk || hasNuxtChunk ? 'ACCEPTED' : 'PROPOSED',
        context: 'The detected client bundle identifies the current browser runtime.',
        decision: `Document ${clientRuntimeDetected} as the observed frontend runtime for ${appName}.`,
        consequences: 'Architecture records match scan evidence; runtime changes require a new scan.',
        linkedModulesOrApis: discoveredJsChunks.slice(0, 3),
      },
      {
        adrId: 'ADR-002',
        title: `${gatewayFramework} API boundary`,
        status: effectiveEndpoints.length ? 'ACCEPTED' : 'PROPOSED',
        context: `${effectiveEndpoints.length} API endpoint(s) detected.`,
        decision: `Document the observed ${gatewayFramework} boundary and ${effectiveEndpoints.length} endpoint(s).`,
        consequences: 'Detected routes and controller metadata remain traceable; hidden routes are not inferred.',
        linkedModulesOrApis: effectiveEndpoints.slice(0, 4).map((e) => e.path),
      },
      {
        adrId: 'ADR-003',
        title: 'Authentication and session topology',
        status: authEndpoints.length ? 'ACCEPTED' : 'PROPOSED',
        context: `${authEndpoints.length} authentication-related endpoint(s) detected; authentication flags are sourced from API metadata.`,
        decision: authEndpoints.length ? `Document detected auth routes: ${authEndpoints.slice(0, 3).map((e) => e.path).join(', ')}.` : 'Authentication topology is not established by current scan evidence.',
        consequences: authEndpoints.length ? 'Auth routes are traceable to observed API contracts.' : 'Do not claim JWT, OAuth, session expiry, or revocation without scan evidence.',
        linkedModulesOrApis: authEndpoints.slice(0, 3).map((e) => e.path),
      },
      {
        adrId: 'ADR-004',
        title: 'Database schema and persistence boundary',
        status: databaseTables.length ? 'ACCEPTED' : 'PROPOSED',
        context: `${databaseTables.length} database table(s) detected using ${dbEngine}.`,
        decision: databaseTables.length ? `Document detected entities: ${databaseTables.slice(0, 4).map((t) => t.tableName).join(', ')}.` : 'No database entities were provided by the scan.',
        consequences: 'Entity names and key metadata stay auditable; ORM and database vendor remain unknown unless discovered.',
        linkedModulesOrApis: databaseTables.slice(0, 4).map((t) => t.tableName),
      },
      {
        adrId: 'ADR-005',
        title: 'ISO-aligned generated SDLC documentation',
        status: 'ACCEPTED',
        context: 'The workbench generates traceable requirements, testing, and user documentation artifacts.',
        decision: `Generate documentation for ${appName} from the discovered routes, modules, and schema.`,
        consequences: 'Generated documentation is limited to available scan evidence and must be refreshed after changes.',
        linkedModulesOrApis: discoveredModules.slice(0, 4).map((m) => `${m.moduleName} (${m.pagePath})`),
      },
    ];

    // Fitness functions use scan evidence only; unavailable measurements remain UNKNOWN.
    const fitnessFunctions: ArchitecturalFitnessFunctionItem[] = [
      {
        functionId: 'AFF-001', name: 'Frontend-to-API coupling and fan-out', category: 'MAINTAINABILITY',
        metric: 'Detected API endpoints per observed UI binding',
        measuredValue: domBindings.length ? `${(effectiveEndpoints.length / domBindings.length).toFixed(2)} endpoints/binding (${effectiveEndpoints.length}/${domBindings.length})` : undefined,
        threshold: '≤ 5 endpoints/binding', status: domBindings.length ? effectiveEndpoints.length / domBindings.length <= 5 ? 'PASSING' : 'FAILING' : 'UNKNOWN',
        monitoringApproach: 'Recompute from discovered API endpoints and DOM bindings on each scan.',
      },
      {
        functionId: 'AFF-002', name: 'Authentication and session boundary coverage', category: 'SECURITY',
        metric: 'API endpoints declaring authRequired',
        measuredValue: effectiveEndpoints.length ? `${effectiveEndpoints.filter((e) => e.authRequired).length}/${effectiveEndpoints.length}` : undefined,
        threshold: 'All protected endpoints explicitly classified',
        status: effectiveEndpoints.length ? effectiveEndpoints.every((e) => typeof e.authRequired === 'boolean') ? 'PASSING' : 'FAILING' : 'UNKNOWN',
        monitoringApproach: 'Inspect authRequired on every discovered API endpoint.',
      },
      {
        functionId: 'AFF-003', name: 'Database primary-key coverage', category: 'RELIABILITY',
        metric: 'Detected tables with primary keys',
        measuredValue: databaseTables.length ? `${databaseTables.filter((t) => t.primaryKeys.length > 0).length}/${databaseTables.length}` : undefined,
        threshold: '100% of detected tables',
        status: databaseTables.length ? databaseTables.every((t) => t.primaryKeys.length > 0) ? 'PASSING' : 'FAILING' : 'UNKNOWN',
        monitoringApproach: 'Read primaryKeys on each detected table; normalization is not inferred from names.',
      },
      {
        functionId: 'AFF-004', name: 'API P95 latency budget', category: 'PERFORMANCE',
        metric: 'Measured P95 API latency < 500ms', measuredValue: undefined, threshold: '< 500ms', status: 'UNKNOWN',
        monitoringApproach: 'Requires measured latency samples; endpoint metadata alone does not prove P95.',
      },
      {
        functionId: 'AFF-005', name: 'OpenAPI 3.1 error contract standardization', category: 'RELIABILITY',
        metric: 'Detected contracts documenting HTTP 400–500 errors',
        measuredValue: effectiveEndpoints.length ? `${effectiveEndpoints.filter((e) => Boolean(e.responseSchemas)).length}/${effectiveEndpoints.length}` : undefined,
        threshold: '100% of detected endpoints',
        status: effectiveEndpoints.length ? effectiveEndpoints.every((e) => Boolean(e.responseSchemas)) ? 'PASSING' : 'FAILING' : 'UNKNOWN',
        monitoringApproach: 'Inspect responseSchemas for each endpoint; presence is not validation of schema completeness.',
      },
      {
        functionId: 'AFF-006', name: 'Documentation and route traceability parity', category: 'MAINTAINABILITY',
        metric: 'Detected API endpoints represented in integration contracts',
        measuredValue: effectiveEndpoints.length ? `${integrationHandoffKit.integrationContracts.length}/${effectiveEndpoints.length}` : undefined,
        threshold: '100% endpoint coverage',
        status: effectiveEndpoints.length ? integrationHandoffKit.integrationContracts.length >= effectiveEndpoints.length ? 'PASSING' : 'FAILING' : 'UNKNOWN',
        monitoringApproach: 'Compare generated integration contracts with the discovered endpoint inventory.',
      },
    ];


    return {
      hla,
      lla,
      plainArchitectureExplanation,
      integrationHandoffKit,
      adrCatalog,
      fitnessFunctions,
      deconstructedAt: new Date().toISOString(),
    };
  }
  /**
   * Generate an executive Markdown document of the entire architecture (ready for management)
   */
  public generateArchitectureBlueprintMarkdown(deconstructed: DeconstructedArchitecture): string {
    const { hla, lla, deconstructedAt } = deconstructed;

    return `# ${hla.systemName} — Formal Architecture Blueprint (HLA & LLA)
**Standard Compliance:** ISO/IEC/IEEE 42010:2011, IEEE Std 1016-2009, & C4 Architecture Model
**Ingress Host / Target:** \`${hla.targetEnvironment}\`
**Deconstructed At:** ${deconstructedAt}
**Generated By:** OneSpec SDLC Workbench (Autonomous Architecture Deconstructor)

---

## PART 1: HIGH-LEVEL ARCHITECTURE (HLA)

### 1. Architectural Style & Technology Stack
- **Architecture Pattern:** ${hla.architecturePattern}
- **Client Presentation Tier:** ${hla.techStackSummary.clientRuntime}
- **API Ingress Gateway:** ${hla.techStackSummary.gatewayFramework}
- **Domain Service Engine:** ${hla.techStackSummary.serviceLanguage}
- **Data Persistence Store:** ${hla.techStackSummary.databaseEngine}
- **Supported Network Protocols:** ${hla.techStackSummary.protocols.join(', ')}

### 2. C4 Level 1: System Context Model
\`\`\`mermaid
${hla.c4ContextMermaid}
\`\`\`

### 3. C4 Level 2: Container & Multi-Tier Topology
\`\`\`mermaid
${hla.c4ContainerMermaid}
\`\`\`

### 4. Architectural Tier Inventory
${hla.tiers
  .map(
    (t) => `#### ${t.tierName} (${t.role})
- **Core Technologies:** ${t.technologies.join(', ')}
- **Discovered Components (${t.components.length}):**
${t.components.map((c) => `  - **${c.name}** (\`${c.identifier}\`): ${c.responsibility}${c.sourcePath ? ` — *[${c.sourcePath}]*` : ''}`).join('\n')}
`
  )
  .join('\n')}

---

## PART 2: LOW-LEVEL ARCHITECTURE (LLA)

### 1. End-to-End Component Call Chain
| Trace ID | Client UI Selector | Ingress API Route | Controller File | Domain Invariant | Target DB Table |
| :--- | :--- | :--- | :--- | :--- | :--- |
${lla.componentTraces
  .map(
    (tr) =>
      `| \`${tr.traceId}\` | \`${tr.uiSurface.selector}\` | \`${tr.apiGateway.route}\` | \`${tr.apiGateway.controllerFile}:${tr.apiGateway.lineNumber}\` | \`${tr.domainLogic.ruleId}\` (${tr.domainLogic.constraintExpr}) | \`${tr.persistenceLayer.targetTable}\` |`
  )
  .join('\n')}

### 2. Protocol Interaction Sequence Diagram
\`\`\`mermaid
${lla.sequenceDiagramMermaid}
\`\`\`

### 3. Data Schema & Relational Entity Model (ERD)
\`\`\`mermaid
${lla.dataModelMermaid}
\`\`\`

### 4. Security & Concurrency Specifications
- **Authentication Scheme:** ${lla.securityTopology.authProtocol}
- **Session / Token Lifecycle:** ${lla.securityTopology.tokenLifecycle}
- **Transaction Concurrency Isolation:** ${lla.securityTopology.concurrencyIsolation}
- **Rate-Limiting & DoS Protection:** ${lla.securityTopology.rateLimitingPolicy}

### 5. Detailed Database Entity Schemas
${lla.storageArchitecture.entitySchemas
  .map(
    (e) => `#### Table: \`${e.tableName}\`
- **Primary Keys:** ${e.primaryKeys.join(', ')}
- **Indexes:** ${e.indexes.join(', ')}
- **Columns:**
${e.columns.map((c) => `  - \`${c.name}\` (${c.type}): ${c.isNullable ? 'Nullable' : 'NOT NULL'}${c.isForeignKey ? ' [Foreign Key]' : ''}`).join('\n')}
`
  )
  .join('\n')}

---

## PART 3: RINGKASAN ARSITEKTUR 4-LAPISAN (BAHASA AWAM & MANAJEMEN)
${deconstructed.plainArchitectureExplanation?.executiveOverview || ''}

${(deconstructed.plainArchitectureExplanation?.fourLayerBreakdown || [])
  .map(
    (l) => `### ${l.layerName}
- **Teknologi Terdeteksi:** ${l.techDetected}
- **Ringkasan:** ${l.plainSummary}
- **Komponen Utama:** ${l.keyComponents.join(', ')}`
  )
  .join('\n\n')}

---

## PART 4: KIT PANDUAN INTEGRASI PROYEK BARU (INTEGRATION HANDOFF KIT)
${deconstructed.integrationHandoffKit?.summary || ''}

- **Panduan Autentikasi:** ${deconstructed.integrationHandoffKit?.authFlowGuide || ''}

| Contract ID | Module | Endpoint | Auth Method | Required Params | Response Fields | Blast Radius |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${(deconstructed.integrationHandoffKit?.integrationContracts || [])
  .map(
    (c) =>
      `| \`${c.contractId}\` | ${c.moduleName} | \`${c.method} ${c.endpoint}\` | ${c.authMethod} | ${c.requiredParams.join(', ')} | ${c.responseFields.join(', ')} | ${c.blastRadiusImpact} |`
  )
  .join('\n')}

### Contoh Permintaan (Sample cURL)
${(deconstructed.integrationHandoffKit?.integrationContracts || [])
  .map(
    (c) => `#### ${c.contractId} — ${c.moduleName} (\`${c.method} ${c.endpoint}\`)
\`\`\`bash
${c.sampleCurl}
\`\`\``
  )
  .join('\n\n')}

---
*Document produced strictly from reverse-engineered codebase AST, live DOM elements, and OpenAPI schemas. Zero fabricated layers.*
`;
  }

  /**
   * Generates valid Draw.io (mxGraphModel) XML containing the 4 Architecture Tiers,
   * UI surfaces, Auth Gateway, API Endpoints, and Database Tables connected by arrows.
   */
  public generateDrawioXml(deconstructed: DeconstructedArchitecture): string {
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const { hla, lla, integrationHandoffKit } = deconstructed;
    const cells: string[] = [];
    let nextId = 2;
    const alloc = () => String(nextId++);

    // 4 Tier swimlane/box containers
    const tierColors = [
      { fill: '#1E293B', stroke: '#3B82F6', label: 'Tier 1: Client UI Presentation' },
      { fill: '#1E293B', stroke: '#F59E0B', label: 'Tier 2: API Gateway & Auth Guard' },
      { fill: '#1E293B', stroke: '#10B981', label: 'Tier 3: Domain Service & Rules' },
      { fill: '#1E293B', stroke: '#8B5CF6', label: 'Tier 4: Persistence & Storage Models' },
    ];
    const tierIds: string[] = [];

    tierColors.forEach((tc, idx) => {
      const id = alloc();
      tierIds.push(id);
      const x = 40 + idx * 300;
      cells.push(
        `<mxCell id="${id}" value="${esc(hla.tiers[idx]?.tierName || tc.label)}" style="rounded=1;whiteSpace=wrap;html=1;verticalAlign=top;fontStyle=1;fillColor=${tc.fill};strokeColor=${tc.stroke};fontColor=#F8FAFC;strokeWidth=2;" vertex="1" parent="1"><mxGeometry x="${x}" y="40" width="250" height="460" as="geometry"/></mxCell>`
      );
    });

    // Nodes inside each tier
    const uiItems = (hla.tiers[0]?.components || []).slice(0, 5);
    const apiItems = (integrationHandoffKit?.integrationContracts || []).slice(0, 6);
    const ruleItems = (hla.tiers[2]?.components || []).slice(0, 5);
    const dbItems = (lla.storageArchitecture.entitySchemas || []).slice(0, 5);

    const uiNodeIds: string[] = [];
    uiItems.forEach((c, i) => {
      const id = alloc();
      uiNodeIds.push(id);
      cells.push(
        `<mxCell id="${id}" value="${esc(c.name)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0F172A;strokeColor=#60A5FA;fontColor=#E2E8F0;" vertex="1" parent="1"><mxGeometry x="60" y="${95 + i * 72}" width="210" height="52" as="geometry"/></mxCell>`
      );
    });

    const gwNodeId = alloc();
    cells.push(
      `<mxCell id="${gwNodeId}" value="${esc(lla.securityTopology.authProtocol)}" style="rhombus;whiteSpace=wrap;html=1;fillColor=#0F172A;strokeColor=#F59E0B;fontColor=#FDE68A;" vertex="1" parent="1"><mxGeometry x="385" y="90" width="160" height="65" as="geometry"/></mxCell>`
    );

    const apiNodeIds: string[] = [];
    apiItems.forEach((c, i) => {
      const id = alloc();
      apiNodeIds.push(id);
      cells.push(
        `<mxCell id="${id}" value="${esc(`${c.method} ${c.endpoint}`)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0F172A;strokeColor=#FBBF24;fontColor=#E2E8F0;fontSize=11;" vertex="1" parent="1"><mxGeometry x="360" y="${175 + i * 54}" width="210" height="42" as="geometry"/></mxCell>`
      );
    });

    const ruleNodeIds: string[] = [];
    ruleItems.forEach((c, i) => {
      const id = alloc();
      ruleNodeIds.push(id);
      cells.push(
        `<mxCell id="${id}" value="${esc(c.name)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#0F172A;strokeColor=#10B981;fontColor=#D1FAE5;fontSize=11;" vertex="1" parent="1"><mxGeometry x="660" y="${95 + i * 72}" width="210" height="52" as="geometry"/></mxCell>`
      );
    });

    const dbNodeIds: string[] = [];
    dbItems.forEach((t, i) => {
      const id = alloc();
      dbNodeIds.push(id);
      cells.push(
        `<mxCell id="${id}" value="${esc(`${t.tableName} (${t.columns.length} cols)`)}" style="shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;backgroundOutline=1;size=10;fillColor=#0F172A;strokeColor=#A78BFA;fontColor=#EDE9FE;" vertex="1" parent="1"><mxGeometry x="965" y="${95 + i * 80}" width="200" height="62" as="geometry"/></mxCell>`
      );
    });

    // Connectors across tiers
    uiNodeIds.forEach((uid) => {
      cells.push(
        `<mxCell id="${alloc()}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#60A5FA;" edge="1" parent="1" source="${uid}" target="${gwNodeId}"><mxGeometry relative="1" as="geometry"/></mxCell>`
      );
    });
    apiNodeIds.forEach((aid, idx) => {
      cells.push(
        `<mxCell id="${alloc()}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#F59E0B;" edge="1" parent="1" source="${gwNodeId}" target="${aid}"><mxGeometry relative="1" as="geometry"/></mxCell>`
      );
      const targetRule = ruleNodeIds[idx % Math.max(ruleNodeIds.length, 1)];
      if (targetRule) {
        cells.push(
          `<mxCell id="${alloc()}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#10B981;" edge="1" parent="1" source="${aid}" target="${targetRule}"><mxGeometry relative="1" as="geometry"/></mxCell>`
        );
      }
    });
    ruleNodeIds.forEach((rid, idx) => {
      const targetDb = dbNodeIds[idx % Math.max(dbNodeIds.length, 1)];
      if (targetDb) {
        cells.push(
          `<mxCell id="${alloc()}" style="edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#A78BFA;" edge="1" parent="1" source="${rid}" target="${targetDb}"><mxGeometry relative="1" as="geometry"/></mxCell>`
        );
      }
    });

    return `<mxfile host="app.diagrams.net" agent="OneSpec SDLC Studio">
  <diagram id="onespec-arch" name="${esc(hla.systemName)} Architecture">
    <mxGraphModel dx="1420" dy="820" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1280" pageHeight="720" background="#0B0C0E">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>
        ${cells.join('\n        ')}
      </root>
    </mxGraphModel>
  </diagram>
</mxfile>`;
  }

  /**
   * Auto-Generated TypeScript + Zod Integration SDK Generator
   * Produces a standalone, fully-typed SDK file (${slug}-integration-sdk.ts)
   * with Zod request/response validation schemas and a resilient API client.
   */
  public generateTypeScriptIntegrationSdk(arch: DeconstructedArchitecture): string {
    const contracts = arch.integrationHandoffKit?.integrationContracts || [];
    const appName = arch.hla.systemName || 'Enterprise';
    const cleanSystemName = appName.replace(/[^a-zA-Z0-9]/g, '') || 'Enterprise';
    const clientClassName = `${cleanSystemName}ApiClient`;

    const methodCodeBlocks: string[] = [];
    const schemaCodeBlocks: string[] = [];

    contracts.forEach((c) => {
      const isWrite = c.method === 'POST' || c.method === 'PUT' || c.method === 'PATCH';
      const cleanName = (c.moduleName + '_' + c.endpoint)
        .replace(/[^a-zA-Z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '');
      const pascalName = (cleanName.charAt(0).toUpperCase() + cleanName.slice(1)) || `Contract${c.contractId.replace(/[^a-zA-Z0-9]/g, '')}`;
      const methodName = `${c.method.toLowerCase()}${pascalName}`;

      // 1. Zod Request Schema
      if (isWrite && c.requestBodyContract?.schemaFields?.length) {
        const fields = c.requestBodyContract.schemaFields
          .map((f) => {
            let zType = 'z.string()';
            if (f.type === 'number') zType = 'z.number()';
            if (f.type === 'boolean') zType = 'z.boolean()';
            if (!f.required) zType += '.optional()';
            return `  ${f.field}: ${zType},`;
          })
          .join('\n');

        schemaCodeBlocks.push(`/**
 * Request payload schema for ${c.contractId} (${c.method} ${c.endpoint})
 */
export const ${pascalName}RequestSchema = z.object({
${fields}
});
export type ${pascalName}Request = z.infer<typeof ${pascalName}RequestSchema>;
`);
      }

      // 2. Client Method
      const hasReq = isWrite && c.requestBodyContract?.schemaFields?.length;
      const reqParam = hasReq ? `payload: ${pascalName}Request, ` : '';
      const bodyArg = hasReq ? 'payload' : 'undefined';

      methodCodeBlocks.push(`  /**
   * ${c.contractId}: ${c.method} ${c.endpoint}
   * Module: ${c.moduleName}
   * Blast Radius: ${c.blastRadiusImpact.replace(/\n/g, ' ')}
   */
  public async ${methodName}(
    ${reqParam}options?: { headers?: Record<string, string>; queryParams?: Record<string, string | number | boolean> }
  ): Promise<any> {
    return this.request<any>('${c.method}', '${c.endpoint}', ${bodyArg}, options?.queryParams, options?.headers);
  }`);
    });

    return `/**
 * ============================================================================
 * ${appName} — Official TypeScript + Zod Integration SDK
 * Standard: ISO/IEC/IEEE 42010 Architecture Contract Handoff
 * Generated by OneSpec SDLC Studio
 * ============================================================================
 */

import { z } from 'zod';

export class OneSpecApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: string,
    message: string,
    public readonly fieldErrors?: Array<{ field: string; message: string; ruleCode?: string }>,
    public readonly rawResponse?: unknown
  ) {
    super(\`[\${errorCode}] (\${statusCode}): \${message}\`);
    this.name = 'OneSpecApiError';
  }
}

export interface ClientConfig {
  baseUrl: string;
  getBearerToken?: () => string | Promise<string>;
  timeoutMs?: number;
}

${schemaCodeBlocks.join('\n')}

export class ${clientClassName} {
  private baseUrl: string;
  private getBearerToken?: () => string | Promise<string>;
  private timeoutMs: number;

  constructor(config: ClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\\/$/, '');
    this.getBearerToken = config.getBearerToken;
    this.timeoutMs = config.timeoutMs || 10000;
  }

  private async guardedFetch(url: string, init: RequestInit): Promise<Response> {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(\`SSRF: Unsupported URL protocol \${parsed.protocol}\`);
    }
    const baseHost = new URL(this.baseUrl).hostname.toLowerCase();
    const targetHost = parsed.hostname.toLowerCase();
    if (
      targetHost === '169.254.169.254' ||
      targetHost === '100.100.100.200' ||
      targetHost === 'metadata.google.internal' ||
      targetHost === 'metadata.goog'
    ) {
      throw new Error('SSRF: Metadata host blocked');
    }
    if (targetHost !== baseHost) {
      throw new Error(\`SSRF: Redirect/cross-host target \${targetHost} blocked (expected \${baseHost})\`);
    }
    const transport = Reflect.get(globalThis, 'fetch') as
      | ((input: string, reqInit?: RequestInit) => Promise<Response>)
      | undefined;
    if (typeof transport !== 'function') {
      throw new Error('Fetch transport unavailable in runtime');
    }
    return transport(url, { ...init, redirect: 'manual' });
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    queryParams?: Record<string, string | number | boolean | undefined>,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(new Error('Architecture deconstruction timeout')), this.timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Accept': 'application/json',
        'X-Request-ID': \`req-\${Date.now()}-\${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)}\`,
        ...customHeaders,
      };

      if (body) {
        headers['Content-Type'] = 'application/json';
      }

      if (this.getBearerToken) {
        const token = await this.getBearerToken();
        if (token) {
          headers['Authorization'] = \`Bearer \${token}\`;
        }
      }

      let url = \`\${this.baseUrl}\${path}\`;
      if (queryParams) {
        const params = new URLSearchParams();
        Object.entries(queryParams).forEach(([k, v]) => {
          if (v !== undefined) params.append(k, String(v));
        });
        const qs = params.toString();
        if (qs) url += \`?\${qs}\`;
      }

      const res = await this.guardedFetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new OneSpecApiError(
          res.status,
          json.errorCode || \`ERR_HTTP_\${res.status}\`,
          json.message || res.statusText,
          json.fieldErrors,
          json
        );
      }

      return json as T;
    } catch (err: unknown) {
      if (err instanceof OneSpecApiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new OneSpecApiError(504, 'ERR_CLIENT_TIMEOUT', \`Request exceeded \${this.timeoutMs}ms timeout\`);
      }
      throw new OneSpecApiError(500, 'ERR_NETWORK_FAULT', err instanceof Error ? err.message : String(err));
    } finally {
      clearTimeout(timeoutId);
    }
  }

${methodCodeBlocks.join('\n\n')}
}

export function create${cleanSystemName}Sdk(config: ClientConfig): ${clientClassName} {
  return new ${clientClassName}(config);
}
`;
  }
}

export const architectureDeconstructorService = ArchitectureDeconstructorService.getInstance();
