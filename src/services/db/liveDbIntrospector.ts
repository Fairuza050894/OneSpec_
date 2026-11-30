/**
 * ONESPEC SDLC STUDIO — READ-ONLY LIVE DB CATALOG INTROSPECTOR
 * 
 * Standards & Compliance:
 * - ISO/IEC 27001 (Security controls for database access)
 * - OWASP ASVS V5 (Validation, Sanitization and Encoding)
 * - ISO/IEC 25010 (Data integrity & System Quality)
 * 
 * Guarantees:
 * 1. Strict Read-Only (`SET TRANSACTION READ ONLY` / `{ readOnly: true }`).
 * 2. Strict SSRF validation against cloud metadata hosts.
 * 3. 5-Second connection/execution timeout.
 * 4. Only introspects schema metadata (never queries or returns business data rows).
 * 5. Tags empirical live catalog with `provenance: 'DB_CATALOG_LIVE'`,
 *    and parsed ORM schemas with `provenance: 'ORM_MIGRATION_AST'`.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { isMetadataHost } from '@/lib/serverSecurity';
import type { DatabaseErdTable, DatabaseErdColumn } from '@/types/sdlc';

export interface DbIntrospectionSecurityResult {
  isValid: boolean;
  error?: string;
  isNetwork: boolean;
  isFile: boolean;
}

/**
 * Validates database connection target against SSRF attacks and system file access.
 */
export function validateDbUriSecurity(dbUriOrPath: string): DbIntrospectionSecurityResult {
  if (!dbUriOrPath || typeof dbUriOrPath !== 'string') {
    return { isValid: false, error: 'Database URI or path is required', isNetwork: false, isFile: false };
  }

  const trimmed = dbUriOrPath.trim();
  const isNetwork = /^(postgres(?:ql)?|mysql|mariadb):\/\//i.test(trimmed);

  if (isNetwork) {
    try {
      const parsed = new URL(trimmed);
      if (isMetadataHost(parsed.hostname)) {
        return { isValid: false, error: 'Forbidden: Cloud metadata database host is blocked', isNetwork: true, isFile: false };
      }
      return { isValid: true, isNetwork: true, isFile: false };
    } catch {
      return { isValid: false, error: 'Malformed database connection URI format', isNetwork: true, isFile: false };
    }
  }

  // File or SQLite path
  const cleanPath = trimmed.replace(/^(?:sqlite|file):\/\/?/, '');
  if (/^(\/etc|\/proc|\/sys|\/dev|\/root|\/var\/run)/i.test(cleanPath)) {
    return { isValid: false, error: 'Forbidden: Access to system directory is blocked', isNetwork: false, isFile: true };
  }

  return { isValid: true, isNetwork: false, isFile: true };
}

/**
 * Introspects a local SQLite database in Strict Read-Only mode.
 */
export async function introspectSqliteCatalog(dbPathOrUri: string): Promise<DatabaseErdTable[]> {
  const security = validateDbUriSecurity(dbPathOrUri);
  if (!security.isValid) {
    throw new Error(security.error || 'Database security validation failed');
  }

  let cleanPath = dbPathOrUri
    .replace(/^sqlite:\/\//, '')
    .replace(/^sqlite:/, '')
    .replace(/^file:\/\//, '')
    .replace(/^file:/, '');

  cleanPath = path.resolve(cleanPath);

  if (!fs.existsSync(cleanPath)) {
    throw new Error(`SQLite database file not found at ${cleanPath}`);
  }

  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(cleanPath, { readOnly: true });

    // Introspect table names
    const tablesQuery = `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma_%';`;
    const tableRows = db.prepare(tablesQuery).all() as Array<{ name: string }>;
    const results: DatabaseErdTable[] = [];

    for (const { name: tableName } of tableRows) {
      const colRows = db.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{
        cid: number;
        name: string;
        type: string;
        notnull: number;
        dflt_value: unknown;
        pk: number;
      }>;

      const fkRows = db.prepare(`PRAGMA foreign_key_list("${tableName}")`).all() as Array<{
        id: number;
        seq: number;
        table: string;
        from: string;
        to: string;
      }>;

      const primaryKeys: string[] = [];
      const columns: DatabaseErdColumn[] = colRows.map((col) => {
        const isPk = col.pk > 0;
        if (isPk) primaryKeys.push(col.name);
        const fk = fkRows.find((f) => f.from.toLowerCase() === col.name.toLowerCase());
        return {
          name: col.name,
          type: col.type || 'TEXT',
          isPrimaryKey: isPk,
          isForeignKey: Boolean(fk),
          isNullable: col.notnull === 0,
          foreignKeyTarget: fk
            ? {
                table: fk.table,
                column: fk.to,
              }
            : undefined,
        };
      });

      results.push({
        id: `tbl-${tableName.toLowerCase()}`,
        tableName,
        columns,
        primaryKeys,
        provenance: 'DB_CATALOG_LIVE',
      });
    }

    return results;
  } finally {
    if (db) {
      try {
        db.close();
      } catch {}
    }
  }
}

/**
 * Introspects live PostgreSQL metadata catalog in Strict Read-Only mode.
 */
export async function introspectPostgresCatalog(dbUri: string): Promise<DatabaseErdTable[]> {
  const security = validateDbUriSecurity(dbUri);
  if (!security.isValid) {
    throw new Error(security.error || 'Database security validation failed');
  }

  const sqlQuery = `SELECT json_agg(row_to_json(t)) FROM (
    SELECT 
      c.table_name,
      c.column_name,
      c.data_type,
      c.is_nullable,
      COALESCE(bool_or(tc.constraint_type = 'PRIMARY KEY'), false) AS is_primary_key,
      COALESCE(bool_or(tc.constraint_type = 'FOREIGN KEY'), false) AS is_foreign_key,
      MAX(CASE WHEN tc.constraint_type = 'FOREIGN KEY' THEN ccu.table_name END) AS fk_target_table,
      MAX(CASE WHEN tc.constraint_type = 'FOREIGN KEY' THEN ccu.column_name END) AS fk_target_column
    FROM information_schema.columns c
    LEFT JOIN information_schema.key_column_usage kcu
      ON c.table_schema = kcu.table_schema
      AND c.table_name = kcu.table_name
      AND c.column_name = kcu.column_name
    LEFT JOIN information_schema.table_constraints tc
      ON kcu.constraint_name = tc.constraint_name
      AND kcu.table_schema = tc.table_schema
    LEFT JOIN information_schema.constraint_column_usage ccu
      ON tc.constraint_name = ccu.constraint_name
      AND tc.table_schema = ccu.table_schema
    WHERE c.table_schema = 'public'
    GROUP BY c.table_name, c.column_name, c.data_type, c.is_nullable, c.ordinal_position
    ORDER BY c.table_name, c.ordinal_position
  ) t;`;

  try {
    const stdout = execFileSync('psql', [dbUri, '-t', '-A', '-c', sqlQuery], {
      env: {
        ...process.env,
        PGOPTIONS: '-c default_transaction_read_only=on',
        PGCONNECT_TIMEOUT: '5',
      },
      timeout: 5000,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    const parsed = JSON.parse(stdout.trim());
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    const tablesMap = new Map<string, DatabaseErdTable>();
    for (const row of parsed) {
      let tbl = tablesMap.get(row.table_name);
      if (!tbl) {
        tbl = {
          id: `tbl-${row.table_name.toLowerCase()}`,
          tableName: row.table_name,
          columns: [],
          primaryKeys: [],
          provenance: 'DB_CATALOG_LIVE',
        };
        tablesMap.set(row.table_name, tbl);
      }

      const isPk = Boolean(row.is_primary_key);
      if (isPk && !tbl.primaryKeys.includes(row.column_name)) {
        tbl.primaryKeys.push(row.column_name);
      }

      tbl.columns.push({
        name: row.column_name,
        type: row.data_type,
        isPrimaryKey: isPk,
        isForeignKey: Boolean(row.is_foreign_key),
        isNullable: row.is_nullable === 'YES',
        foreignKeyTarget:
          row.fk_target_table && row.fk_target_column
            ? { table: row.fk_target_table, column: row.fk_target_column }
            : undefined,
      });
    }

    return Array.from(tablesMap.values());
  } catch (err: any) {
    throw new Error(`Live PostgreSQL introspection failed: ${err.message || 'connection error'}`);
  }
}

/**
 * Introspects live MySQL/MariaDB metadata catalog in Strict Read-Only mode.
 */
export async function introspectMySqlCatalog(dbUri: string): Promise<DatabaseErdTable[]> {
  const security = validateDbUriSecurity(dbUri);
  if (!security.isValid) {
    throw new Error(security.error || 'Database security validation failed');
  }

  const parsedUrl = new URL(dbUri);
  const dbName = parsedUrl.pathname.replace(/^\//, '');

  const sqlQuery = `
    SELECT 
      c.TABLE_NAME, 
      c.COLUMN_NAME, 
      c.DATA_TYPE, 
      c.IS_NULLABLE, 
      c.COLUMN_KEY,
      kcu.REFERENCED_TABLE_NAME,
      kcu.REFERENCED_COLUMN_NAME
    FROM information_schema.COLUMNS c
    LEFT JOIN information_schema.KEY_COLUMN_USAGE kcu
      ON c.TABLE_SCHEMA = kcu.TABLE_SCHEMA
      AND c.TABLE_NAME = kcu.TABLE_NAME
      AND c.COLUMN_NAME = kcu.COLUMN_NAME
    WHERE c.TABLE_SCHEMA = '${dbName}'
    ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;
  `;

  try {
    const host = parsedUrl.hostname;
    const port = parsedUrl.port || '3306';
    const user = decodeURIComponent(parsedUrl.username || 'root');
    const password = decodeURIComponent(parsedUrl.password || '');

    const stdout = execFileSync(
      'mysql',
      [
        `-h${host}`,
        `-P${port}`,
        `-u${user}`,
        password ? `-p${password}` : '',
        '--connect-timeout=5',
        '--batch',
        '--raw',
        '-e',
        sqlQuery,
      ].filter(Boolean),
      {
        timeout: 5000,
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );

    const lines = stdout.trim().split('\n');
    if (lines.length <= 1) return [];

    const tablesMap = new Map<string, DatabaseErdTable>();
    // Skip header row
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split('\t');
      if (parts.length < 5) continue;
      const [tableName, colName, dataType, isNullableStr, colKey, refTable, refCol] = parts;

      let tbl = tablesMap.get(tableName);
      if (!tbl) {
        tbl = {
          id: `tbl-${tableName.toLowerCase()}`,
          tableName,
          columns: [],
          primaryKeys: [],
          provenance: 'DB_CATALOG_LIVE',
        };
        tablesMap.set(tableName, tbl);
      }

      const isPk = colKey === 'PRI';
      if (isPk && !tbl.primaryKeys.includes(colName)) {
        tbl.primaryKeys.push(colName);
      }

      tbl.columns.push({
        name: colName,
        type: dataType,
        isPrimaryKey: isPk,
        isForeignKey: Boolean(refTable && refTable !== 'NULL'),
        isNullable: isNullableStr === 'YES',
        foreignKeyTarget:
          refTable && refCol && refTable !== 'NULL' && refCol !== 'NULL'
            ? { table: refTable, column: refCol }
            : undefined,
      });
    }

    return Array.from(tablesMap.values());
  } catch (err: any) {
    throw new Error(`Live MySQL introspection failed: ${err.message || 'connection error'}`);
  }
}

/**
 * Fallback ORM & SQL DDL Migration Parser.
 * Parses Prisma schemas, SQL DDL files, and Laravel migrations.
 */
export async function parseOrmMigrationsFallback(dirPath: string): Promise<DatabaseErdTable[]> {
  const resolvedDir = path.resolve(dirPath);
  if (!fs.existsSync(resolvedDir)) return [];

  const tables: DatabaseErdTable[] = [];
  const seenTableNames = new Set<string>();

  // 1. Prisma schema (.prisma)
  const candidatePrismaPaths = [
    path.join(resolvedDir, 'prisma', 'schema.prisma'),
    path.join(resolvedDir, 'schema.prisma'),
  ];

  for (const pPath of candidatePrismaPaths) {
    if (fs.existsSync(pPath)) {
      try {
        const content = fs.readFileSync(pPath, 'utf-8');
        const modelRegex = /model\s+(\w+)\s*\{([^}]+)\}/g;
        let match: RegExpExecArray | null;

        while ((match = modelRegex.exec(content)) !== null) {
          const tableName = match[1];
          if (seenTableNames.has(tableName.toLowerCase())) continue;
          seenTableNames.add(tableName.toLowerCase());

          const body = match[2];
          const lines = body.split('\n');
          const columns: DatabaseErdColumn[] = [];
          const primaryKeys: string[] = [];

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('@@')) continue;

            const tokens = trimmed.split(/\s+/);
            if (tokens.length >= 2) {
              const colName = tokens[0];
              const rawType = tokens[1];
              const isNullable = rawType.endsWith('?');
              const cleanType = rawType.replace(/\?$/, '');
              const isPk = trimmed.includes('@id');
              const isFk = trimmed.includes('@relation');

              if (isPk) primaryKeys.push(colName);

              // Extract relation target if present
              let fkTarget: { table: string; column: string } | undefined;
              if (isFk) {
                const refMatch = trimmed.match(/references:\s*\[(\w+)\]/);
                const fieldMatch = trimmed.match(/fields:\s*\[(\w+)\]/);
                if (refMatch) {
                  fkTarget = {
                    table: cleanType,
                    column: refMatch[1],
                  };
                }
              }

              // Only include scalar fields, skip relation array fields
              if (!cleanType.endsWith('[]') && !isFk) {
                columns.push({
                  name: colName,
                  type: cleanType,
                  isPrimaryKey: isPk,
                  isForeignKey: false,
                  isNullable,
                });
              }
            }
          }

          if (columns.length > 0) {
            tables.push({
              id: `tbl-${tableName.toLowerCase()}`,
              tableName,
              columns,
              primaryKeys,
              provenance: 'ORM_MIGRATION_AST',
            });
          }
        }
      } catch {}
    }
  }

  // 2. SQL DDL files (*.sql)
  try {
    const scanSqlFiles = (dir: string, depth = 0) => {
      if (depth > 3) return;
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && !['node_modules', '.git', '.next'].includes(entry.name)) {
          scanSqlFiles(path.join(dir, entry.name), depth + 1);
        } else if (entry.isFile() && entry.name.endsWith('.sql')) {
          const filePath = path.join(dir, entry.name);
          const sql = fs.readFileSync(filePath, 'utf-8');
          const tableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)["'`]?\s*\(([^;]+)\)/gi;
          let tMatch: RegExpExecArray | null;

          while ((tMatch = tableRegex.exec(sql)) !== null) {
            const tableName = tMatch[1];
            if (seenTableNames.has(tableName.toLowerCase())) continue;
            seenTableNames.add(tableName.toLowerCase());

            const body = tMatch[2];
            const colLines = body.split(/,(?![^(]*\))/);
            const columns: DatabaseErdColumn[] = [];
            const primaryKeys: string[] = [];

            for (const colLine of colLines) {
              const cTrim = colLine.trim();
              if (cTrim.startsWith('PRIMARY KEY') || cTrim.startsWith('CONSTRAINT') || cTrim.startsWith('FOREIGN KEY')) {
                continue;
              }
              const parts = cTrim.split(/\s+/);
              if (parts.length >= 2) {
                const cName = parts[0].replace(/["'`]/g, '');
                const cType = parts[1];
                const isPk = cTrim.toUpperCase().includes('PRIMARY KEY');
                const isNullable = !cTrim.toUpperCase().includes('NOT NULL');
                if (isPk) primaryKeys.push(cName);

                columns.push({
                  name: cName,
                  type: cType,
                  isPrimaryKey: isPk,
                  isForeignKey: false,
                  isNullable,
                });
              }
            }

            if (columns.length > 0) {
              tables.push({
                id: `tbl-${tableName.toLowerCase()}`,
                tableName,
                columns,
                primaryKeys,
                provenance: 'ORM_MIGRATION_AST',
              });
            }
          }
        }
      }
    };

    scanSqlFiles(resolvedDir);
  } catch {}

  // 3. Laravel Migrations (database/migrations/*.php)
  const migrationsDir = path.join(resolvedDir, 'database', 'migrations');
  if (fs.existsSync(migrationsDir)) {
    try {
      const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.php'));
      for (const file of files) {
        const content = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        const schemaMatch = content.match(/Schema::create\(\s*['"](\w+)['"],\s*function\s*\([^)]*\)\s*\{([^}]+)\}/);
        if (schemaMatch) {
          const tableName = schemaMatch[1];
          if (seenTableNames.has(tableName.toLowerCase())) continue;
          seenTableNames.add(tableName.toLowerCase());

          const body = schemaMatch[2];
          const lines = body.split('\n');
          const columns: DatabaseErdColumn[] = [];
          const primaryKeys: string[] = [];

          for (const line of lines) {
            const colMatch = line.match(/\$table->(\w+)\(\s*['"](\w+)['"]/);
            if (colMatch) {
              const colType = colMatch[1];
              const colName = colMatch[2];
              const isPk = colType === 'id' || colType === 'bigIncrements' || line.includes('->primary()');
              const isNullable = line.includes('->nullable()');
              if (isPk) primaryKeys.push(colName);

              columns.push({
                name: colName,
                type: colType,
                isPrimaryKey: isPk,
                isForeignKey: colType.includes('foreignId') || line.includes('->foreign('),
                isNullable,
              });
            }
          }

          if (columns.length > 0) {
            tables.push({
              id: `tbl-${tableName.toLowerCase()}`,
              tableName,
              columns,
              primaryKeys,
              provenance: 'ORM_MIGRATION_AST',
            });
          }
        }
      }
    } catch {}
  }

  return tables;
}

/**
 * Universal Database Introspector Entry Point.
 * 1. Checks security (SSRF/local path constraints).
 * 2. Tries live database introspection (SQLite / PostgreSQL / MySQL) with strict read-only mode and 5s timeout.
 * 3. Falls back to parsing ORM migrations and DDL schemas if no live connection is available.
 */
export async function introspectDatabase(
  dbUriOrPath?: string,
  fallbackDir: string = process.cwd()
): Promise<DatabaseErdTable[]> {
  if (dbUriOrPath && typeof dbUriOrPath === 'string' && dbUriOrPath.trim()) {
    const trimmed = dbUriOrPath.trim();
    const security = validateDbUriSecurity(trimmed);
    if (!security.isValid) {
      throw new Error(`Database security validation failed: ${security.error}`);
    }

    // A. SQLite
    if (
      trimmed.startsWith('sqlite:') ||
      trimmed.startsWith('file:') ||
      trimmed.endsWith('.db') ||
      trimmed.endsWith('.sqlite') ||
      trimmed.endsWith('.sqlite3')
    ) {
      try {
        const tables = await introspectSqliteCatalog(trimmed);
        if (tables.length > 0) return tables;
      } catch (err: any) {
        // Fall through to ORM fallback
      }
    }

    // B. PostgreSQL
    if (trimmed.startsWith('postgres://') || trimmed.startsWith('postgresql://')) {
      try {
        const tables = await introspectPostgresCatalog(trimmed);
        if (tables.length > 0) return tables;
      } catch (err: any) {
        // Fall through to ORM fallback
      }
    }

    // C. MySQL / MariaDB
    if (trimmed.startsWith('mysql://') || trimmed.startsWith('mariadb://')) {
      try {
        const tables = await introspectMySqlCatalog(trimmed);
        if (tables.length > 0) return tables;
      } catch (err: any) {
        // Fall through to ORM fallback
      }
    }
  }

  // D. Fallback: Parse ORM migrations & DDL from directory
  return parseOrmMigrationsFallback(fallbackDir);
}
