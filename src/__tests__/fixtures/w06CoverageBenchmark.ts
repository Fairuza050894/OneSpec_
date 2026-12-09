import type { CoverageStateInput, Layer } from '../../lib/coverageModel';

export const w06CoverageFixture: {
  name: string;
  input: CoverageStateInput;
  groundTruth: Partial<Record<Layer, number>>;
} = {
  name: 'synthetic-black-box-api-and-live-db',
  input: {
    discoveryResult: {
      mode: 'MODE_C_STAGING',
      targetIdentifier: 'fixture://w06',
      branchOrDatabase: 'fixture-db',
      discoveredAt: '2026-01-01T00:00:00.000Z',
      durationMs: 0,
      framework: 'fixture',
      dbProvenance: 'LIVE_INTROSPECTION',
      apiEndpoints: [{
        id: 'EP-1', method: 'GET', path: '/orders',
        controllerPath: 'Tidak tersedia (black-box)', lineNumber: 0,
        summary: 'fixture endpoint', linkedTestCaseIds: [], linkedRequirementId: 'REQ-1',
        responseSample: { status: 200, body: { id: 'order-1' } },
      }],
      openApiSpec: {},
      databaseTables: [{
        id: 'TABLE-1', tableName: 'orders', primaryKeys: ['id'], columns: [],
        provenance: 'DB_CATALOG_LIVE',
      }],
      domTraceability: [],
    } as never,
    inputs: { hasRepo: false, hasDbUri: true },
  },
  groundTruth: { API_SURFACE: 0.7, DATABASE: 0.9, SOURCE_CODE: 0 },
};
