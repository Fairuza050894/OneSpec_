import http from 'node:http';
import { isDefectEnabled, type BenchmarkFixtureOptions, type StartedBenchmarkServer } from '../static-site/server';

export interface SpaCrudFixtureOptions extends BenchmarkFixtureOptions {
  brokenWidgets?: Iterable<string>;
  brokenA11y?: boolean;
}

export async function startSpaCrudFixture(
  options?: SpaCrudFixtureOptions
): Promise<StartedBenchmarkServer> {
  const brokenSort = isDefectEnabled(options, 'DEF-02');
  const brokenPagination = isDefectEnabled(options, 'DEF-03');
  const missingValidation = isDefectEnabled(options, 'DEF-04');
  const brokenWidgetsSet = new Set(options?.brokenWidgets || []);
  const brokenModal = brokenWidgetsSet.has('MODAL_DIALOG');
  const brokenTabs = brokenWidgetsSet.has('TABS');
  const brokenDropdown = brokenWidgetsSet.has('DROPDOWN_COMBOBOX');
  const brokenToggle = brokenWidgetsSet.has('CHECKBOX_RADIO_TOGGLE');
  const brokenDate = brokenWidgetsSet.has('DATE_PICKER');
  const brokenUpload = brokenWidgetsSet.has('FILE_UPLOAD');
  const brokenAccordion = brokenWidgetsSet.has('ACCORDION');
  const brokenA11y = Boolean(options?.brokenA11y);

  const orders = [
    { id: 'ORD-01', customer: 'Zeta Corp', status: 'PAID', amount: 1200 },
    { id: 'ORD-02', customer: 'Alpha Logistics', status: 'PENDING', amount: 450 },
    { id: 'ORD-03', customer: 'Gamma Retail', status: 'PAID', amount: 890 },
    { id: 'ORD-04', customer: 'Beta Traders', status: 'SHIPPED', amount: 310 },
  ];

  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const url = new URL(req.url || '/', 'http://127.0.0.1');

    if (req.method === 'GET' && url.pathname === '/api/orders') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ items: orders }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/customers') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ items: [{ id: 'CUST-1', name: 'Zeta Corp' }, { id: 'CUST-2', name: 'Alpha Logistics' }] }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/orders') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        let payload: { customer?: string } = {};
        try {
          payload = JSON.parse(body || '{}');
        } catch {}
        if (!missingValidation && !String(payload.customer || '').trim()) {
          res.writeHead(422, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Customer is required' }));
          return;
        }
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ created: true, customer: payload.customer || '' }));
      });
      return;
    }

    if (url.pathname === '/' || url.pathname === '/orders' || url.pathname === '/customers' || url.pathname === '/settings') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
<head><title>SPA CRUD Orders</title></head>
<body>
  <nav>
    <a href="/orders" data-route="/orders">Orders</a>
    <a href="/customers" data-route="/customers">Customers</a>
    <a href="/settings" data-route="/settings">Settings</a>
  </nav>
  <main>
    <h1>Orders Workspace</h1>
    <span id="live-clock" data-dynamic="true">2026-12-14T14:00:00Z</span>
    ${brokenA11y ? '<img src="/logo.png" /><button type="button"></button><input type="text" id="unlabelled-input" />' : ''}
    <div role="tablist" aria-label="Workspace Tabs">
      <button role="tab" aria-selected="true" aria-controls="panel-orders" id="tab-orders" type="button">Orders</button>
      <button role="tab" aria-selected="false" aria-controls="panel-customers" id="tab-customers" type="button">Customers</button>
    </div>
    <div id="panel-orders" role="tabpanel" aria-labelledby="tab-orders">Active Orders Summary</div>
    <div id="panel-customers" role="tabpanel" aria-labelledby="tab-customers" hidden>Customers Directory Summary</div>
    <div style="margin: 8px 0;">
      <input type="search" id="table-search" placeholder="Search orders..." aria-label="Search orders" />
      <select id="status-filter" aria-label="Status filter" aria-describedby="status-filter-msg">
        <option value="">All</option>
        <option value="PAID">PAID</option>
        <option value="PENDING">PENDING</option>
      </select>
      <span id="status-filter-msg" data-dropdown-message role="status">Showing all statuses</span>
      <button type="reset" id="reset-btn">Reset</button>
      <button type="button" id="open-modal-btn" aria-haspopup="dialog">New Order Modal</button>
    </div>
    <table id="orders-table">
      <thead>
        <tr>
          <th><button type="button" id="sort-customer">Customer</button></th>
          <th>Status</th>
          <th>Amount</th>
        </tr>
      </thead>
      <tbody id="orders-tbody"></tbody>
    </table>
    <div>
      <button type="button" id="next-page-btn" aria-label="Next page">Next</button>
    </div>
    <form id="order-form">
      <label for="order-customer">Customer Name</label>
      <input id="order-customer" name="customer" type="text" />
      <div id="order-error" role="alert"></div>
      <div style="margin: 8px 0;">
        <label for="agree-terms">
          <input id="agree-terms" type="checkbox" ${brokenToggle ? 'onclick="return false;"' : ''} /> Confirm terms
        </label>
        <button id="notify-switch" type="button" role="switch" aria-checked="false">Notify</button>
      </div>
      <div style="margin: 8px 0;">
        <label for="order-date">Order Date</label>
        <input id="order-date" ${brokenDate ? 'type="text" data-widget="date-picker"' : 'type="date" min="2020-01-01" max="2030-12-31"'} aria-describedby="date-error" />
        <div id="date-error" role="alert"></div>
      </div>
      <div style="margin: 8px 0;">
        <label for="attachment-upload">Attachment</label>
        <input id="attachment-upload" type="file" accept=".pdf,.png" />
        <div id="upload-error" role="alert"></div>
      </div>
      <button type="submit" id="submit-order-btn">Create Order</button>
    </form>
    <div style="margin: 8px 0;">
      <button type="button" id="faq-accordion-btn" aria-expanded="false" aria-controls="faq-accordion-panel">Shipping SLA</button>
      <div id="faq-accordion-panel" hidden>Standard delivery within 48 hours.</div>
    </div>
    <div id="detail-modal" role="dialog" aria-modal="true" style="display:none">
      <h2>Modal Title</h2>
      <input id="modal-notes-input" type="text" aria-label="Modal notes" />
      <button type="button" id="close-modal-btn">Close</button>
    </div>
  </main>
  <script>
    const brokenSort = ${brokenSort ? 'true' : 'false'};
    const brokenPagination = ${brokenPagination ? 'true' : 'false'};
    const missingValidation = ${missingValidation ? 'true' : 'false'};
    const brokenModal = ${brokenModal ? 'true' : 'false'};
    const brokenTabs = ${brokenTabs ? 'true' : 'false'};
    const brokenDropdown = ${brokenDropdown ? 'true' : 'false'};
    const brokenToggle = ${brokenToggle ? 'true' : 'false'};
    const brokenDate = ${brokenDate ? 'true' : 'false'};
    const brokenUpload = ${brokenUpload ? 'true' : 'false'};
    const brokenAccordion = ${brokenAccordion ? 'true' : 'false'};
    let allOrders = ${JSON.stringify(orders)};
    let filtered = [...allOrders];
    let page = 0;
    const pageSize = 2;
    let sortAsc = true;

    function render() {
      const start = page * pageSize;
      const slice = filtered.slice(start, start + pageSize);
      const tbody = document.getElementById('orders-tbody');
      tbody.innerHTML = slice.map(o => '<tr><td>' + o.customer + '</td><td>' + o.status + '</td><td>' + o.amount + '</td></tr>').join('');
    }

    fetch('/api/orders').then(r => r.json()).then(d => {
      allOrders = d.items || allOrders;
      filtered = [...allOrders];
      render();
    });
    fetch('/api/customers').catch(() => {});

    document.getElementById('sort-customer').addEventListener('click', () => {
      if (brokenSort) {
        render();
        return;
      }
      filtered.sort((a, b) => sortAsc ? a.customer.localeCompare(b.customer) : b.customer.localeCompare(a.customer));
      sortAsc = !sortAsc;
      render();
    });

    document.getElementById('table-search').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      page = 0;
      filtered = q ? allOrders.filter(o => o.customer.toLowerCase().includes(q) || o.status.toLowerCase().includes(q)) : [...allOrders];
      render();
    });

    document.getElementById('reset-btn').addEventListener('click', () => {
      document.getElementById('table-search').value = '';
      page = 0;
      filtered = [...allOrders];
      render();
    });

    document.getElementById('next-page-btn').addEventListener('click', () => {
      if (brokenPagination) {
        page = 0;
      } else {
        page = 1;
      }
      render();
    });

    document.getElementById('order-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('order-customer');
      const err = document.getElementById('order-error');
      const val = input.value.trim();
      if (!val && !missingValidation) {
        input.setAttribute('aria-invalid', 'true');
        err.textContent = 'Customer is required';
        return;
      }
      input.removeAttribute('aria-invalid');
      err.textContent = '';
      await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customer: val }) });
    });

    const modalEl = document.getElementById('detail-modal');
    const openModalBtn = document.getElementById('open-modal-btn');
    const closeModalBtn = document.getElementById('close-modal-btn');
    const modalInput = document.getElementById('modal-notes-input');
    openModalBtn.addEventListener('click', () => {
      modalEl.style.display = 'block';
      if (!brokenModal) modalInput.focus();
    });
    function closeModal() {
      modalEl.style.display = 'none';
      if (!brokenModal) openModalBtn.focus();
    }
    closeModalBtn.addEventListener('click', closeModal);
    document.addEventListener('keydown', (e) => {
      if (modalEl.style.display !== 'block') return;
      if (e.key === 'Escape' && !brokenModal) {
        closeModal();
        return;
      }
      if (e.key === 'Tab' && !brokenModal) {
        const focusables = [modalInput, closeModalBtn];
        const idx = focusables.indexOf(document.activeElement);
        e.preventDefault();
        const nextIdx = e.shiftKey ? (idx <= 0 ? focusables.length - 1 : idx - 1) : (idx + 1) % focusables.length;
        focusables[nextIdx].focus();
      }
    });

    // Tabs
    const tabOrders = document.getElementById('tab-orders');
    const tabCustomers = document.getElementById('tab-customers');
    const panelOrders = document.getElementById('panel-orders');
    const panelCustomers = document.getElementById('panel-customers');
    function selectTab(which) {
      if (brokenTabs) return;
      const isOrders = which === 'orders';
      tabOrders.setAttribute('aria-selected', isOrders ? 'true' : 'false');
      tabCustomers.setAttribute('aria-selected', isOrders ? 'false' : 'true');
      panelOrders.hidden = !isOrders;
      panelCustomers.hidden = isOrders;
    }
    tabOrders.addEventListener('click', () => selectTab('orders'));
    tabCustomers.addEventListener('click', () => selectTab('customers'));

    // Dropdown
    const statusFilter = document.getElementById('status-filter');
    const statusMsg = document.getElementById('status-filter-msg');
    statusFilter.addEventListener('change', (e) => {
      const val = e.target.value;
      if (brokenDropdown) {
        statusMsg.textContent = '';
        return;
      }
      statusMsg.textContent = val ? 'Filtered by ' + val : 'Showing all statuses';
    });

    // Checkbox / Switch
    const agreeTerms = document.getElementById('agree-terms');
    agreeTerms.addEventListener('change', () => {
      if (brokenToggle) agreeTerms.checked = false;
    });
    const notifySwitch = document.getElementById('notify-switch');
    notifySwitch.addEventListener('click', () => {
      if (brokenToggle) return;
      const curr = notifySwitch.getAttribute('aria-checked') === 'true';
      notifySwitch.setAttribute('aria-checked', curr ? 'false' : 'true');
    });

    // Date picker
    const orderDate = document.getElementById('order-date');
    const dateError = document.getElementById('date-error');
    orderDate.addEventListener('change', () => {
      if (brokenDate) {
        orderDate.removeAttribute('aria-invalid');
        dateError.textContent = '';
        return;
      }
      if (!orderDate.validity.valid) {
        orderDate.setAttribute('aria-invalid', 'true');
        dateError.textContent = 'Date is out of allowed range';
      } else {
        orderDate.removeAttribute('aria-invalid');
        dateError.textContent = '';
      }
    });

    // File upload
    const attachmentUpload = document.getElementById('attachment-upload');
    const uploadError = document.getElementById('upload-error');
    attachmentUpload.addEventListener('change', () => {
      if (brokenUpload) {
        attachmentUpload.removeAttribute('aria-invalid');
        uploadError.textContent = '';
        return;
      }
      const file = attachmentUpload.files && attachmentUpload.files[0];
      if (file && !/\.(pdf|png)$/i.test(file.name)) {
        attachmentUpload.value = '';
        attachmentUpload.setAttribute('aria-invalid', 'true');
        uploadError.textContent = 'Only PDF or PNG files are allowed';
      } else {
        attachmentUpload.removeAttribute('aria-invalid');
        uploadError.textContent = '';
      }
    });

    // Accordion
    const accBtn = document.getElementById('faq-accordion-btn');
    const accPanel = document.getElementById('faq-accordion-panel');
    accBtn.addEventListener('click', () => {
      if (brokenAccordion) return;
      const expanded = accBtn.getAttribute('aria-expanded') === 'true';
      accBtn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      accPanel.hidden = expanded;
    });
  </script>
</body>
</html>`);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    name: 'spa-crud',
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
