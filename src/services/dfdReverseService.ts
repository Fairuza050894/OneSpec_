/**
 * OneSpec SDLC Workbench - Reverse Data Flow Diagram (DFD Level 0/1/2) Engine
 * Standards:
 * - IEEE Std 1016-2009 (Standard for Information Technology - Systems Design - Software Design Descriptions)
 * - ISO/IEC 19510 / Gane-Sarson & Yourdon Data Flow Diagram Notation
 * - UU PDP No. 27/2022 Pasal 35 (Data Transfer & Sensitive PII Egress Audit)
 */

import type {
  DiscoveredApiEndpoint,
  DatabaseErdTable,
  ValidationRuleContract,
  BrdMatrixRow,
  CrawledModuleSummary,
} from '@/types/sdlc';
export type DfdLevel = 'LEVEL_0' | 'LEVEL_1' | 'LEVEL_2';
export type DfdNodeType = 'EXTERNAL_ENTITY' | 'PROCESS' | 'DATA_STORE';
export type PiiClassification = 'PII_CRITICAL' | 'PII_STANDARD' | 'OPERATIONAL';

export interface DfdNode {
  id: string; // e.g. ENT-01, PROC-1.0, DS-01
  name: string;
  type: DfdNodeType;
  level: DfdLevel;
  description: string;
  systemOwner?: string;
  piiFlag?: boolean;
}

export interface DfdDataFlow {
  id: string; // e.g. FLOW-01
  fromNodeId: string;
  toNodeId: string;
  dataLabel: string;
  dataAttributes: string[];
  piiClassification: PiiClassification;
  isEncrypted: boolean;
  protocol: string;
}

export interface DfdModelLevel {
  level: DfdLevel;
  title: string;
  description: string;
  nodes: DfdNode[];
  flows: DfdDataFlow[];
}

export interface ReverseDfdResult {
  level0: DfdModelLevel;
  level1: DfdModelLevel;
  level2: DfdModelLevel;
  totalProcesses: number;
  totalDataStores: number;
  totalExternalEntities: number;
  piiFlowsCount: number;
  generatedAt: string;
}

export interface ReverseDfdParams {
  appName?: string;
  targetUrl: string;
  apiEndpoints: DiscoveredApiEndpoint[];
  databaseTables: DatabaseErdTable[];
  validationRules: ValidationRuleContract[];
  businessRules: BrdMatrixRow[];
  discoveredModules?: CrawledModuleSummary[];
  systemIr?: import('@/types/systemIr').SystemIR;
}

export function classifyPii(attrs: string[]): PiiClassification {
  const criticalRegex = /nik|ktp|password|secret|credit|card|cvv|token/i;
  const standardRegex = /email|phone|name|address|gender|dob|birth/i;

  if (attrs.some((a) => criticalRegex.test(a))) return 'PII_CRITICAL';
  if (attrs.some((a) => standardRegex.test(a))) return 'PII_STANDARD';
  return 'OPERATIONAL';
}

export class DfdReverseService {
  private static instance: DfdReverseService;

  private constructor() {}

  public static getInstance(): DfdReverseService {
    if (!DfdReverseService.instance) {
      DfdReverseService.instance = new DfdReverseService();
    }
    return DfdReverseService.instance;
  }

  /**
   * Helper to categorize data attributes into PII classifications
   */
  public classifyPii(attrs: string[]): PiiClassification {
    return classifyPii(attrs);
  }

  /**
   * Synthesize DFD Level 0, Level 1, and Level 2 from active codebase artifacts
   */
  public generateReverseDfd(params: ReverseDfdParams): ReverseDfdResult {
    const {
      appName = 'Active Application',
      targetUrl,
      apiEndpoints = [],
      databaseTables = [],
      validationRules = [],
      businessRules = [],
      discoveredModules = [],
    } = params;
    if (params.systemIr) {
      // Lazy load to prevent circular module evaluation
      const { projectDfdFromSystemIr } = require('./architecture/irProjector');
      return projectDfdFromSystemIr(params.systemIr);
    }

    const isHttps = targetUrl.startsWith('https://');
    const ingressProtocol = isHttps ? 'HTTPS (TLS version not inspected)' : 'HTTP (not encrypted)';
    const inputFields = validationRules.map((v) => v.fieldName).filter(Boolean);
    const responseFields = Array.from(
      new Set(
        apiEndpoints.flatMap((ep) =>
          ep.responseSchemas && typeof ep.responseSchemas === 'object'
            ? Object.keys(ep.responseSchemas)
            : []
        )
      )
    );

    let targetHost = '';
    try {
      targetHost = new URL(targetUrl).hostname.toLowerCase();
    } catch {}
    const thirdPartyGroups = new Map<string, DiscoveredApiEndpoint[]>();
    for (const ep of apiEndpoints) {
      let host = '';
      try {
        host = ep.hostOrigin ? new URL(ep.hostOrigin).hostname.toLowerCase() : '';
      } catch {}
      const isExternal = Boolean(ep.isThirdParty || (host && targetHost && host !== targetHost));
      if (!isExternal) continue;
      const key = host || 'unknown-external-host';
      const list = thirdPartyGroups.get(key) || [];
      list.push(ep);
      thirdPartyGroups.set(key, list);
    }

    // =========================================================================
    // 1. DFD LEVEL 0: CONTEXT DIAGRAM (Observed boundary only)
    // =========================================================================
    const l0Nodes: DfdNode[] = [
      {
        id: 'ENT-USER',
        name: 'Client / End User',
        type: 'EXTERNAL_ENTITY',
        level: 'LEVEL_0',
        description: 'Client surface inferred from observed UI routes and controls.',
      },
      {
        id: 'PROC-0.0',
        name: `${appName} System (Observed Boundary)`,
        type: 'PROCESS',
        level: 'LEVEL_0',
        description: `Observed target scope at ${targetUrl}. Internal implementation details are not asserted without source or live schema evidence.`,
      },
    ];

    const l0Flows: DfdDataFlow[] = [
      {
        id: 'FLOW-L0-1',
        fromNodeId: 'ENT-USER',
        toNodeId: 'PROC-0.0',
        dataLabel: 'Observed client input fields',
        dataAttributes: inputFields.length > 0 ? inputFields : ['NOT_OBSERVED'],
        piiClassification: classifyPii(inputFields),
        isEncrypted: isHttps,
        protocol: ingressProtocol,
      },
      {
        id: 'FLOW-L0-2',
        fromNodeId: 'PROC-0.0',
        toNodeId: 'ENT-USER',
        dataLabel: 'HTTP response payload',
        dataAttributes: responseFields.length > 0 ? responseFields : ['NOT_OBSERVED'],
        piiClassification: classifyPii(responseFields),
        isEncrypted: isHttps,
        protocol: ingressProtocol,
      },
    ];

    let gatewayIdx = 0;
    for (const [host, eps] of thirdPartyGroups.entries()) {
      gatewayIdx += 1;
      const gwId = `ENT-EXT-${gatewayIdx}`;
      l0Nodes.push({
        id: gwId,
        name: `External system: ${host}`,
        type: 'EXTERNAL_ENTITY',
        level: 'LEVEL_0',
        description: `Observed third-party API target(s): ${eps.map((e) => `${e.method} ${e.path}`).join(', ')}. Business role is not inferred.`,
      });
      l0Flows.push({
        id: `FLOW-L0-EXT-${gatewayIdx}`,
        fromNodeId: 'PROC-0.0',
        toNodeId: gwId,
        dataLabel: `Observed third-party request to ${host}`,
        dataAttributes: Array.from(
          new Set(
            eps.flatMap((e) => [
              ...Object.keys(e.queryParameters || {}),
              ...Object.keys((e.requestBodySchema as any)?.properties || {}),
            ])
          )
        ).slice(0, 20) || ['NOT_OBSERVED'],
        piiClassification: classifyPii(
          eps.flatMap((e) => [
            ...Object.keys(e.queryParameters || {}),
            ...Object.keys((e.requestBodySchema as any)?.properties || {}),
          ])
        ),
        isEncrypted: Boolean(eps.every((e) => (e.hostOrigin || '').startsWith('https://'))),
        protocol: 'Outbound HTTP(S) target observed; transport details not verified',
      });
    }

    // =========================================================================
    // 2. DFD LEVEL 1: PROCESS DECOMPOSITION (from observed modules/APIs)
    // =========================================================================
    const l1Nodes: DfdNode[] = [
      {
        id: 'ENT-USER-L1',
        name: 'End User / Ingress Agent',
        type: 'EXTERNAL_ENTITY',
        level: 'LEVEL_1',
        description: 'Client issuing requests to the observed application surface.',
      },
    ];
    const l1Flows: DfdDataFlow[] = [];

    interface ProcessBucket {
      id: string;
      name: string;
      description: string;
      inputNames: string[];
      apiPaths: string[];
      tables: string[];
    }
    const processes: ProcessBucket[] = [];

    if (discoveredModules.length > 0) {
      discoveredModules.forEach((mod, idx) => {
        processes.push({
          id: `PROC-${idx + 1}.0`,
          name: `${idx + 1}.0: ${mod.moduleName}`,
          description: `Observed route ${mod.pagePath} with ${mod.inputs.length} input(s) and ${mod.apis.length} API interaction(s).`,
          inputNames: mod.inputs.map((i) => i.name).filter(Boolean),
          apiPaths: mod.apis.map((a) => a.path),
          tables: (mod.tables || []).map((t) => t.tableName),
        });
      });
    } else if (apiEndpoints.length > 0) {
      const grouped = new Map<string, DiscoveredApiEndpoint[]>();
      for (const ep of apiEndpoints) {
        const segments = ep.path.split('/').filter(Boolean);
        const key = segments[0] === 'api' ? segments[2] || segments[1] || 'root' : segments[0] || 'root';
        const list = grouped.get(key) || [];
        list.push(ep);
        grouped.set(key, list);
      }
      Array.from(grouped.entries()).forEach(([key, eps], idx) => {
        const fields = Array.from(
          new Set(
            eps.flatMap((e) => [
              ...Object.keys(e.queryParameters || {}),
              ...Object.keys((e.requestBodySchema as any)?.properties || {}),
            ])
          )
        );
        processes.push({
          id: `PROC-${idx + 1}.0`,
          name: `${idx + 1}.0: ${key} API group`,
          description: `Observed API group inferred from route prefix "${key}" (${eps.map((e) => `${e.method} ${e.path}`).join(', ')}). Internal ownership is not inferred.`,
          inputNames: fields,
          apiPaths: eps.map((e) => e.path),
          tables: [],
        });
      });
    } else {
      processes.push({
        id: 'PROC-1.0',
        name: `1.0: ${appName} System Scope (not decomposed)`,
        description: 'No module or API evidence was discovered, so internal processes are not asserted.',
        inputNames: inputFields,
        apiPaths: [],
        tables: [],
      });
    }

    for (const proc of processes) {
      l1Nodes.push({
        id: proc.id,
        name: proc.name,
        type: 'PROCESS',
        level: 'LEVEL_1',
        description: proc.description,
      });
      l1Flows.push({
        id: `FLOW-L1-${l1Flows.length + 1}`,
        fromNodeId: 'ENT-USER-L1',
        toNodeId: proc.id,
        dataLabel: `${proc.name} observed input`,
        dataAttributes: proc.inputNames.length > 0 ? proc.inputNames : ['NOT_OBSERVED'],
        piiClassification: classifyPii(proc.inputNames),
        isEncrypted: isHttps,
        protocol: ingressProtocol,
      });
    }

    databaseTables.forEach((tbl, tIdx) => {
      const dsId = `DS-${String(tIdx + 1).padStart(2, '0')}`;
      const colNames = tbl.columns.map((c) => c.name);
      const isPayloadModel = tbl.kind === 'API_PAYLOAD_MODEL';
      l1Nodes.push({
        id: dsId,
        name: `${isPayloadModel ? 'Payload model' : 'Data store'} ${tIdx + 1}: ${tbl.tableName}`,
        type: 'DATA_STORE',
        level: 'LEVEL_1',
        description: isPayloadModel
          ? `Inferred API payload/UI model with ${tbl.columns.length} field(s) (${colNames.join(', ')}). Physical database persistence is not verified.`
          : `Observed schema table with ${tbl.columns.length} column(s) (${colNames.join(', ')}); provenance: ${tbl.provenance || 'not recorded'}.`,
        piiFlag: classifyPii(colNames) !== 'OPERATIONAL',
      });

      const tableWords = tbl.tableName
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3);
      const linkedProcesses = processes.filter((proc) => {
        if (proc.tables.some((t) => t.toLowerCase() === tbl.tableName.toLowerCase())) return true;
        const haystack = `${proc.name} ${proc.apiPaths.join(' ')}`.toLowerCase();
        return tableWords.some((w) => haystack.includes(w));
      });
      for (const proc of linkedProcesses) {
        l1Flows.push({
          id: `FLOW-L1-${l1Flows.length + 1}`,
          fromNodeId: proc.id,
          toNodeId: dsId,
          dataLabel: `Observed/inferred field set for ${tbl.tableName}`,
          dataAttributes: colNames,
          piiClassification: classifyPii(colNames),
          isEncrypted: isHttps,
          protocol: isPayloadModel ? 'Schema inferred from API/UI payload (transport not verified)' : 'Database protocol not observed',
        });
      }
    });

    // =========================================================================
    // 3. DFD LEVEL 2: Not asserted without sub-process evidence
    // =========================================================================
    const l2Nodes: DfdNode[] = [];
    const l2Flows: DfdDataFlow[] = [];

    const allFlows = [...l0Flows, ...l1Flows, ...l2Flows];
    const piiFlowsCount = allFlows.filter((f) => f.piiClassification === 'PII_CRITICAL' || f.piiClassification === 'PII_STANDARD').length;

    return {
      level0: {
        level: 'LEVEL_0',
        title: 'DFD Level 0: Observed Context Diagram',
        description: 'Observed external actor and system boundary. Third-party entities appear only when an external target is observed.',
        nodes: l0Nodes,
        flows: l0Flows,
      },
      level1: {
        level: 'LEVEL_1',
        title: 'DFD Level 1: Evidence-Based Process & Data Store Map',
        description: 'Processes and data stores derived from discovered modules, APIs, and schema models; relationships are marked observed or inferred.',
        nodes: l1Nodes,
        flows: l1Flows,
      },
      level2: {
        level: 'LEVEL_2',
        title: 'DFD Level 2: Not Asserted (Evidence Unavailable)',
        description: 'No sub-process decomposition is asserted because no verified internal control-flow or storage-lock evidence was collected.',
        nodes: l2Nodes,
        flows: l2Flows,
      },
      totalProcesses: l0Nodes.filter((n) => n.type === 'PROCESS').length + l1Nodes.filter((n) => n.type === 'PROCESS').length + l2Nodes.filter((n) => n.type === 'PROCESS').length,
      totalDataStores: l1Nodes.filter((n) => n.type === 'DATA_STORE').length + l2Nodes.filter((n) => n.type === 'DATA_STORE').length,
      totalExternalEntities: l0Nodes.filter((n) => n.type === 'EXTERNAL_ENTITY').length,
      piiFlowsCount,
      generatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generates formal IEEE 1016 Data Design Markdown Documentation
   */
  public generateDfdDocumentation(appName: string, result: ReverseDfdResult): string {
    return `# ${appName} — IEEE Std 1016 Data Design & Gane-Sarson Data Flow Specification
**System Boundary:** \`${appName}\`
**Standards:** IEEE Std 1016-2009 (Software Design Description) & ISO/IEC 19510
**Audit Focus:** UU PDP No. 27/2022 Pasal 35 (Data Flow & Egress Integrity)
**Generated At:** ${result.generatedAt}

---

## 1. DFD Level 0: System Context Diagram
${result.level0.description}

### External Entities & Black-Box Processes
| Element ID | Type | Element Name | Responsibility / Description |
| :--- | :--- | :--- | :--- |
${result.level0.nodes.map((n) => `| \`${n.id}\` | **${n.type}** | ${n.name} | ${n.description} |`).join('\n')}

### Context Data Ingress & Egress Flows
| Flow ID | From $\to$ To | Data Label | Data Attributes | Protocol | PII Classification |
| :--- | :--- | :--- | :--- | :--- | :--- |
${result.level0.flows.map((f) => `| \`${f.id}\` | \`${f.fromNodeId}\` $\\to$ \`${f.toNodeId}\` | **${f.dataLabel}** | \`${f.dataAttributes.join(', ')}\` | \`${f.protocol}\` | \`${f.piiClassification}\` |`).join('\n')}

---

## 2. DFD Level 1: Subsystem Process Decomposition (Gane-Sarson)
${result.level1.description}

### Processes & Physical Data Stores
| Element ID | Type | Element Name | Subsystem Responsibility | Data Store PII Flag |
| :--- | :--- | :--- | :--- | :--- |
${result.level1.nodes.map((n) => `| \`${n.id}\` | **${n.type}** | ${n.name} | ${n.description} | \`${n.piiFlag ? 'PII_SENSITIVE' : 'NO_PII'}\` |`).join('\n')}

### Decomposed Data Transformations
| Flow ID | Source $\to$ Target | Data Attributes | Security Protocol | PII Sensitivity |
| :--- | :--- | :--- | :--- | :--- |
${result.level1.flows.map((f) => `| \`${f.id}\` | \`${f.fromNodeId}\` $\\to$ \`${f.toNodeId}\` | \`${f.dataAttributes.join(', ')}\` | \`${f.protocol}\` | \`${f.piiClassification}\` |`).join('\n')}

---

## 3. DFD Level 2: Sub-Process Detail (Asserted Only When Evidence Exists)
${result.level2.description}

### Granular Process Nodes
| Process ID | Name | System Responsibility |
| :--- | :--- | :--- |
${result.level2.nodes.map((n) => `| \`${n.id}\` | **${n.name}** | ${n.description} |`).join('\n')}

### Storage & Egress Data Flows
| Flow ID | Path | Attributes | Protocol | Classification |
| :--- | :--- | :--- | :--- | :--- |
${result.level2.flows.map((f) => `| \`${f.id}\` | \`${f.fromNodeId}\` $\\to$ \`${f.toNodeId}\` | \`${f.dataAttributes.join(', ')}\` | \`${f.protocol}\` | \`${f.piiClassification}\` |`).join('\n')}

---
*Generated deterministically by OneSpec SDLC Studio compliant with IEEE 1016 & ISO/IEC 19510.*
`;
  }
}

export const dfdReverseService = DfdReverseService.getInstance();
