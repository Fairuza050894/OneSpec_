import { NextResponse } from 'next/server';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { workspaceVaultService } from '@/services/workspaceVaultService';
import { automationBundleExportService } from '@/services/automationBundleExportService';
import { rbacDifferentialMatrixService } from '@/services/rbacDifferentialMatrixService';
import { selfHealingPatchService } from '@/services/selfHealingPatchService';
import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { validateGeneratedScript } from '@/services/automationScriptValidation';
import { exportQaForceYaml } from '@/services/integrations/qaForceIntegrationService';
import { buildPerformanceTestPresets } from '@/services/integrations/performanceTestIntegrationService';
import { getRequestAuth, getTenantScopeOrgId } from '@/lib/requestAuth';

export async function GET(request: Request) {
  try {
    const auth = getRequestAuth(request, { requiredPermission: 'READ_ARTIFACTS' });
    if (!auth.ok) return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    const scopeOrgId = getTenantScopeOrgId(auth);
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get('format') || 'playwright').toLowerCase();
    const projectId = searchParams.get('projectId') || '';

    let state = null;
    if (projectId) {
      state = workspaceVaultService.getProject(projectId, scopeOrgId)?.latestState || null;
    }
    if (!state) {
      const all = workspaceVaultService.listProjects(scopeOrgId ? { orgId: scopeOrgId } : undefined);
      if (all[0]) {
        state = workspaceVaultService.getProject(all[0].projectId, scopeOrgId)?.latestState || null;
      }
    }
    if (!state && !scopeOrgId) {
      const cacheFile = path.resolve(process.cwd(), '.onespec-workspace-cache.json');
      if (fs.existsSync(cacheFile)) {
        state = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      }
    }

    if (!state) {
      return NextResponse.json({ error: 'No active project state found in Vault.' }, { status: 404 });
    }

    const slug = (state.appName || 'onespec').toLowerCase().replace(/[^a-z0-9]+/g, '-');

    if (format === 'postman') {
      const json = automationBundleExportService.generatePostmanCollectionJson(state);
      const validation = validateGeneratedScript(json, `${slug}-postman-v2.1.json`, 'json');
      return new NextResponse(json, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-postman-v2.1.json"`,
          'X-OneSpec-Validation': validation,
          ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
        },
      });
    }

    if (format === 'cypress') {
      const code = automationBundleExportService.generateCypressE2eCyTs(state);
      const validation = validateGeneratedScript(code, `${slug}.cy.ts`, 'typescript');
      return new NextResponse(code, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-cypress.e2e.cy.ts"`,
          'X-OneSpec-Validation': validation,
          ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
        },
      });
    }

    if (format === 'selenium') {
      const code = automationBundleExportService.generateSeleniumSpecTs(state);
      const validation = validateGeneratedScript(code, `${slug}.webdriver.spec.ts`, 'typescript');
      return new NextResponse(code, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-selenium.webdriver.spec.ts"`,
          'X-OneSpec-Validation': validation,
          ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
        },
      });
    }

    if (format === 'k6') {
      const code = automationSynthesizerService.generateK6LoadScript(state);
      const validation = state.k6Summary?.provenance === 'MEASURED_K6'
        ? 'EXECUTED_OK'
        : validateGeneratedScript(code, `${slug}.k6.js`, 'javascript');
      return new NextResponse(code, { status: 200, headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Disposition': `attachment; filename="${slug}-load.k6.js"`,
        'X-OneSpec-Validation': validation,
        ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
      } });
    }

    if (format === 'appium' || format === 'mobile') {
      const code = automationBundleExportService.generateAppiumMobileSpecTs(state);
      return new NextResponse(code, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-appium.mobile.spec.ts"`,
          'X-OneSpec-Validation': 'TEMPLATE_UNVALIDATED',
        },
      });
    }

    if (format === 'rest-assured' || format === 'java') {
      const code = automationBundleExportService.generateRestAssuredJava(state);
      const validation = validateGeneratedScript(code, 'ApiContractTest.java', 'java');
      return new NextResponse(code, {
        status: 200,
        headers: {
          'Content-Type': 'text/x-java-source; charset=utf-8',
          'Content-Disposition': `attachment; filename="ApiContractTest.java"`,
          'X-OneSpec-Validation': validation,
          ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
        },
      });
    }

    if (format === 'jira' || format === 'jira-csv') {
      const csv = automationBundleExportService.generateJiraCsv(state);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-jira-issues.csv"`,
        },
      });
    }

    if (format === 'testrail' || format === 'testrail-csv') {
      const csv = automationBundleExportService.generateTestRailCsv(state);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-testrail-cases.csv"`,
        },
      });
    }

    if (format === 'promptfoo' || format === 'promptfoo-eval' || format === 'yaml') {
      const yaml = automationBundleExportService.generatePromptfooYaml(state);
      const validation = validateGeneratedScript(yaml, 'promptfooconfig.yaml', 'yaml');
      return new NextResponse(yaml, {
        status: 200,
        headers: {
          'Content-Type': 'text/yaml; charset=utf-8',
          'Content-Disposition': `attachment; filename="promptfooconfig.yaml"`,
          'X-OneSpec-Validation': validation,
          ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
        },
      });
    }

    if (format === 'allure' || format === 'allure-ci-bundle' || format === 'ci') {
      const json = automationBundleExportService.generateAllureCiBundleJson(state);
      const validation = validateGeneratedScript(json, `${slug}-onespec-devops-ci-bundle.json`, 'json');
      return new NextResponse(json, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-onespec-devops-ci-bundle.json"`,
          'X-OneSpec-Validation': validation,
          ...(validation === 'SYNTAX_FAILED' ? { Warning: '299 OneSpec "Generated script has syntax errors"' } : {}),
        },
      });
    }

    if (format === 'ai-qa' || format === 'ai-qa-blueprint' || format === 'blueprint') {
      const json = automationBundleExportService.generateAiQaBlueprintJson(state);
      return new NextResponse(json, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-ai-augmented-qa-architecture.json"`,
        },
      });
    }

    if (format === 'rbac') {
      const matrix = rbacDifferentialMatrixService.buildDifferentialMatrix(state);
      return NextResponse.json(matrix, { status: 200 });
    }

    if (format === 'runbook' || format === 'remediation-runbook') {
      const runbook = selfHealingPatchService.generateRemediationRunbook(state);
      return new NextResponse(runbook, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-remediation-runbook.md"`,
        },
      });
    }

    if (format === 'git-patch' || format === 'patch') {
      const patch = selfHealingPatchService.generateUnifiedGitPatch(state);
      return new NextResponse(patch, {
        status: 200,
        headers: {
          'Content-Type': 'text/x-diff; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-contoh-patch-ilustratif.patch"`,
        },
      });
    }

    if (format === 'iso-conformance' || format === 'iso-statement') {
      const statement = automationBundleExportService.generateIsoConformanceStatementMd(state);
      return new NextResponse(statement, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="ISO_CONFORMANCE_STATEMENT.md"`,
        },
      });
    }

    if (format === 'qaforce' || format === 'qaforce-yaml') {
      const yaml = exportQaForceYaml(state);
      return new NextResponse(yaml, {
        status: 200,
        headers: {
          'Content-Type': 'application/yaml; charset=utf-8',
          'Content-Disposition': `attachment; filename="${slug}-qaforce-scenarios.yaml"`,
          'X-OneSpec-Provenance': 'STATIC_SYNTHESIS_FROM_COMPILED_STATE',
        },
      });
    }

    if (format === 'performancetest' || format === 'performancetest-presets') {
      const presets = buildPerformanceTestPresets({ targetUrl: state.targetUrl || 'http://localhost:3000' });
      return NextResponse.json({ success: true, provenance: 'STATIC_SCENARIO_PRESET', presets }, { status: 200 });
    }

    if (format === 'data-matrix' || format === 'matrix-json') {
      const matrixJson = automationSynthesizerService.generateDataDrivenMatrixJson(state);
      return new NextResponse(matrixJson, {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="test-data/${slug}-matrix.json"`,
        },
      });
    }

    const specTs = automationBundleExportService.generatePlaywrightSpecTs(state);
    return new NextResponse(specTs, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${slug}-e2e.spec.ts"`,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate automation bundle' },
      { status: 500 }
    );
  }
}
