import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runRepoSecurityTool } from '@/services/security/repoSecurityAdapters';

function fakeBinary(dir: string, name: string, output: unknown, exitCode: number): string {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(output)}\nJSON\nexit ${exitCode}\n`, { mode: 0o755 });
  return file;
}

test('repo security adapters normalize findings despite finding exit codes; preserve redacted raw evidence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-repo-adapter-'));
  try {
    const leak = await runRepoSecurityTool('gitleaks', [], dir, {
      binaryPath: fakeBinary(dir, 'gitleaks', [{ RuleID: 'aws-key', File: 'a.ts', StartLine: 4, Description: 'credential leaked', Match: 'AKIA_RAW_MATCH_TOKEN', Secret: 'super-secret-value' }], 1),
      artifactDir: path.join(dir, 'artifacts'),
    });
    assert.equal(leak.status, 'COMPLETED');
    assert.equal(leak.provenance, 'STATIC_ANALYSIS');
    assert.equal(leak.findings.length, 1);
    assert.equal(leak.findings[0]?.ruleId, 'aws-key');
    assert.match(fs.readFileSync(path.join(dir, 'artifacts/gitleaks-raw.json'), 'utf8'), /\[REDACTED\]/);
    assert.doesNotMatch(leak.rawOutput || '', /super-secret-value|AKIA_RAW_MATCH_TOKEN/);

    const osv = await runRepoSecurityTool('osv-scanner', [], dir, {
      binaryPath: fakeBinary(dir, 'osv-scanner', { results: [{ packages: [{ vulnerabilities: [{ id: 'GHSA-123', summary: 'vulnerable package', severity: 'HIGH' }] }] }] }, 1),
    });
    assert.equal(osv.status, 'COMPLETED');
    assert.equal(osv.findings[0]?.ruleId, 'GHSA-123');

    const clean = await runRepoSecurityTool('gitleaks', [], dir, { binaryPath: fakeBinary(dir, 'gitleaks-clean', [], 0) });
    assert.equal(clean.status, 'COMPLETED');
    assert.equal(clean.findings.length, 0);

    const failed = await runRepoSecurityTool('gitleaks', [], dir, { binaryPath: fakeBinary(dir, 'gitleaks-error', [], 2) });
    assert.equal(failed.status, 'ERROR');

    const noRules = await runRepoSecurityTool('semgrep', [], dir);
    assert.equal(noRules.status, 'NOT_RUN');
    assert.equal(noRules.provenance, 'NOT_RUN');

    const semgrepErrorMode = await runRepoSecurityTool('semgrep', ['--error'], dir, {
      semgrepConfig: 'p/owasp-top-ten',
      binaryPath: fakeBinary(dir, 'semgrep', { results: [{ check_id: 'ts.sqli', path: 'src/db.ts', start: { line: 12 }, extra: { message: 'Unsanitized query', severity: 'ERROR' } }] }, 1),
    });
    assert.equal(semgrepErrorMode.status, 'COMPLETED');
    assert.equal(semgrepErrorMode.findings.length, 1);
    assert.equal(semgrepErrorMode.findings[0]?.ruleId, 'ts.sqli');
    assert.equal(semgrepErrorMode.findings[0]?.file, 'src/db.ts');
    assert.equal(semgrepErrorMode.findings[0]?.line, 12);
    assert.equal(semgrepErrorMode.findings[0]?.severity, 'ERROR');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
