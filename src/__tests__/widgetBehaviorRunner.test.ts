/**
 * ONESPEC SDLC STUDIO — FUNCTIONAL UI WIDGET BEHAVIOR VERIFIER TEST SUITE (P1-02)
 * Verifies against real ephemeral local HTTP server (127.0.0.1:0) + Chromium:
 * 1. Healthy interactive page -> TABLE_SORT, TABLE_SEARCH_RESET, PAGINATION, EMPTY_FORM_VALIDATION all PASSED
 * 2. Intentionally broken page (no-op sort, broken reset, static pagination, HTTP 500 empty submit) -> all FAILED
 * 3. Every result records assertionLevel: 'FUNCTIONAL' & provenance: 'EMPIRICAL_PLAYWRIGHT'
 * 4. POST /api/runner/execute runs widget verification automatically and populates widgetChecksExecuted + functionalResults
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import { NextRequest } from 'next/server';
import { launchResilientChromium } from '../services/crawler/browserLauncher';
import { widgetBehaviorRunner } from '../services/testing/widgetBehaviorRunner';
import { POST as runnerExecutePost } from '../app/api/runner/execute/route';

function renderHealthyHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Healthy Orders Widget Page</title></head>
<body>
  <h1>Orders Table</h1>
  <div>
    <input id="search-box" type="search" placeholder="Search orders..." />
    <button id="reset-btn" type="button">Reset</button>
  </div>
  <table>
    <thead>
      <tr>
        <th><button id="sort-name" type="button">Customer</button></th>
        <th>Code</th>
      </tr>
    </thead>
    <tbody id="tbl-body"></tbody>
  </table>
  <div>
    <button id="next-page" type="button">Next</button>
  </div>
  <form id="order-form" novalidate>
    <input id="customer-input" name="customer" type="text" required placeholder="Customer Name" />
    <div id="form-error" role="alert" style="display:none;color:red;"></div>
    <button id="submit-btn" type="submit">Submit Order</button>
  </form>
  <script>
    const allRows = [
      { customer: 'Alpha Logistics', code: 'ORD-01' },
      { customer: 'Beta Marine', code: 'ORD-02' },
      { customer: 'Gamma Freight', code: 'ORD-03' },
      { customer: 'Delta Cargo', code: 'ORD-04' }
    ];
    let pageIdx = 0;
    let pageSize = 2;
    let sortAsc = true;
    let currentQuery = '';

    function render() {
      const filtered = allRows
        .filter((r) => !currentQuery || r.customer.toLowerCase().includes(currentQuery) || r.code.toLowerCase().includes(currentQuery))
        .sort((a, b) => sortAsc ? a.customer.localeCompare(b.customer) : b.customer.localeCompare(a.customer));
      const slice = currentQuery ? filtered : filtered.slice(pageIdx * pageSize, (pageIdx + 1) * pageSize);
      const tbody = document.getElementById('tbl-body');
      tbody.innerHTML = slice.map((r) => '<tr><td>' + r.customer + '</td><td>' + r.code + '</td></tr>').join('');
    }
    render();

    document.getElementById('sort-name').addEventListener('click', () => {
      sortAsc = !sortAsc;
      render();
    });
    document.getElementById('search-box').addEventListener('input', (e) => {
      currentQuery = e.target.value.trim().toLowerCase();
      render();
    });
    document.getElementById('reset-btn').addEventListener('click', () => {
      document.getElementById('search-box').value = '';
      currentQuery = '';
      pageIdx = 0;
      render();
    });
    document.getElementById('next-page').addEventListener('click', () => {
      pageIdx = pageIdx === 0 ? 1 : 0;
      render();
    });
    document.getElementById('order-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('customer-input');
      const err = document.getElementById('form-error');
      if (!inp.value.trim()) {
        inp.setAttribute('aria-invalid', 'true');
        err.textContent = 'Customer name is required';
        err.style.display = 'block';
      } else {
        inp.removeAttribute('aria-invalid');
        err.style.display = 'none';
      }
    });
  </script>
</body>
</html>`;
}

function renderBrokenHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Broken Orders Widget Page</title></head>
<body>
  <h1>Broken Table</h1>
  <div>
    <input id="search-box" type="search" placeholder="Search..." />
    <button id="reset-btn" type="button">Reset</button>
  </div>
  <table>
    <thead>
      <tr>
        <th><button id="sort-name" type="button">Customer</button></th>
        <th>Code</th>
      </tr>
    </thead>
    <tbody id="tbl-body">
      <tr><td>Alpha Logistics</td><td>ORD-01</td></tr>
      <tr><td>Beta Marine</td><td>ORD-02</td></tr>
      <tr><td>Gamma Freight</td><td>ORD-03</td></tr>
    </tbody>
  </table>
  <div>
    <button id="next-page" type="button">Next</button>
  </div>
  <form id="broken-form" novalidate>
    <input id="customer-input" name="customer" type="text" placeholder="Customer" />
    <button id="submit-btn" type="submit">Submit Order</button>
  </form>
  <script>
    // Broken sort: does nothing
    // Broken search/reset: deletes rows cleanly on search, fails to restore all rows on Reset!
    document.getElementById('search-box').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      const rows = Array.from(document.querySelectorAll('#tbl-body tr'));
      if (q) {
        rows.forEach((tr) => {
          if (!tr.textContent.toLowerCase().includes(q)) tr.style.display = 'none';
        });
      }
    });
    document.getElementById('reset-btn').addEventListener('click', () => {
      // Bug: stays broken at 1 visible row instead of restoring all 3
    });
    // Broken pagination: does nothing
    // Broken submit: posts to server returning HTTP 500
    document.getElementById('broken-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await fetch('/api/broken-submit', { method: 'POST', body: '{}' });
    });
  </script>
</body>
</html>`;
}

describe('P1-02: Functional UI Widget Behavior Verifier (widgetBehaviorRunner)', () => {
  let server: http.Server | null = null;
  let baseUrl = '';

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it('1. Passes all 4 functional widget checks on healthy page and fails all 4 on broken page', async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/missing') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
        return;
      }
      if (req.url === '/api/broken-submit' && req.method === 'POST') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Internal Server Error' }));
        return;
      }
      if (req.url === '/broken') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderBrokenHtml());
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderHealthyHtml());
    });

    await new Promise<void>((resolve) => {
      server!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const browser = await launchResilientChromium({ headless: true });
    try {
      const healthyReport = await widgetBehaviorRunner.runWidgetBehaviorSuite({
        targetUrl: baseUrl,
        routes: ['/'],
        browser,
      });

      assert.equal(healthyReport.checks.length, 4);
      for (const chk of healthyReport.checks) {
        assert.equal(chk.assertionLevel, 'FUNCTIONAL');
        assert.equal(chk.provenance, 'EMPIRICAL_PLAYWRIGHT');
        assert.equal(chk.verdict, 'PASSED', `Expected ${chk.category} to PASS on healthy page, got ${chk.verdict}: ${chk.actualOutcome}`);
      }
      assert.equal(healthyReport.newlyDiscoveredBugs.length, 0);

      const brokenReport = await widgetBehaviorRunner.runWidgetBehaviorSuite({
        targetUrl: baseUrl,
        routes: ['/broken'],
        browser,
      });

      assert.equal(brokenReport.checks.length, 4);
      for (const chk of brokenReport.checks) {
        assert.equal(chk.assertionLevel, 'FUNCTIONAL');
        assert.equal(chk.provenance, 'EMPIRICAL_PLAYWRIGHT');
        assert.equal(chk.verdict, 'FAILED', `Expected ${chk.category} to FAIL on broken page, got ${chk.verdict}: ${chk.actualOutcome}`);
      }
      assert.equal(brokenReport.newlyDiscoveredBugs.length, 4);
    } finally {
      await browser.close().catch(() => {});
    }
  });

  it('records route-load failure as NOT_RUN rather than fabricated widget failures', async () => {
    assert.ok(server && baseUrl);
    const report = await widgetBehaviorRunner.runWidgetBehaviorSuite({ targetUrl: baseUrl, routes: ['/missing'] });
    assert.equal(report.checks.length, 11);
    assert.ok(report.checks.every((check) => check.verdict === 'NOT_RUN'));
    assert.ok(report.checks.every((check) => check.httpStatus === 404 && check.provenance === 'NOT_RUN'));
    assert.equal(report.newlyDiscoveredBugs.length, 0);
  });

  it('2. Executes widget checks inside POST /api/runner/execute and emits FUNCTIONAL + EMPIRICAL_PLAYWRIGHT entries', async () => {
    assert.ok(baseUrl, 'Ephemeral server baseUrl must be initialized');
    const req = new NextRequest('http://localhost:3000/api/runner/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetUrl: baseUrl,
        appName: 'Widget Test App',
        rtmRows: [
          {
            testId: 'TC-001',
            testTitle: 'Render Orders Page',
            scenarioType: 'POSITIVE',
            validationRef: 'VR-01',
            brdRef: 'BR-01',
            prdRef: 'REQ-01',
            pagePath: '/',
            expectedOutcome: 'HTTP 200',
            httpStatus: 200,
          },
        ],
      }),
    });

    const res = await runnerExecutePost(req);
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      success: boolean;
      widgetChecksExecuted: number;
      functionalResults: Array<{
        testId: string;
        assertionLevel: string;
        provenance?: string;
        verdict: string;
      }>;
    };

    assert.equal(json.success, true);
    assert.equal(json.widgetChecksExecuted, 4);
    const widgetRows = json.functionalResults.filter((r) => r.testId.startsWith('WIDGET-'));
    assert.equal(widgetRows.length, 4);
    for (const r of widgetRows) {
      assert.equal(r.assertionLevel, 'FUNCTIONAL');
      assert.equal(r.provenance, 'EMPIRICAL_PLAYWRIGHT');
      assert.equal(r.verdict, 'PASSED');
    }
  });
});
