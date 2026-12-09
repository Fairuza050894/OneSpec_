import type { SystemIR } from '@/types/systemIr';

const q = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ')}"`;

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

export function exportErdMetadataJson(ir: SystemIR): string {
  return JSON.stringify(ir.entities.filter((entity) => entity.kind === 'PHYSICAL_DB_TABLE' && (entity.source === 'DB_CATALOG_LIVE' || entity.source === 'ORM_MIGRATION_AST')).map((entity) => ({
    table: entity.name,
    provenance: entity.source,
    columns: entity.fields.map((field) => ({ name: field.name, type: field.type, nullable: field.nullable, primaryKey: Boolean(field.primaryKey), foreignKey: Boolean(field.foreignKey), references: field.references })),
  })), null, 2);
}

export function exportErdMermaid(ir: SystemIR): string {
  const tables = ir.entities.filter((entity) => entity.kind === 'PHYSICAL_DB_TABLE' && (entity.source === 'DB_CATALOG_LIVE' || entity.source === 'ORM_MIGRATION_AST'));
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

function mermaidIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9_]/g, '_') || 'unnamed';
}
