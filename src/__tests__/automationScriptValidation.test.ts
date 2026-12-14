import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateGeneratedScript } from '../services/automationScriptValidation';
import { automationBundleExportService } from '../services/automationBundleExportService';
import type { CompiledSdlcState } from '../services/sdlcCompiler';

test('W-04: generated script syntax is checked across TS/JS/JSON/YAML/Java; unsupported runtime templates remain unvalidated', () => {
  assert.equal(validateGeneratedScript('const value: number = 1;', 'test.ts', 'typescript'), 'SYNTAX_OK');
  assert.equal(validateGeneratedScript('const value: = ;', 'test.ts', 'typescript'), 'SYNTAX_FAILED');
  assert.equal(validateGeneratedScript('const value = 1;', 'test.js', 'javascript'), 'SYNTAX_OK');
  assert.equal(validateGeneratedScript('const value = ;', 'test.js', 'javascript'), 'SYNTAX_FAILED');
  assert.equal(validateGeneratedScript('{"ok": true}', 'postman.json', 'json'), 'SYNTAX_OK');
  assert.equal(validateGeneratedScript('{"ok": ', 'postman.json', 'json'), 'SYNTAX_FAILED');
  assert.equal(validateGeneratedScript('description: eval\ntargets:\n  - id: local\n', 'promptfooconfig.yaml', 'yaml'), 'SYNTAX_OK');
  assert.equal(validateGeneratedScript('\tbad: [unclosed', 'promptfooconfig.yaml', 'yaml'), 'SYNTAX_FAILED');
  assert.equal(validateGeneratedScript('describe("mobile", () => {});', 'mobile.ts', 'appium'), 'TEMPLATE_UNVALIDATED');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'onespec-w04-javac-'));
  try {
    const fakeJavacOk = path.join(dir, 'javac-ok');
    fs.writeFileSync(fakeJavacOk, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const fakeJavacSyntaxErr = path.join(dir, 'javac-syntax-err');
    fs.writeFileSync(fakeJavacSyntaxErr, '#!/bin/sh\necho "ApiContractTest.java:3: error: \';\' expected" 1>&2\nexit 1\n', { mode: 0o755 });
    const fakeJavacMissingDep = path.join(dir, 'javac-missing-dep');
    fs.writeFileSync(fakeJavacMissingDep, '#!/bin/sh\necho "ApiContractTest.java:5: error: package io.restassured does not exist" 1>&2\nexit 1\n', { mode: 0o755 });

    assert.equal(validateGeneratedScript('class ApiTest {}', 'ApiContractTest.java', 'java', { javacBinary: fakeJavacOk }), 'SYNTAX_OK');
    assert.equal(validateGeneratedScript('class ApiTest {', 'ApiContractTest.java', 'java', { javacBinary: fakeJavacSyntaxErr }), 'SYNTAX_FAILED');
    assert.equal(validateGeneratedScript('class ApiTest {}', 'ApiContractTest.java', 'java', { javacBinary: fakeJavacMissingDep }), 'TEMPLATE_UNVALIDATED');
    assert.equal(validateGeneratedScript('class ApiTest {}', 'ApiContractTest.java', 'java', { javacBinary: path.join(dir, 'missing-javac') }), 'TEMPLATE_UNVALIDATED');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const fakeState = {
    appName: 'Fixture App',
    targetUrl: 'http://127.0.0.1:3000',
    discoveryResult: { apiEndpoints: [], databaseTables: [], domTraceability: [] },
    rtmRows: [],
    validationRules: [],
  } as unknown as CompiledSdlcState;
  const descriptors = automationBundleExportService.getAutomationScriptDescriptors(fakeState);
  assert.equal(descriptors.find((d) => d.tool === 'cypress')?.validation, 'SYNTAX_OK');
  assert.equal(descriptors.find((d) => d.tool === 'selenium')?.validation, 'SYNTAX_OK');
  assert.equal(descriptors.find((d) => d.tool === 'k6')?.validation, 'SYNTAX_OK');
  assert.equal(descriptors.find((d) => d.tool === 'appium')?.validation, 'TEMPLATE_UNVALIDATED');
});
