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
    fs.mkdirSync(path.join(tmpDir, 'src/lib'), { recursive: true });

    fs.writeFileSync(
      path.join(tmpDir, 'src/services/badService.ts'),
      [
        "export const id = Math.random().toString(36);",
        "export const table = `${appName}Records`;",
        "export const entity = `Module${idx + 1}Entity`;",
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
      path.join(tmpDir, 'src/lib/badCoverage.ts'),
      'export const ratio = Math.max(0.4, controlRatio);\n'
    );

    fs.writeFileSync(
      path.join(tmpDir, 'src/services/liveMultiToolExecutorService.ts'),
      'export const fallbackProj = projects[0];\n'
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
      'NO_SYNTHETIC_MODULE_ENTITY',
      'NO_UI_COVERAGE_FLOOR_04',
      'NO_GLOBAL_PROJECTS_ZERO_VISUAL_PARITY',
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

test('V4-P0: Permanent source guards block Module${n}Entity, Math.max(0.4,), and projects[0] visual fallback', () => {
  const compilerSrc = fs.readFileSync(path.join(process.cwd(), 'src/services/sdlcCompiler.ts'), 'utf8');
  assert.equal(
    /Module\$\{[^}]+\}Entity/.test(compilerSrc) || compilerSrc.includes('Module$' + '{'),
    false,
    'sdlcCompiler.ts must never contain Module${n}Entity fallback'
  );

  const coverageSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/coverageModel.ts'), 'utf8');
  assert.equal(
    coverageSrc.includes('Math.max(0.4,'),
    false,
    'coverageModel.ts must never floor controlRatio with Math.max(0.4,'
  );

  const executorSrc = fs.readFileSync(path.join(process.cwd(), 'src/services/liveMultiToolExecutorService.ts'), 'utf8');
  assert.equal(
    /projects\[\s*0\s*\]/.test(executorSrc),
    false,
    'liveMultiToolExecutorService.ts must never access projects[0] for visual comparison'
  );
});

test('V4-P0: sdlcCompiler leaves DB entities empty on pure MoM without DB/HAR evidence and records MISSING_SCHEMA_EVIDENCE', async () => {
  const { compileGreenfieldFromMoM } = await import('../services/sdlcCompiler');
  const compiled = compileGreenfieldFromMoM(
    'Greenfield Logistics Portal',
    '1. Operator creates shipment manifest and dispatch schedule.\n2. Freight weight must be > 0 kg.'
  );

  assert.equal(compiled.discoveryResult.databaseTables.length, 0, 'No synthetic DB tables may be fabricated');
  assert.ok(
    (compiled.coverageGaps || []).some((gap) => /schema|entitas|entity|database/i.test(gap)),
    'coverageGaps should document missing DB/HAR schema evidence'
  );
  assert.ok(
    (compiled.traceFindings || []).some((f) => f.type === 'MISSING_SCHEMA_EVIDENCE'),
    'traceFindings should contain MISSING_SCHEMA_EVIDENCE'
  );
});

test('V4-P0: coverageModel reports honest raw UI_SURFACE coverage without 0.4 floor', async () => {
  const { computeCoverageModel } = await import('../lib/coverageModel');
  const controls10 = Array.from({ length: 10 }, (_, idx) => ({
    controlId: `CTL-${idx + 1}`,
    routePath: '/orders',
    controlType: 'INPUT',
    label: `Field ${idx + 1}`,
    selector: `[name="f_${idx + 1}"]`,
    apiEndpoint: '/api/orders',
    dbTarget: 'orders.col',
  }));

  const zeroTested = computeCoverageModel({
    compiledState: {
      appName: 'Coverage Audit App',
      targetUrl: 'greenfield-mom://coverage-0',
      discoveredFeatureModules: [
        { moduleId: 'MOD-01', moduleName: 'Orders', routePath: '/orders', subTabsCatalog: [], formsAndModals: [], inputs: [] },
      ],
      discoveryResult: {
        mode: 'MODE_C_STAGING',
        targetUrl: 'greenfield-mom://coverage-0',
        apis: [],
        apiEndpoints: [],
        databaseTables: [],
        domTraceability: controls10,
      },
    } as any,
  });
  const uiZero = zeroTested.layers.find((l) => l.layer === 'UI_SURFACE');
  assert.ok(uiZero);
  assert.equal(uiZero.verified, 0, '0/10 tested UI controls must report 0 verified ratio');

  const twoOfTenTested = computeCoverageModel({
    compiledState: {
      appName: 'Coverage Audit App',
      targetUrl: 'greenfield-mom://coverage-2',
      discoveredFeatureModules: [
        {
          moduleId: 'MOD-01',
          moduleName: 'Orders',
          routePath: '/orders',
          subTabsCatalog: [{ id: 't1', label: 'Tab 1' }, { id: 't2', label: 'Tab 2' }],
          formsAndModals: [],
          inputs: [],
        },
      ],
      discoveryResult: {
        mode: 'MODE_C_STAGING',
        targetUrl: 'greenfield-mom://coverage-2',
        apis: [],
        apiEndpoints: [],
        databaseTables: [],
        domTraceability: controls10,
      },
    } as any,
  });
  const uiTwo = twoOfTenTested.layers.find((l) => l.layer === 'UI_SURFACE');
  assert.ok(uiTwo);
  assert.equal(uiTwo.verified, 0.2, '2/10 tested UI controls must report raw 0.2 instead of 0.4 floor');
});

test('V4-P0: liveMultiToolExecutorService scopes visual parity to active projectId with NOT_RUN fallback and real pixel diff', async () => {
  const sharp = (await import('sharp')).default;
  const { liveMultiToolExecutorService } = await import('../services/liveMultiToolExecutorService');
  const { compileGreenfieldFromMoM } = await import('../services/sdlcCompiler');

  const greenfield = compileGreenfieldFromMoM('Visual Parity Isolation Check', '1. Operator opens dashboard.');
  const noBaselineState = {
    ...greenfield,
    projectId: 'v4-isolated-project-no-baseline',
  };

  const notRunReport = await liveMultiToolExecutorService.executeInAppMultiToolSuite(
    noBaselineState as any,
    'v4-isolated-project-no-baseline'
  );
  assert.equal(notRunReport.engine3VisualDomDiff.status, 'NOT_RUN');
  assert.equal(notRunReport.engine3VisualDomDiff.provenance, 'NOT_RUN');
  assert.equal(notRunReport.engine3VisualDomDiff.visualParity, null);
  assert.equal(notRunReport.engine3VisualDomDiff.visualParityPercent, null);
  assert.equal(notRunReport.engine3VisualDomDiff.projectId, 'v4-isolated-project-no-baseline');

  // Build 2x2 PNG buffers (4 pixels): 1 pixel changed => 75% parity
  const baseRaw = Buffer.from([
    0, 0, 0, 255,
    0, 0, 0, 255,
    0, 0, 0, 255,
    0, 0, 0, 255,
  ]);
  const changedRaw = Buffer.from([
    255, 255, 255, 255,
    0, 0, 0, 255,
    0, 0, 0, 255,
    0, 0, 0, 255,
  ]);
  const basePng = await sharp(baseRaw, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();
  const changedPng = await sharp(changedRaw, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();

  const pixelDiffState = {
    ...greenfield,
    projectId: 'v4-pixel-diff-project',
    discoveredFeatureModules: [
      {
        ...(greenfield.discoveredFeatureModules?.[0] || {
          moduleId: 'MOD-01',
          moduleName: 'Dashboard',
          toolbarButtons: [],
          formInputs: [],
          tables: [],
        }),
        routePath: '/dashboard',
        screenshotDataUrl: `data:image/png;base64,${changedPng.toString('base64')}`,
      },
    ],
    visualBaselineScreenshots: {
      '/dashboard': `data:image/png;base64,${basePng.toString('base64')}`,
    },
  };

  const measuredReport = await liveMultiToolExecutorService.executeInAppMultiToolSuite(
    pixelDiffState as any,
    'v4-pixel-diff-project'
  );
  assert.equal(measuredReport.engine3VisualDomDiff.status, 'MEASURED_PIXEL_DIFF');
  assert.equal(measuredReport.engine3VisualDomDiff.provenance, 'MEASURED_PIXEL_DIFF');
  assert.equal(measuredReport.engine3VisualDomDiff.totalPixels, 4);
  assert.equal(measuredReport.engine3VisualDomDiff.diffPixels, 1);
  assert.equal(measuredReport.engine3VisualDomDiff.visualParity, 75);
  assert.equal(measuredReport.engine3VisualDomDiff.visualParityPercent, 75);
});

test('P0-A: sharp pixel diff normalizes different heights, RGB vs RGBA channels, and handles corrupt buffers cleanly', async () => {
  const sharp = (await import('sharp')).default;
  const { liveMultiToolExecutorService } = await import('../services/liveMultiToolExecutorService');
  const { compileGreenfieldFromMoM } = await import('../services/sdlcCompiler');

  const greenfield = compileGreenfieldFromMoM('Sharp Pixel Normalization', '1. Operator inspects dashboard.');
  const baseModule = greenfield.discoveredFeatureModules?.[0] || {
    moduleId: 'MOD-01',
    moduleName: 'Dashboard',
    toolbarButtons: [],
    formInputs: [],
    tables: [],
  };

  // 1. Different full-page heights: 2x4 (8 pixels) baseline vs 2x2 (4 pixels) current; intersection (0,0,2,2) has 1 changed pixel -> 75% parity
  const base2x4Raw = Buffer.from([
    0, 0, 0, 255,   0, 0, 0, 255,
    0, 0, 0, 255,   0, 0, 0, 255,
    255, 0, 0, 255, 255, 0, 0, 255,
    255, 0, 0, 255, 255, 0, 0, 255,
  ]);
  const curr2x2Raw = Buffer.from([
    255, 255, 255, 255, 0, 0, 0, 255,
    0, 0, 0, 255,       0, 0, 0, 255,
  ]);
  const base2x4Png = await sharp(base2x4Raw, { raw: { width: 2, height: 4, channels: 4 } }).png().toBuffer();
  const curr2x2Png = await sharp(curr2x2Raw, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();

  const heightDiffReport = await liveMultiToolExecutorService.executeInAppMultiToolSuite(
    {
      ...greenfield,
      projectId: 'p0a-height-diff',
      discoveredFeatureModules: [
        { ...baseModule, routePath: '/dashboard', screenshotDataUrl: `data:image/png;base64,${curr2x2Png.toString('base64')}` },
      ],
      visualBaselineScreenshots: {
        '/dashboard': `data:image/png;base64,${base2x4Png.toString('base64')}`,
      },
    } as any,
    'p0a-height-diff'
  );
  assert.equal(heightDiffReport.engine3VisualDomDiff.status, 'MEASURED_PIXEL_DIFF');
  assert.equal(heightDiffReport.engine3VisualDomDiff.provenance, 'MEASURED_PIXEL_DIFF');
  assert.equal(heightDiffReport.engine3VisualDomDiff.totalPixels, 4);
  assert.equal(heightDiffReport.engine3VisualDomDiff.diffPixels, 1);
  assert.equal(heightDiffReport.engine3VisualDomDiff.visualParity, 75);
  assert.deepEqual(heightDiffReport.engine3VisualDomDiff.dimensionDelta, {
    baseline: { width: 2, height: 4 },
    current: { width: 2, height: 2 },
    widthDiff: 0,
    heightDiff: 2,
  });

  // 2. 3-channel RGB PNG vs 4-channel RGBA PNG of identical colors -> 100% parity without channel mismatch throw
  const rgbRaw = Buffer.from([
    10, 20, 30,  40, 50, 60,
    70, 80, 90,  100, 110, 120,
  ]);
  const rgbaRaw = Buffer.from([
    10, 20, 30, 255,  40, 50, 60, 255,
    70, 80, 90, 255,  100, 110, 120, 255,
  ]);
  const rgbPng = await sharp(rgbRaw, { raw: { width: 2, height: 2, channels: 3 } }).png().toBuffer();
  const rgbaPng = await sharp(rgbaRaw, { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();

  const channelReport = await liveMultiToolExecutorService.executeInAppMultiToolSuite(
    {
      ...greenfield,
      projectId: 'p0a-channel-norm',
      discoveredFeatureModules: [
        { ...baseModule, routePath: '/dashboard', screenshotDataUrl: `data:image/png;base64,${rgbaPng.toString('base64')}` },
      ],
      visualBaselineScreenshots: {
        '/dashboard': `data:image/png;base64,${rgbPng.toString('base64')}`,
      },
    } as any,
    'p0a-channel-norm'
  );
  assert.equal(channelReport.engine3VisualDomDiff.status, 'MEASURED_PIXEL_DIFF');
  assert.equal(channelReport.engine3VisualDomDiff.provenance, 'MEASURED_PIXEL_DIFF');
  assert.equal(channelReport.engine3VisualDomDiff.diffPixels, 0);
  assert.equal(channelReport.engine3VisualDomDiff.visualParity, 100);

  // 3. Corrupt image buffer -> status FAILED, visualParity null, explicit reason
  const corruptShot = `data:image/png;base64,${Buffer.from('corrupt-non-png-bytes').toString('base64')}`;
  const corruptReport = await liveMultiToolExecutorService.executeInAppMultiToolSuite(
    {
      ...greenfield,
      projectId: 'p0a-corrupt',
      discoveredFeatureModules: [
        { ...baseModule, routePath: '/dashboard', screenshotDataUrl: corruptShot },
      ],
      visualBaselineScreenshots: {
        '/dashboard': `data:image/png;base64,${rgbaPng.toString('base64')}`,
      },
    } as any,
    'p0a-corrupt'
  );
  assert.equal(corruptReport.engine3VisualDomDiff.status, 'FAILED');
  assert.equal(corruptReport.engine3VisualDomDiff.visualParity, null);
  assert.equal(corruptReport.engine3VisualDomDiff.visualParityPercent, null);
  assert.ok((corruptReport.engine3VisualDomDiff.reason || '').length > 10);
});

test('V4-P0: Non-Playwright scripts and Runner tool probes tag unexecuted templates as TEMPLATE_UNVALIDATED', async () => {
  const { automationBundleExportService } = await import('../services/automationBundleExportService');
  const { automationSynthesizerService } = await import('../services/automationSynthesizer');
  const { toolProbeService } = await import('../services/toolProbeService');
  const { compileGreenfieldFromMoM } = await import('../services/sdlcCompiler');

  const state = compileGreenfieldFromMoM('Template Provenance Audit', '1. Submit invoice request.');

  const descriptors = automationBundleExportService.getAutomationScriptDescriptors(state);
  for (const toolName of ['cypress', 'selenium', 'appium', 'rest-assured', 'k6'] as const) {
    const desc = descriptors.find((d) => d.tool === toolName);
    assert.ok(desc, `Missing descriptor for ${toolName}`);
    assert.equal(desc.provenance, 'TEMPLATE_UNVALIDATED', `${toolName} descriptor must default to TEMPLATE_UNVALIDATED`);
  }

  assert.ok(automationBundleExportService.generateCypressE2eCyTs(state).includes('TEMPLATE_UNVALIDATED'));
  assert.ok(automationBundleExportService.generateSeleniumSpecTs(state).includes('TEMPLATE_UNVALIDATED'));
  assert.ok(automationBundleExportService.generateAppiumMobileSpecTs(state).includes('TEMPLATE_UNVALIDATED'));
  assert.ok(automationBundleExportService.generateRestAssuredJava(state).includes('TEMPLATE_UNVALIDATED'));
  assert.ok(automationSynthesizerService.generateK6LoadScript(state).includes('TEMPLATE_UNVALIDATED'));

  for (const probeTool of ['cypress', 'appium', 'selenium', 'rest-assured'] as const) {
    const meta = automationSynthesizerService.getNonPlaywrightTemplateMetadata(probeTool);
    assert.equal(meta.provenance, 'TEMPLATE_UNVALIDATED');
    assert.equal(meta.validated, false);

    const probeRes = toolProbeService.executeToolProbe(probeTool, state);
    assert.equal(probeRes.provenance, 'TEMPLATE_UNVALIDATED');
    assert.notEqual(probeRes.status, 'VERIFIED', `${probeTool} probe must never claim VERIFIED for unvalidated templates`);
  }
});

test('V4-P0: GitHub Actions workflow runs full pnpm test:unit suite covering all 26 unit test files', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')) as {
    scripts?: Record<string, string>;
  };
  const testUnitCmd = pkg.scripts?.['test:unit'] || '';
  const unitTestFiles = testUnitCmd.match(/src\/__tests__\/[^\s]+\.test\.ts/g) || [];
  assert.ok(unitTestFiles.length >= 26, `Expected at least 26 unit test files in test:unit, got ${unitTestFiles.length}`);

  const ciYml = fs.readFileSync(path.join(process.cwd(), '.github/workflows/onespec-ci.yml'), 'utf8');
  assert.ok(
    ciYml.includes('pnpm test:unit') || ciYml.includes('pnpm run test:unit'),
    'onespec-ci.yml must execute pnpm test:unit'
  );
});
