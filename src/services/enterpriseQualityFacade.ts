import fs from 'node:fs';
import path from 'node:path';
import type { BenchmarkResultReport } from './benchmark/groundTruthBenchmarkService';
import {
  buildModuleDependencyGraph,
  buildRepoQualityReport,
  type RepoQualityReport,
} from './repo/dependencyGraph';
import { runRepoProjectTests } from './repo/projectTestRunner';
import {
  createDocumentReviewLedger,
  renderReviewGovernanceMarkdown,
  type DocumentReviewLedger,
  type TestReportGovernanceMeta,
} from './docs/documentReviewService';

export interface EnterpriseQualityAuditSummary {
  provenance: BenchmarkResultReport['provenance'] | 'NOT_RUN';
  benchmark: BenchmarkResultReport | null;
  checkedAt: string;
}

/**
 * Hexagonal application facade unifying repo quality, ISO document governance, and empirical benchmark telemetry.
 */
export class EnterpriseQualityFacade {
  public async runUnifiedRepoQualityAudit(repoDir: string): Promise<RepoQualityReport> {
    const [testRun, dependencyGraph] = await Promise.all([
      runRepoProjectTests(repoDir),
      Promise.resolve(buildModuleDependencyGraph(repoDir)),
    ]);

    return buildRepoQualityReport({
      repoDir,
      testRun,
      dependencyGraph,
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
