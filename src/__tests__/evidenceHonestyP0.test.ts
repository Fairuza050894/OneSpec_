import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSensitiveFieldName,
  redactSensitiveText,
  redactUrlSecrets,
  sanitizeHarvestedHeading,
} from '@/lib/presentationSanitizer';
import { inferJsonSchema } from '@/services/crawler/networkCapture';
import { validateResponseContract } from '@/services/testing/apiContractValidator';
import { generateCanonicalBpmn2Xml } from '@/services/bpmnXmlGenerator';
import { productKnowledgeAndMonitoringService } from '@/services/productKnowledgeAndMonitoringService';
import { gapAuditorService } from '@/services/gapAuditorService';
import { computeStepStatus } from '@/components/shared/StageNav';
import { domainLogicBrainService } from '@/services/domainLogicBrainService';
import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { buildRichOpenApiSpecFromSystemIr } from '@/services/crawler/openapiBuilder';

test('P0 security: URL/OAuth secrets are redacted while route/filter parameters remain intact', () => {
  const url = redactUrlSecrets(
    'https://app.example.com/callback?q=hello&code=AUTHCODE123&access_token=ACCESS123&refresh_token=REFRESH123#id_token=ID123&state=xyz'
  );
  assert.ok(url.includes('/callback'));
  assert.ok(url.includes('q=hello'));
  assert.ok(!url.includes('AUTHCODE123'));
  assert.ok(!url.includes('ACCESS123'));
  assert.ok(!url.includes('REFRESH123'));
  assert.ok(!url.includes('ID123'));
  assert.match(url, /code=\[REDACTED\]/);
  assert.match(url, /access_token=\[REDACTED\]/);
  assert.match(url, /refresh_token=\[REDACTED\]/);
  assert.match(url, /id_token=\[REDACTED\]/);

  const relative = redactUrlSecrets('/login?token=SECRET123&tab=profile');
  assert.match(relative, /token=\[REDACTED\]/);
  assert.ok(relative.includes('tab=profile'));
  assert.ok(!relative.includes('SECRET123'));

  const text = redactSensitiveText(
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig {"password":"SecretPass","refresh_token":"R123"} contact budi@example.com'
  );
  assert.ok(!text.includes('SecretPass'));
  assert.ok(!text.includes('R123'));
  assert.ok(!text.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(!text.includes('budi@example.com'));
  assert.match(text, /Bearer \[REDACTED\]/);
});

test('P0 PII masking: sensitive fields are masked, but ordinary personal names stay usable', () => {
  assert.equal(isSensitiveFieldName('password'), true);
  assert.equal(isSensitiveFieldName('customerEmail'), true);
  assert.equal(isSensitiveFieldName('creditCardNumber'), true);
  assert.equal(isSensitiveFieldName('accountNumber'), true);
  assert.equal(isSensitiveFieldName('fullName'), false);
  assert.equal(isSensitiveFieldName('jobTitle'), false);
  assert.equal(isSensitiveFieldName('officeName'), false);
  assert.equal(sanitizeHarvestedHeading('Halo, Budi | Dashboard'), 'Dashboard');
  assert.equal(sanitizeHarvestedHeading('Office Directory'), 'Office Directory');
});

test('P0 PII masking: inferred schemas omit examples for sensitive and secret-like fields', () => {
  const schema = inferJsonSchema(
    {
      password: 'SecretPass123',
      accessToken: 'ACCESS_SHOULD_NOT_LEAK',
      email: 'budi@example.com',
      fullName: 'Budi Santoso',
      count: 4,
      callbackUrl: 'https://app.example.com/cb?token=SUPER_SECRET',
      nested: [{ secret: 'N1', token: 'T1' }],
    },
    0,
    ''
  ) as {
    properties: Record<string, Record<string, unknown>>;
  };
  assert.equal(schema.properties.password.example, undefined);
  assert.equal(schema.properties.accessToken.example, undefined);
  assert.equal(schema.properties.email.example, undefined);
  assert.equal(schema.properties.fullName.example, 'Budi Santoso');
  assert.equal(schema.properties.count.example, 4);
  assert.ok(String(schema.properties.callbackUrl.example || '').includes('token=[REDACTED]'));
  const nestedItem = (schema.properties.nested.items as { properties: Record<string, Record<string, unknown>> }).properties;
  assert.equal(nestedItem.secret.example, undefined);
  assert.equal(nestedItem.token.example, undefined);
});

test('P0 contract validation distinguishes schema evaluation from unavailable schema', () => {
  const noSchema = validateResponseContract(
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { ok: true },
    },
    undefined,
    { expectedStatus: [200] }
  );
  assert.equal(noSchema.valid, true);
  assert.equal(noSchema.schemaEvaluated, false);

  const withSchema = validateResponseContract(
    {
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { id: 'wrong-type' },
    },
    { type: 'object', properties: { id: { type: 'number' } }, required: ['id'] },
    { expectedStatus: [200] }
  );
  assert.equal(withSchema.valid, false);
  assert.equal(withSchema.schemaEvaluated, true);
  assert.ok(withSchema.violations.some((v) => v.jsonPath === '$.id'));
});

test('P0 architecture honesty: BPMN defaults do not assert ACID, JWT, or rate-limit behavior', () => {
  const xml = generateCanonicalBpmn2Xml();
  assert.ok(!/ACID Commit|Database \(ACID\)|ACID transactional persistence/i.test(xml));
  assert.ok(!/Rate Limit/i.test(xml));
  assert.match(xml, /Persistence \(inferred\)/);
  assert.match(xml, /not verified by discovery/i);
});

test('P0 evidence honesty: SRE/CTO scorecard labels heuristic values and does not hardcode 98%', () => {
  const scorecard = productKnowledgeAndMonitoringService.buildSreAndCtoGovernanceScorecard({
    discoveredFeatureModules: [
      { moduleId: 'MOD-01', moduleName: 'Orders', routePath: '/orders' },
    ],
    discoveryResult: {
      apiEndpoints: [{ id: 'EP-1', method: 'GET', path: '/api/orders' }],
      databaseTables: [],
    },
    rtmRows: [],
    bugReports: [],
    userManuals: [],
  } as never);
  assert.equal(scorecard.busFactorProvenance, 'ESTIMATED_HEURISTIC');
  assert.equal(scorecard.overallSreProvenance, 'HEURISTIC_FROM_OBSERVED_COUNTS');
  assert.notEqual(scorecard.busFactorEliminationPercent, 98);
  assert.ok(scorecard.gates.every((gate) => String(gate.status) !== 'PASS'));
  assert.equal(scorecard.gates.some((gate) => /diverifikasi|not verified|tidak diuji/i.test(gate.evidenceId)), true);
});

test('P0 gap auditor: lexical matches remain candidates and are excluded from compliance rate', () => {
  const audit = gapAuditorService.auditSpecificationsAgainstImplementation({
    businessRules: [
      {
        ruleId: 'BR-SRC-01',
        category: 'SECURITY',
        statement: 'The system shall enforce strict container number checks',
        targetKpi: '< 500ms',
        sourceMoMLine: 'MoM-Page-1',
        priority: 'HIGH' as const,
        provenance: 'SOURCE_REQUIREMENT' as const,
      },
    ],
    validationRules: [
      {
        ruleId: 'VR-SRC-01',
        userStoryId: 'REQ-US-01',
        fieldName: 'containerNumber',
        dataType: 'string',
        constraintExpression: 'nonempty',
        errorCode: 'ERR_INVALID_CONTAINER',
        httpStatus: 400,
        exactUiErrorString: 'Container number cannot be empty',
        provenance: 'SOURCE_REQUIREMENT' as const,
      },
    ],
    apiEndpoints: [
      {
        id: 'EP-01',
        method: 'POST' as const,
        path: '/api/v1/shipments',
        controllerPath: 'src/controllers/shipments.ts',
        lineNumber: 10,
        summary: 'Create Shipment with containerNumber',
        requestBodySchema: { containerNumber: 'string' },
        linkedTestCaseIds: ['TC-001'],
        linkedRequirementId: 'REQ-US-01',
      },
    ],
    databaseTables: [],
    hasSourceRequirements: true,
  });
  assert.ok(audit.items.some((item) => item.verdict === 'CANDIDATE_MATCH'));
  assert.equal(audit.items.some((item) => item.verdict === 'VERIFIED_MATCH'), false);
  assert.equal(audit.summary.compliantCount, 0);
  assert.ok((audit.summary.candidateMatchCount ?? 0) > 0);
  assert.equal(audit.summary.complianceRatePercent, 0);
  const markdown = gapAuditorService.generateUnifiedTechDoc(audit.items, audit.summary);
  assert.match(markdown, /excluded from compliance rate/i);
});

test('P0 stage status: unlinked RTM rows are PARTIAL and non-compliant GRC controls are BLOCKED', () => {
  const rtmState = {
    rtmRows: [{ testId: 'TC-01', traceStatus: 'UNLINKED' }],
    traceFindings: [],
  } as never;
  assert.equal(computeStepStatus(4, rtmState), 'PARTIAL');

  const grcBlocked = {
    complianceAssessment: {
      controls: [{ evidenceStatus: 'NON_COMPLIANT' }],
      scorecard: { totalControlsAudited: 1, compliantCount: 0, nonCompliantCount: 1 },
    },
  } as never;
  assert.equal(computeStepStatus(8, grcBlocked), 'BLOCKED');

  const grcPartial = {
    complianceAssessment: {
      controls: [{ evidenceStatus: 'PARTIALLY_SATISFIED' }],
      scorecard: { totalControlsAudited: 1, compliantCount: 0, partiallySatisfiedCount: 1 },
    },
  } as never;
  assert.equal(computeStepStatus(8, grcPartial, true), 'STALE');
});


test('P0 scenario honesty: synthesized login/CRUD scenarios are NOT_RUN unless an anomaly was observed', () => {
  const baseModule = {
    moduleId: 'MOD-LOGIN',
    moduleName: 'Sign In',
    routePath: '/login',
    fullUrl: 'https://app.example.com/login',
    pageHeading: 'Sign In',
    hasDataTable: false,
    tableColumns: [],
    sampleRowData: [],
    searchFilterSelectors: [],
    formsAndModals: [
      {
        formTitle: 'Sign In',
        inputs: [
          { name: 'username', selector: '#username', type: 'text', required: true, labelText: 'Username' },
          { name: 'password', selector: '#password', type: 'password', required: true, labelText: 'Password' },
        ],
        submitButtonText: 'Sign In',
      },
    ],
    triggeredApis: [],
    observedAnomalies: [],
  };
  const report = domainLogicBrainService.inferDomainIntelligence(baseModule as never);
  assert.ok(report.deepTestScenarios.length > 0);
  for (const scenario of report.deepTestScenarios) {
    assert.equal(scenario.executionVerdict, 'NOT_RUN');
    assert.match(scenario.actualObservedResult, /NOT_RUN/);
    assert.doesNotMatch(scenario.actualObservedResult, /optimal|menerima kredensial|terverifikasi|aktif\.|aman diterima/i);
  }

  const failedReport = domainLogicBrainService.inferDomainIntelligence({
    ...baseModule,
    observedAnomalies: [{ type: 'HTTP_ERROR', actualBehavior: 'HTTP 500 observed during crawl' }],
  } as never);
  const loginRender = failedReport.deepTestScenarios[0];
  assert.equal(loginRender.executionVerdict, 'FAILED');
  assert.match(loginRender.actualObservedResult, /ANOMALY: HTTP 500 observed/);
});

test('P0 evidence honesty: JUnit output marks NOT_RUN as skipped with zero fabricated time/status', () => {
  const xml = automationSynthesizerService.generateJunitXmlReport('Honesty Suite', [
    {
      testId: 'TC-NOT-RUN',
      title: 'Not executed case',
      verdict: 'NOT_RUN',
      durationMs: 0,
    } as never,
    {
      testId: 'TC-FAIL',
      title: 'Failed without observed response',
      verdict: 'FAILED',
      durationMs: 0,
      errorPayload: { errorMessage: 'Contract violation' },
      diagnostics: 'no runtime response captured',
    } as never,
  ]);
  assert.match(xml, /tests="2" failures="1" skipped="1"/);
  assert.match(xml, /<skipped message="NOT_RUN: scenario has not been executed/);
  assert.match(xml, /Observed HTTP NOT_OBSERVED \(expected NOT_SPECIFIED\)/);
  assert.match(xml, /time="0\.000"/);
  assert.doesNotMatch(xml, /0\.045|Observed HTTP 500|expected 200/);
});

test('P0 OpenAPI honesty: unobserved response status uses default response instead of fabricated 200', () => {
  const spec = buildRichOpenApiSpecFromSystemIr({
    targetUrl: 'https://app.example.com',
    endpoints: [
      {
        id: 'EP-NO-STATUS',
        method: 'GET',
        path: '/api/items',
        controllerPath: 'unknown',
        lineNumber: 1,
        summary: 'Items',
        linkedTestCaseIds: [],
        linkedRequirementId: 'REQ-1',
      },
    ],
  } as never);
  const paths = spec.paths as Record<string, Record<string, { responses: Record<string, unknown> }>>;
  const responses = paths['/api/items'].get.responses;
  assert.ok(responses.default);
  assert.equal(responses['200'], undefined);
  assert.match(String((responses.default as { description?: string }).description), /NOT_OBSERVED/);
});
