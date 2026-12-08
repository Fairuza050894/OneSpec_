/**
 * ONESPEC SDLC STUDIO — REGEX-BASED POLYGLOT ROUTE & DTO ANALYZER
 *
 * Honest Analysis Disclosure:
 * This engine performs deterministic, multi-pass regular-expression pattern matching
 * (not native C/WASM tree-sitter AST compilation). Cross-file mount resolution and
 * DTO binding are heuristic and always paired with `confidence` + `file:line` evidence.
 *
 * Supported Frameworks:
 * - TypeScript/JavaScript: Express, Fastify, NestJS, Next.js (App Router)
 * - PHP: Laravel
 * - Python: FastAPI, Django (`urlpatterns`), Flask (`@app.route` / `Blueprint`)
 * - Go: Gin (`r.Group` / `.GET|.POST|...`)
 * - Java/Kotlin: Spring Boot (`@RestController`, `@RequestMapping`, `@GetMapping`...)
 *
 * Standards & Compliance:
 * - ISO/IEC/IEEE 29148:2018 (Requirements Engineering & Decomposition)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & Traceability)
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { parameterizeRoutePath } from '../crawler/navigation';
import type { EvidenceProvenance } from '@/types/systemIr';

export const SUPPORTED_ANALYZER_FRAMEWORKS = [
  'Express',
  'Fastify',
  'NestJS',
  'Next.js',
  'Laravel',
  'FastAPI',
  'Django',
  'Flask',
  'Go Gin',
  'Spring Boot',
  'ASP.NET Core',
] as const;

export type SupportedAnalyzerFramework = (typeof SUPPORTED_ANALYZER_FRAMEWORKS)[number];

export interface AstDtoField {
  name: string;
  type: string;
  required: boolean;
  constraintExpression: string;
  errorMessage?: string;
  min?: number;
  max?: number;
  pattern?: string;
  enumValues?: string[];
}

export interface AstDtoDeclaration {
  name: string;
  sourceFile: string;
  lineNumber: number;
  framework:
    | 'ZOD'
    | 'JOI'
    | 'CLASS_VALIDATOR'
    | 'LARAVEL_FORM_REQUEST'
    | 'PYDANTIC'
    | 'GO_STRUCT'
    | 'SPRING_DTO';
  fields: AstDtoField[];
}

export interface AstRouteMount {
  prefix: string;
  targetIdentifier: string;
  sourceFile: string;
  lineNumber: number;
  framework: 'EXPRESS' | 'FASTIFY' | 'NESTJS' | 'LARAVEL' | 'FASTAPI' | 'FLASK' | 'DJANGO' | 'GIN' | 'SPRING_BOOT';
}

export interface AstEndpointDeclaration {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';
  path: string; // Canonical parameterized path (e.g. /api/v1/orders/:id)
  rawPath: string; // Unparameterized path as declared in code
  sourceFile: string;
  lineNumber: number;
  fileLine: string; // e.g. "src/routes/orderRouter.ts:54"
  confidence: number; // 0..1 calibrated confidence score
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  framework?: SupportedAnalyzerFramework;
  snippet: string; // Max 3 lines of source code
  handlerName?: string;
  controllerName?: string;
  boundDtoSchemaName?: string;
  boundDtoFields?: AstDtoField[];
  mountPrefix?: string;
  provenance: EvidenceProvenance;
}

export interface SkippedSourceFile {
  file: string;
  reason: string;
}

export interface AstCoverageReport {
  totalFilesScanned: number;
  parsedFilesCount: number;
  skippedFilesCount: number;
  skippedFiles: SkippedSourceFile[];
  detectedRoutesCount: number;
  grepRouteCandidateCount: number;
  supportedFrameworks: readonly string[];
  frameworkCounts: Record<string, number>;
}

export interface AstAnalysisReport {
  projectPath: string;
  analyzedAt: string;
  analyzerEngine: 'REGEX_ROUTE_ANALYZER';
  routes: AstEndpointDeclaration[];
  dtos: AstDtoDeclaration[];
  mounts: AstRouteMount[];
  totalFilesScanned: number;
  supportedFrameworks: readonly string[];
  coverage: AstCoverageReport;
}

export function extractSourceSnippet(content: string, lineNumber: number, maxLines: number = 3): string {
  const lines = content.split('\n');
  const start = Math.max(0, lineNumber - 1);
  const end = Math.min(lines.length, start + maxLines);
  return lines.slice(start, end).join('\n').trim();
}

function combineRoutePaths(prefix: string, subPath: string): string {
  const cleanPrefix = (prefix || '').trim().replace(/\/+$/, '');
  const cleanSub = (subPath || '').trim().replace(/^\/+/, '');

  if (!cleanPrefix && !cleanSub) return '/';
  if (!cleanPrefix) return `/${cleanSub}`;
  if (!cleanSub) return cleanPrefix.startsWith('/') ? cleanPrefix : `/${cleanPrefix}`;

  const candidate = `/${cleanSub}`;
  if (candidate === cleanPrefix || candidate.startsWith(`${cleanPrefix}/`)) {
    return candidate;
  }
  const normalizedPrefix = cleanPrefix.startsWith('/') ? cleanPrefix : `/${cleanPrefix}`;
  return `${normalizedPrefix}/${cleanSub}`.replace(/\/+/g, '/');
}

function normalizeFrameworkParamsToColon(rawPath: string): string {
  return (rawPath || '/')
    .replace(/\(\?P<([a-zA-Z0-9_]+)>[^)]+\)/g, ':$1')
    .replace(/<(?:[a-zA-Z_][a-zA-Z0-9_]*:)?([a-zA-Z0-9_]+)>/g, ':$1')
    .replace(/\^|\$/g, '');
}

const SUPPORTED_SOURCE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.php', '.py', '.go', '.java', '.kt', '.cs']);
const UNSUPPORTED_CODE_EXTS = new Set(['.rb', '.rs', '.scala', '.swift', '.dart', '.groovy']);
const RAW_ROUTE_HINT_RE =
  /(?:@(?:RestController|RequestMapping|GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping|app\.route|bp\.route|Get|Post|Put|Delete|Patch|Controller)\b|\b(?:app|router|fastify)\.(?:get|post|put|patch|delete|use)\s*\(|Route::(?:get|post|put|patch|delete|prefix)\s*\(|\.(?:GET|POST|PUT|PATCH|DELETE|Group)\s*\(|\b(?:urlpatterns|re_path|path)\s*(?:=|\())/g;

export class RegexRouteAnalyzer {
  private ignoredDirs = new Set([
    'node_modules',
    '.git',
    '.next',
    'dist',
    'build',
    'out',
    '.turbo',
    '.vercel',
    'coverage',
    '__pycache__',
    'vendor',
    'storage',
    'target',
    'venv',
    '.venv',
  ]);

  public async analyzeDirectory(dirPath: string): Promise<AstAnalysisReport> {
    const resolvedDir = path.resolve(dirPath);
    const fileEntries: Array<{ relPath: string; fullPath: string; ext: string }> = [];
    const skippedFiles: SkippedSourceFile[] = [];

    const collectFiles = (curDir: string) => {
      if (!fs.existsSync(curDir)) return;
      const entries = fs.readdirSync(curDir, { withFileTypes: true });

      for (const entry of entries) {
        if (this.ignoredDirs.has(entry.name) || entry.name.startsWith('.onespec-')) continue;
        if (entry.isDirectory() && entry.name.startsWith('.') && entry.name !== '.github') continue;

        const full = path.join(curDir, entry.name);
        if (entry.isDirectory()) {
          collectFiles(full);
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          const relPath = path.relative(resolvedDir, full).replace(/\\/g, '/');
          if (SUPPORTED_SOURCE_EXTS.has(ext)) {
            if (entry.name.endsWith('.min.js') || entry.name.endsWith('.d.ts')) {
              skippedFiles.push({ file: relPath, reason: 'Minified or declaration artifact excluded from route extraction' });
              continue;
            }
            fileEntries.push({ relPath, fullPath: full, ext });
          } else if (UNSUPPORTED_CODE_EXTS.has(ext)) {
            skippedFiles.push({ file: relPath, reason: `Unsupported source extension (${ext})` });
          }
        }
      }
    };

    collectFiles(resolvedDir);

    const fileContentCache = new Map<string, string>();
    for (const f of fileEntries) {
      try {
        const stat = fs.statSync(f.fullPath);
        if (stat.size > 2 * 1024 * 1024) {
          skippedFiles.push({ file: f.relPath, reason: 'File exceeds 2MB regex parser limit' });
          continue;
        }
        const text = fs.readFileSync(f.fullPath, 'utf-8');
        if (text.includes('\0')) {
          skippedFiles.push({ file: f.relPath, reason: 'Binary or null-byte payload cannot be parsed as UTF-8 source' });
          continue;
        }
        fileContentCache.set(f.relPath, text);
      } catch (err: unknown) {
        skippedFiles.push({
          file: f.relPath,
          reason: err instanceof Error ? err.message : 'Unreadable source file',
        });
      }
    }

    const globalImports = new Map<string, Map<string, string>>();
    const globalDtos = new Map<string, AstDtoDeclaration>();
    const fileScopedDtos = new Map<string, Map<string, AstDtoDeclaration>>();
    const globalMounts: AstRouteMount[] = [];
    const rawRoutes: Array<AstEndpointDeclaration & { targetRouterName?: string }> = [];
    let grepRouteCandidateCount = 0;

    for (const { relPath, ext } of fileEntries) {
      const content = fileContentCache.get(relPath);
      if (content === undefined) continue;

      RAW_ROUTE_HINT_RE.lastIndex = 0;
      const hintMatches = content.match(RAW_ROUTE_HINT_RE);
      if (hintMatches) {
        grepRouteCandidateCount += hintMatches.length;
      }

      const fileImportMap = new Map<string, string>();
      globalImports.set(relPath, fileImportMap);

      const fileDtoMap = new Map<string, AstDtoDeclaration>();
      fileScopedDtos.set(relPath, fileDtoMap);

      try {
        if (['.ts', '.tsx', '.js', '.jsx'].includes(ext)) {
          this.parseTypeScriptImports(relPath, content, fileImportMap);
          this.parseTypeScriptDtos(relPath, content, globalDtos, fileDtoMap);
          this.parseTypeScriptMounts(relPath, content, fileImportMap, globalMounts);
          this.parseTypeScriptRoutes(relPath, content, rawRoutes);
        } else if (ext === '.php') {
          this.parsePhpLaravelRoutesAndDtos(relPath, content, globalDtos, fileDtoMap, globalMounts, rawRoutes);
        } else if (ext === '.py') {
          this.parsePythonRoutesAndDtos(relPath, content, globalDtos, fileDtoMap, globalMounts, rawRoutes);
        } else if (ext === '.go') {
          this.parseGoGinRoutesAndDtos(relPath, content, globalDtos, fileDtoMap, globalMounts, rawRoutes);
        } else if (ext === '.java' || ext === '.kt') {
          this.parseJavaSpringBootRoutesAndDtos(relPath, content, globalDtos, fileDtoMap, globalMounts, rawRoutes);
        } else if (ext === '.cs') {
          this.parseAspNetRoutes(relPath, content, rawRoutes);
        }
      } catch (parseErr: unknown) {
        skippedFiles.push({
          file: relPath,
          reason: parseErr instanceof Error ? `Parser exception: ${parseErr.message}` : 'Parser failure',
        });
      }
    }

    // Second Pass: Cross-File Prefix Mount Resolution & DTO Binding Fusion
    const resolvedRoutes: AstEndpointDeclaration[] = [];
    const mountByRouterName = new Map<string, string[]>();
    const mountByFilePath = new Map<string, string[]>();

    for (const mount of globalMounts) {
      if (!mountByRouterName.has(mount.targetIdentifier)) {
        mountByRouterName.set(mount.targetIdentifier, []);
      }
      mountByRouterName.get(mount.targetIdentifier)!.push(mount.prefix);

      const normTarget = mount.targetIdentifier.replace(/\.[^.]+$/, '');
      if (!mountByFilePath.has(normTarget)) {
        mountByFilePath.set(normTarget, []);
      }
      mountByFilePath.get(normTarget)!.push(mount.prefix);
    }

    const frameworkCounts: Record<string, number> = {};

    for (const route of rawRoutes) {
      const fileBase = path.basename(route.sourceFile).replace(/\.[^.]+$/, '');
      const fileRelNorm = route.sourceFile.replace(/\.[^.]+$/, '');

      let prefixes: string[] = [];
      let resolvedAcrossFile = false;

      if (route.targetRouterName && mountByRouterName.has(route.targetRouterName)) {
        prefixes = mountByRouterName.get(route.targetRouterName)!;
        resolvedAcrossFile = true;
      } else if (mountByFilePath.has(fileRelNorm)) {
        prefixes = mountByFilePath.get(fileRelNorm)!;
        resolvedAcrossFile = true;
      } else if (mountByFilePath.has(fileBase)) {
        prefixes = mountByFilePath.get(fileBase)!;
        resolvedAcrossFile = true;
      } else if (route.mountPrefix) {
        prefixes = [route.mountPrefix];
      }

      const activePrefix = prefixes[0] || '';
      const mergedRaw = combineRoutePaths(activePrefix, route.rawPath);
      const colonNormalized = normalizeFrameworkParamsToColon(mergedRaw);
      const parameterized = parameterizeRoutePath(colonNormalized);

      let boundDtoName = route.boundDtoSchemaName;
      let boundDtoFields = route.boundDtoFields;

      if (boundDtoName && !boundDtoFields) {
        const localDtos = fileScopedDtos.get(route.sourceFile);
        let dto = localDtos?.get(boundDtoName);

        if (!dto) {
          const importMap = globalImports.get(route.sourceFile);
          const targetFile = importMap?.get(boundDtoName);
          if (targetFile) {
            const importedDtos = fileScopedDtos.get(targetFile);
            dto = importedDtos?.get(boundDtoName);
          }
        }

        if (!dto) {
          dto = globalDtos.get(boundDtoName);
        }

        if (dto) {
          boundDtoFields = dto.fields;
        }
      }

      const finalConfidence = resolvedAcrossFile && route.confidence > 0.85 ? 0.85 : route.confidence;
      const confidenceLevel: AstEndpointDeclaration['confidenceLevel'] =
        finalConfidence >= 0.85 ? 'HIGH' : finalConfidence >= 0.65 ? 'MEDIUM' : 'LOW';

      if (route.framework) {
        frameworkCounts[route.framework] = (frameworkCounts[route.framework] || 0) + 1;
      }

      resolvedRoutes.push({
        method: route.method,
        path: parameterized,
        rawPath: mergedRaw,
        sourceFile: route.sourceFile,
        lineNumber: route.lineNumber,
        fileLine: route.fileLine || `${route.sourceFile}:${route.lineNumber}`,
        confidence: finalConfidence,
        confidenceLevel,
        framework: route.framework,
        snippet: route.snippet,
        handlerName: route.handlerName,
        controllerName: route.controllerName,
        boundDtoSchemaName: boundDtoName,
        boundDtoFields,
        mountPrefix: activePrefix || undefined,
        provenance: 'STATIC_AST',
      });
    }

    const parsedFilesCount = fileContentCache.size;
    return {
      projectPath: resolvedDir,
      analyzedAt: new Date().toISOString(),
      analyzerEngine: 'REGEX_ROUTE_ANALYZER',
      routes: resolvedRoutes,
      dtos: Array.from(globalDtos.values()),
      mounts: globalMounts,
      totalFilesScanned: parsedFilesCount,
      supportedFrameworks: SUPPORTED_ANALYZER_FRAMEWORKS,
      coverage: {
        totalFilesScanned: fileEntries.length + skippedFiles.filter((s) => !fileEntries.some((f) => f.relPath === s.file)).length,
        parsedFilesCount,
        skippedFilesCount: skippedFiles.length,
        skippedFiles,
        detectedRoutesCount: resolvedRoutes.length,
        grepRouteCandidateCount,
        supportedFrameworks: SUPPORTED_ANALYZER_FRAMEWORKS,
        frameworkCounts,
      },
    };
  }

  private parseAspNetRoutes(
    relPath: string,
    content: string,
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>
  ): void {
    const classPrefix = content.match(/\[Route\(\s*"([^"]+)"\s*\)\s*\][\s\S]*?class\s+\w+/)?.[1] || '';
    const methodRe = /\[(HttpGet|HttpPost|HttpPut|HttpDelete|HttpPatch)(?:\(\s*"([^"]*)"\s*\))?\][\s\S]{0,500}?(?:public|private|protected|internal)\s+(?:async\s+)?[\w<>?,\[\].]+\s+(\w+)\s*\(/gi;
    let match: RegExpExecArray | null;
    while ((match = methodRe.exec(content))) {
      const method = match[1].slice(4).toUpperCase() as AstEndpointDeclaration['method'];
      const rawPath = combineRoutePaths(classPrefix, match[2] || '');
      const lineNumber = content.slice(0, match.index).split('\n').length;
      this.pushRawRoute(routes, { method, path: parameterizeRoutePath(rawPath || '/'), rawPath: rawPath || '/', sourceFile: relPath, lineNumber, confidence: 0.85, framework: 'ASP.NET Core', snippet: extractSourceSnippet(content, lineNumber), handlerName: match[3], provenance: 'STATIC_AST' });
    }
    const minimalRe = /\b\w+\s*\.\s*Map(Get|Post|Put|Delete)\s*\(\s*"([^"]+)"/g;
    while ((match = minimalRe.exec(content))) {
      const method = match[1].toUpperCase() as AstEndpointDeclaration['method'];
      const rawPath = match[2];
      const lineNumber = content.slice(0, match.index).split('\n').length;
      this.pushRawRoute(routes, { method, path: parameterizeRoutePath(rawPath), rawPath, sourceFile: relPath, lineNumber, confidence: 0.82, framework: 'ASP.NET Core', snippet: extractSourceSnippet(content, lineNumber), provenance: 'STATIC_AST' });
    }
  }

  private pushRawRoute(
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>,
    route: Omit<AstEndpointDeclaration, 'fileLine' | 'confidenceLevel'> & { targetRouterName?: string }
  ): void {
    const confidenceLevel: AstEndpointDeclaration['confidenceLevel'] =
      route.confidence >= 0.85 ? 'HIGH' : route.confidence >= 0.65 ? 'MEDIUM' : 'LOW';
    routes.push({
      ...route,
      fileLine: `${route.sourceFile}:${route.lineNumber}`,
      confidenceLevel,
    });
  }

  private parseTypeScriptImports(relPath: string, content: string, fileImportMap: Map<string, string>): void {
    const importRegex = /import\s+(?:([a-zA-Z0-9_]+)|\{([^}]+)\}|\*\s+as\s+([a-zA-Z0-9_]+))\s+from\s+['"]([^'"]+)['"]/g;
    let match: RegExpExecArray | null;

    while ((match = importRegex.exec(content)) !== null) {
      const defaultImport = match[1];
      const namedImports = match[2];
      const namespaceImport = match[3];
      const specifier = match[4];

      if (specifier.startsWith('.')) {
        const dir = path.dirname(relPath);
        const resolvedPath = path.normalize(path.join(dir, specifier)).replace(/\\/g, '/');
        const targetFile = `${resolvedPath}.ts`;

        if (defaultImport) fileImportMap.set(defaultImport, targetFile);
        if (namespaceImport) fileImportMap.set(namespaceImport, targetFile);
        if (namedImports) {
          for (const item of namedImports.split(',')) {
            const trimmed = item.trim();
            if (!trimmed) continue;
            const parts = trimmed.split(/\s+as\s+/);
            const alias = (parts[1] || parts[0]).trim();
            fileImportMap.set(alias, targetFile);
          }
        }
      }
    }

    const requireRegex = /(?:const|let|var)\s+(?:\{([^}]+)\}|([a-zA-Z0-9_]+))\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g;
    while ((match = requireRegex.exec(content)) !== null) {
      const namedReq = match[1];
      const defaultReq = match[2];
      const specifier = match[3];

      if (specifier.startsWith('.')) {
        const dir = path.dirname(relPath);
        const resolvedPath = path.normalize(path.join(dir, specifier)).replace(/\\/g, '/');
        if (defaultReq) fileImportMap.set(defaultReq, resolvedPath);
        if (namedReq) {
          for (const item of namedReq.split(',')) {
            const trimmed = item.trim();
            if (!trimmed) continue;
            const parts = trimmed.split(':');
            const alias = (parts[1] || parts[0]).trim();
            fileImportMap.set(alias, resolvedPath);
          }
        }
      }
    }
  }

  private parseTypeScriptDtos(
    relPath: string,
    content: string,
    globalDtos: Map<string, AstDtoDeclaration>,
    fileDtoMap: Map<string, AstDtoDeclaration>
  ): void {
    const zodRegex = /(?:export\s+)?const\s+([a-zA-Z0-9_]+)\s*=\s*z\.object\(\s*\{([\s\S]*?)\}\s*\)/g;
    let match: RegExpExecArray | null;

    while ((match = zodRegex.exec(content)) !== null) {
      const schemaName = match[1];
      const body = match[2];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const fields: AstDtoField[] = [];

      const fieldRegex = /([a-zA-Z0-9_]+)\s*:\s*z\.([a-zA-Z0-9_]+)\(\s*([^)]*)\)([^,\n]*)/g;
      let fMatch: RegExpExecArray | null;

      while ((fMatch = fieldRegex.exec(body)) !== null) {
        const fieldName = fMatch[1];
        const baseType = fMatch[2];
        const arg = fMatch[3] ? fMatch[3].trim() : '';
        const chain = fMatch[4] ? fMatch[4].trim() : '';

        const isOptional = chain.includes('.optional()') || chain.includes('.nullish()');
        let min: number | undefined;
        let max: number | undefined;
        const minMatch = chain.match(/\.min\(\s*(\d+)/);
        if (minMatch) min = parseInt(minMatch[1], 10);
        const maxMatch = chain.match(/\.max\(\s*(\d+)/);
        if (maxMatch) max = parseInt(maxMatch[1], 10);

        let enumVals: string[] | undefined;
        if (baseType === 'enum') {
          const enumMatch = arg.match(/\[([\s\S]*?)\]/);
          if (enumMatch) {
            enumVals = enumMatch[1].split(',').map((v) => v.trim().replace(/['"]/g, '')).filter(Boolean);
          }
        }

        fields.push({
          name: fieldName,
          type: baseType,
          required: !isOptional,
          constraintExpression: `z.${baseType}()${chain}`,
          errorMessage: `Field ${fieldName} must satisfy z.${baseType}()${chain}`,
          min,
          max,
          enumValues: enumVals,
        });
      }

      const dtoDecl: AstDtoDeclaration = {
        name: schemaName,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'ZOD',
        fields,
      };

      globalDtos.set(schemaName, dtoDecl);
      fileDtoMap.set(schemaName, dtoDecl);
    }

    const classRegex = /class\s+([a-zA-Z0-9_]*(?:Dto|Request|Command))\s*\{([\s\S]*?)\n\}/g;
    while ((match = classRegex.exec(content)) !== null) {
      const className = match[1];
      const body = match[2];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const fields: AstDtoField[] = [];

      const propRegex = /((?:@\w+\([^)]*\)\s*)+)([a-zA-Z0-9_]+)\s*[:?]\s*([a-zA-Z0-9_<>]+)/g;
      let pMatch: RegExpExecArray | null;

      while ((pMatch = propRegex.exec(body)) !== null) {
        const decorators = pMatch[1];
        const propName = pMatch[2];
        const propType = pMatch[3];
        const isOptional = decorators.includes('@IsOptional') || decorators.includes('?');

        fields.push({
          name: propName,
          type: propType,
          required: !isOptional,
          constraintExpression: decorators.trim().replace(/\s+/g, ' '),
        });
      }

      if (fields.length > 0) {
        const dtoDecl: AstDtoDeclaration = {
          name: className,
          sourceFile: relPath,
          lineNumber: lineNum,
          framework: 'CLASS_VALIDATOR',
          fields,
        };
        globalDtos.set(className, dtoDecl);
        fileDtoMap.set(className, dtoDecl);
      }
    }
  }

  private parseTypeScriptMounts(
    relPath: string,
    content: string,
    fileImportMap: Map<string, string>,
    globalMounts: AstRouteMount[]
  ): void {
    const expressMountRegex = /(?:app|router)\.use\(\s*['"]([^'"]+)['"]\s*,\s*([a-zA-Z0-9_]+)\s*\)/g;
    let match: RegExpExecArray | null;

    while ((match = expressMountRegex.exec(content)) !== null) {
      const prefix = match[1];
      const identifier = match[2];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const targetRel = fileImportMap.get(identifier) || identifier;

      globalMounts.push({
        prefix,
        targetIdentifier: targetRel,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'EXPRESS',
      });
    }

    const fastifyMountRegex = /fastify\.register\(\s*([a-zA-Z0-9_]+)\s*,\s*\{\s*prefix\s*:\s*['"]([^'"]+)['"]/g;
    while ((match = fastifyMountRegex.exec(content)) !== null) {
      const identifier = match[1];
      const prefix = match[2];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const targetRel = fileImportMap.get(identifier) || identifier;

      globalMounts.push({
        prefix,
        targetIdentifier: targetRel,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'FASTIFY',
      });
    }

    const nestControllerMatch = /@Controller\(\s*(?:['"]([^'"]*)['"])?\s*\)\s*export\s+class\s+([a-zA-Z0-9_]+)/.exec(content);
    if (nestControllerMatch) {
      const prefix = nestControllerMatch[1] || '';
      const className = nestControllerMatch[2];
      const lineNum = content.substring(0, nestControllerMatch.index).split('\n').length;

      globalMounts.push({
        prefix: prefix.startsWith('/') ? prefix : `/${prefix}`,
        targetIdentifier: className,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'NESTJS',
      });
    }
  }

  private parseTypeScriptRoutes(
    relPath: string,
    content: string,
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>
  ): void {
    if (relPath.includes('app/') && (relPath.endsWith('/route.ts') || relPath.endsWith('/route.js'))) {
      const dir = path.dirname(relPath);
      const cleanRoute = dir.replace(/^(?:src\/)?app\/?/, '/').replace(/\/\([^)]+\)/g, '');
      const basePath = cleanRoute === '' || cleanRoute === '/.' ? '/' : cleanRoute.startsWith('/') ? cleanRoute : `/${cleanRoute}`;
      const methods: Array<AstEndpointDeclaration['method']> = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];

      for (const m of methods) {
        const mRegex = new RegExp(`export\\s+(?:async\\s+)?function\\s+${m}\\b`);
        const mMatch = mRegex.exec(content);
        if (mMatch) {
          const lineNum = content.substring(0, mMatch.index).split('\n').length;
          const dtoMatch = content.match(/([a-zA-Z0-9_]+)\.(?:safeParse|parse)\(/);
          this.pushRawRoute(routes, {
            method: m,
            path: parameterizeRoutePath(basePath),
            rawPath: basePath,
            sourceFile: relPath,
            lineNumber: lineNum,
            confidence: 0.95,
            framework: 'Next.js',
            snippet: extractSourceSnippet(content, lineNum),
            boundDtoSchemaName: dtoMatch?.[1],
            provenance: 'STATIC_AST',
          });
        }
      }
      return;
    }

    const routeRegex = /\b(app|router|fastify)\.(get|post|put|patch|delete|options|head)\(\s*['"]([^'"]+)['"]([\s\S]*?)(?=\b(?:app|router|fastify)\.|\n\s*export|\n\s*module\.exports|$)/gi;
    let match: RegExpExecArray | null;

    while ((match = routeRegex.exec(content)) !== null) {
      const routerVar = match[1];
      const methodStr = match[2].toUpperCase() as AstEndpointDeclaration['method'];
      const rawPath = match[3];
      const handlerBody = match[4] || '';
      const lineNum = content.substring(0, match.index).split('\n').length;
      const dtoMatch =
        handlerBody.match(/(?:validate|validator|zodValidator|body)\(\s*([a-zA-Z0-9_]+)/i) ||
        handlerBody.match(/([a-zA-Z0-9_]+)\.(?:safeParse|parse)\(/);

      this.pushRawRoute(routes, {
        method: methodStr,
        path: parameterizeRoutePath(rawPath),
        rawPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        confidence: 0.9,
        framework: routerVar.toLowerCase() === 'fastify' ? 'Fastify' : 'Express',
        snippet: extractSourceSnippet(content, lineNum),
        targetRouterName: routerVar,
        boundDtoSchemaName: dtoMatch?.[1],
        provenance: 'STATIC_AST',
      });
    }

    const nestMethodRegex = /@(Get|Post|Put|Patch|Delete)\(\s*(?:['"]([^'"]*)['"])?\s*\)\s*(?:@\w+\([^)]*\)\s*)*(?:async\s+)?([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\)/g;
    while ((match = nestMethodRegex.exec(content)) !== null) {
      const methodStr = match[1].toUpperCase() as AstEndpointDeclaration['method'];
      const subPath = match[2] || '';
      const handlerName = match[3];
      const params = match[4] || '';
      const lineNum = content.substring(0, match.index).split('\n').length;
      const bodyDtoMatch = params.match(/@Body\(\)\s*[a-zA-Z0-9_]+\s*:\s*([a-zA-Z0-9_]+)/);
      const controllerMatch = /@Controller\(\s*(?:['"]([^'"]*)['"])?\s*\)/.exec(content);
      const prefix = controllerMatch ? controllerMatch[1] || '' : '';
      const fullPath = combineRoutePaths(prefix, subPath);

      this.pushRawRoute(routes, {
        method: methodStr,
        path: parameterizeRoutePath(fullPath),
        rawPath: fullPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        confidence: 0.92,
        framework: 'NestJS',
        snippet: extractSourceSnippet(content, lineNum),
        handlerName,
        boundDtoSchemaName: bodyDtoMatch?.[1],
        mountPrefix: prefix ? (prefix.startsWith('/') ? prefix : `/${prefix}`) : undefined,
        provenance: 'STATIC_AST',
      });
    }
  }

  private parsePhpLaravelRoutesAndDtos(
    relPath: string,
    content: string,
    globalDtos: Map<string, AstDtoDeclaration>,
    fileDtoMap: Map<string, AstDtoDeclaration>,
    globalMounts: AstRouteMount[],
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>
  ): void {
    const prefixRegex = /Route::prefix\(\s*['"]([^'"]+)['"]\s*\)->group\(/g;
    let match: RegExpExecArray | null;

    while ((match = prefixRegex.exec(content)) !== null) {
      const prefix = match[1];
      const lineNum = content.substring(0, match.index).split('\n').length;
      globalMounts.push({
        prefix: prefix.startsWith('/') ? prefix : `/${prefix}`,
        targetIdentifier: relPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'LARAVEL',
      });
    }

    const routeRegex = /Route::(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"](?:\s*,\s*\[?([a-zA-Z0-9_]+)(?:::class)?(?:,\s*['"]([a-zA-Z0-9_]+)['"])?\]?)?/gi;
    while ((match = routeRegex.exec(content)) !== null) {
      const methodStr = match[1].toUpperCase() as AstEndpointDeclaration['method'];
      const rawPath = match[2];
      const controller = match[3];
      const action = match[4];
      const lineNum = content.substring(0, match.index).split('\n').length;

      let activePrefix = '';
      const beforeContent = content.substring(0, match.index);
      const lastGroupMatch = beforeContent.lastIndexOf('Route::prefix(');
      if (lastGroupMatch !== -1) {
        const sub = beforeContent.substring(lastGroupMatch);
        const pMatch = sub.match(/Route::prefix\(\s*['"]([^'"]+)['"]/);
        if (pMatch) activePrefix = pMatch[1];
      }

      const mergedPath = combineRoutePaths(activePrefix, rawPath);

      this.pushRawRoute(routes, {
        method: methodStr,
        path: parameterizeRoutePath(mergedPath),
        rawPath: mergedPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        confidence: 0.9,
        framework: 'Laravel',
        snippet: extractSourceSnippet(content, lineNum),
        controllerName: controller,
        handlerName: action,
        mountPrefix: activePrefix ? (activePrefix.startsWith('/') ? activePrefix : `/${activePrefix}`) : undefined,
        provenance: 'STATIC_AST',
      });
    }

    const validateRegex = /(?:\$request->validate\(\s*\[|public\s+function\s+rules\(\)[^{]*\{[\s\S]*?return\s*\[)([\s\S]*?)\]/g;
    while ((match = validateRegex.exec(content)) !== null) {
      const rulesBody = match[1];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const fields: AstDtoField[] = [];
      const ruleEntryRegex = /['"]([a-zA-Z0-9_]+)['"]\s*=>\s*['"]([^'"]+)['"]/g;
      let rMatch: RegExpExecArray | null;

      while ((rMatch = ruleEntryRegex.exec(rulesBody)) !== null) {
        const fieldName = rMatch[1];
        const ruleStr = rMatch[2];
        fields.push({
          name: fieldName,
          type: ruleStr.includes('numeric') || ruleStr.includes('integer') ? 'number' : 'string',
          required: ruleStr.includes('required'),
          constraintExpression: ruleStr,
          errorMessage: `Field ${fieldName} must satisfy ${ruleStr}`,
        });
      }

      if (fields.length > 0) {
        const dtoName = path.basename(relPath).replace(/\.php$/, '');
        const dtoDecl: AstDtoDeclaration = {
          name: dtoName,
          sourceFile: relPath,
          lineNumber: lineNum,
          framework: 'LARAVEL_FORM_REQUEST',
          fields,
        };
        globalDtos.set(dtoName, dtoDecl);
        fileDtoMap.set(dtoName, dtoDecl);
      }
    }
  }

  /**
   * Python: FastAPI + Flask (`@app.route` / `Blueprint`) + Django (`urlpatterns`)
   */
  private parsePythonRoutesAndDtos(
    relPath: string,
    content: string,
    globalDtos: Map<string, AstDtoDeclaration>,
    fileDtoMap: Map<string, AstDtoDeclaration>,
    globalMounts: AstRouteMount[],
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>
  ): void {
    let match: RegExpExecArray | null;

    // 1A. FastAPI APIRouter(prefix="/api/v1/orders")
    const routerPrefixMatch = /APIRouter\(\s*(?:.*prefix=['"]([^'"]+)['"])?/g;
    while ((match = routerPrefixMatch.exec(content)) !== null) {
      if (match[1]) {
        const prefix = match[1];
        const lineNum = content.substring(0, match.index).split('\n').length;
        globalMounts.push({
          prefix: prefix.startsWith('/') ? prefix : `/${prefix}`,
          targetIdentifier: relPath,
          sourceFile: relPath,
          lineNumber: lineNum,
          framework: 'FASTAPI',
        });
      }
    }

    // 1B. Flask Blueprint('orders', __name__, url_prefix='/api/orders')
    const flaskBpRegex = /([a-zA-Z0-9_]+)\s*=\s*Blueprint\([^)]*url_prefix\s*=\s*['"]([^'"]+)['"]/g;
    const flaskBpPrefixes = new Map<string, string>();
    while ((match = flaskBpRegex.exec(content)) !== null) {
      const bpVar = match[1];
      const bpPrefix = match[2].startsWith('/') ? match[2] : `/${match[2]}`;
      const lineNum = content.substring(0, match.index).split('\n').length;
      flaskBpPrefixes.set(bpVar, bpPrefix);
      globalMounts.push({
        prefix: bpPrefix,
        targetIdentifier: bpVar,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'FLASK',
      });
    }

    // 2A. FastAPI / Flask shorthand decorators: @(app|router|bp).(get|post|put|patch|delete)("/path")
    const pyRouteRegex = /@([a-zA-Z0-9_]+)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"](?:.*response_model=([a-zA-Z0-9_]+))?/g;
    while ((match = pyRouteRegex.exec(content)) !== null) {
      const routerVar = match[1];
      const methodStr = match[2].toUpperCase() as AstEndpointDeclaration['method'];
      const rawPath = normalizeFrameworkParamsToColon(match[3]);
      const responseModel = match[4];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const isFlask = flaskBpPrefixes.has(routerVar) || /from\s+flask\b|import\s+flask\b/i.test(content);

      this.pushRawRoute(routes, {
        method: methodStr,
        path: parameterizeRoutePath(rawPath),
        rawPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        confidence: 0.9,
        framework: isFlask ? 'Flask' : 'FastAPI',
        snippet: extractSourceSnippet(content, lineNum),
        targetRouterName: routerVar,
        boundDtoSchemaName: responseModel,
        mountPrefix: flaskBpPrefixes.get(routerVar),
        provenance: 'STATIC_AST',
      });
    }

    // 2B. Flask @app.route('/items/<int:id>', methods=['GET', 'POST'])
    const flaskRouteRegex = /@([a-zA-Z0-9_]+)\.route\(\s*['"]([^'"]+)['"](?:[^)]*methods\s*=\s*\[([^\]]+)\])?[^)]*\)\s*(?:\n\s*def\s+([a-zA-Z0-9_]+))?/g;
    while ((match = flaskRouteRegex.exec(content)) !== null) {
      const routerVar = match[1];
      const rawPath = normalizeFrameworkParamsToColon(match[2]);
      const methodsListRaw = match[3];
      const handlerName = match[4];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const methods: AstEndpointDeclaration['method'][] = methodsListRaw
        ? (methodsListRaw
            .split(',')
            .map((m) => m.replace(/['"\s]/g, '').toUpperCase())
            .filter((m): m is AstEndpointDeclaration['method'] =>
              ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'].includes(m)
            ))
        : ['GET'];

      for (const m of methods) {
        this.pushRawRoute(routes, {
          method: m,
          path: parameterizeRoutePath(rawPath),
          rawPath,
          sourceFile: relPath,
          lineNumber: lineNum,
          confidence: 0.88,
          framework: 'Flask',
          snippet: extractSourceSnippet(content, lineNum),
          handlerName,
          targetRouterName: routerVar,
          mountPrefix: flaskBpPrefixes.get(routerVar),
          provenance: 'STATIC_AST',
        });
      }
    }

    // 2C. Django urlpatterns: path('orders/<int:id>/', views.detail) or re_path(r'^items/(?P<pk>\d+)/$', ...)
    if (/urlpatterns|django\.urls|from\s+django/i.test(content)) {
      const djangoPathRegex = /\b(?:path|re_path|url)\(\s*r?['"]([^'"]*)['"]\s*,\s*([^,)]+)/g;
      while ((match = djangoPathRegex.exec(content)) !== null) {
        const rawPattern = match[1];
        const targetView = match[2].trim();
        if (/include\(/.test(targetView)) continue;
        const normalizedPath = '/' + normalizeFrameworkParamsToColon(rawPattern).replace(/^\/+/, '');
        const lineNum = content.substring(0, match.index).split('\n').length;

        this.pushRawRoute(routes, {
          method: 'GET',
          path: parameterizeRoutePath(normalizedPath),
          rawPath: normalizedPath,
          sourceFile: relPath,
          lineNumber: lineNum,
          confidence: rawPattern.includes('(?P<') ? 0.72 : 0.8,
          framework: 'Django',
          snippet: extractSourceSnippet(content, lineNum),
          handlerName: targetView.replace(/\.as_view\(\)$/, ''),
          provenance: 'STATIC_AST',
        });
      }
    }

    // 3. Pydantic BaseModel
    const pydanticRegex = /class\s+([a-zA-Z0-9_]+)\(\s*BaseModel\s*\):([\s\S]*?)(?=\nclass\s+|\n\n\n|$)/g;
    while ((match = pydanticRegex.exec(content)) !== null) {
      const modelName = match[1];
      const body = match[2];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const fields: AstDtoField[] = [];
      const pyFieldRegex = /^\s+([a-zA-Z0-9_]+)\s*:\s*([a-zA-Z0-9_\[\], ]+)(?:\s*=\s*Field\(([^)]*)\))?/gm;
      let fMatch: RegExpExecArray | null;

      while ((fMatch = pyFieldRegex.exec(body)) !== null) {
        const fieldName = fMatch[1];
        const fType = fMatch[2].trim();
        const fieldArgs = fMatch[3] || '';
        const isOptional = fType.startsWith('Optional') || fieldArgs.includes('default=None');

        fields.push({
          name: fieldName,
          type: fType,
          required: !isOptional,
          constraintExpression: fieldArgs ? `Field(${fieldArgs.trim()})` : fType,
        });
      }

      if (fields.length > 0) {
        const dtoDecl: AstDtoDeclaration = {
          name: modelName,
          sourceFile: relPath,
          lineNumber: lineNum,
          framework: 'PYDANTIC',
          fields,
        };
        globalDtos.set(modelName, dtoDecl);
        fileDtoMap.set(modelName, dtoDecl);
      }
    }
  }

  private parseGoGinRoutesAndDtos(
    relPath: string,
    content: string,
    globalDtos: Map<string, AstDtoDeclaration>,
    fileDtoMap: Map<string, AstDtoDeclaration>,
    globalMounts: AstRouteMount[],
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>
  ): void {
    const groupRegex = /([a-zA-Z0-9_]+)\s*:=\s*([a-zA-Z0-9_]+)\.Group\(\s*["']([^"']+)["']\s*\)/g;
    let match: RegExpExecArray | null;

    while ((match = groupRegex.exec(content)) !== null) {
      const groupVar = match[1];
      const prefix = match[3];
      const lineNum = content.substring(0, match.index).split('\n').length;
      globalMounts.push({
        prefix: prefix.startsWith('/') ? prefix : `/${prefix}`,
        targetIdentifier: groupVar,
        sourceFile: relPath,
        lineNumber: lineNum,
        framework: 'GIN',
      });
    }

    const goRouteRegex = /\b([a-zA-Z0-9_]+)\.(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\(\s*["']([^"']+)["']/g;
    while ((match = goRouteRegex.exec(content)) !== null) {
      const routerVar = match[1];
      const methodStr = match[2].toUpperCase() as AstEndpointDeclaration['method'];
      const rawPath = match[3];
      const lineNum = content.substring(0, match.index).split('\n').length;

      this.pushRawRoute(routes, {
        method: methodStr,
        path: parameterizeRoutePath(rawPath),
        rawPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        confidence: 0.9,
        framework: 'Go Gin',
        snippet: extractSourceSnippet(content, lineNum),
        targetRouterName: routerVar,
        provenance: 'STATIC_AST',
      });
    }

    const structRegex = /type\s+([a-zA-Z0-9_]+)\s+struct\s*\{([\s\S]*?)\}/g;
    while ((match = structRegex.exec(content)) !== null) {
      const structName = match[1];
      const body = match[2];
      const lineNum = content.substring(0, match.index).split('\n').length;
      const fields: AstDtoField[] = [];
      const goFieldRegex = /([a-zA-Z0-9_]+)\s+([a-zA-Z0-9_\[\]*]+)\s+`([^`]+)`/g;
      let gfMatch: RegExpExecArray | null;

      while ((gfMatch = goFieldRegex.exec(body)) !== null) {
        const fieldName = gfMatch[1];
        const fieldType = gfMatch[2];
        const tags = gfMatch[3];
        const jsonMatch = tags.match(/json:"([^",]+)/);
        const bindingMatch = tags.match(/binding:"([^"]+)/);
        fields.push({
          name: jsonMatch ? jsonMatch[1] : fieldName,
          type: fieldType,
          required: Boolean(bindingMatch?.[1]?.includes('required')),
          constraintExpression: tags,
        });
      }

      if (fields.length > 0) {
        const dtoDecl: AstDtoDeclaration = {
          name: structName,
          sourceFile: relPath,
          lineNumber: lineNum,
          framework: 'GO_STRUCT',
          fields,
        };
        globalDtos.set(structName, dtoDecl);
        fileDtoMap.set(structName, dtoDecl);
      }
    }
  }

  /**
   * Java / Kotlin Spring Boot parser:
   * - @RestController / @Controller + class-level @RequestMapping("/api/v1/...")
   * - @GetMapping / @PostMapping / @PutMapping / @PatchMapping / @DeleteMapping / @RequestMapping
   * - Spring DTO classes/records with Jakarta/Bean Validation (@NotNull, @NotBlank, @Size, @Min, @Max)
   */
  private parseJavaSpringBootRoutesAndDtos(
    relPath: string,
    content: string,
    globalDtos: Map<string, AstDtoDeclaration>,
    fileDtoMap: Map<string, AstDtoDeclaration>,
    globalMounts: AstRouteMount[],
    routes: Array<AstEndpointDeclaration & { targetRouterName?: string }>
  ): void {
    // 1. Parse Spring DTOs (classes or records with Jakarta/javax validation annotations or Dto/Request suffix)
    const dtoClassRegex = /(?:public\s+)?(?:class|record)\s+([A-Z][a-zA-Z0-9_]*(?:Dto|Request|Command|Payload)?)\s*(?:\(([^)]*)\)|\{([\s\S]*?)\n\})/g;
    let dMatch: RegExpExecArray | null;
    while ((dMatch = dtoClassRegex.exec(content)) !== null) {
      const dtoName = dMatch[1];
      if (/Controller|Service|Repository|Application$/.test(dtoName)) continue;
      const body = dMatch[2] || dMatch[3] || '';
      const lineNum = content.substring(0, dMatch.index).split('\n').length;
      const fields: AstDtoField[] = [];
      const fieldAnnRegex = /((?:@\w+(?:\([^)]*\))?\s*)+)(?:private|public|protected)?\s*([A-Za-z0-9_<>, ?]+)\s+([a-zA-Z0-9_]+)\s*[;,)]/g;
      let fMatch: RegExpExecArray | null;
      while ((fMatch = fieldAnnRegex.exec(body)) !== null) {
        const anns = fMatch[1] || '';
        const fieldType = fMatch[2].trim();
        const fieldName = fMatch[3].trim();
        if (!anns && !dtoName.endsWith('Dto') && !dtoName.endsWith('Request')) continue;
        const sizeMatch = anns.match(/@Size\(([^)]+)\)/);
        let min: number | undefined;
        let max: number | undefined;
        if (sizeMatch) {
          const mn = sizeMatch[1].match(/min\s*=\s*(\d+)/);
          const mx = sizeMatch[1].match(/max\s*=\s*(\d+)/);
          if (mn) min = parseInt(mn[1], 10);
          if (mx) max = parseInt(mx[1], 10);
        }
        fields.push({
          name: fieldName,
          type: fieldType,
          required: /@NotNull|@NotBlank|@NotEmpty/.test(anns),
          constraintExpression: anns.trim().replace(/\s+/g, ' ') || fieldType,
          min,
          max,
        });
      }
      if (fields.length > 0) {
        const dtoDecl: AstDtoDeclaration = {
          name: dtoName,
          sourceFile: relPath,
          lineNumber: lineNum,
          framework: 'SPRING_DTO',
          fields,
        };
        globalDtos.set(dtoName, dtoDecl);
        fileDtoMap.set(dtoName, dtoDecl);
      }
    }

    if (!/@(?:RestController|Controller|RequestMapping|GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping)\b/.test(content)) {
      return;
    }

    // 2. Determine class-level controller & @RequestMapping prefix (skip DTO/entity classes declared earlier in file)
    let classPrefix = '';
    let controllerName = path.basename(relPath).replace(/\.(?:java|kt)$/, '');
    const controllerClassRegex = /@(?:RestController|Controller)\b[\s\S]{0,400}?\b(?:class|interface)\s+([A-Za-z0-9_]+)/g;
    const reqMappedClassRegex = /@RequestMapping\s*\([^)]*\)[\s\S]{0,300}?\b(?:class|interface)\s+([A-Za-z0-9_]+)/g;
    const namedControllerRegex = /\b(?:class|interface)\s+([A-Za-z0-9_]*(?:Controller|Resource|Endpoint))\b/g;
    const classHeaderMatch =
      controllerClassRegex.exec(content) ||
      reqMappedClassRegex.exec(content) ||
      namedControllerRegex.exec(content);
    const declKeywordIdx = classHeaderMatch
      ? Math.max(classHeaderMatch[0].lastIndexOf('class '), classHeaderMatch[0].lastIndexOf('interface '))
      : -1;
    const classIdx =
      classHeaderMatch && declKeywordIdx >= 0 ? classHeaderMatch.index + declKeywordIdx : content.length;
    if (classHeaderMatch) {
      controllerName = classHeaderMatch[1];
      const headerStart = Math.max(0, classHeaderMatch.index - 200);
      const headerRegion = content.slice(headerStart, classIdx + 10);
      const classReqMap = /@RequestMapping\(\s*(?:(?:value|path)\s*=\s*)?["']([^"']+)["']/.exec(headerRegion);
      if (classReqMap) {
        classPrefix = classReqMap[1];
        globalMounts.push({
          prefix: classPrefix.startsWith('/') ? classPrefix : `/${classPrefix}`,
          targetIdentifier: controllerName,
          sourceFile: relPath,
          lineNumber: content.substring(0, headerStart + classReqMap.index).split('\n').length,
          framework: 'SPRING_BOOT',
        });
      }
    }

    // 3. Parse method-level Spring mapping annotations
    const springMethodRegex =
      /@(GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping|RequestMapping)\s*(?:\(\s*([^)]*)\))?\s*(?:@\w+(?:\([^)]*\))?\s*)*(?:public|private|protected|fun)?[^{\n;]*?\b([a-zA-Z0-9_]+)\s*\(((?:[^()]|\([^)]*\))*)\)/g;
    let mMatch: RegExpExecArray | null;
    while ((mMatch = springMethodRegex.exec(content)) !== null) {
      // Skip if this @RequestMapping is BEFORE the `class ` keyword (class-level mount prefix)
      if (mMatch[1] === 'RequestMapping' && mMatch.index < classIdx) {
        continue;
      }

      const annName = mMatch[1];
      const annArgs = mMatch[2] || '';
      const handlerName = mMatch[3];
      const params = mMatch[4] || '';
      const lineNum = content.substring(0, mMatch.index).split('\n').length;

      let methodStr: AstEndpointDeclaration['method'] = 'GET';
      let confidence = 0.92;
      if (annName === 'GetMapping') methodStr = 'GET';
      else if (annName === 'PostMapping') methodStr = 'POST';
      else if (annName === 'PutMapping') methodStr = 'PUT';
      else if (annName === 'PatchMapping') methodStr = 'PATCH';
      else if (annName === 'DeleteMapping') methodStr = 'DELETE';
      else {
        const explicitMethod = annArgs.match(/RequestMethod\.(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)/i);
        methodStr = explicitMethod
          ? (explicitMethod[1].toUpperCase() as AstEndpointDeclaration['method'])
          : 'GET';
        confidence = explicitMethod ? 0.88 : 0.72;
      }

      const pathLiteral =
        annArgs.match(/(?:value|path)\s*=\s*["']([^"']*)["']/)?.[1] ??
        annArgs.match(/^\s*["']([^"']*)["']/)?.[1] ??
        '';
      const mergedPath = combineRoutePaths(classPrefix, pathLiteral);
      const reqBodyMatch = params.match(/@RequestBody\s+(?:@[A-Za-z0-9_]+\s+)*([A-Z][a-zA-Z0-9_]*)\s+[a-zA-Z0-9_]+/);

      this.pushRawRoute(routes, {
        method: methodStr,
        path: parameterizeRoutePath(mergedPath),
        rawPath: mergedPath,
        sourceFile: relPath,
        lineNumber: lineNum,
        confidence,
        framework: 'Spring Boot',
        snippet: extractSourceSnippet(content, lineNum),
        handlerName,
        controllerName,
        boundDtoSchemaName: reqBodyMatch?.[1],
        mountPrefix: classPrefix ? (classPrefix.startsWith('/') ? classPrefix : `/${classPrefix}`) : undefined,
        provenance: 'STATIC_AST',
      });
    }
  }
}

export const regexRouteAnalyzer = new RegexRouteAnalyzer();
