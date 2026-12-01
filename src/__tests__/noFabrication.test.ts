import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';

export interface ForbiddenPatternRule {
  id: string;
  description: string;
  pattern: string;
  flags?: string;
  scopedPaths?: string[];
  allowedFiles?: string[];
}

export interface ForbiddenPatternsConfig {
  version: string;
  excludedDirectories: string[];
  excludedFileSuffixes: string[];
  rules: ForbiddenPatternRule[];
}

export interface FabricationViolation {
  ruleId: string;
  file: string;
  line: number;
  match: string;
  description: string;
}

export function loadForbiddenPatternsConfig(): ForbiddenPatternsConfig {
  const cfgPath = path.join(process.cwd(), 'src/__tests__/forbiddenPatterns.json');
  return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as ForbiddenPatternsConfig;
}

function collectSourceFiles(dir: string, relBase: string, config: ForbiddenPatternsConfig, out: Array<{ abs: string; rel: string }>): void {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = path.posix.join(relBase, entry.name);

    if (entry.isDirectory()) {
      if (config.excludedDirectories.some((ex) => rel === ex || rel.startsWith(`${ex}/`))) {
        continue;
      }
      collectSourceFiles(abs, rel, config, out);
      continue;
    }

    if (!/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) continue;
    if (config.excludedFileSuffixes.some((suf) => entry.name.endsWith(suf))) continue;
    out.push({ abs, rel });
  }
}

export function scanSourceForFabrications(
  scanRootAbs: string,
  relPrefix: string = 'src',
  config: ForbiddenPatternsConfig = loadForbiddenPatternsConfig()
): FabricationViolation[] {
  const files: Array<{ abs: string; rel: string }> = [];
  collectSourceFiles(scanRootAbs, relPrefix, config, files);
  const violations: FabricationViolation[] = [];

  for (const { abs, rel } of files) {
    const content = fs.readFileSync(abs, 'utf8');
    // Skip files explicitly marked as test/demo fixtures
    if (/^\s*\/\/\s*@fixture\b|IS_FIXTURE\s*=\s*true/.test(content.slice(0, 400))) {
      continue;
    }

    for (const rule of config.rules) {
      if (rule.allowedFiles?.includes(rel)) continue;
      if (rule.scopedPaths && rule.scopedPaths.length > 0 && !rule.scopedPaths.includes(rel)) {
        continue;
      }

      const re = new RegExp(rule.pattern, rule.flags || 'g');
      let m: RegExpExecArray | null;
      while ((m = re.exec(content)) !== null) {
        const line = content.slice(0, m.index).split('\n').length;
        violations.push({
          ruleId: rule.id,
          file: rel,
          line,
          match: m[0],
          description: rule.description,
        });
        if (m.index === re.lastIndex) re.lastIndex++;
      }
    }
  }

  return violations;
}

test('V3-18: Static anti-fabrication scan reports ZERO forbidden patterns in src/', () => {
  const srcRoot = path.join(process.cwd(), 'src');
  const violations = scanSourceForFabrications(srcRoot, 'src');
  assert.deepEqual(
    violations,
    [],
    `Found forbidden fabrication patterns:\n${violations
      .map((v) => ` - [${v.ruleId}] ${v.file}:${v.line} -> ${JSON.stringify(v.match)}`)
      .join('\n')}`
  );
});

test('V3-18: Injecting any forbidden pattern causes scanner to FAIL (regression proof)', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-nofab-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src/services/testing'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'src/components'), { recursive: true });

    fs.writeFileSync(
      path.join(tmpDir, 'src/services/badService.ts'),
      [
        "export const id = Math.random().toString(36);",
        "export const table = `${appName}Records`;",
        "export const idx = 'idx_records_lookup';",
        "export const loc = 'handler.ts:88';",
        "export const rule = 'Integritas Transaksi 100%';",
        "export const mom = 'MoM Ingestion Line';",
        "export const cert = 'Completion Certificate';",
        "export const verdict = r.executionVerdict || 'PASSED';",
        "export const banner = 'PRODUCTION GO';",
        "export const arb = 'Unanimously approved';",
        "export const prov = 'EMPIRICAL';",
      ].join('\n')
    );

    fs.writeFileSync(
      path.join(tmpDir, 'src/services/testing/playwrightRealRunner.ts'),
      "export const tpl = `await expect(locator).toBeVisible().catch(() => {});`;\n"
    );

    const violations = scanSourceForFabrications(path.join(tmpDir, 'src'), 'src');
    const triggeredRuleIds = new Set(violations.map((v) => v.ruleId));

    const expectedRules = [
      'NO_MATH_RANDOM',
      'NO_SYNTHETIC_RECORDS_TABLE',
      'NO_FAKE_SQL_INDEX',
      'NO_FAKE_HANDLER_LINE',
      'NO_FAKE_TRANSACTION_INTEGRITY_100',
      'NO_FAKE_MOM_LINE',
      'NO_FAKE_COMPLETION_CERT',
      'NO_DEFAULT_PASSED_VERDICT',
      'NO_PRODUCTION_GO_LITERAL',
      'NO_UNANIMOUSLY_CLAIM',
      'NO_STANDALONE_EMPIRICAL_BADGE',
      'NO_PLAYWRIGHT_CATCH_SWALLOW',
    ];

    for (const rId of expectedRules) {
      assert.ok(triggeredRuleIds.has(rId), `Expected rule ${rId} to fail when injected`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
