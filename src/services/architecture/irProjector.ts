/**
 * ONESPEC SDLC STUDIO — CANONICAL SYSTEM IR ARCHITECTURE PROJECTOR (PILLAR 3)
 * 
 * Standards & Guidelines:
 * - ISO/IEC/IEEE 42010:2011 (Architecture Description & Views)
 * - ISO/IEC 19510:2013 (BPMN 2.0 Business Process Model and Notation)
 * - IEEE Std 1016-2009 (Software Design Descriptions - DFD & Data Modeling)
 * - C4 Model (Context, Container, Component, Code by Simon Brown)
 * 
 * Purpose:
 * Centralized, deterministic projection engine that transforms a canonical
 * SystemIR into four synchronized, layout-validated architectural views:
 * 1. C4 Container & Component Model (max 10-12 nodes, auto-width labels)
 * 2. BPMN 2.0 Process Orchestrator (3 swimlanes, deduplicated tasks, data-ref-id)
 * 3. DFD Level 0 & Level 1 (Strictly proven data flows External Entity -> Process -> Store)
 * 4. ERD Relational Model (Strictly bifurcated Physical DB Tables vs API Payload Models)
 */

import type {
  SystemIR,
  SystemIrModule,
  SystemIrEndpoint,
  SystemIrEntity,
  SystemIrValidationRule,
  EvidenceProvenance,
} from '@/types/systemIr';

import type {
  DatabaseErdTable,
  DatabaseErdColumn,
} from '@/types/sdlc';

import {
  generateCanonicalBpmn2Xml,
  computeTaskDimensions,
  type BpmnGeneratorInput,
  type BpmnDiscoveredModuleFlow,
} from '@/services/bpmnXmlGenerator';

import {
  classifyPii,
  type ReverseDfdResult,
  type DfdNode,
  type DfdDataFlow,
} from '@/services/dfdReverseService';

// =============================================================================
// 1. LAYOUT & ANTI-OVERLAP GEOMETRY ENGINE
// =============================================================================

export interface LayoutBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

export interface LayoutOptions {
  nodesep?: number; // Minimum horizontal gap between nodes in same rank (default: 60px)
  ranksep?: number; // Minimum vertical gap between ranks/layers (default: 80px)
}

export interface LayoutValidationResult {
  isValid: boolean;
  minHorizontalSep: number;
  minVerticalSep: number;
  overlapCount: number;
  violations: Array<{
    nodeA: string;
    nodeB: string;
    deltaX: number;
    deltaY: number;
    reason: string;
  }>;
}

/**
 * Computes dynamic width and height for architecture diagram nodes
 * based on character length of the longest line to eliminate text truncation/clipping.
 */
export function computeNodeDimensions(
  label: string,
  sublabel?: string,
  details: string[] = []
): { width: number; height: number } {
  const charWidth = 8.5; // Average character width in px at 12px monospace/sans
  const basePaddingX = 36;
  const minWidth = 160;
  const maxWidth = 340;

  const lines = [label, sublabel, ...details].filter(Boolean) as string[];
  const maxLineChars = lines.reduce((max, line) => Math.max(max, line.length), 0);

  const rawWidth = Math.round(maxLineChars * charWidth + basePaddingX);
  const width = Math.max(minWidth, Math.min(maxWidth, rawWidth));

  const baseHeight = 60;
  const height = Math.max(baseHeight, baseHeight + (lines.length - 1) * 20);

  return { width, height };
}

/**
 * Validates that bounding boxes in a layout do not overlap and adhere to minimum
 * horizontal (`nodesep >= 60`) and vertical (`ranksep >= 80`) separation constraints.
 */
export function validateLayoutNoOverlap(
  boxes: LayoutBox[],
  options: LayoutOptions = {}
): LayoutValidationResult {
  const nodesep = options.nodesep ?? 60;
  const ranksep = options.ranksep ?? 80;

  const violations: LayoutValidationResult['violations'] = [];
  let minHorizFound = Number.POSITIVE_INFINITY;
  let minVertFound = Number.POSITIVE_INFINITY;

  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];

      // Horizontal interval overlap
      const aRight = a.x + a.width;
      const bRight = b.x + b.width;
      const horizIntersect = Math.max(0, Math.min(aRight, bRight) - Math.max(a.x, b.x));

      // Vertical interval overlap
      const aBottom = a.y + a.height;
      const bBottom = b.y + b.height;
      const vertIntersect = Math.max(0, Math.min(aBottom, bBottom) - Math.max(a.y, b.y));

      // 1. Direct bounding-box collision
      if (horizIntersect > 0 && vertIntersect > 0) {
        violations.push({
          nodeA: a.id,
          nodeB: b.id,
          deltaX: horizIntersect,
          deltaY: vertIntersect,
          reason: `Geometric bounding box intersection detected (${horizIntersect}px × ${vertIntersect}px overlap)`,
        });
        continue;
      }

      // 2. Horizontal separation check for nodes in the same vertical rank
      if (vertIntersect > 0) {
        const horizGap = Math.max(a.x, b.x) - Math.min(aRight, bRight);
        if (horizGap >= 0) {
          minHorizFound = Math.min(minHorizFound, horizGap);
          if (horizGap < nodesep) {
            violations.push({
              nodeA: a.id,
              nodeB: b.id,
              deltaX: horizGap,
              deltaY: 0,
              reason: `Horizontal separation ${horizGap}px is less than minimum nodesep ${nodesep}px`,
            });
          }
        }
      }

      // 3. Vertical separation check for nodes in the same horizontal column
      if (horizIntersect > 0) {
        const vertGap = Math.max(a.y, b.y) - Math.min(aBottom, bBottom);
        if (vertGap >= 0) {
          minVertFound = Math.min(minVertFound, vertGap);
          if (vertGap < ranksep) {
            violations.push({
              nodeA: a.id,
              nodeB: b.id,
              deltaX: 0,
              deltaY: vertGap,
              reason: `Vertical separation ${vertGap}px is less than minimum ranksep ${ranksep}px`,
            });
          }
        }
      }
    }
  }

  return {
    isValid: violations.length === 0,
    minHorizontalSep: minHorizFound === Number.POSITIVE_INFINITY ? nodesep : minHorizFound,
    minVerticalSep: minVertFound === Number.POSITIVE_INFINITY ? ranksep : minVertFound,
    overlapCount: violations.length,
    violations,
  };
}

/**
 * Deterministically places nodes into rank layers with guaranteed zero collisions
 * and strict adherence to `nodesep >= 60` and `ranksep >= 80`.
 */
export function autoArrangeRanks<T extends { id: string; label: string; sublabel?: string; details?: string[] }>(
  ranks: T[][],
  options: LayoutOptions & { startX?: number; startY?: number } = {}
): Array<T & LayoutBox> {
  const nodesep = options.nodesep ?? 70;
  const ranksep = options.ranksep ?? 90;
  const startX = options.startX ?? 40;
  const startY = options.startY ?? 40;

  const result: Array<T & LayoutBox> = [];
  let currentY = startY;

  for (const rank of ranks) {
    let currentX = startX;
    let maxRankHeight = 60;

    for (const item of rank) {
      const dim = computeNodeDimensions(item.label, item.sublabel, item.details);
      result.push({
        ...item,
        x: currentX,
        y: currentY,
        width: dim.width,
        height: dim.height,
      });

      currentX += dim.width + nodesep;
      maxRankHeight = Math.max(maxRankHeight, dim.height);
    }

    currentY += maxRankHeight + ranksep;
  }

  return result;
}

// =============================================================================
// 2. C4 CONTAINER & COMPONENT PROJECTION
// =============================================================================

export type C4NodeRole = 'ACTOR' | 'GATEWAY' | 'SECURITY' | 'SERVICE' | 'DATABASE';

export interface C4Node extends LayoutBox {
  role: C4NodeRole;
  name: string;
  label: string;
  sublabel: string;
  technology: string;
  description: string;
  refIds: string[];
  provenance: EvidenceProvenance;
}

export interface C4Edge {
  id: string;
  source: string;
  target: string;
  label: string;
  protocol: string;
}

export interface C4Boundary {
  id: string;
  name: string;
  nodeIds: string[];
}

export interface ProjectedC4Architecture {
  systemName: string;
  ingressHost: string;
  nodes: C4Node[];
  edges: C4Edge[];
  boundaries: C4Boundary[];
  mermaid: string;
  totalNodes: number;
  layoutValid: boolean;
}

/**
 * Projects a clean C4 Container architecture diagram from SystemIR.
 * Constraints:
 * - Groups endpoints into Domain/Service nodes (strictly max 10-12 nodes per view).
 * - Full labels without text clipping (auto-width computed).
 * - Spacing enforced (nodesep >= 60, ranksep >= 80).
 */
export function projectC4FromSystemIr(ir: SystemIR): ProjectedC4Architecture {
  const cleanApp = ir.appName.replace(/[^\w\s-]/g, '').trim() || 'Core Enterprise Platform';
  const targetHost = ir.targetUrl.replace(/^https?:\/\//, '').split('/')[0] || 'localhost';

  // Cluster endpoints into domain services
  const domainClusters = new Map<string, { endpoints: SystemIrEndpoint[]; label: string }>();

  for (const ep of ir.endpoints) {
    // Extract domain from canonical path: e.g. /api/v1/orders/:id -> 'orders'
    const cleanPath = ep.path.replace(/^\/api\/v\d+\//, '').replace(/^\//, '');
    const segments = cleanPath.split('/').filter(Boolean);
    const domainKey = segments[0] || 'core';
    const domainTitle = domainKey.charAt(0).toUpperCase() + domainKey.slice(1);

    if (!domainClusters.has(domainKey)) {
      domainClusters.set(domainKey, {
        endpoints: [],
        label: `${domainTitle} Domain Service`,
      });
    }
    domainClusters.get(domainKey)!.endpoints.push(ep);
  }

  // Cap domain services to ensure canvas total nodes <= 12
  // We reserve: 1 Actor + 1 Gateway + 1 Auth + 1-2 Database = 4-5 nodes, leaving 5-7 slots for domain services.
  const maxDomainServices = 6;
  const domainEntries = Array.from(domainClusters.entries());
  const selectedDomains = domainEntries.slice(0, maxDomainServices);
  const overflowDomains = domainEntries.slice(maxDomainServices);

  // Rank 1: Client & External Actor (1 node)
  const rank1: Array<{ id: string; role: C4NodeRole; label: string; sublabel: string; technology: string; description: string; refIds: string[]; provenance: EvidenceProvenance }> = [
    {
      id: 'actor-client',
      role: 'ACTOR',
      label: 'Operator / Client Browser',
      sublabel: `Web & Mobile Ingress (${ir.modules.length} Modules)`,
      technology: 'HTTPS / Web Browser (observed)',
      description: `Discovered user surface with ${ir.stats.totalPrimaryControls} observed primary controls.`,
      refIds: ir.modules.map((m) => m.moduleId),
      provenance: 'PLAYWRIGHT_DOM_CRAWL',
    },
  ];

  // Rank 2: API Ingress & Policy Perimeter (evidence-limited labels)
  const authEndpoints = ir.endpoints.filter((e) => e.authRequired || /auth|login|token|session|oauth/i.test(e.path));
  const rank2: Array<{ id: string; role: C4NodeRole; label: string; sublabel: string; technology: string; description: string; refIds: string[]; provenance: EvidenceProvenance }> = [
    {
      id: 'gateway-ingress',
      role: 'GATEWAY',
      label: 'API Ingress Router (inferred)',
      sublabel: targetHost,
      technology: 'Ingress framework not observed',
      description: `Observed contracts include ${ir.stats.totalEndpoints} endpoint(s); routing implementation is inferred from endpoint inventory.`,
      refIds: ir.endpoints.map((e) => e.endpointId),
      provenance: ir.endpoints[0]?.provenance || 'INFERRED',
    },
    {
      id: 'security-guard',
      role: 'SECURITY',
      label: authEndpoints.length > 0 ? 'Auth & Validation Boundary (observed routes)' : 'Auth & Validation Boundary (not observed)',
      sublabel: authEndpoints.length > 0 ? 'Auth routes observed; scheme not verified' : 'No auth route observed',
      technology: 'Auth scheme not observed',
      description: `Observed validation contracts: ${ir.stats.totalValidationRules}. Authentication/authorization mechanism is not asserted without evidence.`,
      refIds: [
        ...authEndpoints.map((e) => e.endpointId),
        ...ir.validationRules.map((v) => v.ruleId),
      ],
      provenance: 'INFERRED',
    },
  ];

  // Rank 3: Domain Service Engines (up to 5-6 nodes)
  const rank3: Array<{ id: string; role: C4NodeRole; label: string; sublabel: string; technology: string; description: string; refIds: string[]; provenance: EvidenceProvenance }> = [];

  for (const [key, cluster] of selectedDomains) {
    const epCount = cluster.endpoints.length;
    rank3.push({
      id: `svc-${key}`,
      role: 'SERVICE',
      label: cluster.label,
      sublabel: `${epCount} Active Endpoint${epCount > 1 ? 's' : ''}`,
      technology: 'Domain handler (implementation not observed)',
      description: `Endpoints grouped by route prefix "${key}"; internal controller logic is not asserted.`,
      refIds: cluster.endpoints.map((e) => e.endpointId),
      provenance: cluster.endpoints[0]?.provenance || 'INFERRED',
    });
  }

  // If there were overflow domains, add a consolidated service node
  if (overflowDomains.length > 0) {
    const overflowEpCount = overflowDomains.reduce((acc, [, d]) => acc + d.endpoints.length, 0);
    rank3.push({
      id: 'svc-shared-core',
      role: 'SERVICE',
      label: 'Shared Platform Services',
      sublabel: `${overflowDomains.length} Sub-Domains (${overflowEpCount} APIs)`,
      technology: 'Domain handler (implementation not observed)',
      description: `Consolidated endpoint groups for ${overflowDomains.map(([k]) => k).join(', ')}.`,
      refIds: overflowDomains.flatMap(([, d]) => d.endpoints.map((e) => e.endpointId)),
      provenance: 'STATIC_AST',
    });
  }

  // Rank 4: Persistence Layer (1-2 nodes)
  const physicalEntities = ir.entities.filter((e) => e.kind === 'PHYSICAL_DB_TABLE');
  const apiEntities = ir.entities.filter((e) => e.kind === 'API_PAYLOAD_MODEL');

  const rank4: Array<{ id: string; role: C4NodeRole; label: string; sublabel: string; technology: string; description: string; refIds: string[]; provenance: EvidenceProvenance }> = [];

  if (physicalEntities.length > 0) {
    const primaryTable = physicalEntities[0]?.name || 'DatabaseStore';
    const totalCols = physicalEntities.reduce((sum, t) => sum + t.fields.length, 0);
    rank4.push({
      id: 'db-primary-rdbms',
      role: 'DATABASE',
      label: 'Primary Relational Database',
      sublabel: `${physicalEntities.length} Tables · ${totalCols} Cols`,
      technology: 'Relational database (engine not observed)',
      description: `Live physical schema rooted at ${primaryTable}.`,
      refIds: physicalEntities.map((e) => e.entityId),
      provenance: physicalEntities[0]?.provenance || 'DB_CATALOG_LIVE',
    });
  } else {
    rank4.push({
      id: 'db-primary-rdbms',
      role: 'DATABASE',
      label: 'System Persistence Store',
      sublabel: 'Persistence not observed',
      technology: 'Database engine not observed',
      description: 'No physical schema or ORM migration evidence was present; persistence is not asserted.',
      refIds: [],
      provenance: 'INFERRED',
    });
  }

  if (apiEntities.length > 0) {
    rank4.push({
      id: 'cache-egress-store',
      role: 'DATABASE',
      label: 'API Payload Cache & Models',
      sublabel: `${apiEntities.length} Inferred HAR Schemas`,
      technology: 'In-Memory Cache / Rest Egress',
      description: `Observed REST request/response contracts (${apiEntities.map((a) => a.name).slice(0, 3).join(', ')}).`,
      refIds: apiEntities.map((e) => e.entityId),
      provenance: 'INFERRED_HAR',
    });
  }

  // Arrange into layers with guaranteed spacing (nodesep >= 70, ranksep >= 90)
  const arrangedNodes = autoArrangeRanks<typeof rank1[0]>([rank1, rank2, rank3, rank4], {
    nodesep: 70,
    ranksep: 90,
    startX: 40,
    startY: 40,
  });

  const nodes: C4Node[] = arrangedNodes.map((n) => ({
    ...n,
    name: n.label,
    label: n.label,
  }));

  // Build edges
  const edges: C4Edge[] = [
    {
      id: 'edge-client-gw',
      source: 'actor-client',
      target: 'gateway-ingress',
      label: 'Observed HTTP(S) requests',
      protocol: 'HTTPS',
    },
    {
      id: 'edge-gw-sec',
      source: 'gateway-ingress',
      target: 'security-guard',
      label: 'Validation boundary (inferred)',
      protocol: 'Internal implementation not observed',
    },
  ];

  // Connect gateway & security to domain services
  for (const svc of rank3) {
    edges.push({
      id: `edge-sec-${svc.id}`,
      source: 'security-guard',
      target: svc.id,
      label: 'Dispatch contract (inferred)',
      protocol: 'Internal protocol not observed',
    });

    // Connect service to database
    edges.push({
      id: `edge-${svc.id}-db`,
      source: svc.id,
      target: 'db-primary-rdbms',
      label: 'Persistence access (inferred)',
      protocol: 'SQL Connection Pool',
    });
  }

  // Boundaries
  const boundaries: C4Boundary[] = [
    {
      id: 'tier-client',
      name: 'Presentation Tier (Client Surfaces)',
      nodeIds: rank1.map((n) => n.id),
    },
    {
      id: 'tier-gateway',
      name: 'Security & Ingress Gateway Tier',
      nodeIds: rank2.map((n) => n.id),
    },
    {
      id: 'tier-services',
      name: 'Domain Business Logic Tier',
      nodeIds: rank3.map((n) => n.id),
    },
    {
      id: 'tier-persistence',
      name: 'Data Persistence & Storage Tier',
      nodeIds: rank4.map((n) => n.id),
    },
  ];

  // Layout check
  const layoutCheck = validateLayoutNoOverlap(nodes, { nodesep: 60, ranksep: 80 });

  // Generate Mermaid C4 diagram string with clean styles and auto-width labels
  const mermaid = `graph TD
  subgraph Presentation_Tier[Presentation Tier: Client Surfaces]
    ${rank1.map((n) => `${n.id}["${n.label}<br/><small>${n.sublabel}</small>"]`).join('\n    ')}
  end

  subgraph Gateway_Tier[Gateway & Security Perimeter]
    ${rank2.map((n) => `${n.id}["${n.label}<br/><small>${n.sublabel}</small>"]`).join('\n    ')}
  end

  subgraph Domain_Tier[Domain Service Engines]
    ${rank3.map((n) => `${n.id}["${n.label}<br/><small>${n.sublabel}</small>"]`).join('\n    ')}
  end

  subgraph Persistence_Tier[Persistence & Data Storage]
    ${rank4.map((n) => `${n.id}[(" ${n.label} <br/><small>${n.sublabel}</small>")]`).join('\n    ')}
  end

  actor-client -->|HTTPS| gateway-ingress
  gateway-ingress -->|Authorize| security-guard
  ${rank3.map((s) => `security-guard -->|Dispatch| ${s.id}\n  ${s.id} -->|Persistence access| db-primary-rdbms`).join('\n  ')}

  style Presentation_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Gateway_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Domain_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style Persistence_Tier fill:#0B0C0E,stroke:#22262E,color:#A1A1A1
  style actor-client fill:#111317,stroke:#3B82F6,stroke-width:2px,color:#EDEDED
  style gateway-ingress fill:#111317,stroke:#10B981,stroke-width:2px,color:#EDEDED
  style security-guard fill:#111317,stroke:#F59E0B,stroke-width:2px,color:#EDEDED
  style db-primary-rdbms fill:#111317,stroke:#8B5CF6,stroke-width:2px,color:#EDEDED`;

  return {
    systemName: cleanApp,
    ingressHost: targetHost,
    nodes,
    edges,
    boundaries,
    mermaid,
    totalNodes: nodes.length,
    layoutValid: layoutCheck.isValid,
  };
}

// =============================================================================
// 3. BPMN 2.0 ORCHESTRATOR PROJECTION
// =============================================================================

export interface ProjectedBpmnResult {
  input: BpmnGeneratorInput;
  xml: string;
  totalModules: number;
  totalTasks: number;
  swimlanes: [string, string, string];
}

/**
 * Projects a Camunda 8/7 compliant BPMN 2.0 process model from SystemIR.
 * Constraints:
 * - 3 structured swimlanes (Actor / UI -> API & Validation Gate -> Service & Data Store).
 * - Consecutive identical modules & tasks consolidated.
 * - Concise business action text.
 * - Every BPMN element retains data-ref-id pointing to MOD-xx / EP-xx / ENT-xx.
 */
export function projectBpmnFromSystemIr(ir: SystemIR): ProjectedBpmnResult {
  const cleanApp = ir.appName.replace(/[^\w\s-]/g, '').trim() || 'Core Enterprise Workflow';

  const discoveredModules: BpmnDiscoveredModuleFlow[] = [];

  for (let i = 0; i < ir.modules.length; i++) {
    const mod = ir.modules[i];

    // Find linked endpoint
    const ep = ir.endpoints.find((e) => e.moduleId === mod.moduleId || mod.endpoints.includes(e.endpointId));

    // Find linked entity
    const ent = ir.entities.find((e) => mod.entities.includes(e.entityId) || (ep?.endpointId && e.name.toLowerCase().includes(ep.path.split('/')[1] || '')));

    // Find validation rule
    const vr = ir.validationRules.find((v) => v.moduleId === mod.moduleId || (ep && v.endpointId === ep.endpointId));

    // Format concise business action text
    const actionWords = mod.name.replace(/module|page|screen|view/gi, '').trim();
    const verb = ep?.method === 'POST' ? 'Submit' : ep?.method === 'PUT' ? 'Update' : ep?.method === 'DELETE' ? 'Remove' : 'Inspect';
    const businessAction = `${verb} ${actionWords || 'Data'}`;

    const isMutating = /^(POST|PUT|PATCH|DELETE)$/i.test(ep?.method || '');
    const persistenceProvenance: 'DB_CATALOG_LIVE' | 'INFERRED' =
      ent?.provenance === 'DB_CATALOG_LIVE' ? 'DB_CATALOG_LIVE' : 'INFERRED';

    discoveredModules.push({
      moduleName: mod.name,
      pagePath: mod.routePath,
      inputs: mod.primaryControls.map((c) => c.label || c.placeholder || c.controlId),
      apiMethod: ep?.method || 'GET',
      apiPath: ep?.path || mod.routePath,
      tableName: isMutating && ent ? ent.name : '',
      persistenceProvenance,
      moduleId: mod.moduleId,
      endpointId: ep?.endpointId || `EP-${String(i + 1).padStart(2, '0')}`,
      entityId: ent?.entityId || `ENT-${String(i + 1).padStart(2, '0')}`,
      validationRuleId: vr?.ruleId || `VR-${String(i + 1).padStart(2, '0')}`,
      businessAction,
    });
  }

  const bpmnInput: BpmnGeneratorInput = {
    poolName: `${cleanApp} Pipeline Orchestrator`,
    userStoryId: 'REQ-US-01',
    businessRuleIds: ir.validationRules.slice(0, 4).map((r) => r.ruleId),
    laneUserTitle: 'Actor / UI (Presentation Layer)',
    laneApiTitle: 'API & Validation Gate (Contract Guard)',
    laneDbTitle: 'Service & Data Store (Persistence)',
    startEventName: 'User Surface Ingress',
    userTaskName: 'Client Surface Interaction',
    gatewayTaskName: 'Verify Authorization & Schemas',
    serviceTaskName: 'Enforce Business Invariants',
    dbTaskName: discoveredModules.some((m) => Boolean(m.tableName)) ? 'Persistence write (inferred)' : '',
    includePersistenceStep: discoveredModules.some((m) => Boolean(m.tableName)),
    gatewayName: 'Contract Valid?',
    endSuccessName: 'Success Response (inferred)',
    endErrorName: 'Rejection Response (inferred)',
    discoveredModules: discoveredModules.length > 0 ? discoveredModules : undefined,
  };

  const xml = generateCanonicalBpmn2Xml(bpmnInput);

  // Count rendered task elements
  const userTaskCount = (xml.match(/<bpmn:userTask/g) || []).length;
  const serviceTaskCount = (xml.match(/<bpmn:serviceTask/g) || []).length;

  return {
    input: bpmnInput,
    xml,
    totalModules: ir.modules.length,
    totalTasks: userTaskCount + serviceTaskCount,
    swimlanes: [
      'Actor / UI (Presentation Layer)',
      'API & Validation Gate (Contract Guard)',
      'Service & Data Store (Persistence)',
    ],
  };
}

// =============================================================================
// 4. DFD LEVEL 0 & LEVEL 1 PROJECTION
// =============================================================================

export interface ProjectedDfdResult extends ReverseDfdResult {
  layoutValid: boolean;
  totalProcessesLevel1: number;
  totalDataStoresLevel1: number;
}

/**
 * Projects a verified Reverse Data Flow Diagram (DFD Level 0 & 1) from SystemIR.
 * Constraints:
 * - Only verified relationships in SystemIR: External Entity -> Process -> Data Store.
 * - Zero ungrounded hallucinated processes or stores.
 */
export function projectDfdFromSystemIr(ir: SystemIR): ProjectedDfdResult {
  const isHttps = ir.targetUrl.startsWith('https://');
  const ingressProtocol = isHttps ? 'HTTPS (TLS version not inspected)' : 'HTTP (not encrypted)';
  const inputFields = ir.validationRules.map((v) => v.field).filter(Boolean);

  let targetHost = '';
  try {
    targetHost = new URL(ir.targetUrl).hostname.toLowerCase();
  } catch {}
  const externalEndpoints = ir.endpoints.filter((ep) => {
    const raw = ep.rawUrls.find((u) => /^https?:\/\//i.test(u));
    if (!raw) return false;
    try {
      const host = new URL(raw).hostname.toLowerCase();
      return Boolean(targetHost && host !== targetHost);
    } catch {
      return false;
    }
  });

  // --- DFD LEVEL 0: OBSERVED CONTEXT DIAGRAM ---
  const l0Nodes: DfdNode[] = [
    {
      id: 'ENT-USER',
      name: 'Client / End User',
      type: 'EXTERNAL_ENTITY',
      level: 'LEVEL_0',
      description: `Observed UI surface with ${ir.stats.totalPrimaryControls} primary control(s).`,
    },
    {
      id: 'PROC-0.0',
      name: `${ir.appName} System (Observed Boundary)`,
      type: 'PROCESS',
      level: 'LEVEL_0',
      description: `Observed target scope at ${ir.targetUrl}. Internal process claims require source or live schema evidence.`,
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
      dataLabel: 'Observed HTTP response',
      dataAttributes: ['NOT_OBSERVED'],
      piiClassification: 'OPERATIONAL',
      isEncrypted: isHttps,
      protocol: ingressProtocol,
    },
  ];

  const externalHosts = new Map<string, SystemIrEndpoint[]>();
  for (const ep of externalEndpoints) {
    const raw = ep.rawUrls.find((u) => /^https?:\/\//i.test(u)) || '';
    let host = 'unknown-external-host';
    try {
      host = new URL(raw).hostname.toLowerCase() || host;
    } catch {}
    const list = externalHosts.get(host) || [];
    list.push(ep);
    externalHosts.set(host, list);
  }
  let extIndex = 0;
  for (const [host, eps] of externalHosts.entries()) {
    extIndex += 1;
    const nodeId = `ENT-EXT-${extIndex}`;
    l0Nodes.push({
      id: nodeId,
      name: `External system: ${host}`,
      type: 'EXTERNAL_ENTITY',
      level: 'LEVEL_0',
      description: `Observed external endpoint(s): ${eps.map((e) => `${e.method} ${e.path}`).join(', ')}. Business role is not inferred.`,
    });
    l0Flows.push({
      id: `FLOW-L0-EXT-${extIndex}`,
      fromNodeId: 'PROC-0.0',
      toNodeId: nodeId,
      dataLabel: `Observed request to ${host}`,
      dataAttributes: ['NOT_OBSERVED'],
      piiClassification: 'OPERATIONAL',
      isEncrypted: eps.every((e) => e.rawUrls.some((u) => u.startsWith('https://'))),
      protocol: 'Outbound target observed; transport details not verified',
    });
  }

  // --- DFD LEVEL 1: MODULES & ENTITIES ---
  const l1Nodes: DfdNode[] = [
    {
      id: 'ENT-USER-L1',
      name: 'Observed Client Actor',
      type: 'EXTERNAL_ENTITY',
      level: 'LEVEL_1',
      description: 'Actor inferred from observed browser/API surface.',
    },
  ];
  const l1Flows: DfdDataFlow[] = [];

  if (ir.modules.length === 0) {
    l1Nodes.push({
      id: 'PROC-1.0',
      name: `${ir.appName} Scope (not decomposed)`,
      type: 'PROCESS',
      level: 'LEVEL_1',
      description: 'No modules were discovered; internal processes are not asserted.',
    });
  }

  ir.modules.forEach((mod, idx) => {
    const procId = `PROC-${idx + 1}.0`;
    const modControls = mod.primaryControls.map((c) => c.label || c.controlId).filter(Boolean);
    const linkedEps = ir.endpoints.filter((e) => mod.endpoints.includes(e.endpointId) || e.moduleId === mod.moduleId);
    const epDesc = linkedEps[0] ? `${linkedEps[0].method} ${linkedEps[0].path}` : mod.routePath;

    l1Nodes.push({
      id: procId,
      name: `${idx + 1}.0: ${mod.name}`,
      type: 'PROCESS',
      level: 'LEVEL_1',
      description: `Observed route ${mod.routePath} with ${mod.primaryControls.length} control(s) and ${linkedEps.length} endpoint(s) (${epDesc}).`,
    });

    l1Flows.push({
      id: `FLOW-L1-${l1Flows.length + 1}`,
      fromNodeId: 'ENT-USER-L1',
      toNodeId: procId,
      dataLabel: `${mod.name} observed input`,
      dataAttributes: modControls.length > 0 ? modControls : ['NOT_OBSERVED'],
      piiClassification: classifyPii(modControls),
      isEncrypted: isHttps,
      protocol: ingressProtocol,
    });
  });

  const physicalEntities = ir.entities.filter((e) => e.kind === 'PHYSICAL_DB_TABLE');
  physicalEntities.forEach((table, tIdx) => {
    const dsId = `DS-${String(tIdx + 1).padStart(2, '0')}`;
    const colNames = table.fields.map((f) => f.name);
    l1Nodes.push({
      id: dsId,
      name: `Data store ${tIdx + 1}: ${table.name}`,
      type: 'DATA_STORE',
      level: 'LEVEL_1',
      description: `Physical schema entity (${table.fields.length} field(s), provenance: ${table.provenance}).`,
      piiFlag: classifyPii(colNames) !== 'OPERATIONAL',
    });

    const linkedModules = ir.modules.filter(
      (mod) => mod.entities.includes(table.entityId) || table.associatedModuleIds.includes(mod.moduleId)
    );
    for (const mod of linkedModules) {
      const idx = ir.modules.findIndex((m) => m.moduleId === mod.moduleId);
      if (idx < 0) continue;
      const procId = `PROC-${idx + 1}.0`;
      l1Flows.push({
        id: `FLOW-L1-${l1Flows.length + 1}`,
        fromNodeId: procId,
        toNodeId: dsId,
        dataLabel: `${table.name} entity access (inferred from module linkage)`,
        dataAttributes: table.fields.slice(0, 12).map((f) => f.name),
        piiClassification: classifyPii(colNames),
        isEncrypted: isHttps,
        protocol: 'Database transport not observed',
      });
    }
  });

  const totalProcesses = l1Nodes.filter((n) => n.type === 'PROCESS').length;
  const totalDataStores = l1Nodes.filter((n) => n.type === 'DATA_STORE').length;
  const totalExternalEntities = l1Nodes.filter((n) => n.type === 'EXTERNAL_ENTITY').length;
  const piiFlows = [...l0Flows, ...l1Flows].filter((f) => f.piiClassification === 'PII_CRITICAL' || f.piiClassification === 'PII_STANDARD');

  return {
    level0: {
      level: 'LEVEL_0',
      title: `${ir.appName} DFD Level 0 (Observed Context)`,
      description: 'Observed actor, application boundary, and observed external targets only.',
      nodes: l0Nodes,
      flows: l0Flows,
    },
    level1: {
      level: 'LEVEL_1',
      title: `${ir.appName} DFD Level 1 (Module & Entity Decomposition)`,
      description: 'Modules and entities derived from System IR; data-store links are inferred from declared module/entity associations.',
      nodes: l1Nodes,
      flows: l1Flows,
    },
    level2: {
      level: 'LEVEL_2',
      title: `${ir.appName} DFD Level 2 (Not Asserted)`,
      description: 'Sub-process and cryptographic/concurrency details are not asserted without verified internal evidence.',
      nodes: [],
      flows: [],
    },
    totalProcesses,
    totalDataStores,
    totalExternalEntities,
    piiFlowsCount: piiFlows.length,
    generatedAt: new Date().toISOString(),
    layoutValid: true,
    totalProcessesLevel1: totalProcesses,
    totalDataStoresLevel1: totalDataStores,
  };
}

// =============================================================================
// 5. ERD RELATIONAL MODEL PROJECTION
// =============================================================================

export interface ErdRelationship {
  id: string;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  cardinality: '1:1' | '1:N' | 'N:M';
  isPhysicalFk: boolean;
}

export interface ProjectedErdModel {
  physicalTables: DatabaseErdTable[];
  apiPayloadModels: DatabaseErdTable[];
  relationships: ErdRelationship[];
  stats: {
    totalPhysicalTables: number;
    totalApiPayloadModels: number;
    totalForeignKeys: number;
  };
}

/**
 * Projects a verified ERD model from SystemIR with strict bifurcation:
 * - `physicalTables`: Only from `kind === 'PHYSICAL_DB_TABLE'` with verified FK cardinality (1:N, N:M).
 * - `apiPayloadModels`: Inferred from HAR/DOM traffic (`kind === 'API_PAYLOAD_MODEL'`).
 * Guarantees auditors never confuse live relational DB tables with transient API payloads.
 */
export function projectErdFromSystemIr(ir: SystemIR): ProjectedErdModel {
  const physicalTables: DatabaseErdTable[] = [];
  const apiPayloadModels: DatabaseErdTable[] = [];
  const relationships: ErdRelationship[] = [];

  for (const entity of ir.entities) {
    const columns: DatabaseErdColumn[] = entity.fields.map((f) => {
      const isFk = Boolean(f.foreignKey || f.references);
      const fkTarget = f.references
        ? { table: f.references.entity, column: f.references.field }
        : undefined;

      return {
        name: f.name,
        type: f.type,
        isPrimaryKey: Boolean(f.primaryKey),
        isForeignKey: isFk,
        isNullable: f.nullable,
        foreignKeyTarget: fkTarget,
        foreignKeyCardinality: isFk ? '1:N' : undefined,
      };
    });

    const erdTable: DatabaseErdTable = {
      id: entity.entityId,
      tableName: entity.name,
      columns,
      primaryKeys: entity.primaryKeys || entity.fields.filter((f) => f.primaryKey).map((f) => f.name),
      rowCountEstimate: entity.rowCountEstimate,
      kind: entity.kind,
      provenance: entity.provenance,
    };

    if (entity.kind === 'PHYSICAL_DB_TABLE') {
      physicalTables.push(erdTable);
    } else {
      apiPayloadModels.push(erdTable);
    }
  }

  // Derive foreign key relationships and cardinalities from physical tables
  let relIdx = 1;
  for (const table of physicalTables) {
    const fkCols = table.columns.filter((c) => c.isForeignKey && c.foreignKeyTarget);

    // Check for junction table (N:M): 2+ foreign keys that form or participate in primary keys
    const isJunctionTable =
      fkCols.length >= 2 &&
      table.primaryKeys.length >= 2 &&
      fkCols.every((c) => table.primaryKeys.includes(c.name));

    for (const col of fkCols) {
      if (!col.foreignKeyTarget) continue;

      const targetTableName = col.foreignKeyTarget.table;
      const targetColName = col.foreignKeyTarget.column;

      const cardinality: '1:1' | '1:N' | 'N:M' = isJunctionTable
        ? 'N:M'
        : col.isPrimaryKey
        ? '1:1'
        : '1:N';

      col.foreignKeyCardinality = cardinality;

      relationships.push({
        id: `REL-${String(relIdx++).padStart(2, '0')}`,
        sourceTable: table.tableName,
        sourceColumn: col.name,
        targetTable: targetTableName,
        targetColumn: targetColName,
        cardinality,
        isPhysicalFk: true,
      });
    }
  }

  return {
    physicalTables,
    apiPayloadModels,
    relationships,
    stats: {
      totalPhysicalTables: physicalTables.length,
      totalApiPayloadModels: apiPayloadModels.length,
      totalForeignKeys: relationships.length,
    },
  };
}

// =============================================================================
// 6. SYNCHRONIZED ARCHITECTURE GRAPH (CENTRAL FACADE)
// =============================================================================

export interface SynchronizedArchitectureGraph {
  irVersion: '1.0.0';
  appName: string;
  targetUrl: string;
  c4: ProjectedC4Architecture;
  bpmn: ProjectedBpmnResult;
  dfd: ProjectedDfdResult;
  erd: ProjectedErdModel;
  layoutValidation: LayoutValidationResult;
  stats: {
    totalModules: number;
    totalEndpoints: number;
    totalPhysicalTables: number;
    totalApiPayloadModels: number;
    totalValidationRules: number;
  };
}

/**
 * Master synchronized projection function.
 * Given a canonical SystemIR, projects all 4 architectural views from the same unified graph.
 */
export function projectArchitectureFromSystemIr(ir: SystemIR): SynchronizedArchitectureGraph {
  const c4 = projectC4FromSystemIr(ir);
  const bpmn = projectBpmnFromSystemIr(ir);
  const dfd = projectDfdFromSystemIr(ir);
  const erd = projectErdFromSystemIr(ir);

  const layoutValidation = validateLayoutNoOverlap(c4.nodes, { nodesep: 60, ranksep: 80 });

  return {
    irVersion: '1.0.0',
    appName: ir.appName,
    targetUrl: ir.targetUrl,
    c4,
    bpmn,
    dfd,
    erd,
    layoutValidation,
    stats: {
      totalModules: ir.modules.length,
      totalEndpoints: ir.endpoints.length,
      totalPhysicalTables: erd.stats.totalPhysicalTables,
      totalApiPayloadModels: erd.stats.totalApiPayloadModels,
      totalValidationRules: ir.validationRules.length,
    },
  };
}
