import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { automationBundleExportService } from '@/services/automationBundleExportService';
import { unifiedReportGenerator } from '@/services/unifiedReportGenerator';
import {
  generatePomFilesFromCompiledState,
  type GeneratedPomFileEntry,
} from '@/services/testing/pomGenerator';
import type {
  FunctionalTestCaseResult,
  K6MetricSummary,
  TestSuiteExecutionTrace,
  TestScenarioItem,
  BugReportTicket,
  UatFeatureFlow,
  TriModalDiscoveryResult,
  CrawledModuleSummary,
} from '@/types/sdlc';
import type { SynthesizedRtmRow } from '@/services/rtmSynthesizer';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';

export function generateRunnerScripts(
  effectiveCompiledState: CompiledSdlcState,
  effectiveProjectName: string,
  effectiveTargetUrl: string,
  rtmRows?: SynthesizedRtmRow[],
  discoveryResult?: TriModalDiscoveryResult,
  discoveredModules?: CrawledModuleSummary[],
  playwrightCode?: string,
  k6Code?: string
) {
  const pomFiles: GeneratedPomFileEntry[] = generatePomFilesFromCompiledState({
    appName: effectiveProjectName,
    targetUrl: effectiveTargetUrl,
    recordedJourneys: effectiveCompiledState?.recordedJourney
      ? [effectiveCompiledState.recordedJourney]
      : undefined,
    discoveredFeatureModules: effectiveCompiledState?.discoveredFeatureModules,
    discoveredModules: discoveredModules || effectiveCompiledState?.discoveredModules,
    rtmRows: rtmRows || effectiveCompiledState?.rtmRows,
  });

  const hasLiveModuleData =
    (effectiveCompiledState?.discoveredFeatureModules?.length ?? 0) > 0 ||
    (discoveredModules?.length ?? 0) > 0 ||
    (rtmRows?.length ?? 0) > 0;

  let playwrightSpecCode = '';
  if (hasLiveModuleData) {
    try {
      playwrightSpecCode = automationSynthesizerService.generatePlaywrightSpec({
        appName: effectiveProjectName,
        targetUrl: effectiveTargetUrl,
        rtmRows: rtmRows || effectiveCompiledState?.rtmRows,
        apiEndpoints: discoveryResult?.apiEndpoints || effectiveCompiledState?.discoveryResult?.apiEndpoints,
        domBindings: discoveryResult?.domTraceability || effectiveCompiledState?.discoveryResult?.domTraceability,
        discoveredModules: discoveredModules || effectiveCompiledState?.discoveredModules,
        discoveredFeatureModules: effectiveCompiledState?.discoveredFeatureModules,
      });
    } catch {
      playwrightSpecCode = automationBundleExportService.generatePlaywrightSpecTs(effectiveCompiledState);
    }
  } else {
    playwrightSpecCode = playwrightCode || automationSynthesizerService.generatePlaywrightSpec({
      appName: effectiveProjectName,
      targetUrl: effectiveTargetUrl,
      rtmRows,
      apiEndpoints: discoveryResult?.apiEndpoints,
      domBindings: discoveryResult?.domTraceability,
      discoveredModules,
      discoveredFeatureModules: effectiveCompiledState?.discoveredFeatureModules,
    });
  }

  let cypressSpecCode = '';
  try {
    cypressSpecCode = automationBundleExportService.generateCypressE2eCyTs(effectiveCompiledState);
  } catch {
    cypressSpecCode = `// Provenance: TEMPLATE_UNVALIDATED\n// Cypress E2E Spec for ${effectiveProjectName}\ndescribe('${effectiveProjectName}', () => {\n  it('verifies dom content', () => {\n    cy.visit('${effectiveTargetUrl}');\n    cy.get('body').should('be.visible');\n  });\n});`;
  }

  let restAssuredJavaCode = '';
  try {
    restAssuredJavaCode = automationBundleExportService.generateRestAssuredJava(effectiveCompiledState);
  } catch {
    restAssuredJavaCode = `package com.onespec.qa;\n// Provenance: TEMPLATE_UNVALIDATED\n\nimport org.junit.jupiter.api.Test;\nimport static io.restassured.RestAssured.*;\nimport static org.hamcrest.Matchers.*;\n\npublic class ApiContractTest {\n  @Test\n  void testEndpoint() {\n    given().baseUri("${effectiveTargetUrl}").when().get("/").then().statusCode(lessThan(500));\n  }\n}`;
  }

  const k6ScriptCode =
    k6Code ||
    automationSynthesizerService.generateK6LoadScript({
      appName: effectiveProjectName,
      targetUrl: effectiveTargetUrl,
      apiEndpoints: discoveryResult?.apiEndpoints,
    });

  return {
    playwrightSpecCode,
    pomFiles,
    cypressSpecCode,
    restAssuredJavaCode,
    k6ScriptCode,
  };
}

export function downloadFile(filename: string, content: string, mimeType: string, onAppendLog?: (log: string) => void) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  if (onAppendLog) onAppendLog(`[REPORT] Successfully generated and downloaded ${filename}`);
}

export function exportMigrationSql(
  effectiveProjectName: string,
  effectiveTargetUrl: string,
  onAppendLog?: (log: string) => void,
  suggestionContext?: { sqlQuery?: string; sqlRemediationQuery?: string; explainPlan?: string; sourceFile?: string }
) {
  const hasRealPlan = Boolean(suggestionContext?.explainPlan || suggestionContext?.sqlRemediationQuery);
  const mdContent = [
    `# Saran Optimasi Kueri Database (Saran, belum diterapkan)`,
    ``,
    `- **Status:** Saran / Proposal saja — **BELUM diterapkan** ke database mana pun`,
    `- **Aplikasi:** ${effectiveProjectName}`,
    `- **Target URL:** ${effectiveTargetUrl}`,
    `- **Dibuat pada:** ${new Date().toISOString()}`,
    ``,
    hasRealPlan
      ? [
          `## Bukti Query Plan Teramati`,
          suggestionContext?.sourceFile ? `- **Lokasi Sumber:** \`${suggestionContext.sourceFile}\`` : `- **Lokasi Sumber:** —`,
          suggestionContext?.explainPlan ? `\n\`\`\`\n${suggestionContext.explainPlan}\n\`\`\`` : '',
          ``,
          `## Saran DDL untuk Ditinjau DBA (Belum Diterapkan)`,
          `\`\`\`sql`,
          suggestionContext?.sqlRemediationQuery || '-- Tidak ada saran DDL khusus',
          `\`\`\``,
        ].join('\n')
      : [
          `## Status Query Plan`,
          `Belum ada bottleneck query plan nyata (EXPLAIN ANALYZE) yang terekam pada eksekusi saat ini.`,
          `Jalankan audit dengan akses database read-only & pelacakan query nyata terlebih dahulu sebelum menyusun perubahan indeks.`,
        ].join('\n'),
  ].join('\n');

  const filename = `saran_optimasi_${effectiveProjectName.toLowerCase().replace(/[^a-z0-9]/g, '_')}.md`;
  downloadFile(filename, mdContent, 'text/markdown;charset=utf-8;', onAppendLog);
}

export interface ReportContextParams {
  effectiveProjectName: string;
  effectiveTargetUrl: string;
  rtmRows?: SynthesizedRtmRow[];
  discoveryResult?: TriModalDiscoveryResult;
  functionalResults: FunctionalTestCaseResult[];
  k6Metrics: K6MetricSummary;
  activeTrace: TestSuiteExecutionTrace;
  testScenarios?: TestScenarioItem[];
  bugReports?: BugReportTicket[];
  uatFlows?: UatFeatureFlow[];
  onAppendLog?: (log: string) => void;
}

export function buildExecutionSummary(params: ReportContextParams) {
  return automationSynthesizerService.getUnifiedExecutionSummary({
    appName: params.effectiveProjectName,
    targetUrl: params.effectiveTargetUrl,
    rtmRows: params.rtmRows,
    apiEndpoints: params.discoveryResult?.apiEndpoints,
    domBindings: params.discoveryResult?.domTraceability,
    functionalResults: params.functionalResults,
    k6Summary: params.k6Metrics,
    executionTrace: params.activeTrace,
    testScenarios: params.testScenarios,
    bugReports: params.bugReports,
    uatFlows: params.uatFlows,
  });
}

export function exportUnifiedHtml(params: ReportContextParams) {
  const reportData = {
    projectName: params.effectiveProjectName,
    projectMode: 'BLIND_URL',
    sourceIdentifier: params.effectiveTargetUrl,
    gitRefOrFile: params.effectiveProjectName,
    generatedAt: new Date().toISOString(),
    executionSummary: buildExecutionSummary(params),
  };
  const html = unifiedReportGenerator.generateStandaloneHtmlReport(reportData);
  downloadFile(`onespec-unified-qa-load-report-${Date.now()}.html`, html, 'text/html', params.onAppendLog);
}

export function exportUnifiedMarkdown(params: ReportContextParams) {
  const reportData = {
    projectName: params.effectiveProjectName,
    projectMode: 'BLIND_URL',
    sourceIdentifier: params.effectiveTargetUrl,
    gitRefOrFile: params.effectiveProjectName,
    generatedAt: new Date().toISOString(),
    executionSummary: buildExecutionSummary(params),
  };
  const md = unifiedReportGenerator.generateMarkdownReport(reportData);
  downloadFile(`onespec-iso29119-report-${Date.now()}.md`, md, 'text/markdown', params.onAppendLog);
}

export function exportUnifiedJsonBundle(params: ReportContextParams) {
  const reportData = {
    projectName: params.effectiveProjectName,
    projectMode: 'BLIND_URL',
    sourceIdentifier: params.effectiveTargetUrl,
    gitRefOrFile: params.effectiveProjectName,
    generatedAt: new Date().toISOString(),
    executionSummary: buildExecutionSummary(params),
  };
  const junitXml = automationSynthesizerService.generateJunitXmlReport(params.effectiveProjectName, params.functionalResults);
  const json = unifiedReportGenerator.generateJsonBundle(reportData, junitXml);
  downloadFile(`onespec-telemetry-bundle-${Date.now()}.json`, json, 'application/json', params.onAppendLog);
}
