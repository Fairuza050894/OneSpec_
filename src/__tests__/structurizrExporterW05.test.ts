import test from 'node:test';
import assert from 'node:assert/strict';
import { exportErdMetadataJson, exportErdMermaid, exportStructurizrDsl } from '../services/architecture/structurizrExporter';
import type { SystemIR } from '../types/systemIr';

test('W-05 exports truthful ERD formats from eligible physical tables only; Structurizr stays unvalidated', () => {
  const ir = {
    appName: 'Fixture',
    modules: [],
    endpoints: [],
    entities: [
      { name: 'orders', kind: 'PHYSICAL_DB_TABLE', source: 'DB_CATALOG_LIVE', fields: [{ name: 'id', type: 'uuid', nullable: false, primaryKey: true }, { name: 'customer_id', type: 'uuid', nullable: false, foreignKey: true, references: { entity: 'customers', field: 'id' } }] },
      { name: 'customers', kind: 'PHYSICAL_DB_TABLE', source: 'ORM_MIGRATION_AST', fields: [{ name: 'id', type: 'uuid', nullable: false, primaryKey: true }] },
      { name: 'payload', kind: 'API_PAYLOAD_MODEL', source: 'INFERRED_HAR', fields: [{ name: 'ignored', type: 'string', nullable: true }] },
    ],
  } as unknown as SystemIR;

  const metadata = JSON.parse(exportErdMetadataJson(ir));
  assert.deepEqual(metadata.map((table: { table: string }) => table.table), ['orders', 'customers']);
  const mermaid = exportErdMermaid(ir);
  assert.match(mermaid, /erDiagram/);
  assert.match(mermaid, /customers \|\|--o\{ orders : customer_id/);
  assert.doesNotMatch(mermaid, /payload|ignored/);
  assert.match(exportStructurizrDsl(ir), /workspace \{/);
  assert.doesNotMatch(exportStructurizrDsl(ir), /DSL_VALID/);
});
