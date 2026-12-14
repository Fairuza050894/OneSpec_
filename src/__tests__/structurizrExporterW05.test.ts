import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  exportErdDdl,
  exportErdMetadataJson,
  exportErdMermaid,
  exportStructurizrDsl,
  validateStructurizrDsl,
} from '../services/architecture/structurizrExporter';
import type { SystemIR } from '../types/systemIr';

test('W-05 exports truthful ERD formats (JSON, Mermaid, DDL) from eligible physical tables only and validates Structurizr DSL honestly', () => {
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

  const ddl = exportErdDdl(ir);
  assert.match(ddl, /CREATE TABLE orders \(/);
  assert.match(ddl, /PRIMARY KEY \(id\)/);
  assert.match(ddl, /FOREIGN KEY \(customer_id\) REFERENCES customers \(id\)/);
  assert.doesNotMatch(ddl, /payload|ignored/);

  const dsl = exportStructurizrDsl(ir);
  assert.match(dsl, /workspace \{/);
  assert.doesNotMatch(dsl, /DSL_VALID/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-w05-structurizr-'));
  try {
    const fakeValid = path.join(dir, 'structurizr-ok');
    fs.writeFileSync(fakeValid, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const fakeInvalid = path.join(dir, 'structurizr-bad');
    fs.writeFileSync(fakeInvalid, '#!/bin/sh\necho "Unexpected token at line 4" 1>&2\nexit 1\n', { mode: 0o755 });

    assert.equal(validateStructurizrDsl(dsl, { binaryPath: fakeValid }).status, 'DSL_VALID');
    assert.equal(validateStructurizrDsl(dsl, { binaryPath: fakeInvalid }).status, 'DSL_INVALID');
    assert.equal(validateStructurizrDsl(dsl, { binaryPath: path.join(dir, 'missing-cli') }).status, 'DSL_GENERATED_UNVALIDATED');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
