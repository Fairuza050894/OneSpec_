import fs from 'node:fs';
import path from 'node:path';
import type { BenchmarkResultReport } from './benchmark/groundTruthBenchmarkService';
import {
  buildModuleDependencyGraph,
  buildRepoQualityReport,
  type RepoQualityReport,
} from './repo/dependencyGraph';
import { runRepoProjectTests, type RepoTestRunReport } from './repo/projectTestRunner';
import { generateCycloneDx15, runRepoSecurityTool } from './security/repoSecurityAdapters';
import { analyzeRepoIacTopology } from './ast/iacArchitectureAnalyzer';
import {
  createDocumentReviewLedger,
  renderReviewGovernanceMarkdown,
  type DocumentReviewLedger,
  type TestReportGovernanceMeta,
} from './docs/documentReviewService';

export interface UnifiedRepoAuditOptions {
  semgrepConfig?: string;
  skipProjectTests?: boolean;
  skipSecurityTools?: boolean;
}

export interface EnterpriseQualityAuditSummary {
  provenance: BenchmarkResultReport['provenance'] | 'NOT_RUN';
  benchmark: BenchmarkResultReport | null;
  checkedAt: string;
}

/**
 * Hexagonal application facade unifying repo quality, ISO document governance, and empirical benchmark telemetry.
 */
export class EnterpriseQualityFacade {
  public buildRepoSbomSummary(repoDir: string): RepoQualityReport['security']['sbom'] {
    const pkgPath = path.join(repoDir, 'package.json');
    if (!fs.existsSync(pkgPath)) {
      return { status: 'NOT_RUN' };
    }
    try {
      const pkgText = fs.readFileSync(pkgPath, 'utf8');
      const lockCandidates = ['pnpm-lock.yaml', 'package-lock.json'];
      let lockText = '';
      for (const lockName of lockCandidates) {
        const lockPath = path.join(repoDir, lockName);
        if (fs.existsSync(lockPath)) {
          lockText = fs.readFileSync(lockPath, 'utf8');
          break;
        }
      }
      const sbomJson = generateCycloneDx15(pkgText, lockText);
      const parsed = JSON.parse(sbomJson) as { components?: unknown[] };
      return {
        status: 'COMPLETED',
        format: 'CycloneDX-1.5',
        componentsCount: Array.isArray(parsed.components) ? parsed.components.length : 0,
      };
    } catch {
      return { status: 'NOT_RUN' };
    }
  }

  public async runUnifiedRepoQualityAudit(
    repoDir: string,
    options: UnifiedRepoAuditOptions = {}
  ): Promise<RepoQualityReport> {
    const testRunPromise: Promise<RepoTestRunReport> = options.skipProjectTests
      ? Promise.resolve({
          provenance: 'NOT_RUN',
          status: 'NOT_RUN',
          exitCode: null,
          passed: 0,
          failed: 0,
          skipped: 0,
          coveragePercent: null,
          junitReports: [],
          networkIsolated: true,
          stdoutExcerpt: '',
          stderrExcerpt: '',
          reason: 'Skipped by caller option.',
        })
      : runRepoProjectTests(repoDir);

    const securityPromise = options.skipSecurityTools
      ? Promise.resolve({
          sast: undefined,
          secrets: undefined,
          sca: undefined,
        })
      : Promise.all([
          runRepoSecurityTool('semgrep', [], repoDir, { semgrepConfig: options.semgrepConfig }),
          runRepoSecurityTool('gitleaks', [], repoDir),
          runRepoSecurityTool('osv-scanner', [], repoDir),
        ]).then(([sast, secrets, sca]) => ({ sast, secrets, sca }));

    const [testRun, dependencyGraph, iacTopology, secTools] = await Promise.all([
      testRunPromise,
      Promise.resolve(buildModuleDependencyGraph(repoDir)),
      Promise.resolve(analyzeRepoIacTopology(repoDir)),
      securityPromise,
    ]);

    const sbom = this.buildRepoSbomSummary(repoDir);
    const totalFindings =
      (secTools.sast?.findings.length ?? 0) +
      (secTools.secrets?.findings.length ?? 0) +
      (secTools.sca?.findings.length ?? 0);

    return buildRepoQualityReport({
      repoDir,
      testRun,
      dependencyGraph,
      iacTopology,
      security: {
        sast: secTools.sast,
        secrets: secTools.secrets,
        sca: secTools.sca,
        sbom,
        totalFindings,
      },
    });
  }

  public createAndRenderDocumentGovernance(
    documentId: string,
    title: string,
    sections: Array<{ sectionId: string; title: string; content: string }>,
    meta?: TestReportGovernanceMeta
  ): { ledger: DocumentReviewLedger; markdown: string } {
    const ledger = createDocumentReviewLedger(documentId, title, sections);
    const markdown = renderReviewGovernanceMarkdown(ledger, meta);
    return { ledger, markdown };
  }

  public readLatestBenchmarkReport(rootDir: string = process.cwd()): EnterpriseQualityAuditSummary {
    const latestPath = path.join(rootDir, 'benchmarks', 'results', 'latest.json');
    const checkedAt = new Date().toISOString();
    if (!fs.existsSync(latestPath)) {
      return { provenance: 'NOT_RUN', benchmark: null, checkedAt };
    }
    try {
      const report = JSON.parse(fs.readFileSync(latestPath, 'utf8')) as BenchmarkResultReport;
      return {
        provenance: report.provenance || 'EMPIRICAL_PLAYWRIGHT',
        benchmark: report,
        checkedAt,
      };
    } catch {
      return { provenance: 'NOT_RUN', benchmark: null, checkedAt };
    }
  }
}

export const enterpriseQualityFacade = new EnterpriseQualityFacade();
