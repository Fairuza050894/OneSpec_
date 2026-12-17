/**
 * ONESPEC SDLC STUDIO — CANONICAL SYSTEM INTERMEDIATE REPRESENTATION (SYSTEM IR)
 * 
 * Standards & Guidelines:
 * - ISO/IEC/IEEE 29148:2018 (Requirements Engineering & System Decomposition)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & Traceability)
 * - ISO/IEC 25010:2023 (System Quality & Data Integrity)
 * 
 * Purpose:
 * Centralized, deterministic Intermediate Representation (IR) representing the
 * complete discovered architecture, routes, controls, endpoints, and data entities
 * of a target application with strict Evidence Provenance.
 */

import type { FeatureSurfaceAnomaly } from './featureSurface';

/**
 * High-integrity evidence provenance tags.
 * Identifies the exact empirical or analytical origin of an entity in System IR.
 */
export type EvidenceProvenance =
  | 'PLAYWRIGHT_DOM_CRAWL'
  | 'CDP_DOM_HARVEST'
  | 'NETWORK_XHR_INTERCEPT'
  | 'INFERRED_HAR'
  | 'INFERRED'
  | 'DB_CATALOG_LIVE'
  | 'ORM_MIGRATION_AST'
  | 'STATIC_AST'
  | 'STATIC_AST_PARSER'
  | 'FORMAL_VERIFICATION'
  | 'DEEP_SPA_CRAWL'
  | 'OBSERVED_TRAFFIC'
  | 'RULE_BASED_INFERENCE'
  | 'EMPIRICAL_API_EXECUTION'
  | 'EMPIRICAL_PLAYWRIGHT';

export interface ProvenanceMetadata {
  source: EvidenceProvenance;
  capturedAt: string; // ISO 8601 timestamp
  sourceLocation?: string; // file:line or DOM selector
  confidence: number; // 0.0 to 1.0
  notes?: string;
}

/**
 * Primary UI controls residing on the main content canvas of a module,
 * strictly distinguished from global navigation/sidebar chrome.
 */
export interface SystemIrControl {
  controlId: string; // e.g. CTRL-01
  selector: string; // Active DOM selector
  stableSelector: string; // Prioritized getByRole / getByLabel / data-testid selector
  category: 'BUTTON' | 'INPUT_FIELD' | 'SELECT' | 'TAB' | 'MODAL_TRIGGER' | 'SUBMIT' | 'LINK';
  semanticIntent: 'USER_INPUT' | 'NAVIGATION' | 'DATA_MUTATION' | 'FILTER' | 'STATE_TOGGLE';
  label: string;
  placeholder?: string;
  htmlType?: string;
  required?: boolean;
  isMainContent: boolean; // TRUE: primary page control | FALSE: global navbar/sidebar chrome
  triggerEndpointIds?: string[];
  provenance: EvidenceProvenance;
}

/**
 * Sub-state representations within a module (Tabs, Modals, Drawers, Multi-step Wizards).
 */
export interface SystemIrSubState {
  subStateId: string; // e.g. SUB-01
  type: 'TAB' | 'MODAL' | 'DRAWER' | 'ACCORDION_PANE' | 'WIZARD_STEP';
  name: string;
  triggerSelector: string;
  isOpenByDefault?: boolean;
  associatedControls: string[]; // controlIds
  provenance: EvidenceProvenance;
}

/**
 * Canonical feature module indexed by parameterized route (e.g. /orders/:id).
 * Guarantees that parameter variations (/orders/1, /orders/2) never explode into duplicate modules.
 */
export interface SystemIrModule {
  moduleId: string; // e.g. MOD-01
  name: string; // Human-readable feature module name
  routePath: string; // Canonical parameterized route path (e.g. /orders/:id)
  rawRoutePaths: string[]; // All concrete URLs discovered that map to this module
  summary: string;
  primaryControls: SystemIrControl[]; // Main content controls only (isolated from global navbar)
  subStates: SystemIrSubState[]; // Tabs, Modals, Drawers
  verifiedScreenshot?: string; // Base64 data URL verified non-blank
  anomalies?: FeatureSurfaceAnomaly[];
  endpoints: string[]; // Associated endpoint IDs
  entities: string[]; // Associated entity IDs
  provenance: EvidenceProvenance;
}

/**
 * Canonical API endpoint representation indexed by METHOD /parameterized/path.
 */
export interface SystemIrEndpoint {
  endpointId: string; // e.g. EP-01
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';
  path: string; // Canonical parameterized path (e.g. /api/v1/orders/:id)
  rawUrls: string[]; // Concrete observed request URLs
  triggerControlId?: string; // Control ID that triggered this request in the causal action window
  triggerAction?: string; // e.g. 'INITIAL_LOAD' | 'CLICK button#submit-order' | 'TAB_SWITCH: Riwayat'
  requestSchema?: Record<string, unknown>; // JSON schema inferred recursively (max depth 4)
  responseSchema?: Record<string, unknown>; // JSON schema inferred recursively (max depth 4)
  authRequired: boolean;
  sourceLocation?: string; // Source code reference (file:line) or JS bundle location
  moduleId?: string; // ID of the module from which this endpoint is initiated
  statusCodes: number[]; // Observed HTTP status codes
  provenance: EvidenceProvenance;
}

/**
 * Field/Column representation inside a physical table or API payload model.
 */
export interface SystemIrField {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey?: boolean;
  foreignKey?: boolean;
  references?: {
    entity: string;
    field: string;
  };
  sampleValue?: unknown;
}

/**
 * Data Model Entity: Strictly bifurcated between Physical Database Tables
 * and Inferred API Payload Models.
 */
export interface SystemIrEntity {
  entityId: string; // e.g. ENT-01
  name: string; // Model or table name (e.g. 'orders' or 'UserProfilePayload')
  kind: 'PHYSICAL_DB_TABLE' | 'API_PAYLOAD_MODEL';
  source: 'DB_CATALOG_LIVE' | 'ORM_MIGRATION_AST' | 'INFERRED_HAR';
  fields: SystemIrField[];
  primaryKeys?: string[];
  rowCountEstimate?: number;
  associatedModuleIds: string[];
  provenance: EvidenceProvenance;
}

/**
 * Noise-filtered validation rule contract.
 */
export interface SystemIrValidationRule {
  ruleId: string; // e.g. VR-01
  field: string;
  constraintExpr: string;
  errorMessage?: string;
  httpStatus?: number;
  moduleId?: string;
  endpointId?: string;
  provenance: EvidenceProvenance;
}

/**
 * Complete Canonical System Intermediate Representation.
 */
export interface SystemIR {
  version: '1.0.0';
  appName: string;
  targetUrl: string;
  capturedAt: string;
  modules: SystemIrModule[];
  endpoints: SystemIrEndpoint[];
  entities: SystemIrEntity[];
  validationRules: SystemIrValidationRule[];
  globalNavControls?: SystemIrControl[]; // Navbar / Sidebar chrome separated from primary controls
  stats: {
    totalModules: number;
    totalEndpoints: number;
    totalPhysicalTables: number;
    totalApiPayloadModels: number;
    totalValidationRules: number;
    totalPrimaryControls: number;
  };
}

/**
 * Type guard for SystemIR.
 */
export function isSystemIr(obj: unknown): obj is SystemIR {
  if (!obj || typeof obj !== 'object') return false;
  const cand = obj as Partial<SystemIR>;
  return (
    cand.version === '1.0.0' &&
    typeof cand.appName === 'string' &&
    typeof cand.targetUrl === 'string' &&
    Array.isArray(cand.modules) &&
    Array.isArray(cand.endpoints) &&
    Array.isArray(cand.entities) &&
    Array.isArray(cand.validationRules) &&
    Boolean(cand.stats)
  );
}
