import test from 'node:test';
import assert from 'node:assert/strict';
import { getRuntimeScriptValidation, validateTypeScriptSyntax } from '../services/automationScriptValidation';

test('W-04: generated script syntax is checked; unsupported runtime templates remain unvalidated', () => {
  assert.equal(validateTypeScriptSyntax('const value: number = 1;'), 'SYNTAX_OK');
  assert.equal(validateTypeScriptSyntax('const value: = ;'), 'SYNTAX_FAILED');
  assert.equal(getRuntimeScriptValidation('const value = 1;', 'test.js', 'javascript'), 'SYNTAX_OK');
  assert.equal(getRuntimeScriptValidation('class ApiTest {', 'ApiContractTest.java', 'java'), 'TEMPLATE_UNVALIDATED');
  assert.equal(getRuntimeScriptValidation('describe("mobile", () => {});', 'mobile.ts', 'appium'), 'TEMPLATE_UNVALIDATED');
});
