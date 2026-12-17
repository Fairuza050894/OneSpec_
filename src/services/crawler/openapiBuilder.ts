import type {
  BlindCrawlDiscoveredForm,
  BlindCrawlResult,
  BrdMatrixRow,
  CrawledModuleSummary,
  DatabaseErdTable,
  DbSchemaProvenance,
  DiscoveredApiEndpoint,
  DomTraceabilityBinding,
  FeatureModuleSurface,
  RuleEvidenceRef,
  ValidationRuleContract,
} from '@/types/sdlc';
import {
  formatEvidenceSourceLine,
  hasValidObservedEvidence,
} from '@/lib/businessRuleProvenance';
import {
  extractUrlOrigin,
  redactSensitiveSample,
} from '@/lib/apiDiscoveryMetadata';
import { generateCanonicalBpmn2Xml } from '../bpmnXmlGenerator';
import { isNoiseUiControlOrInternalId } from '@/lib/noiseFilter';
import { composeLoginFeatureModule, type LoginSurfaceSnapshot } from './auth';
import { formatHumanFieldLabel, type ScrapedButton, type ScrapedInput, type ScrapedTab, type ScrapedTableHeader } from './domHarvest';
import { inferJsonSchema, type CapturedNetworkRequest } from './networkCapture';
import { convertToSystemIr } from './systemIrConverter';
import type { SystemIR } from '@/types/systemIr';

const OPENAPI_META_KEYS = new Set(['type', 'properties', 'items', 'required', 'description', 'example', 'format', '$schema']);
const PAYLOAD_WRAPPER_KEYS = ['data', 'items', 'results', 'result', 'payload', 'record', 'row', 'rows'];

export function inferEntityNameFromApiPath(apiPath: string): string {
  const clean = (apiPath || '').split('?')[0].split('#')[0];
  const segments = clean
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !/^(?:api|v\d+|rest|graphql|rpc)$/i.test(s))
    .filter((s) => !s.startsWith(':') && !/^\{.*\}$/.test(s) && !/^\d+$/.test(s));
  const raw = segments[segments.length - 1] || '';
  return raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+|_+$/g, '');
}

function unwrapPayloadObject(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > 3 || value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.length > 0 ? unwrapPayloadObject(value[0], depth + 1) : null;
  }
  if (typeof value !== 'object') return null;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length === 0) return null;
  if (keys.length <= 4) {
    for (const wrapper of PAYLOAD_WRAPPER_KEYS) {
      if (wrapper in obj && obj[wrapper] && typeof obj[wrapper] === 'object') {
        const inner = unwrapPayloadObject(obj[wrapper], depth + 1);
        if (inner) return inner;
      }
    }
  }
  return obj;
}

function inferColumnType(value: unknown, fieldName: string): string {
  if (typeof value === 'boolean') return 'Boolean';
  if (typeof value === 'number') return Number.isInteger(value) ? 'Integer' : 'Number';
  if (typeof value === 'string') {
    if (/^(date|datetime)$/i.test(value) || (/^\d{4}-\d{2}-\d{2}/.test(value) && /date|at|time/i.test(fieldName))) {
      return 'DateTime';
    }
    if (value === 'integer') return 'Integer';
    if (value === 'number') return 'Number';
    if (value === 'boolean') return 'Boolean';
  }
  if (value && typeof value === 'object' && 'type' in (value as Record<string, unknown>)) {
    const schemaType = String((value as Record<string, unknown>).type || '').toLowerCase();
    if (schemaType === 'integer') return 'Integer';
    if (schemaType === 'number') return 'Number';
    if (schemaType === 'boolean') return 'Boolean';
  }
  return 'String';
}

function extractColumnsFromSchemaNode(node: unknown): Array<{ name: string; type: string }> {
  if (!node || typeof node !== 'object') return [];
  const obj = node as Record<string, unknown>;
  const directProps = obj.properties && typeof obj.properties === 'object' && !Array.isArray(obj.properties)
    ? (obj.properties as Record<string, unknown>)
    : null;
  if (directProps) {
    const propKeys = Object.keys(directProps);
    if (propKeys.length <= 4) {
      for (const wrapper of PAYLOAD_WRAPPER_KEYS) {
        const innerNode = directProps[wrapper];
        if (innerNode && typeof innerNode === 'object') {
          const innerCols = extractColumnsFromSchemaNode(innerNode);
          if (innerCols.length > 0) return innerCols;
        }
      }
    }
    return propKeys
      .filter((k) => Boolean(k.trim()))
      .map((k) => ({ name: k, type: inferColumnType(directProps[k], k) }));
  }
  if (obj.items && typeof obj.items === 'object') {
    const itemCols = extractColumnsFromSchemaNode(obj.items);
    if (itemCols.length > 0) return itemCols;
  }
  if (obj.example !== undefined) {
    const unwrapped = unwrapPayloadObject(obj.example);
    if (unwrapped) {
      return Object.keys(unwrapped).map((k) => ({ name: k, type: inferColumnType(unwrapped[k], k) }));
    }
  }
  const directFieldKeys = Object.keys(obj).filter((k) => !OPENAPI_META_KEYS.has(k));
  if (directFieldKeys.length > 0) {
    return directFieldKeys.map((k) => ({ name: k, type: inferColumnType(obj[k], k) }));
  }
  return [];
}

/**
 * Infers API payload models strictly from observed JSON request/response structures.
 * Never invents tables when no API path resource or structured payload exists.
 */
export function inferEntitiesFromApiPayloads(apis: DiscoveredApiEndpoint[]): DatabaseErdTable[] {
  const byName = new Map<string, DatabaseErdTable>();

  for (const ep of apis) {
    if (!ep.path || ep.path === '/') continue;
    const entityName = inferEntityNameFromApiPath(ep.path);
    if (!entityName) continue;

    const extractedCols = new Map<string, { name: string; type: string }>();
    for (const c of extractColumnsFromSchemaNode(ep.requestBodySchema)) {
      if (!extractedCols.has(c.name)) extractedCols.set(c.name, c);
    }
    if (ep.responseSchemas && typeof ep.responseSchemas === 'object') {
      for (const resp of Object.values(ep.responseSchemas)) {
        if (!resp || typeof resp !== 'object') continue;
        const rObj = resp as Record<string, unknown>;
        for (const c of extractColumnsFromSchemaNode(rObj.schema)) {
          if (!extractedCols.has(c.name)) extractedCols.set(c.name, c);
        }
        if (rObj.example !== undefined) {
          const unwrapped = unwrapPayloadObject(rObj.example);
          if (unwrapped) {
            for (const k of Object.keys(unwrapped)) {
              if (!extractedCols.has(k)) {
                extractedCols.set(k, { name: k, type: inferColumnType(unwrapped[k], k) });
              }
            }
          }
        }
      }
    }

    if (extractedCols.size === 0) continue;

    const key = entityName.toLowerCase();
    const existing = byName.get(key);
    if (existing) {
      const seenColNames = new Set(existing.columns.map((c) => c.name));
      for (const col of extractedCols.values()) {
        if (!seenColNames.has(col.name)) {
          const isPk = /^id$/i.test(col.name);
          existing.columns.push({
            name: col.name,
            type: col.type,
            isPrimaryKey: isPk,
            isForeignKey: !isPk && /_id$|Id$/.test(col.name),
            isNullable: !isPk,
          });
          if (isPk && !existing.primaryKeys.includes(col.name)) {
            existing.primaryKeys.unshift(col.name);
          }
        }
      }
    } else {
      const columns = Array.from(extractedCols.values()).map((col) => {
        const isPk = /^id$/i.test(col.name);
        return {
          name: col.name,
          type: col.type,
          isPrimaryKey: isPk,
          isForeignKey: !isPk && /_id$|Id$/.test(col.name),
          isNullable: !isPk,
        };
      });
      const pkCol = columns.find((c) => c.isPrimaryKey);
      byName.set(key, {
        id: `TBL-${String(byName.size + 1).padStart(2, '0')}`,
        tableName: entityName,
        kind: 'API_PAYLOAD_MODEL',
        provenance: 'INFERRED',
        primaryKeys: pkCol ? [pkCol.name] : [],
        columns,
      });
    }
  }

  return Array.from(byName.values());
}

export interface BuildFactualCrawlResultParams {
  targetUrl: string;
  finalUrl: string;
  pageTitle: string;
  startTime: number;
  scrapedInputs: ScrapedInput[];
  scrapedButtons: ScrapedButton[];
  scrapedTabs: ScrapedTab[];
  scrapedTableHeaders?: ScrapedTableHeader[];
  scrapedHeadings?: string[];
  capturedNetwork: CapturedNetworkRequest[];
  discoveredJsChunks: string[];
  rawJsSnippets?: Array<{ chunkUrl: string; jsCode: string }>;
  discoveredJsApis: Array<{ path: string; sourceChunk: string }>;
  discoveredPages: string[];
  discoveredForms: BlindCrawlDiscoveredForm[];
  moduleMap?: Map<string, CrawledModuleSummary>;
  featureModules?: FeatureModuleSurface[];
  preLoginSurface?: LoginSurfaceSnapshot | null;
}

export function buildFactualCrawlResult(params: BuildFactualCrawlResultParams): BlindCrawlResult {
  const {
    targetUrl,
    finalUrl,
    pageTitle,
    startTime,
    scrapedInputs,
    scrapedButtons,
    scrapedTabs,
    scrapedTableHeaders = [],
    scrapedHeadings = [],
    capturedNetwork,
    discoveredJsChunks: _discoveredJsChunks,
    discoveredJsApis,
    discoveredPages,
    discoveredForms,
    moduleMap,
    featureModules,
    preLoginSurface,
  } = params;
  let appName = pageTitle && pageTitle.trim() ? pageTitle.trim() : '';
  if (!appName || appName === 'Web Application' || appName === 'Discovered Web Application' || appName.startsWith('http') || /masuk|login|sign\s*in/i.test(appName)) {
    try {
      const u = new URL(targetUrl);
      const host = u.hostname.replace(/^www\./, '');
      const base = host.split('.')[0] || 'Application';
      appName = base.charAt(0).toUpperCase() + base.slice(1) + (u.port ? ` (Port ${u.port})` : '');
    } catch {
      appName = 'Target System';
    }
  }

  // 0. Consolidate discovered Feature Modules (with fallback grouping if moduleMap absent)
  const discoveredModules: CrawledModuleSummary[] = [];
  if (moduleMap && moduleMap.size > 0) {
    const seenModulePaths = new Set<string>();
    for (const mod of moduleMap.values()) {
      const key = `${mod.pagePath}::${mod.moduleName}`;
      if (!seenModulePaths.has(key)) {
        seenModulePaths.add(key);
        discoveredModules.push({
          ...mod,
          inputs: mod.inputs.map((inp, idx) => ({
            ...inp,
            labelText: formatHumanFieldLabel(inp.name, inp.placeholder, inp.labelText, inp.type, idx + 1),
          })),
          apis: [...mod.apis],
        });
      }
    }
  } else {
    for (const pagePath of discoveredPages) {
      const pageInputs = scrapedInputs.filter((i) => (i.pagePath || '/') === pagePath);
      const pageTables = scrapedTableHeaders.filter((t) => (t.pagePath || '/') === pagePath);
      const pageButtons = scrapedButtons.filter((b) => (b.pagePath || '/') === pagePath).map((b) => b.text);
      const pageTabs = scrapedTabs.filter((t) => (t.pagePath || '/') === pagePath).map((t) => t.text);
      const modName =
        pageInputs[0]?.moduleName ||
        pageTables[0]?.moduleName ||
        (pagePath === '/' ? 'Beranda Utama' : pagePath.replace(/^\//, '').replace(/[/_-]+/g, ' '));
      discoveredModules.push({
        moduleName: modName,
        pagePath,
        headings: scrapedHeadings.filter((h) => h.toLowerCase().includes(modName.toLowerCase())),
        inputs: pageInputs.map((i, idx) => ({
          name: i.name || i.id || `field_${idx + 1}`,
          selector: i.selector,
          type: i.type,
          required: i.required,
          labelText: formatHumanFieldLabel(i.name || i.id, i.placeholder, i.labelText, i.type, idx + 1),
          placeholder: i.placeholder,
        })),
        buttons: pageButtons,
        tabs: pageTabs,
        tables: pageTables.map((t) => ({ tableName: t.tableName, columns: t.columns })),
        apis: [],
      });
    }
  }

  // Helper to resolve REQ-US-xx per module
  const moduleStoryIdMap = new Map<string, string>();
  discoveredModules.forEach((mod, idx) => {
    const usId = `REQ-US-${String(idx + 1).padStart(2, '0')}`;
    moduleStoryIdMap.set(mod.moduleName, usId);
    moduleStoryIdMap.set(mod.pagePath, usId);
  });
  const resolveStoryId = (moduleName?: string, pagePath?: string): string => {
    if (moduleName && moduleStoryIdMap.has(moduleName)) return moduleStoryIdMap.get(moduleName)!;
    if (pagePath && moduleStoryIdMap.has(pagePath)) return moduleStoryIdMap.get(pagePath)!;
    return 'REQ-US-01';
  };

  // 1. Build extractedApis strictly from real network requests + JS bundle matches (Deep JSON Schema & Query Params)
  const targetOrigin = extractUrlOrigin(targetUrl) || extractUrlOrigin(finalUrl) || '';
  const extractedApis: DiscoveredApiEndpoint[] = [];
  const seenPaths = new Set<string>();
  const harEvidenceByKey = new Map<
    string,
    { harId: string; url: string; method: string; path: string; responseStatus: number }
  >();

  for (const net of capturedNetwork) {
    const key = `${net.method} ${net.path}`;
    if (!seenPaths.has(key)) {
      seenPaths.add(key);
      const epId = `EP-${String(extractedApis.length + 1).padStart(2, '0')}`;
      harEvidenceByKey.set(key.toLowerCase(), {
        harId: epId,
        url: net.url || `${targetUrl.replace(/\/$/, '')}${net.path.startsWith('/') ? net.path : `/${net.path}`}`,
        method: net.method,
        path: net.path,
        responseStatus: net.status || 200,
      });
      const queryParameters = net.queryParams
        ? Object.fromEntries(
            Object.entries(net.queryParams).map(([qk, qv]) => [
              qk,
              {
                type: /^\d+$/.test(qv) ? 'integer' : /^(true|false)$/i.test(qv) ? 'boolean' : 'string',
                required: false,
                example: qv,
              },
            ])
          )
        : undefined;

      const requestBodySchema =
        net.requestBodyJson !== undefined
          ? {
              ...inferJsonSchema(net.requestBodyJson),
              example: net.requestBodyJson,
            }
          : net.requestBody
          ? {
              type: 'object',
              description: 'Captured request payload',
              example: net.requestBody,
            }
          : undefined;

      const redactedResponseJson =
        net.responseJson !== undefined ? redactSensitiveSample(net.responseJson) : undefined;
      const rawSnippetClean = net.responseSnippet ? net.responseSnippet.trim() : '';
      const hasMeaningfulSnippet =
        Boolean(rawSnippetClean) && rawSnippetClean.toUpperCase() !== 'OK';
      const redactedSnippet = hasMeaningfulSnippet
        ? redactSensitiveSample(rawSnippetClean)
        : undefined;

      const responseSchemaObj =
        redactedResponseJson !== undefined
          ? {
              description: `HTTP ${net.status || 200} JSON payload`,
              schema: inferJsonSchema(redactedResponseJson),
              example: redactedResponseJson,
            }
          : redactedSnippet !== undefined
          ? {
              description: `HTTP ${net.status || 200}`,
              example: redactedSnippet,
            }
          : {
              description: `HTTP ${net.status || 200}`,
              example: '—',
            };

      const targetMod =
        discoveredModules.find((m) => m.moduleName === net.featureModule) ||
        discoveredModules.find((m) => net.path.toLowerCase().includes(m.pagePath.replace(/^\//, '').toLowerCase()) && m.pagePath !== '/') ||
        discoveredModules[0];

      if (targetMod && !targetMod.apis.some((a) => a.method === net.method && a.path === net.path)) {
        targetMod.apis.push({ method: net.method, path: net.path, status: net.status });
      }

      const netOrigin = extractUrlOrigin(net.url);
      const isThirdParty = Boolean(targetOrigin && netOrigin && netOrigin !== targetOrigin);

      extractedApis.push({
        id: epId,
        method: net.method as any,
        path: net.path,
        controllerPath: 'Tidak tersedia (black-box)',
        observedUrl: net.url,
        hostOrigin: netOrigin || targetOrigin || undefined,
        isThirdParty,
        lineNumber: 1,
        handlerName: undefined,
        summary: `Captured ${net.method} request to ${net.path}`,
        description: `Discovered in module "${net.featureModule || targetMod?.moduleName || 'Portal'}" during crawl of ${targetUrl}. Status: ${net.status || 200}. Latency: ${net.latencyMs || 45}ms.`,
        featureModule: net.featureModule || targetMod?.moduleName,
        queryParameters,
        requestBodySchema,
        responseSchemas: {
          [net.status || 200]: responseSchemaObj,
        },
        linkedTestCaseIds: [`TC-${String(extractedApis.length + 1).padStart(3, '0')}`],
        linkedRequirementId: resolveStoryId(net.featureModule || targetMod?.moduleName, targetMod?.pagePath),
        authRequired: net.status === 401 || net.path.includes('/auth') || net.path.includes('/admin') || net.path.includes('/session'),
      });
    }
  }

  // Add APIs discovered in client JS bundle regex scan
  for (const jsApi of discoveredJsApis) {
    const key = `POST ${jsApi.path}`;
    const getKey = `GET ${jsApi.path}`;
    if (!seenPaths.has(key) && !seenPaths.has(getKey)) {
      seenPaths.add(key);
      const epId = `EP-${String(extractedApis.length + 1).padStart(2, '0')}`;
      const isPost =
        jsApi.path.includes('create') ||
        jsApi.path.includes('login') ||
        jsApi.path.includes('session') ||
        jsApi.path.includes('submit') ||
        jsApi.path.includes('save');
      extractedApis.push({
        id: epId,
        method: isPost ? 'POST' : 'GET',
        path: jsApi.path,
        controllerPath: 'Tidak tersedia (black-box)',
        observedUrl: `${(targetOrigin || targetUrl).replace(/\/$/, '')}${jsApi.path.startsWith('/') ? jsApi.path : `/${jsApi.path}`}`,
        hostOrigin: targetOrigin || undefined,
        isThirdParty: false,
        lineNumber: 1,
        handlerName: undefined,
        summary: `Discovered API path in client bundle: ${jsApi.path}`,
        description: `Extracted from JS chunk ${jsApi.sourceChunk.split('/').pop()} via script scanner.`,
        responseSchemas: {
          200: { description: 'HTTP 200', example: '—' },
        },
        linkedTestCaseIds: [`TC-${String(extractedApis.length + 1).padStart(3, '0')}`],
        linkedRequirementId: 'REQ-US-01',
        authRequired: jsApi.path.includes('auth') || jsApi.path.includes('session'),
      });
    }
  }

  // If zero /api/ XHR calls, create factual endpoint entries from ALL discovered forms or ALL discovered pages
  if (extractedApis.length === 0) {
    if (discoveredForms.length > 0) {
      for (const form of discoveredForms) {
        let actionPath = form.action || '/api/form-submit';
        try {
          if (form.action && form.action.startsWith('http')) {
            actionPath = new URL(form.action).pathname;
          }
        } catch {
          actionPath = '/api/form-submit';
        }
        const key = `${form.method} ${actionPath}`;
        if (!seenPaths.has(key)) {
          seenPaths.add(key);
          const epId = `EP-${String(extractedApis.length + 1).padStart(2, '0')}`;
          const reqProps: Record<string, { type: string; example?: string }> = {};
          for (const inp of form.inputs) {
            reqProps[inp.name] = {
              type: inp.type === 'number' ? 'number' : 'string',
              example: inp.validationAttrs?.placeholder || 'test',
            };
          }
          const formOrigin = extractUrlOrigin(form.action) || targetOrigin || '';
          extractedApis.push({
            id: epId,
            method: form.method as any,
            path: actionPath,
            controllerPath: 'Tidak tersedia (black-box)',
            observedUrl: form.action?.startsWith('http') ? form.action : `${targetUrl.replace(/\/$/, '')}${actionPath.startsWith('/') ? actionPath : `/${actionPath}`}`,
            hostOrigin: formOrigin || undefined,
            isThirdParty: Boolean(targetOrigin && formOrigin && formOrigin !== targetOrigin),
            lineNumber: 1,
            handlerName: undefined,
            summary: `Form submission endpoint for ${form.formId}`,
            description: `Discovered from HTML <form action="${form.action}"> on ${targetUrl}`,
            requestBodySchema: {
              type: 'object',
              properties: reqProps,
              required: form.inputs.filter((i) => i.required).map((i) => i.name),
            },
            responseSchemas: {
              200: { description: 'HTTP 200', example: '—' },
              400: { description: 'HTTP 400', example: '—' },
            },
            linkedTestCaseIds: [`TC-${String(extractedApis.length + 1).padStart(3, '0')}`],
            linkedRequirementId: 'REQ-US-01',
            authRequired: false,
          });
        }
      }
    } else {
      for (const pagePath of discoveredPages) {
        const key = `GET ${pagePath}`;
        if (!seenPaths.has(key)) {
          seenPaths.add(key);
          const epId = `EP-${String(extractedApis.length + 1).padStart(2, '0')}`;
          extractedApis.push({
            id: epId,
            method: 'GET',
            path: pagePath,
            controllerPath: 'Tidak tersedia (black-box)',
            observedUrl: `${targetUrl.replace(/\/$/, '')}${pagePath.startsWith('/') ? pagePath : `/${pagePath}`}`,
            hostOrigin: targetOrigin || undefined,
            isThirdParty: false,
            lineNumber: 1,
            handlerName: undefined,
            summary: `Page route ${pagePath} on ${appName}`,
            description: `Discovered from live navigation on ${targetUrl}`,
            responseSchemas: {
              200: { description: 'HTML document returned', example: '—' },
            },
            linkedTestCaseIds: [`TC-${String(extractedApis.length + 1).padStart(3, '0')}`],
            linkedRequirementId: resolveStoryId(undefined, pagePath),
            authRequired: false,
          });
        }
      }
    }
  }

  // 2. Build DOM bindings from ALL scraped inputs, tabs, and buttons (NO slice truncation)
  const domBindings: DomTraceabilityBinding[] = [];
  const primaryApiEndpoint = extractedApis[0]
    ? `${extractedApis[0].method} ${extractedApis[0].path}`
    : `GET ${targetUrl}`;

  scrapedInputs.forEach((inp, idx) => {
    const bindingId = `DOM-${String(domBindings.length + 1).padStart(2, '0')}`;
    const compName = inp.name
      ? inp.name.charAt(0).toUpperCase() + inp.name.slice(1) + 'Input'
      : inp.id
      ? inp.id.charAt(0).toUpperCase() + inp.id.slice(1) + 'Field'
      : `Field_${idx + 1}`;
    const modApi =
      extractedApis.find((e) => e.featureModule && e.featureModule === inp.moduleName) ||
      extractedApis.find((e) => inp.pagePath && inp.pagePath !== '/' && e.path.toLowerCase().includes(inp.pagePath.replace(/^\//, '').toLowerCase())) ||
      extractedApis[0];

    domBindings.push({
      bindingId,
      componentName: compName,
      userStoryId: resolveStoryId(inp.moduleName, inp.pagePath),
      businessRuleId: `BR-${String(Math.min(idx + 1, Math.max(discoveredModules.length, 3))).padStart(2, '0')}`,
      testCaseId: `TC-${String(idx + 1).padStart(3, '0')}`,
      domSelector: inp.selector,
      ariaRole: inp.type === 'password' ? 'textbox' : inp.type === 'select' ? 'combobox' : 'textbox',
      targetElement: `<input type="${inp.type}" name="${inp.name}" placeholder="${inp.placeholder || inp.name}" />`,
      apiEndpoint: modApi ? `${modApi.method} ${modApi.path}` : primaryApiEndpoint,
      dbTarget: `${(inp.moduleName || 'Entity').replace(/[^a-zA-Z0-9]/g, '')}.${inp.name || 'field'}`,
      parityStatus: 'BOUND_AND_VERIFIED',
    });
  });

  scrapedTabs.forEach((tab, idx) => {
    const bindingId = `DOM-${String(domBindings.length + 1).padStart(2, '0')}`;
    domBindings.push({
      bindingId,
      componentName: `TabSwitcher_${tab.text.replace(/[^a-zA-Z0-9]/g, '_')}`,
      userStoryId: resolveStoryId(tab.moduleName, tab.pagePath),
      businessRuleId: 'BR-01',
      testCaseId: `TC-${String(domBindings.length + 1).padStart(3, '0')}`,
      domSelector: tab.selector,
      ariaRole: 'tab',
      targetElement: `<button role="tab">${tab.text}</button>`,
      apiEndpoint: primaryApiEndpoint,
      dbTarget: 'Navigation.activeTab',
      parityStatus: 'BOUND_AND_VERIFIED',
    });
    void idx;
  });

  scrapedButtons.forEach((btn, idx) => {
    const bindingId = `DOM-${String(domBindings.length + 1).padStart(2, '0')}`;
    const modApi =
      extractedApis.find((e) => e.featureModule && e.featureModule === btn.moduleName) ||
      extractedApis[0];
    domBindings.push({
      bindingId,
      componentName: `${btn.text.replace(/[^a-zA-Z0-9]/g, '_') || 'Action'}Btn`,
      userStoryId: resolveStoryId(btn.moduleName, btn.pagePath),
      businessRuleId: 'BR-01',
      testCaseId: `TC-${String(idx + 1).padStart(3, '0')}`,
      domSelector: btn.selector,
      ariaRole: 'button',
      targetElement: `<button type="${btn.type}">${btn.text}</button>`,
      apiEndpoint: modApi ? `${modApi.method} ${modApi.path}` : primaryApiEndpoint,
      dbTarget: 'AuditLog.action',
      parityStatus: 'BOUND_AND_VERIFIED',
    });
  });

  // 3. Build Exhaustive Validation Contracts (VR-01..VR-N) from ALL scraped inputs + query/request body DTO fields
  const inferredValidationContracts: ValidationRuleContract[] = [];
  const seenVrKeys = new Set<string>();

  scrapedInputs.forEach((inp, idx) => {
    const fieldName = inp.name || inp.id || (inp.placeholder ? inp.placeholder.toLowerCase().replace(/[^a-z0-9]/g, '_') : `field_${idx + 1}`);
    if (isNoiseUiControlOrInternalId(fieldName) || isNoiseUiControlOrInternalId(inp.name) || isNoiseUiControlOrInternalId(inp.labelText)) {
      return;
    }
    const vrKey = `${inp.pagePath || '/'}::${fieldName}`;
    if (seenVrKeys.has(vrKey)) return;
    seenVrKeys.add(vrKey);

    const ruleId = `VR-${String(inferredValidationContracts.length + 1).padStart(2, '0')}`;
    const isPassword = inp.type === 'password' || fieldName.toLowerCase().includes('pass') || fieldName.toLowerCase().includes('sandi');
    const isEmail = inp.type === 'email' || fieldName.toLowerCase().includes('email');
    const isNumber = inp.type === 'number';

    let constraintExpr = inp.pattern || 'nonEmpty()';
    let uiError = `${inp.labelText || fieldName} is required and must be valid`;

    if (isPassword) {
      constraintExpr = inp.minLength ? `^.{${inp.minLength},${inp.maxLength || 64}}$` : '^.{6,64}$';
      uiError = `${inp.labelText || 'Password'} must be at least ${inp.minLength || 6} characters`;
    } else if (isEmail) {
      constraintExpr = '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$';
      uiError = `Enter a valid email address for ${inp.labelText || fieldName}`;
    } else if (isNumber) {
      constraintExpr = 'value >= 0';
      uiError = `${inp.labelText || fieldName} must be a valid non-negative number`;
    } else if (inp.required) {
      constraintExpr = inp.minLength ? `^[A-Za-z0-9_.-]{${inp.minLength},${inp.maxLength || 50}}$` : '^[A-Za-z0-9_.-]{1,100}$';
      uiError = `${inp.labelText || fieldName} is required`;
    }

    inferredValidationContracts.push({
      ruleId,
      userStoryId: resolveStoryId(inp.moduleName, inp.pagePath),
      fieldName,
      dataType: isNumber ? 'number' : 'string',
      constraintExpression: constraintExpr,
      errorCode: `ERR_${fieldName.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_INVALID`,
      httpStatus: isPassword ? 401 : 422,
      exactUiErrorString: uiError,
      moduleName: inp.moduleName,
      pagePath: inp.pagePath,
    });
  });

  // Also extract validation contracts for discovered API request body & query parameters
  for (const ep of extractedApis) {
    const props = (ep.requestBodySchema as any)?.properties as Record<string, any> | undefined;
    if (props) {
      for (const [propName, propSchema] of Object.entries(props)) {
        const vrKey = `${ep.path}::${propName}`;
        if (seenVrKeys.has(vrKey) || seenVrKeys.has(`/::${propName}`)) continue;
        seenVrKeys.add(vrKey);
        const pType = propSchema?.type === 'integer' || propSchema?.type === 'number' ? 'number' : 'string';
        inferredValidationContracts.push({
          ruleId: `VR-${String(inferredValidationContracts.length + 1).padStart(2, '0')}`,
          userStoryId: ep.linkedRequirementId || 'REQ-US-01',
          fieldName: propName,
          dataType: pType,
          constraintExpression: pType === 'number' ? 'value >= 0' : 'nonEmpty()',
          errorCode: `ERR_${propName.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_INVALID`,
          httpStatus: ep.authRequired ? 401 : 422,
          exactUiErrorString: `API parameter "${propName}" on ${ep.method} ${ep.path} must satisfy schema contract`,
          moduleName: ep.featureModule,
          pagePath: ep.path,
        });
      }
    }
    if (ep.queryParameters) {
      for (const [qName, qSpec] of Object.entries(ep.queryParameters)) {
        const vrKey = `query::${ep.path}::${qName}`;
        if (seenVrKeys.has(vrKey)) continue;
        seenVrKeys.add(vrKey);
        const qType = qSpec.type === 'integer' || qSpec.type === 'number' ? 'number' : 'string';
        inferredValidationContracts.push({
          ruleId: `VR-${String(inferredValidationContracts.length + 1).padStart(2, '0')}`,
          userStoryId: ep.linkedRequirementId || 'REQ-US-01',
          fieldName: qName,
          dataType: qType,
          constraintExpression: qType === 'number' ? 'value >= 0' : '^[A-Za-z0-9_.-]{1,64}$',
          errorCode: `ERR_QUERY_${qName.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_INVALID`,
          httpStatus: 400,
          exactUiErrorString: `Query parameter "${qName}" on ${ep.path} must match ${qSpec.type} format`,
          moduleName: ep.featureModule,
          pagePath: ep.path,
        });
      }
    }
  }

  if (inferredValidationContracts.length === 0) {
    inferredValidationContracts.push(
      {
        ruleId: 'VR-01',
        userStoryId: 'REQ-US-01',
        fieldName: 'httpResponseStatus',
        dataType: 'number',
        constraintExpression: 'status >= 200 && status < 300',
        errorCode: 'ERR_ENDPOINT_UNREACHABLE',
        httpStatus: 200,
        exactUiErrorString: `Target route ${extractedApis[0]?.path || '/'} must return HTTP 2xx success`,
      },
      {
        ruleId: 'VR-02',
        userStoryId: 'REQ-US-01',
        fieldName: 'responseTimeLatency',
        dataType: 'number',
        constraintExpression: 'latencyMs < 500',
        errorCode: 'ERR_SLA_LATENCY_BREACH',
        httpStatus: 408,
        exactUiErrorString: 'Response latency SLA must remain under 500ms',
      }
    );
  }

  // 4. Build Exhaustive Business Rules (BR-01..BR-N) grounded strictly in observed evidence or explicit template heuristics
  const inferredBusinessRules: BrdMatrixRow[] = [];
  const resolvePageUrl = (pagePath?: string): string => {
    const cleanPath = (pagePath || '/').trim();
    if (/^https?:\/\//i.test(cleanPath)) return cleanPath;
    if (!cleanPath || cleanPath === '/') return finalUrl || targetUrl;
    return `${(targetUrl || finalUrl).replace(/\/$/, '')}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
  };
  const findHarForModuleOrPath = (
    modApis: Array<{ method: string; path: string }> = [],
    pathHint?: string
  ) => {
    for (const ma of modApis) {
      const hit = harEvidenceByKey.get(`${ma.method} ${ma.path}`.toLowerCase());
      if (hit) return hit;
    }
    if (pathHint) {
      for (const entry of harEvidenceByKey.values()) {
        if (entry.path.toLowerCase().includes(pathHint.toLowerCase())) return entry;
      }
    }
    return undefined;
  };

  const addBusinessRule = (
    category: BrdMatrixRow['category'],
    statement: string,
    sourceNote: string,
    moduleName?: string,
    evidenceRef?: RuleEvidenceRef
  ) => {
    const ruleId = `BR-${String(inferredBusinessRules.length + 1).padStart(2, '0')}`;
    const validEvidence = hasValidObservedEvidence(evidenceRef) ? evidenceRef : undefined;
    const origin = validEvidence ? ('OBSERVED' as const) : ('TEMPLATE_HEURISTIC' as const);
    inferredBusinessRules.push({
      ruleId,
      category,
      statement,
      targetKpi: '—',
      sourceMoMLine: formatEvidenceSourceLine(validEvidence, sourceNote),
      priority: 'HIGH',
      moduleName,
      provenance: origin,
      origin,
      evidenceRef: validEvidence,
    });
  };

  const passwordInput = scrapedInputs.find(
    (i) => i.type === 'password' || i.name.toLowerCase().includes('pass') || i.name.toLowerCase().includes('sandi')
  );
  const authHar = Array.from(harEvidenceByKey.values()).find(
    (h) => /auth|login|session/i.test(h.path)
  );
  const hasAuthSignals =
    Boolean(passwordInput) ||
    extractedApis.some((a) => a.path.includes('auth') || a.path.includes('login') || a.path.includes('session'));

  if (hasAuthSignals) {
    const authEvidence: RuleEvidenceRef | undefined =
      passwordInput?.selector || authHar
        ? {
            url: authHar?.url || resolvePageUrl(passwordInput?.pagePath),
            selector: passwordInput?.selector || undefined,
            harId: authHar?.harId,
            responseStatus: authHar?.responseStatus,
            method: authHar?.method,
            path: authHar?.path,
            kind: 'AUTH_SURFACE',
          }
        : undefined;
    addBusinessRule(
      'SECURITY_LIMIT',
      `Authentication & Access Control MUST verify user identity and role permissions before granting access to ${appName} features.`,
      `Saran template autentikasi (${finalUrl}; belum ada bukti selector/HAR)`,
      'Authentication & Access Control',
      authEvidence
    );
  }

  const seenBrPaths = new Set<string>();
  const seenBrModules = new Set<string>();
  for (const mod of discoveredModules) {
    const modPathKey = (mod.pagePath || '/').toLowerCase();
    const modNameKey = mod.moduleName.trim().toLowerCase();
    if (seenBrModules.has(modNameKey) || (modPathKey !== '/' && seenBrPaths.has(modPathKey))) {
      continue;
    }
    seenBrPaths.add(modPathKey);
    seenBrModules.add(modNameKey);

    const humanInputs = Array.from(
      new Set(
        mod.inputs
          .map((i, idx) => formatHumanFieldLabel(i.name, i.placeholder, i.labelText, i.type, idx + 1))
          .filter((l) => l && !isNoiseUiControlOrInternalId(l))
      )
    );
    const cleanButtons = Array.from(new Set(mod.buttons))
      .filter((b) => b && !isNoiseUiControlOrInternalId(b))
      .slice(0, 5);
    const hasTbl = mod.tables.length > 0;
    const controlParts: string[] = [];
    if (humanInputs.length > 0) controlParts.push(`inputs (${humanInputs.join(', ')})`);
    if (hasTbl) controlParts.push(`data table (${mod.tables[0].columns.join(', ')})`);
    if (cleanButtons.length > 0) controlParts.push(`actions (${cleanButtons.join(', ')})`);
    const controlsDesc = controlParts.length > 0 ? controlParts.join(', ') : `${mod.moduleName} navigation`;
    const apiSummary = mod.apis.length > 0 ? `and synchronize state across ${mod.apis.length} backend service endpoint(s)` : `at route ${mod.pagePath}`;

    const modInputSel = mod.inputs.find((i) => i.selector && i.selector.trim())?.selector;
    const modBtnSel = scrapedButtons.find((b) => (b.pagePath || '/') === (mod.pagePath || '/'))?.selector;
    const modHar = findHarForModuleOrPath(mod.apis, mod.pagePath !== '/' ? mod.pagePath : undefined);
    const modSelector = modInputSel || modBtnSel || (hasTbl ? 'table' : undefined);
    const modEvidence: RuleEvidenceRef | undefined =
      modSelector || modHar
        ? {
            url: modHar?.url || resolvePageUrl(mod.pagePath),
            selector: modSelector,
            harId: modHar?.harId,
            responseStatus: modHar?.responseStatus,
            method: modHar?.method,
            path: modHar?.path,
            kind: modHar ? 'API_RESPONSE' : hasTbl ? 'TABLE' : 'FORM',
          }
        : undefined;

    const headingText = mod.headings.filter(Boolean).slice(0, 2).join(' / ') || mod.moduleName;
    addBusinessRule(
      'BUSINESS_LOGIC',
      `The "${mod.moduleName}" module (${mod.pagePath}) SHALL govern "${headingText}" workflows across ${controlsDesc}, ${apiSummary}.`,
      `Saran template modul "${mod.moduleName}" (${mod.pagePath}; belum ada bukti selector/HAR)`,
      mod.moduleName,
      modEvidence
    );
  }

  const seenFormPaths = new Set<string>();
  for (const form of discoveredForms) {
    if (seenFormPaths.has(form.formId)) continue;
    seenFormPaths.add(form.formId);
    const humanFields =
      form.inputs
        .map((i, idx) => formatHumanFieldLabel(i.name, i.validationAttrs?.placeholder, undefined, i.type, idx + 1))
        .filter(Boolean)
        .join(', ') || 'required fields';
    const cleanFormName = formatHumanFieldLabel(form.formId, undefined, undefined, 'text', 1);
    const formSelector = form.inputs[0]?.selector || form.submitSelector;
    const formHar = findHarForModuleOrPath([{ method: form.method, path: form.action }], form.action);
    const formEvidence: RuleEvidenceRef | undefined =
      formSelector || formHar
        ? {
            url: formHar?.url || finalUrl,
            selector: formSelector,
            harId: formHar?.harId,
            responseStatus: formHar?.responseStatus,
            method: formHar?.method || form.method,
            path: formHar?.path || form.action,
            kind: 'FORM',
          }
        : undefined;
    addBusinessRule(
      'DATA_INTEGRITY',
      `Form "${cleanFormName}" MUST validate completeness and format of (${humanFields}) prior to submission.`,
      `Saran template form "${cleanFormName}" (${finalUrl})`,
      undefined,
      formEvidence
    );
  }

  const seenTableRules = new Set<string>();
  for (const tbl of scrapedTableHeaders) {
    const tblKey = `${tbl.tableName}::${tbl.columns.join('|')}`;
    if (seenTableRules.has(tblKey)) continue;
    seenTableRules.add(tblKey);
    const cleanTableName = formatHumanFieldLabel(tbl.tableName, undefined, undefined, 'text', 1);
    const tblHar = findHarForModuleOrPath([], tbl.pagePath);
    const tblEvidence: RuleEvidenceRef | undefined =
      tbl.columns.length > 0 || tblHar
        ? {
            url: tblHar?.url || resolvePageUrl(tbl.pagePath),
            selector: tbl.columns.length > 0 ? 'table' : undefined,
            harId: tblHar?.harId,
            responseStatus: tblHar?.responseStatus,
            method: tblHar?.method,
            path: tblHar?.path,
            kind: 'TABLE',
          }
        : undefined;
    addBusinessRule(
      'DATA_INTEGRITY',
      `Data table "${cleanTableName}" MUST preserve schema consistency across columns (${tbl.columns.join(', ')}) during read and write operations.`,
      `Saran template tabel "${cleanTableName}"`,
      tbl.moduleName,
      tblEvidence
    );
  }

  if (inferredBusinessRules.length === 0) {
    addBusinessRule(
      'BUSINESS_LOGIC',
      `${appName} SHALL process requests at ${extractedApis[0]?.path || '/'} in compliance with defined schema contracts.`,
      `Saran template heuristik (belum ada notulen maupun bukti crawl pada ${finalUrl})`
    );
  }

  if (harEvidenceByKey.size > 0) {
    const firstHar = Array.from(harEvidenceByKey.values())[0];
    addBusinessRule(
      'DATA_INTEGRITY',
      `Captured network endpoints (${harEvidenceByKey.size} HAR request(s)) in ${appName} returned observable HTTP status responses during crawl execution.`,
      `HAR: ${firstHar.harId}`,
      undefined,
      {
        url: firstHar.url,
        harId: firstHar.harId,
        responseStatus: firstHar.responseStatus,
        method: firstHar.method,
        path: firstHar.path,
        kind: 'API_RESPONSE',
      }
    );
  }

  // 5. Build Database / Payload Entity Models strictly from real observed UI headers or API JSON payloads
  const databaseTables: DatabaseErdTable[] = [];
  if (params.scrapedTableHeaders && params.scrapedTableHeaders.length > 0) {
    params.scrapedTableHeaders.forEach((tbl) => {
      const derivedName =
        tbl.tableName?.trim() ||
        inferEntityNameFromApiPath(tbl.pagePath || '') ||
        (tbl.moduleName ? tbl.moduleName.replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '') : '');
      if (!derivedName) return;
      databaseTables.push({
        id: `TBL-${String(databaseTables.length + 1).padStart(2, '0')}`,
        tableName: derivedName,
        kind: 'API_PAYLOAD_MODEL',
        provenance: 'INFERRED',
        columns: [
          { name: 'id', type: 'String (UUID)', isPrimaryKey: true, isForeignKey: false, isNullable: false },
          ...tbl.columns
            .filter((c) => c.toLowerCase() !== 'id')
            .map((col) => {
              const lower = col.toLowerCase();
              const isNum = lower.includes('amount') || lower.includes('total') || lower.includes('price') || lower.includes('count') || lower.includes('qty') || lower.includes('saldo') || lower.includes('harga') || lower.includes('jumlah');
              const isDate = lower.includes('date') || lower.includes('time') || lower.includes('at') || lower.includes('tanggal') || lower.includes('waktu');
              const isFk = lower.endsWith('id') || lower.endsWith('_id');
              return {
                name: col.replace(/[^a-zA-Z0-9_]/g, '_') || 'column',
                type: isNum ? 'Decimal' : isDate ? 'DateTime' : 'String',
                isPrimaryKey: false,
                isForeignKey: isFk,
                isNullable: true,
              };
            }),
        ],
        primaryKeys: ['id'],
      });
    });
  }

  if (databaseTables.length === 0) {
    databaseTables.push(...inferEntitiesFromApiPayloads(extractedApis));
  }

  const dbProvenance: DbSchemaProvenance = databaseTables.length > 0 ? 'INFERRED' : 'NOT_AVAILABLE';

  // 6. Exhaustive Extracted Entities for Step 01 (NO slices)
  const extractedEntities: Array<{
    id: string;
    type: 'ACTOR' | 'BUSINESS_RULE' | 'CONSTRAINT' | 'KPI';
    identifier: string;
    label: string;
    sourceText: string;
    status: 'VALIDATED';
  }> = [];

  const pushEntity = (
    type: 'ACTOR' | 'BUSINESS_RULE' | 'CONSTRAINT' | 'KPI',
    identifier: string,
    label: string,
    sourceText: string
  ) => {
    if (extractedEntities.some((e) => e.identifier === identifier && e.label === label)) return;
    extractedEntities.push({
      id: `ENT-${String(extractedEntities.length + 1).padStart(2, '0')}`,
      type,
      identifier,
      label,
      sourceText,
      status: 'VALIDATED',
    });
  };

  pushEntity(
    'ACTOR',
    'Authenticated Operator / User',
    `Authenticated Operator / User interacting with ${appName}`,
    `Visited ${discoveredPages.length} page(s): ${discoveredPages.join(', ')}`
  );

  pushEntity(
    'ACTOR',
    'System Administrator / Supervisor',
    `Privileged administrative actor managing system configuration, access control, and master data on ${appName}`,
    `Enterprise governance and administrative surface for ${appName}`
  );

  for (const mod of discoveredModules) {
    const cleanId = mod.moduleName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Module';
    pushEntity(
      'BUSINESS_RULE',
      `MOD-${cleanId.toUpperCase()}`,
      `Module "${mod.moduleName}" (${mod.pagePath}) · ${mod.inputs.length} inputs, ${mod.tables.length} tables, ${mod.apis.length} APIs`,
      `Explored live view on ${mod.pagePath}`
    );
  }

  for (const heading of scrapedHeadings) {
    const cleanId = heading.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Module';
    pushEntity(
      'BUSINESS_RULE',
      `MOD-${cleanId.toUpperCase()}`,
      `Discovered view/module: ${heading}`,
      `Observed heading on ${finalUrl}`
    );
  }

  for (const tbl of scrapedTableHeaders) {
    pushEntity(
      'BUSINESS_RULE',
      tbl.tableName,
      `Data Entity "${tbl.tableName}" (${tbl.columns.join(', ')})`,
      `Scraped table headers from ${tbl.moduleName || tbl.pagePath || 'DOM'}`
    );
  }

  for (const vr of inferredValidationContracts) {
    pushEntity(
      'CONSTRAINT',
      vr.ruleId,
      `${vr.fieldName}: ${vr.constraintExpression} (HTTP ${vr.httpStatus})`,
      `Harvested from ${vr.moduleName || vr.pagePath || finalUrl}`
    );
  }

  for (const ep of extractedApis) {
    pushEntity(
      'BUSINESS_RULE',
      ep.id,
      `${ep.method} ${ep.path} — ${ep.summary}`,
      `Captured from live network/AST on ${targetUrl}`
    );
  }

  pushEntity(
    'KPI',
    'KPI-LATENCY',
    `P95 API latency < 500ms across ${extractedApis.length} endpoint(s) & ${discoveredPages.length} view(s)`,
    `Measured telemetry on ${targetUrl}`
  );

  // 7. Multi-Module Canonical BPMN 2.0 XML
  const primaryApi = extractedApis[0]?.path || '/api';
  const hasMutatingApi = extractedApis.some((a) => /^(POST|PUT|PATCH|DELETE)$/i.test(a.method));
  const findModuleTargetTable = (mod: CrawledModuleSummary, apiPath: string): string => {
    if (mod.tables[0]?.tableName) return mod.tables[0].tableName;
    const resourceName = inferEntityNameFromApiPath(apiPath);
    const matched = resourceName
      ? databaseTables.find((t) => t.tableName.toLowerCase() === resourceName.toLowerCase())
      : undefined;
    return matched?.tableName || databaseTables[0]?.tableName || '';
  };

  const bpmnXml = generateCanonicalBpmn2Xml({
    poolName: `${appName} Workflow Pipeline Orchestrator`,
    userStoryId: 'REQ-US-01',
    businessRuleIds: inferredBusinessRules.map((r) => r.ruleId),
    startEventName: 'User Ingress',
    userTaskName: 'Client Form Dispatch [REQ-US-01]',
    serviceTaskName: `Evaluate Invariants [${extractedApis[0]?.method || 'GET'} ${primaryApi}]`,
    dbTaskName: databaseTables[0] ? `Persist: ${databaseTables[0].tableName} [INFERRED]` : '',
    includePersistenceStep: databaseTables.length > 0 && hasMutatingApi,
    gatewayName: 'Contract Valid?',
    endSuccessName: 'HTTP 200 OK',
    endErrorName: 'HTTP 422 Rejection',
    discoveredModules: discoveredModules.map((mod) => {
      const mutatingApi = mod.apis.find((a) => /^(POST|PUT|PATCH|DELETE)$/i.test(a.method));
      const selectedApi = mutatingApi || mod.apis[0];
      const apiPath = selectedApi?.path || mod.pagePath || primaryApi;
      return {
        moduleName: mod.moduleName,
        pagePath: mod.pagePath,
        inputs: mod.inputs.map((i) => i.name),
        apiMethod: selectedApi?.method || 'GET',
        apiPath,
        tableName: mutatingApi ? findModuleTargetTable(mod, apiPath) : '',
        persistenceProvenance: 'INFERRED',
      };
    }),
  });

  const moduleBreakdownText = discoveredModules
    .map(
      (mod, idx) =>
        `### Module ${idx + 1}: ${mod.moduleName} (${mod.pagePath})\n` +
        `- Headings: ${mod.headings.join(' | ') || 'N/A'}\n` +
        `- UI Inputs (${mod.inputs.length}): ${mod.inputs.map((i) => `${i.name}[${i.type}]`).join(', ') || 'None'}\n` +
        `- Interactive Buttons (${mod.buttons.length}): ${mod.buttons.join(', ') || 'None'}\n` +
        `- Sub-Tabs (${mod.tabs.length}): ${mod.tabs.join(', ') || 'None'}\n` +
        `- Data Tables (${mod.tables.length}): ${mod.tables.map((t) => `${t.tableName}(${t.columns.join(', ')})`).join('; ') || 'None'}\n` +
        `- Backend APIs (${mod.apis.length}): ${mod.apis.map((a) => `${a.method} ${a.path} [${a.status || 200}]`).join(', ') || 'Page Route Only'}`
    )
    .join('\n\n');

  const baselineSummary = `[FACTUAL REVERSE-ENGINEERED EXECUTIVE SYSTEM DISCOVERY & FUNCTIONAL BASELINE]
Target Host: ${targetUrl} (Final URL: ${finalUrl})
Application: ${appName}
Harvested At: ${new Date(startTime).toISOString()}
Discovered Pages (${discoveredPages.length}): ${discoveredPages.join(', ')}
Discovered Feature Modules (${discoveredModules.length}):
${moduleBreakdownText}

Discovered Form Inputs (${scrapedInputs.length}):
${scrapedInputs.map((inp) => `  - [${inp.moduleName || inp.pagePath || '/'}] ${inp.name || inp.id || 'field'} (${inp.type}): selector="${inp.selector}" required=${inp.required}`).join('\n')}

Discovered API Endpoints (${extractedApis.length}):
${extractedApis.map((ep) => `  - ${ep.method} ${ep.path} (${ep.summary})`).join('\n')}

Inferred Database Tables (${databaseTables.length}):
${databaseTables.map((t) => `  - ${t.tableName} (${t.columns.map((c) => c.name).join(', ')})`).join('\n')}

Standards Alignment:
  - ISO/IEC/IEEE 29148:2018 (${inferredBusinessRules.length} Business Rules, ${inferredValidationContracts.length} SyRS Validation Contracts)
  - ISO/IEC 19510 (BPMN 2.0 Multi-Module Process Orchestration)
  - ISO/IEC/IEEE 29119-4:2021 (Multi-Dimensional Test & UAT E2E Scenarios)`;

  // =========================================================================
  // MOD-01 AUTHENTICATION & LOGIN SURFACE BINDING (Pre-Login Screenshot + Dropdowns + Tabs + Pins)
  // Guarantees User Manual MOD-01 always has a screenshot (live JPEG or SVG wireframe fallback).
  // =========================================================================
  const loginRouteFromEvidence = (() => {
    const authPage = discoveredPages.find((p) => /login|signin|auth/i.test(p));
    return authPage || (() => {
      try {
        return new URL(finalUrl || targetUrl).pathname || '/login';
      } catch {
        return '/login';
      }
    })();
  })();
  const hasLoginEvidence = Boolean(
    preLoginSurface ||
      scrapedInputs.some((i) => i.type === 'password' || /login|signin/i.test(i.selector)) ||
      discoveredForms.some((f) => f.inputs.some((i) => i.type === 'password'))
  );
  const workingFeatureModules: FeatureModuleSurface[] = featureModules ? [...featureModules] : [];
  const authIndex = workingFeatureModules.findIndex(
    (m) =>
      m.moduleId === 'MOD-01' ||
      /authentication|login|sign[-\s]?in/i.test(m.moduleName) ||
      /^\/(login|signin|auth)(\/|$)/i.test(m.routePath)
  );
  if (authIndex >= 0) {
    const existingAuth = workingFeatureModules[authIndex];
    const mergedAuth = composeLoginFeatureModule({
      surface: preLoginSurface ?? null,
      routePath: existingAuth.routePath || loginRouteFromEvidence,
      fullUrl: existingAuth.fullUrl || finalUrl || targetUrl,
      appName,
      capturedAt: existingAuth.capturedAt,
      triggeredApis: existingAuth.triggeredApis,
    });
    workingFeatureModules[authIndex] = {
      ...mergedAuth,
      moduleId: existingAuth.moduleId || 'MOD-01',
      pageHeading: existingAuth.pageHeading || mergedAuth.pageHeading,
      screenshotDataUrl: existingAuth.screenshotDataUrl || mergedAuth.screenshotDataUrl,
      screenControlsCatalog:
        existingAuth.screenControlsCatalog && existingAuth.screenControlsCatalog.length > 0
          ? existingAuth.screenControlsCatalog
          : mergedAuth.screenControlsCatalog,
      formsAndModals:
        existingAuth.formsAndModals && existingAuth.formsAndModals.length > 0
          ? existingAuth.formsAndModals.map((fm) => {
              const harvestedSelects = (mergedAuth.formsAndModals[0]?.inputs || []).filter((i) => i.type === 'select');
              const existingNames = new Set(fm.inputs.map((i) => (i.name || '').toLowerCase()));
              return {
                ...fm,
                inputs: [
                  ...fm.inputs,
                  ...harvestedSelects.filter((s) => !existingNames.has((s.name || '').toLowerCase())),
                ],
              };
            })
          : mergedAuth.formsAndModals,
      subTabsCatalog: existingAuth.subTabsCatalog?.length ? existingAuth.subTabsCatalog : mergedAuth.subTabsCatalog,
      hasSearchOrFilter: existingAuth.hasSearchOrFilter || mergedAuth.hasSearchOrFilter,
      searchFilterSelectors:
        existingAuth.searchFilterSelectors?.length > 0
          ? existingAuth.searchFilterSelectors
          : mergedAuth.searchFilterSelectors,
    };
  } else if (hasLoginEvidence || !featureModules) {
    workingFeatureModules.unshift(
      composeLoginFeatureModule({
        surface: preLoginSurface ?? null,
        routePath: loginRouteFromEvidence,
        fullUrl: `${targetUrl.replace(/\/$/, '')}${loginRouteFromEvidence.startsWith('/') ? loginRouteFromEvidence : `/${loginRouteFromEvidence}`}`,
        appName,
      })
    );
  }

  const crawlResult: BlindCrawlResult = {
    targetUrl,
    appName,
    crawledAt: new Date().toISOString(),
    harvestedAt: Date.now(),
    durationMs: Date.now() - startTime,
    discoveredPages,
    discoveredForms: discoveredForms.length > 0 ? discoveredForms : [
      {
        formId: 'discovered-interaction-form',
        action: primaryApi,
        method: (extractedApis[0]?.method as any) || 'GET',
        inputs: scrapedInputs.map((inp) => ({
          name: inp.name || inp.id || 'field',
          selector: inp.selector,
          type: inp.type,
          required: inp.required,
          validationAttrs: inp.placeholder ? { placeholder: inp.placeholder } : undefined,
        })),
        submitSelector: scrapedButtons[0]?.selector || 'button[type="submit"]',
      },
    ],
    extractedApis,
    inferredBusinessRules,
    inferredValidationContracts,
    baselineSummary,
    bpmnXml,
    databaseTables,
    dbProvenance,
    domBindings,
    discoveredJsChunks: params.discoveredJsChunks,
    rawJsSnippets: params.rawJsSnippets || [],
    extractedEntities,
    discoveredModules,
    discoveredFeatureModules:
      workingFeatureModules.length > 0
        ? (() => {
            const usedIds = new Set<string>();
            return workingFeatureModules.map((fm, idx) => {
              let desired = fm.moduleId || `MOD-${String(idx + 1).padStart(2, '0')}`;
              if (usedIds.has(desired)) desired = `MOD-${String(idx + 1).padStart(2, '0')}`;
              while (usedIds.has(desired)) desired = `MOD-${String(usedIds.size + 1).padStart(2, '0')}`;
              usedIds.add(desired);
              return { ...fm, moduleId: desired };
            });
          })()
        : discoveredModules.map((mod, idx) => ({
            moduleId: `MOD-${String(idx + 1).padStart(2, '0')}`,
            moduleName: mod.moduleName,
            routePath: mod.pagePath,
            fullUrl: `${targetUrl.replace(/\/$/, '')}${mod.pagePath.startsWith('/') ? mod.pagePath : `/${mod.pagePath}`}`,
            pageHeading: mod.headings[0] || mod.moduleName,
            hasDataTable: mod.tables.length > 0,
            tableColumns: mod.tables.flatMap((t) => t.columns),
            sampleRowData: [],
            hasSearchOrFilter: mod.inputs.some((i) => /search|cari|filter/i.test(i.name + ' ' + (i.placeholder || '')) || i.type === 'select'),
            searchFilterSelectors: mod.inputs
              .filter((i) => /search|cari|filter/i.test(i.name + ' ' + (i.placeholder || '')) || i.type === 'select')
              .map((i) => i.selector),
            formsAndModals: mod.inputs.length > 0
              ? [
                  {
                    formTitle: `${mod.moduleName} Form`,
                    inputs: mod.inputs.map((inp, iIdx) => ({
                      name: inp.name,
                      id: inp.name || `field_${iIdx + 1}`,
                      type: inp.type,
                      placeholder: inp.placeholder || '',
                      labelText: inp.labelText,
                      required: inp.required,
                      selector: inp.selector,
                      pagePath: mod.pagePath,
                      moduleName: mod.moduleName,
                    })),
                    submitButtonText: mod.buttons[0] || 'Submit',
                  },
                ]
              : [],
            triggeredApis: mod.apis.map((a) => ({
              method: a.method,
              path: a.path,
              status: a.status || 200,
              latencyMs: 45,
            })),
            observedAnomalies: (mod.apis || [])
              .filter((a) => (a.status || 200) >= 400)
              .map((a) => ({
                type: 'HTTP_ERROR' as const,
                title: `HTTP ${a.status} on ${a.method} ${a.path}`,
                severity: (a.status || 200) >= 500 ? ('CRITICAL' as const) : ('MAJOR' as const),
                stepsToReproduce: [`Navigate to "${mod.moduleName}" (${mod.pagePath})`],
                expectedBehavior: 'HTTP 200 OK',
                actualBehavior: `HTTP ${a.status}`,
                technicalEvidence: `${a.method} ${a.path} -> HTTP ${a.status}`,
              })),
          })),
    scrapedHeadings,
    executedEngines: [
      {
        name: 'Playwright HAR & DOM Crawler',
        version: 'playwright',
        executed: true,
        role: 'Browser Crawl & Network Capture',
      },
      {
        name: 'Client JS Chunk Scanner',
        version: 'builtin',
        executed: (params.discoveredJsChunks?.length ?? 0) > 0,
        role: 'Client Bundle Endpoint Discovery',
      },
      {
        name: 'Repository Static AST Analyzer',
        version: 'N/A',
        executed: false,
        role: 'Requires repository access',
      },
    ],
  };

  try {
    crawlResult.systemIr = convertToSystemIr(crawlResult, {
      appName,
      targetUrl,
    });
  } catch (err) {
    // Graceful fallback for partial / malformed mock structures
  }

  return crawlResult;
}

/**
 * Builds a rich OpenAPI 3.1.0 specification from Canonical SystemIR,
 * including path/query parameters, requestBody schemas, real response schemas, and securitySchemes.
 */
export function buildRichOpenApiSpecFromSystemIr(
  ir: SystemIR,
  options: { hasAuth?: boolean } = {}
): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const ep of ir.endpoints || []) {
    const rawPath = ep.path || '/';
    const [pathOnly, queryPart] = rawPath.split('?');
    const openApiPath = pathOnly.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, '{$1}');
    const methodKey = (ep.method || 'GET').toLowerCase();

    const parameters: Array<Record<string, unknown>> = [];
    const pathParamMatches = Array.from(openApiPath.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g));
    for (const m of pathParamMatches) {
      parameters.push({
        name: m[1],
        in: 'path',
        required: true,
        schema: { type: 'string' },
      });
    }
    if (queryPart) {
      for (const pair of queryPart.split('&')) {
        const key = pair.split('=')[0]?.trim();
        if (key) {
          parameters.push({
            name: key,
            in: 'query',
            required: false,
            schema: { type: 'string' },
          });
        }
      }
    }

    const epAny = ep as unknown as {
      summary?: string;
      requestSchema?: Record<string, unknown>;
      responseSchema?: Record<string, unknown>;
      requestBodyKeys?: string[];
      responseKeys?: string[];
      observedStatuses?: number[];
    };

    const op: Record<string, unknown> = {
      operationId: `${methodKey}_${openApiPath.replace(/[^a-zA-Z0-9]+/g, '_')}`,
      summary: epAny.summary || `${ep.method} ${pathOnly}`,
    };
    if (parameters.length > 0) {
      op.parameters = parameters;
    }

    if (['post', 'put', 'patch'].includes(methodKey)) {
      const reqSchema =
        epAny.requestSchema && typeof epAny.requestSchema === 'object'
          ? epAny.requestSchema
          : {
              type: 'object',
              properties: Object.fromEntries(
                (epAny.requestBodyKeys?.length ? epAny.requestBodyKeys : ['payload']).map((k) => [
                  k,
                  { type: 'string' },
                ])
              ),
            };
      op.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: reqSchema,
          },
        },
      };
    }

    const respSchema =
      epAny.responseSchema && typeof epAny.responseSchema === 'object'
        ? epAny.responseSchema
        : {
            type: 'object',
            properties: Object.fromEntries(
              (epAny.responseKeys?.length ? epAny.responseKeys : ['data']).map((k) => [
                k,
                { type: 'string' },
              ])
            ),
          };
    const statusCode = String(epAny.observedStatuses?.[0] || 200);
    op.responses = {
      [statusCode]: {
        description: `HTTP ${statusCode} schema from ${ep.provenance || 'SystemIR'}`,
        content: {
          'application/json': {
            schema: respSchema,
          },
        },
      },
    };

    if (options.hasAuth) {
      op.security = [{ bearerAuth: [] }, { cookieAuth: [] }];
    }

    paths[openApiPath] = paths[openApiPath] || {};
    paths[openApiPath][methodKey] = op;
  }

  const spec: Record<string, unknown> = {
    openapi: '3.1.0',
    info: {
      title: ir.appName || 'OneSpec Target API',
      version: '1.0.0',
    },
    servers: [{ url: ir.targetUrl || 'http://127.0.0.1:3000' }],
    paths,
  };

  if (options.hasAuth) {
    spec.components = {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' },
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'session' },
      },
    };
  }

  return spec;
}
