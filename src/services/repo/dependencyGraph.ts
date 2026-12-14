import fs from 'node:fs';
import path from 'node:path';
import type { AdapterResult } from '../security/repoSecurityAdapters';
import type { RepoTestRunReport } from './projectTestRunner';
import type { IacTopologyReport } from '../ast/iacArchitectureAnalyzer';

export interface ModuleDependencyEdge {
  from: string;
  to: string;
}

export interface ModuleDependencyGraph {
  provenance: 'STATIC_ANALYSIS';
  tool: 'static-ast-scanner';
  nodes: string[];
  edges: ModuleDependencyEdge[];
  circularDependencies: string[][];
}

export interface RepoQualityReport {
  generatedAt: string;
  repoDir: string;
  testRun: RepoTestRunReport;
  dependencyGraph: ModuleDependencyGraph;
  iacTopology?: IacTopologyReport;
  security: {
    sast?: AdapterResult;
    secrets?: AdapterResult;
    sca?: AdapterResult;
    sbom?: { status: 'COMPLETED' | 'NOT_RUN'; format?: string; componentsCount?: number };
    totalFindings: number;
  };
}

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.java']);

function collectSourceFiles(repoDir: string): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next' || entry.name === 'dist') {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) files.push(full);
    }
  };
  walk(repoDir);
  return files;
}

function resolveRelativeImport(fromFile: string, specifier: string, nodeSet: Set<string>, repoDir: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
  ];
  for (const cand of candidates) {
    const rel = path.relative(repoDir, cand).replace(/\\/g, '/');
    if (nodeSet.has(rel)) return rel;
  }
  return null;
}

export function buildModuleDependencyGraph(repoDir: string): ModuleDependencyGraph {
  const absFiles = collectSourceFiles(repoDir);
  const nodes = absFiles.map((f) => path.relative(repoDir, f).replace(/\\/g, '/')).sort();
  const nodeSet = new Set(nodes);
  const edges: ModuleDependencyEdge[] = [];
  const adj = new Map<string, string[]>();

  for (const absFile of absFiles) {
    const fromRel = path.relative(repoDir, absFile).replace(/\\/g, '/');
    const content = fs.readFileSync(absFile, 'utf8');
    const importSpecs = new Set<string>();

    const esmRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
    const cjsRegex = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = esmRegex.exec(content)) !== null) importSpecs.add(m[1]);
    while ((m = cjsRegex.exec(content)) !== null) importSpecs.add(m[1]);

    for (const spec of importSpecs) {
      const targetRel = resolveRelativeImport(absFile, spec, nodeSet, repoDir);
      if (targetRel && targetRel !== fromRel) {
        edges.push({ from: fromRel, to: targetRel });
        const list = adj.get(fromRel) || [];
        list.push(targetRel);
        adj.set(fromRel, list);
      }
    }
  }

  // Detect simple 2+ node cycles via DFS
  const circularDependencies: string[][] = [];
  const state = new Map<string, 1 | 2>(); // 1 = visiting, 2 = visited
  const stack: string[] = [];

  const dfs = (node: string) => {
    state.set(node, 1);
    stack.push(node);
    for (const next of adj.get(node) || []) {
      const st = state.get(next);
      if (!st) {
        dfs(next);
      } else if (st === 1) {
        const idx = stack.indexOf(next);
        if (idx >= 0) {
          circularDependencies.push([...stack.slice(idx), next]);
        }
      }
    }
    stack.pop();
    state.set(node, 2);
  };

  for (const n of nodes) {
    if (!state.get(n)) dfs(n);
  }

  return {
    provenance: 'STATIC_ANALYSIS',
    tool: 'static-ast-scanner',
    nodes,
    edges,
    circularDependencies,
  };
}

export function buildRepoQualityReport(params: {
  repoDir: string;
  testRun: RepoTestRunReport;
  dependencyGraph: ModuleDependencyGraph;
  iacTopology?: IacTopologyReport;
  security?: RepoQualityReport['security'];
}): RepoQualityReport {
  const sec = params.security || { totalFindings: 0 };
  const totalFindings =
    (sec.sast?.findings.length ?? 0) +
    (sec.secrets?.findings.length ?? 0) +
    (sec.sca?.findings.length ?? 0);

  return {
    generatedAt: new Date().toISOString(),
    repoDir: params.repoDir,
    testRun: params.testRun,
    dependencyGraph: params.dependencyGraph,
    ...(params.iacTopology ? { iacTopology: params.iacTopology } : {}),
    security: {
      ...sec,
      totalFindings: sec.totalFindings || totalFindings,
    },
  };
}
