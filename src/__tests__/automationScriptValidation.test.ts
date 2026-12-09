import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGeneratedScript } from '../services/automationScriptValidation';

test('W-04: generated script syntax is checked; unsupported runtime templates remain unvalidated', () => {
  assert.equal(validateGeneratedScript('const value: number = 1;', 'test.ts', 'typescript'), 'SYNTAX_OK');
  assert.equal(validateGeneratedScript('const value: = ;', 'test.ts', 'typescript'), 'SYNTAX_FAILED');
  assert.equal(validateGeneratedScript('const value = 1;', 'test.js', 'javascript'), 'SYNTAX_OK');
  assert.equal(validateGeneratedScript('const value = ;', 'test.js', 'javascript'), 'SYNTAX_FAILED');
  assert.equal(validateGeneratedScript('class ApiTest {', 'ApiContractTest.java', 'java'), 'TEMPLATE_UNVALIDATED');
  assert.equal(validateGeneratedScript('describe("mobile", () => {});', 'mobile.ts', 'appium'), 'TEMPLATE_UNVALIDATED');
});
