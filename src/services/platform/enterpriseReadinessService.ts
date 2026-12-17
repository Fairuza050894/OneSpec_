import fs from 'node:fs';
import path from 'node:path';
import { buildModuleDependencyGraph } from '@/services/repo/dependencyGraph';
import { probeToolchain } from '@/services/platform/toolCapabilityRegistry';
import { getValidationEvidenceService } from '@/services/platform/validationEvidenceService';

export interface CoverageSummaryFile {
  provenance: string;
  generatedAt: string;
  linePercent: number | null;
  branchPercent: number | null;
  functionPercent: number | null;
  thresholdLinePercent: number;
  thresholdMet: boolean;
  testsPassed: boolean;
}

export function loadCoverageSummary(repoDir: string = process.cwd()): { status: 'MEASURED' | 'NOT_RUN'; summary: CoverageSummaryFile | null } {
  const filePath = path.join(repoDir, 'benchmarks', 'results', 'coverage-summary.json');
  if (!fs.existsSync(filePath)) return { status: 'NOT_RUN', summary: null };
  try {
    const summary = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CoverageSummaryFile;
    return { status: 'MEASURED', summary };
  } catch {
    return { status: 'NOT_RUN', summary: null };
  }
}

function findLatestBackup(repoDir: string): { status: 'AVAILABLE' | 'NOT_RUN'; manifestPath: string | null; createdAt: string | null; encrypted: boolean | null } {
  const backupDir = process.env.ONESPEC_BACKUP_DIR || path.join(repoDir, '.onespec-backups');
  if (!fs.existsSync(backupDir)) return { status: 'NOT_RUN', manifestPath: null, createdAt: null, encrypted: null };
  const manifests = fs.readdirSync(backupDir).filter((f) => f.startsWith('manifest-') && f.endsWith('.json')).sort();
  if (manifests.length === 0) return { status: 'NOT_RUN', manifestPath: null, createdAt: null, encrypted: null };
  const latest = path.join(backupDir, manifests[manifests.length - 1]);
  try {
    const parsed = JSON.parse(fs.readFileSync(latest, 'utf8')) as { createdAt?: string; encrypted?: boolean };
    return { status: 'AVAILABLE', manifestPath: latest, createdAt: parsed.createdAt || null, encrypted: Boolean(parsed.encrypted) };
  } catch {
    return { status: 'NOT_RUN', manifestPath: latest, createdAt: null, encrypted: null };
  }
}

export function computeEnterpriseReadiness(options: { repoDir?: string; env?: NodeJS.ProcessEnv; runToolProbe?: boolean } = {}) {
  const repoDir = options.repoDir || process.cwd();
  const env = options.env || process.env;
  const graph = buildModuleDependencyGraph(repoDir);
  const coverage = loadCoverageSummary(repoDir);
  const validation = getValidationEvidenceService().evaluate('default');
  const perfPath = path.join(repoDir, 'benchmarks', 'results', 'perf-smoke.json');
  let performance: { status: 'MEASURED' | 'NOT_RUN'; passed: boolean | null; p95Ms: number | null } = { status: 'NOT_RUN', passed: null, p95Ms: null };
  if (fs.existsSync(perfPath)) {
    try {
      const parsedPerf = JSON.parse(fs.readFileSync(perfPath, 'utf8')) as { passed?: boolean; measurements?: { health?: { p95Ms?: number } } };
      performance = { status: 'MEASURED', passed: typeof parsedPerf.passed === 'boolean' ? parsedPerf.passed : null, p95Ms: typeof parsedPerf.measurements?.health?.p95Ms === 'number' ? parsedPerf.measurements.health.p95Ms : null };
    } catch {
      performance = { status: 'NOT_RUN', passed: null, p95Ms: null };
    }
  }
  const backup = findLatestBackup(repoDir);
  const tools = options.runToolProbe === false ? [] : probeToolchain();
  const licenseRegisterPath = path.join(repoDir, 'docs', 'third-party-license-register.json');
  const hasDockerfile = fs.existsSync(path.join(repoDir, 'Dockerfile'));
  const hasCompose = fs.existsSync(path.join(repoDir, 'docker-compose.yml'));
  const hasSloDoc = fs.existsSync(path.join(repoDir, 'docs', 'SLO.md'));
  const hasLicenseRegister = fs.existsSync(licenseRegisterPath);
  const enforced = env.ONESPEC_REQUIRE_PLATFORM_AUTH === 'true';
  const oidcConfigured = Boolean(env.ONESPEC_OIDC_ISSUER && env.ONESPEC_OIDC_AUDIENCE);
  const scimConfigured = (env.ONESPEC_SCIM_TOKEN || '').length >= 16;

  const checks = [
    { id: 'global-auth-proxy', group: 'AUTH', ready: fs.existsSync(path.join(repoDir, 'src', 'proxy.ts')) && enforced, state: enforced ? 'GLOBAL_PROXY_ENFORCED' : 'AVAILABLE_NOT_ENFORCED_LOCAL_MODE', evidence: 'src/proxy.ts + ONESPEC_REQUIRE_PLATFORM_AUTH' },
    { id: 'oidc-federation', group: 'AUTH', ready: oidcConfigured, state: oidcConfigured ? 'CONFIGURED' : 'ADAPTER_READY_ENV_NOT_CONFIGURED', evidence: 'src/services/platform/authFederationService.ts' },
    { id: 'scim-provisioning', group: 'AUTH', ready: scimConfigured, state: scimConfigured ? 'CONFIGURED' : 'ADAPTER_READY_ENV_NOT_CONFIGURED', evidence: '/api/platform/scim/v2/{orgId}/Users' },
    { id: 'tenant-scoped-data', group: 'TENANCY', ready: true, state: 'ENCRYPTED_TENANT_SCOPED_CONTROL_PLANE_AND_WORKSPACE', evidence: 'EnterprisePlatformService + workspaceVaultService orgId filters on vault/library/export/runner routes' },
    { id: 'structured-observability', group: 'OBSERVABILITY', ready: true, state: env.OTEL_EXPORTER_OTLP_ENDPOINT ? 'PROMETHEUS_AND_OTLP_ENDPOINT_CONFIGURED' : 'PROMETHEUS_AND_STRUCTURED_LOGS_READY_OTLP_NOT_CONFIGURED', evidence: 'src/lib/observability.ts, Fastify /metrics + /api/platform/observability' },
    { id: 'deployment-artifacts', group: 'DEPLOYMENT', ready: hasDockerfile && hasCompose, state: hasDockerfile && hasCompose ? 'DOCKER_AND_COMPOSE_PRESENT' : 'MISSING', evidence: 'Dockerfile + docker-compose.yml' },
    { id: 'backup-retention', group: 'CONTINUITY', ready: backup.status === 'AVAILABLE', state: backup.status === 'AVAILABLE' ? 'BACKUP_VERIFIED_ARTIFACT_PRESENT' : 'TOOLING_READY_NO_BACKUP_RUN', evidence: 'scripts/backup-vault.ts + scripts/restore-vault.ts' },
    { id: 'real-target-evidence', group: 'VALIDATION', ready: validation.status === 'READY_FOR_PRODUCTION_REVIEW', state: validation.status, evidence: 'validation-evidence register; external execution not simulated' },
    { id: 'unit-coverage', group: 'QUALITY', ready: coverage.status === 'MEASURED' && coverage.summary?.thresholdMet === true, state: coverage.status === 'MEASURED' ? `LINE_${coverage.summary?.linePercent}%_${coverage.summary?.thresholdMet ? 'THRESHOLD_MET' : 'BELOW_THRESHOLD'}` : 'NOT_RUN', evidence: 'benchmarks/results/coverage-summary.json' },
    { id: 'perf-smoke', group: 'QUALITY', ready: performance.status === 'MEASURED' && performance.passed === true, state: performance.status === 'MEASURED' ? (performance.passed ? 'LOCAL_SMOKE_PASSED_NOT_PRODUCTION_SLO' : 'LOCAL_SMOKE_FAILED') : 'NOT_RUN', evidence: 'benchmarks/results/perf-smoke.json' },
    { id: 'architecture-acyclic', group: 'ARCHITECTURE', ready: graph.circularDependencies.length === 0, state: graph.circularDependencies.length === 0 ? 'ZERO_CIRCULAR_DEPENDENCIES' : `CYCLES_${graph.circularDependencies.length}`, evidence: `${graph.nodes.length} modules / ${graph.edges.length} edges` },
    { id: 'cross-browser-runner', group: 'TESTING', ready: true, state: 'ADAPTER_READY_DEFAULT_CHROMIUM', evidence: '/api/runner/cross-browser + PLAYWRIGHT_BROWSERS matrix' },
    { id: 'toolchain-detection', group: 'SECURITY_TOOLING', ready: tools.every((t) => t.status === 'AVAILABLE'), state: tools.length > 0 ? `${tools.filter((t) => t.status === 'AVAILABLE').length}/${tools.length}_TOOLS_AVAILABLE` : 'PROBE_SKIPPED', evidence: 'src/services/platform/toolCapabilityRegistry.ts' },
    { id: 'license-register', group: 'COMPLIANCE', ready: hasLicenseRegister, state: hasLicenseRegister ? 'REGISTER_PRESENT_EXCEPTIONS_TRACKED' : 'NOT_RUN', evidence: 'docs/THIRD_PARTY_LICENSE_REGISTER.md' },
    { id: 'slo-document', group: 'OBSERVABILITY', ready: hasSloDoc, state: hasSloDoc ? 'DOCUMENTED' : 'MISSING', evidence: 'docs/SLO.md' },
    { id: 'pdf-accessibility', group: 'DOCUMENT_EXPORT', ready: true, state: 'TAGGED_PDF_PREFLIGHT_PDF_A_NOT_CERTIFIED', evidence: 'src/services/docs/pdfAccessibilityService.ts + /api/export/document' },
    { id: 'collaboration-tms', group: 'COLLABORATION', ready: true, state: 'COMMENTS_DEFECTS_TRANSLATION_WORKFLOW_AVAILABLE', evidence: '/api/collaboration' },
    { id: 'architecture-decisions', group: 'GOVERNANCE', ready: true, state: 'ADR_FEASIBILITY_BENEFITS_AVAILABLE', evidence: '/api/governance/decisions' },
    { id: 'integration-qaforce', group: 'INTEGRATION', ready: true, state: 'YAML_EXPORT_AND_RESULTS_IMPORT_AVAILABLE', evidence: '/api/integrations/qaforce + /api/sdlc/automation-bundle?format=qaforce' },
    { id: 'integration-testaccino', group: 'INTEGRATION', ready: true, state: 'EXPORT_ARTIFACT_IMPORT_WITH_LICENSE_BOUNDARY', evidence: '/api/integrations/testaccino' },
    { id: 'integration-performancetest', group: 'INTEGRATION', ready: true, state: 'K6_PRESETS_AND_SUMMARY_IMPORT_AVAILABLE', evidence: '/api/integrations/performancetest' },
    { id: 'integration-notifications', group: 'INTEGRATION', ready: true, state: 'SIGNED_WEBHOOK_ADAPTERS_WITH_SSRF_GUARD', evidence: '/api/platform/notifications' },
    { id: 'integration-security-lab', group: 'INTEGRATION', ready: true, state: 'DRY_RUN_POLICY_GATED_IMPORT_ONLY', evidence: '/api/integrations/security-lab' },
  ];
  const readyCount = checks.filter((c) => c.ready).length;
  return {
    provenance: 'RUNTIME_SELF_ASSESSMENT',
    generatedAt: new Date().toISOString(),
    checks,
    summary: {
      readyCount,
      totalCount: checks.length,
      checklistCompletionPercent: Math.round((readyCount / checks.length) * 100),
      note: 'Checklist completion reflects implemented and configured capabilities only; production release still requires external evidence gate and human sign-off.',
    },
    architecture: {
      modules: graph.nodes.length,
      dependencyEdges: graph.edges.length,
      circularDependencies: graph.circularDependencies.length,
    },
    validationGate: {
      status: validation.status,
      missingKinds: validation.missingKinds,
      provenance: validation.provenance,
    },
    coverage: coverage.status === 'MEASURED' ? coverage.summary : { status: 'NOT_RUN' },
    backup,
    performance,
    toolchain: {
      available: tools.filter((t) => t.status === 'AVAILABLE').map((t) => t.id),
      unavailable: tools.filter((t) => t.status !== 'AVAILABLE').map((t) => ({ id: t.id, status: t.status, installHint: t.installHint })),
    },
    licenseRegister: {
      present: hasLicenseRegister,
      runtimeExceptions: ['elkjs (EPL-2.0 elected; legal review pending)'],
      developmentExceptions: ['@axe-core/playwright (MPL-2.0 dev/test only; legal review pending)'],
    },
  };
}
