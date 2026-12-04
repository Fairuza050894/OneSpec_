import test from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildAutoSeedRowsForTarget,
  exportDataDrivenExecutionWorkbookXlsx,
  exportDataDrivenTemplateXlsx,
  parseDataDrivenCsv,
  sanitizeCsvCell,
  serializeDataDrivenCsv,
} from '@/services/testing/dataDrivenMatrixService';
import { parseDataDrivenXlsx } from '@/services/testing/dataDrivenXlsxParser';
import { executeDataDrivenDataset } from '@/services/testing/dataDrivenRunner';
import { unifiedReportGenerator } from '@/services/unifiedReportGenerator';
import { automationSynthesizerService } from '@/services/automationSynthesizer';
import { readXlsxSheetRows } from '@/lib/xlsxReader';
import { DataDrivenMatrixPanel } from '@/components/rtm/DataDrivenMatrixPanel';

test('P2-02 (1): CSV & XLSX Data-Driven import/export round-trip with CSV formula injection defense', () => {
  assert.equal(sanitizeCsvCell('=CMD|calc!A0'), `"'=CMD|calc!A0"`.replace(/"/g, '') ? "'=CMD|calc!A0" : '');
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('@evil'), "'@evil");
  assert.equal(sanitizeCsvCell(-42), '-42');

  const csvInput = [
    'rowId,datasetType,targetTcId,expectedStatus,expectedUiText,input.amount,input.currency',
    'ROW-001,POSITIVE,TC-001,200,approved,500,USD',
    'ROW-002,BOUNDARY,TC-002,422,must exceed zero,0,USD',
    'ROW-003,NEGATIVE,TC-003,422,invalid amount,-10,USD',
  ].join('\n');

  const parsedCsv = parseDataDrivenCsv(csvInput, {
    projectId: 'billing-matrix',
    targetEndpoint: '/api/invoices',
    httpMethod: 'POST',
  });

  assert.equal(parsedCsv.rows.length, 3);
  assert.equal(parsedCsv.rows[0].datasetType, 'POSITIVE');
  assert.equal(parsedCsv.rows[0].inputs.amount, 500);
  assert.equal(parsedCsv.rows[1].datasetType, 'BOUNDARY');
  assert.equal(parsedCsv.rows[2].executionStatus, 'NOT_RUN');

  // Formula injection export check
  const dirtyCsv = serializeDataDrivenCsv({
    ...parsedCsv,
    rows: [
      {
        rowId: 'ROW-SEC',
        datasetType: 'NEGATIVE',
        targetTcId: 'TC-SEC',
        inputs: { note: '=HYPERLINK("https://evil.test","click")' },
      },
    ],
  });
  assert.ok(dirtyCsv.includes("'=HYPERLINK"), 'Exported CSV must neutralize leading = formula characters');

  // OOXML XLSX export -> re-import round-trip check
  const xlsxBytes = exportDataDrivenTemplateXlsx(parsedCsv);
  assert.equal(xlsxBytes[0], 0x50);
  assert.equal(xlsxBytes[1], 0x4b);
  assert.equal(xlsxBytes[2], 0x03);
  assert.equal(xlsxBytes[3], 0x04);

  const reparsedXlsx = parseDataDrivenXlsx(xlsxBytes, { projectId: 'billing-matrix' });
  assert.equal(reparsedXlsx.rows.length, 3);
  assert.equal(reparsedXlsx.rows[1].expectedStatus, 422);
  assert.equal(reparsedXlsx.rows[1].expectedUiText, 'must exceed zero');
});

test('P2-02 (2): Ephemeral live server Data-Driven execution captures PASS/FAIL & writes back to XLSX Data-Driven Execution sheet', async () => {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api/invoices') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const payload = JSON.parse(body || '{}') as { amount?: number };
          if (typeof payload.amount === 'number' && payload.amount > 0) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'approved', amount: payload.amount }));
          } else {
            res.writeHead(422, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'amount must exceed zero' }));
          }
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'malformed json' }));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const executed = await executeDataDrivenDataset({
      targetUrl: baseUrl,
      mode: 'API',
      fetchFn: fetch,
      dataset: {
        datasetId: 'DDT-INV-01',
        projectId: 'billing-matrix',
        name: 'Invoice Validation Matrix',
        targetEndpoint: '/api/invoices',
        httpMethod: 'POST',
        updatedAt: new Date().toISOString(),
        rows: [
          {
            rowId: 'ROW-001',
            datasetType: 'POSITIVE',
            targetTcId: 'TC-001',
            inputs: { amount: 500, password: 'SecretPassword123' },
            expectedStatus: 200,
            expectedUiText: 'approved',
          },
          {
            rowId: 'ROW-002',
            datasetType: 'BOUNDARY',
            targetTcId: 'TC-002',
            inputs: { amount: 0 },
            expectedStatus: 422,
            expectedUiText: 'amount must exceed zero',
          },
          {
            rowId: 'ROW-003',
            datasetType: 'NEGATIVE',
            targetTcId: 'TC-003',
            inputs: { amount: -10 },
            expectedStatus: 200, // Deliberately expect 200 to prove real FAIL capture against 422
            expectedUiText: 'approved',
          },
        ],
      },
    });

    assert.equal(executed.rows[0].executionStatus, 'PASS');
    assert.equal(executed.rows[0].actualStatus, '200');
    assert.equal(executed.rows[0].provenance, 'EMPIRICAL_API');
    assert.ok((executed.rows[0].durationMs ?? 0) >= 1);

    assert.equal(executed.rows[1].executionStatus, 'PASS');
    assert.equal(executed.rows[1].actualStatus, '422');

    assert.equal(executed.rows[2].executionStatus, 'FAIL');
    assert.equal(executed.rows[2].actualStatus, '422');
    assert.ok(executed.rows[2].actualResult?.includes('expected HTTP 200'));

    // Write back into Excel QA Workbook (.xlsx)
    const workbookBytes = unifiedReportGenerator.generateExcelQaWorkbookXlsx({
      appName: 'Billing App',
      targetUrl: baseUrl,
      testScenarios: [],
      rtmRows: [],
      bugReports: [],
      uatFlows: [],
      dataDrivenDatasets: [executed],
      locale: 'en',
    });

    assert.equal(workbookBytes[0], 0x50);
    assert.equal(workbookBytes[1], 0x4b);
    const sheetRows = readXlsxSheetRows(workbookBytes, 'Data-Driven Execution');
    assert.equal(sheetRows.length, 4); // header + 3 rows
    assert.equal(sheetRows[1][9], 'PASS');
    assert.equal(sheetRows[3][9], 'FAIL');
    assert.ok(!sheetRows[1][4].includes('SecretPassword123'), 'Workbook must mask secret values');
    assert.ok(sheetRows[1][4].includes('••••••'), 'Workbook must mask secret input with bullet mask');

    // Verify generated Playwright spec & companion test-data JSON
    const spec = automationSynthesizerService.generatePlaywrightSpec({
      appName: 'Billing App',
      targetUrl: baseUrl,
      dataDrivenDatasets: [executed],
    });
    assert.ok(spec.includes('Data-Driven Matrix Suite'));
    assert.ok(spec.includes('for (const row of dataDrivenRows)'));

    const matrixJson = automationSynthesizerService.generateDataDrivenMatrixJson({
      appName: 'Billing App',
      targetUrl: baseUrl,
      dataDrivenDatasets: [executed],
    });
    assert.ok(!matrixJson.includes('SecretPassword123'), 'Matrix JSON export must mask secrets');
    assert.ok(matrixJson.includes('DDT-INV-01'));
  } finally {
    server.close();
  }
});

test('P2-POLISH (Step 04): Auto-seed rows from OpenAPI/UI schema, execution .xlsx export, endpoint picker & Back to RTM UI', () => {
  const apiSeeded = buildAutoSeedRowsForTarget({
    mode: 'API',
    targetEndpoint: '/api/orders',
    httpMethod: 'POST',
    apiEndpoints: [
      {
        id: 'EP-01',
        method: 'POST',
        path: '/api/orders',
        controllerPath: 'src/routes/orders.ts',
        lineNumber: 12,
        summary: 'Create order',
        requestBodySchema: {
          type: 'object',
          properties: {
            customerEmail: { type: 'string' },
            amount: { type: 'number' },
          },
        },
        linkedTestCaseIds: ['TC-014'],
        linkedRequirementId: 'REQ-01',
      },
    ],
  });
  assert.equal(apiSeeded.length, 3);
  assert.equal(apiSeeded[0].datasetType, 'POSITIVE');
  assert.equal(apiSeeded[0].targetTcId, 'TC-014');
  assert.equal(apiSeeded[0].inputs.customerEmail, 'qa.lead@onespec.local');
  assert.equal(apiSeeded[0].inputs.amount, 100);
  assert.equal(apiSeeded[1].datasetType, 'NEGATIVE');
  assert.equal(apiSeeded[2].datasetType, 'BOUNDARY');

  const execXlsx = exportDataDrivenExecutionWorkbookXlsx(
    [
      {
        datasetId: 'DDT-ORD-01',
        projectId: 'orders-app',
        name: 'Orders Matrix',
        targetEndpoint: '/api/orders',
        httpMethod: 'POST',
        updatedAt: new Date().toISOString(),
        rows: apiSeeded,
      },
    ],
    'en'
  );
  const parsedExecRows = readXlsxSheetRows(execXlsx, 'Data-Driven Execution');
  assert.equal(parsedExecRows.length, 4);
  assert.equal(parsedExecRows[1][1], 'ROW-001');

  const panelHtml = renderToStaticMarkup(
    React.createElement(DataDrivenMatrixPanel, {
      projectId: 'orders-app',
      targetUrl: 'http://127.0.0.1:3000',
      datasets: [],
      onDatasetsChange: () => {},
      onBackToRtm: () => {},
      apiEndpoints: [
        {
          id: 'EP-01',
          method: 'POST',
          path: '/api/orders',
          controllerPath: 'src/routes/orders.ts',
          lineNumber: 12,
          summary: 'Create order',
          linkedTestCaseIds: ['TC-014'],
          linkedRequirementId: 'REQ-01',
        },
      ],
    })
  );
  assert.ok(panelHtml.includes('data-testid="ddt-back-to-rtm-btn"'));
  assert.ok(panelHtml.includes('data-testid="ddt-endpoint-picker"'));
  assert.ok(panelHtml.includes('POST /api/orders'));
  assert.ok(panelHtml.includes('data-testid="ddt-auto-seed-btn"'));
  assert.ok(panelHtml.includes('data-testid="ddt-export-matrix-xlsx-btn"'));
  assert.ok(!panelHtml.includes('/api/health'), 'Default picker must use discovered endpoints, not /api/health');
});
