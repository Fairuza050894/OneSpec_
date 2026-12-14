/**
 * OneSpec SDLC Studio — Data-Driven Test Matrix & OpenAPI Schemathesis Types
 * Shared lightweight contracts safe for both client UI components and server runners.
 */

import type { Provenance } from './provenance';

export type DataDrivenDatasetType = 'POSITIVE' | 'NEGATIVE' | 'BOUNDARY' | 'ROLE_MATRIX';

export interface DataDrivenRow {
  rowId: string;
  datasetType: DataDrivenDatasetType;
  targetTcId: string;
  inputs: Record<string, string | number | boolean>;
  expectedStatus?: number;
  expectedUiText?: string;
  actualStatus?: string;
  actualResult?: string;
  executionStatus?: 'PASS' | 'FAIL' | 'NOT_RUN';
  durationMs?: number;
  screenshotUrl?: string;
  provenance?: Provenance;
}

export interface DataDrivenDataset {
  datasetId: string;
  projectId: string;
  name: string;
  targetEndpoint?: string;
  httpMethod?: string;
  targetRoutePath?: string;
  updatedAt: string;
  rows: DataDrivenRow[];
}

export interface SchemathesisAvailability {
  installed: boolean;
  mode: 'LOCAL_BINARY' | 'DOCKER' | 'NONE';
  version?: string;
  installHint: string;
}

export interface SchemathesisFinding {
  checkId: string;
  endpoint: string;
  method: string;
  checkName: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  statusCode?: number;
  redactedPayloadExample?: string;
  curlCommand?: string;
  message?: string;
  provenance: Provenance;
}

export interface SchemathesisRunResult {
  status: 'PASSED' | 'FAILED' | 'NOT_INSTALLED' | 'BLOCKED_PRODUCTION_GUARD' | 'NOT_RUN' | 'ERROR';
  provenance: Provenance;
  targetUrl: string;
  executedAt: string;
  environmentMode: 'SANDBOX_AUTONOMOUS' | 'PRODUCTION_READ_ONLY';
  availability: SchemathesisAvailability;
  installHint: string;
  reason?: string;
  artifactRef?: string;
  cassetteRef?: string;
  summary: {
    totalChecks: number;
    passed: number;
    failed: number;
    durationMs: number;
  };
  findings: SchemathesisFinding[];
}
