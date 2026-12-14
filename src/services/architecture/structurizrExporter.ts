import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { SystemIR } from '@/types/systemIr';

export type StructurizrValidationStatus =
  | 'DSL_GENERATED_UNVALIDATED'
  | 'DSL_VALID'
  | 'DSL_INVALID';

export interface StructurizrValidationResult {
  status: StructurizrValidationStatus;
  details?: string;
}

const q = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ')}"`;

function isEligiblePhysicalTable(entity: SystemIR['entities'][number]): boolean {
  return (
    entity.kind === 'PHYSICAL_DB_TABLE' &&
    (entity.source === 'DB_CATALOG_LIVE' || entity.source === 'ORM_MIGRATION_AST')
  );
}

export function exportStructurizrDsl(ir: SystemIR): string {
  const lines = ['workspace {', `  name ${q(ir.appName)}`, '  model {', `    system = softwareSystem ${q(ir.appName)} {`];
  ir.modules.forEach((module, i) => {
    lines.push(`      module${i} = container ${q(module.name)} ${q(module.summary || module.routePath)} {`);
    ir.endpoints.filter((endpoint) => endpoint.moduleId === module.moduleId).forEach((endpoint, j) => lines.push(`        api${i}_${j} = component ${q(`${endpoint.method} ${endpoint.path}`)} "API endpoint"`));
    lines.push('      }');
  });
  ir.entities.filter((entity) => entity.kind === 'PHYSICAL_DB_TABLE').forEach((entity, i) => lines.push(`      store${i} = container ${q(entity.name)} "Database table"`));
  lines.push('    }', '    user = person "User"', '    user -> system "Uses"');
  lines.push('  }', '  views {', '    systemContext system {', '      include *', '      autoLayout', '    }', '    container system {', '      include *', '      autoLayout', '    }', '  }', '}');
  return `${lines.join('\n')}\n`;
}

export function validateStructurizrDsl(
  dsl: string,
  options: { binaryPath?: string } = {}
): StructurizrValidationResult {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-structurizr-'));
  const dslPath = path.join(dir, 'workspace.dsl');
  try {
    fs.writeFileSync(dslPath, dsl, 'utf8');
    execFileSync(options.binaryPath || 'structurizr-cli', ['validate', '-workspace', dslPath], {
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { status: 'DSL_VALID' };
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string | Buffer; stdout?: string | Buffer };
    if (err.code === 'ENOENT') {
      return {
        status: 'DSL_GENERATED_UNVALIDATED',
        details: 'structurizr-cli not installed on host; DSL syntax was not externally validated.',
      };
    }
    const output = `${err.stderr ? String(err.stderr) : ''}\n${err.stdout ? String(err.stdout) : ''}`.trim();
    return {
      status: 'DSL_INVALID',
      details: (output || err.message).slice(0, 1000),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export function exportErdMetadataJson(ir: SystemIR): string {
  return JSON.stringify(ir.entities.filter(isEligiblePhysicalTable).map((entity) => ({
    table: entity.name,
    provenance: entity.source,
    columns: entity.fields.map((field) => ({ name: field.name, type: field.type, nullable: field.nullable, primaryKey: Boolean(field.primaryKey), foreignKey: Boolean(field.foreignKey), references: field.references })),
  })), null, 2);
}

export function exportErdMermaid(ir: SystemIR): string {
  const tables = ir.entities.filter(isEligiblePhysicalTable);
  const lines = ['erDiagram'];
  for (const table of tables) {
    const name = mermaidIdentifier(table.name);
    lines.push(`  ${name} {`);
    for (const field of table.fields) {
      const flags = [field.primaryKey ? ' PK' : '', field.foreignKey ? ' FK' : ''].join('');
      lines.push(`    ${mermaidIdentifier(field.type)} ${mermaidIdentifier(field.name)}${flags}`);
    }
    lines.push('  }');
  }
  for (const table of tables) {
    for (const field of table.fields) {
      if (!field.foreignKey || !field.references) continue;
      lines.push(`  ${mermaidIdentifier(field.references.entity)} ||--o{ ${mermaidIdentifier(table.name)} : ${mermaidIdentifier(field.name)}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export function exportErdDdl(ir: SystemIR): string {
  const tables = ir.entities.filter(isEligiblePhysicalTable);
  if (tables.length === 0) return '-- No eligible physical database tables discovered.\n';
  const blocks: string[] = [];
  for (const table of tables) {
    const tableName = sqlIdentifier(table.name);
    const colLines: string[] = [];
    const pkCols: string[] = [];
    for (const field of table.fields) {
      const colName = sqlIdentifier(field.name);
      const sqlType = normalizeSqlType(field.type);
      const nullClause = field.nullable === false ? ' NOT NULL' : '';
      colLines.push(`  ${colName} ${sqlType}${nullClause}`);
      if (field.primaryKey) pkCols.push(colName);
    }
    if (pkCols.length > 0) {
      colLines.push(`  PRIMARY KEY (${pkCols.join(', ')})`);
    }
    for (const field of table.fields) {
      if (!field.foreignKey || !field.references) continue;
      colLines.push(
        `  FOREIGN KEY (${sqlIdentifier(field.name)}) REFERENCES ${sqlIdentifier(field.references.entity)} (${sqlIdentifier(field.references.field)})`
      );
    }
    blocks.push(`CREATE TABLE ${tableName} (\n${colLines.join(',\n')}\n);`);
  }
  return `${blocks.join('\n\n')}\n`;
}

function mermaidIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9_]/g, '_') || 'unnamed';
}

function sqlIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9_]/g, '_') || 'unnamed';
}

function normalizeSqlType(raw: string): string {
  const clean = (raw || 'TEXT').trim().replace(/[^a-zA-Z0-9_(), ]/g, '');
  return clean ? clean.toUpperCase() : 'TEXT';
}
