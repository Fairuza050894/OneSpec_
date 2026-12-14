/**
 * OneSpec SDLC Studio — Schemathesis OpenAPI 3.1 Property-Based Contract Fuzzing Adapter (P2-03)
 * Enforces:
 * - Zero shell string interpolation (execFile / execFileSync with argument arrays only)
 * - Strict production block via environmentDetector (SANDBOX / STAGING / LOCAL / MIRROR only)
 * - Honest NOT_INSTALLED status with installation command when binary/docker image is missing
 * - Real JUnit XML / JSON parser emitting EMPIRICAL_SCHEMATHESIS findings
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { detectEnvironment } from '@/lib/environmentDetector';
import { validateUrlForSsrf } from '@/lib/serverSecurity';
import type { TargetEnvironmentMode } from '@/types/sdlc';
import type {
  SchemathesisAvailability,
  SchemathesisFinding,
  SchemathesisRunResult,
} from '@/types/testing';

const execFileAsync = promisify(execFile);

export const SCHEMATHESIS_INSTALL_HINT =
  'pipx install schemathesis  # or: uv tool install schemathesis';

function redactSecretsInExample(raw: string): string {
  return raw
    .replace(/(Authorization['":\s]+)(Bearer\s+[A-Za-z0-9._~+/=-]+|[^\s"',}]+)/gi, '$1***REDACTED***')
    .replace(/(Cookie['":\s]+)([^\n"']+)/gi, '$1***REDACTED***')
    .replace(/(password['":\s]+)([^\s"',}]+)/gi, '$1"••••••"')
    .slice(0, 320);
}

export function detectSchemathesisAvailability(
  execSyncFn: typeof execFileSync = execFileSync
): SchemathesisAvailability {
  try {
    const verOut = execSyncFn('schemathesis', ['--version'], {
      encoding: 'utf8',
      timeout: 4000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return {
      installed: true,
      mode: 'LOCAL_BINARY',
      version: String(verOut || '').trim().split('\n')[0] || 'installed',
      installHint: SCHEMATHESIS_INSTALL_HINT,
    };
  } catch {
    // Fallback check for Docker image cleanly via array arguments
  }

  try {
    const dockerOut = execSyncFn(
      'docker',
      ['image', 'inspect', 'schemathesis/schemathesis', '--format', '{{.Id}}'],
      {
        encoding: 'utf8',
        timeout: 4000,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );
    if (String(dockerOut || '').trim().length > 0) {
      return {
        installed: true,
        mode: 'DOCKER',
        version: 'docker:schemathesis/schemathesis',
        installHint: SCHEMATHESIS_INSTALL_HINT,
      };
    }
  } catch {
    // Neither local CLI nor Docker image available
  }

  return {
    installed: false,
    mode: 'NONE',
    installHint: SCHEMATHESIS_INSTALL_HINT,
  };
}

function decodeXmlAttr(raw: string): string {
  return raw
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseEndpointFromCaseName(name: string): { method: string; endpoint: string; checkName: string } {
  const mMatch = name.match(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+([^\s\]]+)/i);
  const checkMatch = name.match(/\[([^\]]+)\]\s*$/);
  return {
    method: mMatch ? mMatch[1].toUpperCase() : 'GET',
    endpoint: mMatch ? mMatch[2] : name || '/',
    checkName: checkMatch ? checkMatch[1] : 'schema_conformance',
  };
}

function buildCurlCommand(
  targetUrl: string,
  method: string,
  endpoint: string,
  hasAuth: boolean
): string {
  const base = targetUrl.replace(/\/+$/, '');
  const rel = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const fullUrl = /^https?:\/\//i.test(endpoint) ? endpoint : `${base}${rel}`;
  const safeUrl = fullUrl.replace(/'/g, "'\\''");
  const authPart = hasAuth ? " -H 'Authorization: <REDACTED_SESSION_TOKEN>'" : '';
  return `curl -i -X ${method.toUpperCase()}${authPart} '${safeUrl}'`;
}

/**
 * Deterministic JUnit XML parser for `--junit-xml` output produced by `schemathesis run`.
 */
export function parseSchemathesisJunitXml(
  xmlText: string,
  reproContext?: { targetUrl?: string; hasAuth?: boolean }
): {
  findings: SchemathesisFinding[];
  totalChecks: number;
  passed: number;
  failed: number;
  durationMs: number;
} {
  const findings: SchemathesisFinding[] = [];
  const caseRegex = /<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  let totalDurationMs = 0;
  let passed = 0;
  let failed = 0;
  let idx = 0;

  let match: RegExpExecArray | null;
  while ((match = caseRegex.exec(xmlText || '')) !== null) {
    idx += 1;
    const attrs = match[1] || '';
    const inner = match[2] || '';
    const rawName = decodeXmlAttr(attrs.match(/\bname="([^"]*)"/i)?.[1] || `case-${idx}`);
    const timeSec = Number(attrs.match(/\btime="([^"]*)"/i)?.[1] || '0');
    const durationMs = Number.isFinite(timeSec) ? Math.max(0, Math.round(timeSec * 1000)) : 0;
    totalDurationMs += durationMs;

    const failureMatch =
      inner.match(/<(?:failure|error)\b([^>]*)>([\s\S]*?)<\/(?:failure|error)>/i) ||
      inner.match(/<(?:failure|error)\b([^>]*)\/>/i);

    const parsedMeta = parseEndpointFromCaseName(rawName);
    if (failureMatch) {
      failed += 1;
      const failAttrs = failureMatch[1] || '';
      const failBody = decodeXmlAttr(failureMatch[2] || '');
      const failMsg = decodeXmlAttr(failAttrs.match(/\bmessage="([^"]*)"/i)?.[1] || failBody);
      const statusMatch = `${failMsg} ${failBody}`.match(/\b(?:HTTP\s*|status\s*code\s*|received\s*)(\d{3})\b/i);

      findings.push({
        checkId: `SCH-${String(idx).padStart(3, '0')}`,
        endpoint: parsedMeta.endpoint,
        method: parsedMeta.method,
        checkName: parsedMeta.checkName,
        status: 'FAIL',
        durationMs,
        statusCode: statusMatch ? Number(statusMatch[1]) : undefined,
        redactedPayloadExample: redactSecretsInExample(failBody || failMsg),
        curlCommand: reproContext?.targetUrl
          ? buildCurlCommand(
              reproContext.targetUrl,
              parsedMeta.method,
              parsedMeta.endpoint,
              Boolean(reproContext.hasAuth)
            )
          : undefined,
        message: redactSecretsInExample(failMsg),
        provenance: 'EMPIRICAL_SCHEMATHESIS',
      });
    } else {
      passed += 1;
      findings.push({
        checkId: `SCH-${String(idx).padStart(3, '0')}`,
        endpoint: parsedMeta.endpoint,
        method: parsedMeta.method,
        checkName: parsedMeta.checkName,
        status: 'PASS',
        durationMs,
        provenance: 'EMPIRICAL_SCHEMATHESIS',
      });
    }
  }

  return {
    findings,
    totalChecks: findings.length,
    passed,
    failed,
    durationMs: totalDurationMs,
  };
}

export async function runSchemathesisFuzz(options: {
  targetUrl: string;
  openApiSpec: Record<string, unknown>;
  requestedMode?: TargetEnvironmentMode;
  maxExamples?: number;
  allowMutating?: boolean;
  mutationConfirmed?: boolean;
  targetRecoverable?: boolean;
  testHeader?: string;
  authHeaders?: Record<string, string>;
  cookies?: string[];
  rateLimit?: string;
  artifactDir?: string;
  timeoutMs?: number;
  availabilityOverride?: SchemathesisAvailability;
  execRunner?: (
    file: string,
    args: string[],
    opts: { timeout: number }
  ) => Promise<{ stdout: string; stderr: string }>;
}): Promise<SchemathesisRunResult> {
  const {
    targetUrl,
    openApiSpec,
    requestedMode = 'AUTO_DETECT',
    maxExamples = 10,
    allowMutating = false,
    mutationConfirmed = false,
    targetRecoverable = false,
    testHeader,
    authHeaders,
    cookies,
    rateLimit = '5/s',
    artifactDir,
    timeoutMs = 90000,
    availabilityOverride,
    execRunner,
  } = options;

  const executedAt = new Date().toISOString();
  const env = detectEnvironment(targetUrl, requestedMode);
  const availability = availabilityOverride || detectSchemathesisAvailability();
  const explicitlySandbox = requestedMode === 'SANDBOX_AUTONOMOUS';

  // Mandatory Production Guard: never run fuzzing against live production domains
  if (!env.isStagingOrLocal) {
    return {
      status: 'BLOCKED_PRODUCTION_GUARD',
      provenance: 'NOT_RUN',
      targetUrl,
      executedAt,
      environmentMode: env.mode,
      availability,
      installHint: SCHEMATHESIS_INSTALL_HINT,
      reason: env.reason,
      summary: { totalChecks: 0, passed: 0, failed: 0, durationMs: 0 },
      findings: [],
    };
  }

  if (allowMutating && (!explicitlySandbox || !mutationConfirmed || !targetRecoverable || testHeader !== '1')) {
    return {
      status: 'BLOCKED_PRODUCTION_GUARD', provenance: 'NOT_RUN', targetUrl, executedAt, environmentMode: env.mode,
      availability, installHint: SCHEMATHESIS_INSTALL_HINT,
      reason: 'Mutating fuzzing requires explicit SANDBOX_AUTONOMOUS mode, confirmation, recoverable target, and X-OneSpec-Test: 1.',
      summary: { totalChecks: 0, passed: 0, failed: 0, durationMs: 0 }, findings: [],
    };
  }

  const ssrf = validateUrlForSsrf(targetUrl, ['localhost', '127.0.0.1']);
  if (!ssrf.isValid) {
    return {
      status: 'ERROR',
      provenance: 'NOT_RUN',
      targetUrl,
      executedAt,
      environmentMode: env.mode,
      availability,
      installHint: SCHEMATHESIS_INSTALL_HINT,
      reason: ssrf.error || 'Target URL blocked by SSRF policy',
      summary: { totalChecks: 0, passed: 0, failed: 0, durationMs: 0 },
      findings: [],
    };
  }

  if (!availability.installed) {
    return {
      status: 'NOT_INSTALLED',
      provenance: 'NOT_RUN',
      targetUrl,
      executedAt,
      environmentMode: env.mode,
      availability,
      installHint: SCHEMATHESIS_INSTALL_HINT,
      reason: 'Schemathesis CLI / Docker image is not installed on this host.',
      summary: { totalChecks: 0, passed: 0, failed: 0, durationMs: 0 },
      findings: [],
    };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-schemathesis-'));
  const specPath = path.join(tmpDir, 'openapi.json');
  const junitPath = path.join(tmpDir, 'junit.xml');
  const cassettePath = path.join(tmpDir, 'cassette.yaml');

  try {
    fs.writeFileSync(specPath, JSON.stringify(openApiSpec, null, 2), 'utf8');

    const safeExamples = String(Math.min(25, Math.max(1, Number.isFinite(maxExamples) ? maxExamples : 10)));
    const safeRateLimit = /^[0-9]+\/[smh]$/.test(rateLimit.trim()) ? rateLimit.trim() : '5/s';
    const methods = allowMutating ? 'GET,HEAD,OPTIONS,POST,PUT,PATCH,DELETE' : 'GET,HEAD,OPTIONS';
    const forwardedHeaders: string[] = [];
    if (authHeaders) {
      for (const [k, v] of Object.entries(authHeaders)) {
        const key = k.replace(/[\r\n:]/g, '').trim();
        const val = String(v ?? '').replace(/[\r\n]/g, '').trim();
        if (key && val) forwardedHeaders.push(`--header=${key}: ${val}`);
      }
    }
    if (cookies && cookies.length > 0) {
      const cookieHeader = cookies.map((c) => c.replace(/[\r\n]/g, '').trim()).filter(Boolean).join('; ');
      if (cookieHeader) forwardedHeaders.push(`--header=Cookie: ${cookieHeader}`);
    }
    const hasAuth = forwardedHeaders.length > 0;
    const args = [
      'run',
      specPath,
      '--url',
      targetUrl,
      `--max-examples=${safeExamples}`,
      `--rate-limit=${safeRateLimit}`,
      `--include-method=${methods}`,
      '--checks=not_a_server_error,status_code_conformance,content_type_conformance',
      `--junit-xml=${junitPath}`,
      `--cassette-path=${cassettePath}`,
      ...(testHeader ? [`--header=X-OneSpec-Test: ${testHeader}`] : []),
      ...forwardedHeaders,
    ];

    const runFn =
      execRunner ||
      ((cmd: string, cmdArgs: string[], opts: { timeout: number }) =>
        execFileAsync(cmd, cmdArgs, { timeout: opts.timeout, encoding: 'utf8' }));

    try {
      if (availability.mode === 'DOCKER') {
        await runFn(
          'docker',
          [
            'run',
            '--rm',
            '-v',
            `${tmpDir}:/work`,
            'schemathesis/schemathesis',
            'run',
            '/work/openapi.json',
            '--url',
            targetUrl,
            `--max-examples=${safeExamples}`,
            `--rate-limit=${safeRateLimit}`,
            `--include-method=${methods}`,
            '--checks=not_a_server_error,status_code_conformance,content_type_conformance',
            '--junit-xml=/work/junit.xml',
            '--cassette-path=/work/cassette.yaml',
            ...(testHeader ? [`--header=X-OneSpec-Test: ${testHeader}`] : []),
            ...forwardedHeaders,
          ],
          { timeout: timeoutMs }
        );
      } else {
        await runFn('schemathesis', args, { timeout: timeoutMs });
      }
    } catch {
      // Schemathesis exits non-zero when checks fail; still read generated JUnit XML
    }

    if (!fs.existsSync(junitPath)) {
      return {
        status: 'ERROR',
        provenance: 'NOT_RUN',
        targetUrl,
        executedAt,
        environmentMode: env.mode,
        availability,
        installHint: SCHEMATHESIS_INSTALL_HINT,
        reason: 'Schemathesis exited before writing JUnit XML results.',
        summary: { totalChecks: 0, passed: 0, failed: 0, durationMs: 0 },
        findings: [],
      };
    }

    const xml = fs.readFileSync(junitPath, 'utf8');
    const parsed = parseSchemathesisJunitXml(xml, { targetUrl, hasAuth });
    let artifactRef: string | undefined;
    let cassetteRef: string | undefined;
    if (artifactDir) {
      fs.mkdirSync(artifactDir, { recursive: true });
      const persistedJunit = path.join(artifactDir, 'schemathesis-junit.xml');
      fs.copyFileSync(junitPath, persistedJunit);
      fs.writeFileSync(path.join(artifactDir, 'schemathesis-openapi.json'), JSON.stringify(openApiSpec, null, 2), 'utf8');
      artifactRef = persistedJunit;
      if (fs.existsSync(cassettePath)) {
        const persistedCassette = path.join(artifactDir, 'schemathesis-cassette.yaml');
        fs.copyFileSync(cassettePath, persistedCassette);
        cassetteRef = persistedCassette;
      }
    }

    return {
      status: parsed.failed > 0 ? 'FAILED' : 'PASSED',
      provenance: 'EMPIRICAL_SCHEMATHESIS',
      targetUrl,
      executedAt,
      environmentMode: env.mode,
      availability,
      installHint: SCHEMATHESIS_INSTALL_HINT,
      artifactRef,
      cassetteRef,
      summary: {
        totalChecks: parsed.totalChecks,
        passed: parsed.passed,
        failed: parsed.failed,
        durationMs: parsed.durationMs,
      },
      findings: parsed.findings,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
