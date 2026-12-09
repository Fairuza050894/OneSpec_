import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDataDrivenJson, exportDataDrivenExecutionWorkbookXlsx } from '@/services/testing/dataDrivenMatrixService';
import { exportErdMetadataJson, exportErdMermaid, exportStructurizrDsl } from '@/services/architecture/structurizrExporter';
import { generateCycloneDx15, runRepoSecurityTool } from '@/services/security/repoSecurityAdapters';
import { parseZapReport } from '@/services/security/zapAdapter';
import type { SystemIR } from '@/types/systemIr';

const ir = { version: '1.0.0', appName: 'Demo', targetUrl: 'http://localhost:3000', capturedAt: '2026-01-01T00:00:00Z', modules: [], endpoints: [], entities: [], validationRules: [], stats: { totalModules: 0, totalEndpoints: 0, totalPhysicalTables: 0, totalApiPayloadModels: 0, totalValidationRules: 0, totalPrimaryControls: 0 } } as SystemIR;

test('Batch 2 JSON DDT supports required case types and payload validation', () => {
  const dataset = parseDataDrivenJson(JSON.stringify(['POSITIVE', 'NEGATIVE', 'BOUNDARY'].map((caseType, i) => ({ scenarioId: `S-${i}`, caseType, payloadJson: { value: i }, expectedStatus: 200 }))));
  assert.deepEqual(dataset.rows.map((row) => row.datasetType), ['POSITIVE', 'NEGATIVE', 'BOUNDARY']);
  assert.throws(() => parseDataDrivenJson('[{"caseType":"UNKNOWN"}]'));
});

test('Batch 3 adapters parse ZAP, generate CycloneDX, and produce deterministic C4/ERD output', async () => {
  assert.equal(parseZapReport({ site: [{ alerts: [{ alert: 'x', riskcode: '2', cweid: '79', wascid: '8', uri: '/x', solution: 'patch' }] }] })[0].provenance, 'EMPIRICAL_ZAP');
  assert.match(generateCycloneDx15('{"name":"demo","dependencies":{"z":"^1.2.0"}}', 'lockfileVersion: 9\n'), /CycloneDX/);
  assert.match(exportStructurizrDsl(ir), /workspace \{/);
  assert.deepEqual(JSON.parse(exportErdMetadataJson(ir)), []);
  assert.equal(exportErdMermaid(ir), 'erDiagram\n');
  const absent = await runRepoSecurityTool('semgrep', [], process.cwd());
  assert.equal(absent.status, 'NOT_RUN', 'Semgrep must not run without an explicit ruleset');
  const xlsx = exportDataDrivenExecutionWorkbookXlsx([{ datasetId: 'test', projectId: 'p', name: 'n', updatedAt: '', rows: [] }]);
  assert.deepEqual(Array.from(xlsx.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04]);
});
