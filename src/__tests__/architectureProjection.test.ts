/**
 * ONESPEC SDLC STUDIO — SPRINT 3 ARCHITECTURE PROJECTION TEST SUITE (PILLAR 3)
 * 
 * Verifies:
 * 1. Synchronized projection of 4 architectural diagrams (C4, BPMN, DFD, ERD) from SystemIR
 * 2. C4 Domain grouping (<= 12 nodes per view) and auto-width dimensions
 * 3. BPMN 2.0 3-swimlane structure, task deduplication, and data-ref-id traceability
 * 4. DFD Level 0 & Level 1 strictly fact-grounded data flows
 * 5. ERD strict bifurcation (Physical DB Tables vs API Payload Models) with FK cardinality
 * 6. Layout geometry validator enforcing nodesep >= 60 and ranksep >= 80 without collisions
 * 7. Zero empty labels and zero duplicate node IDs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import type { SystemIR } from '@/types/systemIr';
import {
  projectArchitectureFromSystemIr,
  projectC4FromSystemIr,
  projectBpmnFromSystemIr,
  projectDfdFromSystemIr,
  projectErdFromSystemIr,
  computeNodeDimensions,
  validateLayoutNoOverlap,
  autoArrangeRanks,
  type LayoutBox,
} from '@/services/architecture/irProjector';

// Master Canonical SystemIR Fixture
const fixtureSystemIr: SystemIR = {
  version: '1.0.0',
  appName: 'SalesQuotationStudio',
  targetUrl: 'https://studio.onespec.id',
  capturedAt: '2026-11-24T12:00:00.000Z',
  modules: [
    {
      moduleId: 'MOD-01',
      name: 'Quotation Header Module',
      routePath: '/quotations/new',
      rawRoutePaths: ['https://studio.onespec.id/quotations/new'],
      summary: 'Allows sales engineers to initiate quotation headers.',
      primaryControls: [
        {
          controlId: 'CTRL-01',
          selector: 'input[name="clientCode"]',
          stableSelector: 'getByRole("textbox", { name: "Client Code" })',
          category: 'INPUT_FIELD',
          semanticIntent: 'USER_INPUT',
          label: 'Client Code',
          isMainContent: true,
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
        {
          controlId: 'CTRL-02',
          selector: 'button#btn-save-draft',
          stableSelector: 'getByRole("button", { name: "Save Draft" })',
          category: 'BUTTON',
          semanticIntent: 'DATA_MUTATION',
          label: 'Save Draft',
          isMainContent: true,
          triggerEndpointIds: ['EP-01'],
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
      ],
      subStates: [],
      endpoints: ['EP-01'],
      entities: ['ENT-01'],
      provenance: 'PLAYWRIGHT_DOM_CRAWL',
    },
    {
      moduleId: 'MOD-02',
      name: 'Quotation Items Module',
      routePath: '/quotations/:id/items',
      rawRoutePaths: ['https://studio.onespec.id/quotations/101/items'],
      summary: 'Manages line items and SKU additions.',
      primaryControls: [
        {
          controlId: 'CTRL-03',
          selector: 'input[name="sku"]',
          stableSelector: 'getByRole("textbox", { name: "SKU" })',
          category: 'INPUT_FIELD',
          semanticIntent: 'USER_INPUT',
          label: 'SKU Code',
          isMainContent: true,
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
        {
          controlId: 'CTRL-04',
          selector: 'button#btn-add-item',
          stableSelector: 'getByRole("button", { name: "Add Line Item" })',
          category: 'BUTTON',
          semanticIntent: 'DATA_MUTATION',
          label: 'Add Line Item',
          isMainContent: true,
          triggerEndpointIds: ['EP-02'],
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
      ],
      subStates: [],
      endpoints: ['EP-02'],
      entities: ['ENT-01', 'ENT-02'],
      provenance: 'PLAYWRIGHT_DOM_CRAWL',
    },
    {
      moduleId: 'MOD-03',
      name: 'Invoice Billing Module',
      routePath: '/invoices/generate',
      rawRoutePaths: ['https://studio.onespec.id/invoices/generate'],
      summary: 'Generates commercial invoices from approved quotations.',
      primaryControls: [
        {
          controlId: 'CTRL-05',
          selector: 'button#btn-generate-invoice',
          stableSelector: 'getByRole("button", { name: "Generate Invoice" })',
          category: 'BUTTON',
          semanticIntent: 'DATA_MUTATION',
          label: 'Generate Invoice',
          isMainContent: true,
          triggerEndpointIds: ['EP-03'],
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
      ],
      subStates: [],
      endpoints: ['EP-03'],
      entities: ['ENT-03'],
      provenance: 'PLAYWRIGHT_DOM_CRAWL',
    },
    {
      moduleId: 'MOD-04',
      name: 'Settlement History Module',
      routePath: '/invoices/:id/history',
      rawRoutePaths: ['https://studio.onespec.id/invoices/999/history'],
      summary: 'Tracks payment settlements and reconciliation records.',
      primaryControls: [
        {
          controlId: 'CTRL-06',
          selector: 'input#filter-date',
          stableSelector: 'getByRole("textbox", { name: "Filter Date" })',
          category: 'INPUT_FIELD',
          semanticIntent: 'FILTER',
          label: 'Reconciliation Date',
          isMainContent: true,
          provenance: 'PLAYWRIGHT_DOM_CRAWL',
        },
      ],
      subStates: [],
      endpoints: ['EP-04'],
      entities: ['ENT-03'],
      provenance: 'PLAYWRIGHT_DOM_CRAWL',
    },
  ],
  endpoints: [
    {
      endpointId: 'EP-01',
      method: 'POST',
      path: '/api/v1/quotations',
      rawUrls: ['https://studio.onespec.id/api/v1/quotations'],
      authRequired: true,
      moduleId: 'MOD-01',
      statusCodes: [201, 422],
      provenance: 'NETWORK_XHR_INTERCEPT',
    },
    {
      endpointId: 'EP-02',
      method: 'POST',
      path: '/api/v1/quotations/:id/items',
      rawUrls: ['https://studio.onespec.id/api/v1/quotations/101/items'],
      authRequired: true,
      moduleId: 'MOD-02',
      statusCodes: [200, 400],
      provenance: 'NETWORK_XHR_INTERCEPT',
    },
    {
      endpointId: 'EP-03',
      method: 'POST',
      path: '/api/v1/invoices',
      rawUrls: ['https://studio.onespec.id/api/v1/invoices'],
      authRequired: true,
      moduleId: 'MOD-03',
      statusCodes: [201],
      provenance: 'NETWORK_XHR_INTERCEPT',
    },
    {
      endpointId: 'EP-04',
      method: 'GET',
      path: '/api/v1/invoices/:id/history',
      rawUrls: ['https://studio.onespec.id/api/v1/invoices/999/history'],
      authRequired: true,
      moduleId: 'MOD-04',
      statusCodes: [200],
      provenance: 'NETWORK_XHR_INTERCEPT',
    },
    {
      endpointId: 'EP-05',
      method: 'POST',
      path: '/api/v1/auth/token',
      rawUrls: ['https://studio.onespec.id/api/v1/auth/token'],
      authRequired: false,
      statusCodes: [200, 401],
      provenance: 'STATIC_AST',
    },
  ],
  entities: [
    {
      entityId: 'ENT-01',
      name: 'quotations',
      kind: 'PHYSICAL_DB_TABLE',
      source: 'DB_CATALOG_LIVE',
      fields: [
        { name: 'id', type: 'VARCHAR(36)', nullable: false, primaryKey: true },
        { name: 'clientCode', type: 'VARCHAR(64)', nullable: false },
        { name: 'status', type: 'VARCHAR(24)', nullable: false },
        { name: 'createdAt', type: 'TIMESTAMP', nullable: false },
      ],
      primaryKeys: ['id'],
      associatedModuleIds: ['MOD-01', 'MOD-02'],
      provenance: 'DB_CATALOG_LIVE',
    },
    {
      entityId: 'ENT-02',
      name: 'quotation_items',
      kind: 'PHYSICAL_DB_TABLE',
      source: 'DB_CATALOG_LIVE',
      fields: [
        { name: 'id', type: 'VARCHAR(36)', nullable: false, primaryKey: true },
        {
          name: 'quotationId',
          type: 'VARCHAR(36)',
          nullable: false,
          foreignKey: true,
          references: { entity: 'quotations', field: 'id' },
        },
        { name: 'sku', type: 'VARCHAR(64)', nullable: false },
        { name: 'quantity', type: 'INTEGER', nullable: false },
      ],
      primaryKeys: ['id'],
      associatedModuleIds: ['MOD-02'],
      provenance: 'DB_CATALOG_LIVE',
    },
    {
      entityId: 'ENT-03',
      name: 'invoices',
      kind: 'PHYSICAL_DB_TABLE',
      source: 'DB_CATALOG_LIVE',
      fields: [
        { name: 'id', type: 'VARCHAR(36)', nullable: false, primaryKey: true },
        {
          name: 'quotationId',
          type: 'VARCHAR(36)',
          nullable: false,
          foreignKey: true,
          references: { entity: 'quotations', field: 'id' },
        },
        { name: 'invoiceAmount', type: 'NUMERIC(15,2)', nullable: false },
        { name: 'isSettled', type: 'BOOLEAN', nullable: false },
      ],
      primaryKeys: ['id'],
      associatedModuleIds: ['MOD-03', 'MOD-04'],
      provenance: 'DB_CATALOG_LIVE',
    },
    {
      entityId: 'ENT-04',
      name: 'QuotationApprovalPayload',
      kind: 'API_PAYLOAD_MODEL',
      source: 'INFERRED_HAR',
      fields: [
        { name: 'approvalToken', type: 'string', nullable: false },
        { name: 'approverEmail', type: 'string', nullable: false },
      ],
      associatedModuleIds: ['MOD-02'],
      provenance: 'INFERRED_HAR',
    },
    {
      entityId: 'ENT-05',
      name: 'InvoicePdfDownloadResponse',
      kind: 'API_PAYLOAD_MODEL',
      source: 'INFERRED_HAR',
      fields: [
        { name: 'downloadUrl', type: 'string', nullable: false },
        { name: 'expiresIn', type: 'number', nullable: false },
      ],
      associatedModuleIds: ['MOD-03'],
      provenance: 'INFERRED_HAR',
    },
  ],
  validationRules: [
    {
      ruleId: 'VR-01',
      field: 'clientCode',
      constraintExpr: 'clientCode.length >= 3',
      errorMessage: 'Client code must be at least 3 characters',
      httpStatus: 422,
      moduleId: 'MOD-01',
      endpointId: 'EP-01',
      provenance: 'FORMAL_VERIFICATION',
    },
    {
      ruleId: 'VR-02',
      field: 'quantity',
      constraintExpr: 'quantity > 0',
      errorMessage: 'Quantity must be positive integer',
      httpStatus: 400,
      moduleId: 'MOD-02',
      endpointId: 'EP-02',
      provenance: 'FORMAL_VERIFICATION',
    },
    {
      ruleId: 'VR-03',
      field: 'invoiceAmount',
      constraintExpr: 'invoiceAmount >= 0',
      errorMessage: 'Invoice amount cannot be negative',
      httpStatus: 422,
      moduleId: 'MOD-03',
      endpointId: 'EP-03',
      provenance: 'FORMAL_VERIFICATION',
    },
  ],
  stats: {
    totalModules: 4,
    totalEndpoints: 5,
    totalPhysicalTables: 3,
    totalApiPayloadModels: 2,
    totalValidationRules: 3,
    totalPrimaryControls: 6,
  },
};

test('Sprint 3: Deterministic Architecture Projection Suite', async (t) => {
  await t.test('1. Master Synchronized Architecture Projection', () => {
    const projected = projectArchitectureFromSystemIr(fixtureSystemIr);

    assert.strictEqual(projected.irVersion, '1.0.0');
    assert.strictEqual(projected.appName, 'SalesQuotationStudio');
    assert.strictEqual(projected.stats.totalModules, 4);
    assert.strictEqual(projected.stats.totalEndpoints, 5);
    assert.strictEqual(projected.stats.totalPhysicalTables, 3);
    assert.strictEqual(projected.stats.totalApiPayloadModels, 2);

    // Verify all 4 diagram sub-graphs exist and are populated
    assert.ok(projected.c4, 'C4 projection must exist');
    assert.ok(projected.bpmn, 'BPMN projection must exist');
    assert.ok(projected.dfd, 'DFD projection must exist');
    assert.ok(projected.erd, 'ERD projection must exist');
  });

  await t.test('2. C4 Container Model: <= 12 Nodes & Auto-Width Dimensions', () => {
    const c4 = projectC4FromSystemIr(fixtureSystemIr);

    // 1. Strict constraint: Maximum 10-12 nodes per view
    assert.ok(
      c4.totalNodes <= 12,
      `C4 total nodes (${c4.totalNodes}) must be <= 12 per canvas to prevent visual congestion`
    );
    assert.ok(c4.totalNodes >= 4, 'C4 must include client, gateway, security, and services');

    // 2. Auto-width: verify width scales with character length
    for (const node of c4.nodes) {
      assert.ok(node.width >= 160, `Node ${node.id} width (${node.width}) must be >= 160px`);
      assert.ok(node.height >= 60, `Node ${node.id} height (${node.height}) must be >= 60px`);
      assert.ok(node.label.trim().length > 0, `Node ${node.id} label must not be empty`);
    }

    // 3. Layout validation
    assert.strictEqual(c4.layoutValid, true, 'C4 node layout must be verified valid without overlaps');
    assert.ok(c4.mermaid.includes('graph TD'), 'C4 mermaid must be generated');
    assert.ok(c4.mermaid.includes('gateway-ingress'), 'C4 mermaid must include gateway');
  });

  await t.test('3. BPMN 2.0: 3 Swimlanes, Consecutive Deduplication & data-ref-id Traceability', () => {
    const bpmn = projectBpmnFromSystemIr(fixtureSystemIr);

    // 1. Exactly 3 structured swimlanes
    assert.strictEqual(bpmn.swimlanes.length, 3);
    assert.ok(bpmn.xml.includes('name="Actor / UI (Presentation Layer)"'));
    assert.ok(bpmn.xml.includes('name="API &amp; Validation Gate (Contract Guard)"'));
    assert.ok(bpmn.xml.includes('name="Service &amp; Data Store (Persistence)"'));

    // 2. data-ref-id traceability on task elements
    assert.ok(
      bpmn.xml.includes('data-ref-id="MOD-01"'),
      'BPMN user tasks must contain data-ref-id pointing to MOD-01'
    );
    assert.ok(
      bpmn.xml.includes('data-ref-id="EP-01"'),
      'BPMN service tasks must contain data-ref-id pointing to EP-01'
    );
    assert.ok(
      bpmn.xml.includes('data-ref-id="ENT-01"'),
      'BPMN database tasks must contain data-ref-id pointing to ENT-01'
    );

    // 3. Deduplication: verify consecutive identical tasks are handled
    const identicalModuleInput: SystemIR = {
      ...fixtureSystemIr,
      modules: [
        fixtureSystemIr.modules[0],
        fixtureSystemIr.modules[0], // Consecutive duplicate
      ],
    };
    const dedupedBpmn = projectBpmnFromSystemIr(identicalModuleInput);
    assert.ok(
      dedupedBpmn.xml.includes('[×2]'),
      'Consecutive duplicate module flows must be consolidated with [×2] multiplier'
    );
  });

  await t.test('4. DFD Level 0 & 1: Fact-Grounded Data Flows & Strict Relationship Mapping', () => {
    const dfd = projectDfdFromSystemIr(fixtureSystemIr);

    // Level 0 Context Diagram: only observed actor + observed system boundary (no inferred external gateway)
    assert.strictEqual(dfd.level0.nodes.length, 2);
    const proc0 = dfd.level0.nodes.find((n) => n.id === 'PROC-0.0');
    assert.ok(proc0, 'Level 0 must contain central PROC-0.0 black-box process');
    assert.ok(proc0?.name.includes('SalesQuotationStudio'));

    // Level 1 Functional Decomposition
    assert.strictEqual(
      dfd.totalProcessesLevel1,
      4,
      'Level 1 processes must match SystemIR module count 1:1'
    );
    assert.strictEqual(
      dfd.totalDataStoresLevel1,
      3,
      'Level 1 physical data stores must match SystemIR physical entity count 1:1'
    );

    // Verify all flows carry proven field attributes
    for (const flow of dfd.level1.flows) {
      assert.ok(flow.dataAttributes.length > 0, `Flow ${flow.id} must have non-empty attributes`);
      assert.ok(flow.protocol.length > 0, `Flow ${flow.id} must specify transmission protocol`);
    }

    // Verify zero ungrounded hallucinated stores
    const dsNodes = dfd.level1.nodes.filter((n) => n.type === 'DATA_STORE');
    assert.strictEqual(dsNodes.length, 3);
    assert.ok(dsNodes.some((d) => d.name.includes('quotations')));
    assert.ok(dsNodes.some((d) => d.name.includes('quotation_items')));
    assert.ok(dsNodes.some((d) => d.name.includes('invoices')));
  });

  await t.test('5. ERD Relational Model: Strict Bifurcation & Cardinality Inference', () => {
    const erd = projectErdFromSystemIr(fixtureSystemIr);

    // 1. Strict bifurcation: 3 physical tables vs 2 API payload models
    assert.strictEqual(erd.physicalTables.length, 3);
    assert.strictEqual(erd.apiPayloadModels.length, 2);

    // Physical tables must only contain kind: 'PHYSICAL_DB_TABLE'
    assert.ok(erd.physicalTables.every((t) => t.kind === 'PHYSICAL_DB_TABLE'));
    assert.ok(erd.apiPayloadModels.every((t) => t.kind === 'API_PAYLOAD_MODEL'));

    // 2. Cardinality: quotation_items.quotationId -> quotations.id should have 1:N cardinality
    const relItems = erd.relationships.find((r) => r.sourceTable === 'quotation_items');
    assert.ok(relItems, 'Must detect relationship for quotation_items foreign key');
    assert.strictEqual(relItems?.targetTable, 'quotations');
    assert.strictEqual(relItems?.cardinality, '1:N');
    assert.strictEqual(relItems?.isPhysicalFk, true);

    // invoices.quotationId -> quotations.id
    const relInvoices = erd.relationships.find((r) => r.sourceTable === 'invoices');
    assert.ok(relInvoices, 'Must detect relationship for invoices foreign key');
    assert.strictEqual(relInvoices?.cardinality, '1:N');
  });

  await t.test('6. Layout Geometry Engine: Dimension Calculation & Anti-Overlap Validation', () => {
    // 1. Dynamic dimensions
    const dimShort = computeNodeDimensions('Short');
    const dimLong = computeNodeDimensions('ExtremelyLongDomainServiceNameWithExtendedLabelForEnterprise');

    assert.ok(
      dimLong.width > dimShort.width,
      `Long label width (${dimLong.width}) must be wider than short label width (${dimShort.width})`
    );

    // 2. Validate clean non-overlapping layout
    const validBoxes: LayoutBox[] = [
      { id: 'box-1', x: 50, y: 50, width: 200, height: 70 },
      { id: 'box-2', x: 320, y: 50, width: 200, height: 70 }, // 70px horizontal gap >= 60px
      { id: 'box-3', x: 50, y: 220, width: 200, height: 70 }, // 100px vertical gap >= 80px
    ];
    const validCheck = validateLayoutNoOverlap(validBoxes, { nodesep: 60, ranksep: 80 });
    assert.strictEqual(validCheck.isValid, true);
    assert.strictEqual(validCheck.overlapCount, 0);

    // 3. Catch direct collision
    const collidingBoxes: LayoutBox[] = [
      { id: 'box-a', x: 100, y: 100, width: 200, height: 80 },
      { id: 'box-b', x: 150, y: 120, width: 200, height: 80 }, // Collides
    ];
    const collisionCheck = validateLayoutNoOverlap(collidingBoxes, { nodesep: 60, ranksep: 80 });
    assert.strictEqual(collisionCheck.isValid, false);
    assert.strictEqual(collisionCheck.overlapCount, 1);
    assert.ok(collisionCheck.violations[0]?.reason.includes('Geometric bounding box intersection'));

    // 4. Catch spacing violation (< 60px horizontal)
    const tightBoxes: LayoutBox[] = [
      { id: 'box-left', x: 100, y: 100, width: 100, height: 80 },
      { id: 'box-right', x: 230, y: 100, width: 100, height: 80 }, // gap = 30px < 60px
    ];
    const tightCheck = validateLayoutNoOverlap(tightBoxes, { nodesep: 60, ranksep: 80 });
    assert.strictEqual(tightCheck.isValid, false);
    assert.ok(tightCheck.violations[0]?.reason.includes('less than minimum nodesep'));

    // 5. autoArrangeRanks produces 100% collision-free layout
    const arranged = autoArrangeRanks(
      [
        [{ id: 'n1', label: 'Client Ingress' }, { id: 'n2', label: 'Auth Token Guard' }],
        [{ id: 'n3', label: 'Quotation Service' }, { id: 'n4', label: 'Billing Service' }],
      ],
      { nodesep: 70, ranksep: 90 }
    );
    const arrangedCheck = validateLayoutNoOverlap(arranged, { nodesep: 60, ranksep: 80 });
    assert.strictEqual(arrangedCheck.isValid, true);
  });

  await t.test('7. Diagram Hygiene: Zero Empty Labels & Zero Duplicate Node IDs', () => {
    const projected = projectArchitectureFromSystemIr(fixtureSystemIr);

    // C4 Node IDs & Labels
    const c4Ids = new Set<string>();
    for (const node of projected.c4.nodes) {
      assert.ok(node.id.trim().length > 0, 'C4 Node ID must not be empty');
      assert.ok(node.label.trim().length > 0, `C4 Node ${node.id} label must not be empty`);
      assert.ok(!c4Ids.has(node.id), `Duplicate C4 Node ID found: ${node.id}`);
      c4Ids.add(node.id);
    }

    // DFD Level 1 Node IDs & Labels
    const dfdIds = new Set<string>();
    for (const node of projected.dfd.level1.nodes) {
      assert.ok(node.id.trim().length > 0, 'DFD Node ID must not be empty');
      assert.ok(node.name.trim().length > 0, `DFD Node ${node.id} name must not be empty`);
      assert.ok(!dfdIds.has(node.id), `Duplicate DFD Node ID found: ${node.id}`);
      dfdIds.add(node.id);
    }

    // ERD Table Names & IDs
    const erdNames = new Set<string>();
    for (const tbl of [...projected.erd.physicalTables, ...projected.erd.apiPayloadModels]) {
      assert.ok(tbl.id.trim().length > 0, 'ERD Table ID must not be empty');
      assert.ok(tbl.tableName.trim().length > 0, 'ERD Table Name must not be empty');
      assert.ok(!erdNames.has(tbl.tableName), `Duplicate ERD Table Name found: ${tbl.tableName}`);
      erdNames.add(tbl.tableName);
    }
  });
});
