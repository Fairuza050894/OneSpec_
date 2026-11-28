/**
 * ONESPEC SDLC STUDIO — CANONICAL SYSTEM IR CONVERTER
 * 
 * Standards & Compliance:
 * - ISO/IEC/IEEE 29148:2018 (Requirements Engineering & System Decomposition)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Documentation & Traceability)
 * - ISO/IEC 25010:2023 (System Quality & Data Integrity)
 * 
 * Purpose:
 * Transforms raw crawl outputs (BlindCrawlResult, DeepSpaHarvester results) into
 * the canonical, deterministic SystemIR schema with strict Evidence Provenance tags,
 * route parameterization, modular deduplication, and separation of physical database tables
 * from inferred API payload models.
 */

import type {
  BlindCrawlResult,
  FeatureModuleSurface,
  CrawledModuleSummary,
  DatabaseErdTable,
  DiscoveredApiEndpoint,
  ValidationRuleContract,
} from '@/types/sdlc';
import {
  SystemIR,
  SystemIrModule,
  SystemIrEndpoint,
  SystemIrEntity,
  SystemIrValidationRule,
  SystemIrControl,
  SystemIrSubState,
  SystemIrField,
  EvidenceProvenance,
  isSystemIr,
} from '@/types/systemIr';
import { parameterizeRoutePath } from './navigation';
import { isNoiseUiControlOrInternalId, NoiseRules } from '@/lib/noiseFilter';
import { formatHumanFieldLabel } from './domHarvest';
import { canonicalizeAndReindexEndpoints } from '@/lib/endpointCanonicalizer';

export interface SystemIrConversionOptions {
  appName?: string;
  targetUrl?: string;
  noiseRules?: NoiseRules;
  defaultProvenance?: EvidenceProvenance;
}

/**
 * Extracts and parameterizes canonical feature modules from crawl results,
 * deduplicating concrete URL paths into parameterized route modules.
 */
export function extractSystemIrModules(
  result: BlindCrawlResult,
  noiseRules?: NoiseRules,
  defaultProvenance: EvidenceProvenance = 'DEEP_SPA_CRAWL'
): { modules: SystemIrModule[]; globalNavControls: SystemIrControl[] } {
  const globalNavControls: SystemIrControl[] = [];
  const moduleGroups = new Map<
    string,
    {
      canonicalRoute: string;
      names: Set<string>;
      rawRoutes: Set<string>;
      summaries: Set<string>;
      primaryControls: Map<string, SystemIrControl>;
      subStates: Map<string, SystemIrSubState>;
      screenshots: string[];
      anomalies: any[];
    }
  >();

  const getOrCreateGroup = (rawPath: string, preferredName?: string) => {
    const canonical = parameterizeRoutePath(rawPath || '/');
    let group = moduleGroups.get(canonical);
    if (!group) {
      group = {
        canonicalRoute: canonical,
        names: new Set(),
        rawRoutes: new Set(),
        summaries: new Set(),
        primaryControls: new Map(),
        subStates: new Map(),
        screenshots: [],
        anomalies: [],
      };
      moduleGroups.set(canonical, group);
    }
    if (rawPath) group.rawRoutes.add(rawPath);
    if (preferredName && preferredName.trim()) group.names.add(preferredName.trim());
    return group;
  };

  // 1. Process FeatureModuleSurfaces (rich deep crawl output)
  const featureSurfaces: FeatureModuleSurface[] =
    result.discoveredFeatureModules || result.featureModules || [];

  for (const fm of featureSurfaces) {
    const route = fm.routePath || fm.fullUrl || '/';
    const group = getOrCreateGroup(route, fm.moduleName || fm.pageHeading);
    if (fm.pageHeading) group.summaries.add(fm.pageHeading);
    if (fm.screenshotDataUrl) group.screenshots.push(fm.screenshotDataUrl);
    if (fm.observedAnomalies && Array.isArray(fm.observedAnomalies)) group.anomalies.push(...fm.observedAnomalies);

    // Sub-tabs -> Sub-states
    if (fm.subTabsCatalog && Array.isArray(fm.subTabsCatalog)) {
      for (const tab of fm.subTabsCatalog) {
        const subId = `SUB-TAB-${tab.tabName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        if (!group.subStates.has(subId)) {
          group.subStates.set(subId, {
            subStateId: subId,
            type: 'TAB',
            name: tab.tabName,
            triggerSelector: `[role="tab"]:has-text("${tab.tabName}")`,
            associatedControls: [],
            provenance: defaultProvenance,
          });
        }
      }
    }

    // Forms and Modals -> Sub-states and Controls
    if (fm.formsAndModals && Array.isArray(fm.formsAndModals)) {
      for (const f of fm.formsAndModals) {
        const subId = `SUB-MODAL-${(f.formTitle || 'modal').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        const associatedCtrlIds: string[] = [];

        if (f.inputs && Array.isArray(f.inputs)) {
          for (const inp of f.inputs) {
            const rawLabel = inp.name || inp.labelText || inp.selector;
            if (isNoiseUiControlOrInternalId(rawLabel, noiseRules)) continue;
            const ctrlId = `CTRL-${(inp.name || 'inp').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
            associatedCtrlIds.push(ctrlId);
            if (!group.primaryControls.has(ctrlId)) {
              group.primaryControls.set(ctrlId, {
                controlId: ctrlId,
                selector: inp.selector,
                stableSelector: inp.selector,
                category: inp.type === 'select' ? 'SELECT' : 'INPUT_FIELD',
                semanticIntent: 'USER_INPUT',
                label: formatHumanFieldLabel(inp.name, inp.placeholder, inp.labelText, inp.type),
                htmlType: inp.type,
                required: inp.required,
                isMainContent: true,
                provenance: defaultProvenance,
              });
            }
          }
        }

        if (f.submitButtonText) {
          const submitCtrlId = `CTRL-SUBMIT-${f.submitButtonText.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          associatedCtrlIds.push(submitCtrlId);
          if (!group.primaryControls.has(submitCtrlId)) {
            group.primaryControls.set(submitCtrlId, {
              controlId: submitCtrlId,
              selector: `button:has-text("${f.submitButtonText}")`,
              stableSelector: `role=button[name="${f.submitButtonText}"]`,
              category: 'SUBMIT',
              semanticIntent: 'DATA_MUTATION',
              label: f.submitButtonText,
              isMainContent: true,
              provenance: defaultProvenance,
            });
          }
        }

        if (!group.subStates.has(subId)) {
          group.subStates.set(subId, {
            subStateId: subId,
            type: 'MODAL',
            name: f.formTitle || 'Dialog Form',
            triggerSelector: f.triggerButtonText ? `button:has-text("${f.triggerButtonText}")` : 'button',
            associatedControls: associatedCtrlIds,
            provenance: defaultProvenance,
          });
        }
      }
    }

    // Screen controls catalog
    if (fm.screenControlsCatalog && Array.isArray(fm.screenControlsCatalog)) {
      for (const sc of fm.screenControlsCatalog) {
        const scLabel = sc.controlName || sc.availableOptionsOrSample || 'Control';
        const isChrome =
          sc.controlType === 'MENU_NAVIGATION' ||
          sc.screenLocation === 'Header Atas' ||
          sc.screenLocation === 'Sidebar Kiri' ||
          isNoiseUiControlOrInternalId(scLabel, noiseRules);

        if (isChrome) {
          globalNavControls.push({
            controlId: sc.controlId || `NAV-${sc.controlType.toLowerCase()}-${scLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            selector: `text="${scLabel}"`,
            stableSelector: `role=link[name="${scLabel}"]`,
            category: 'LINK',
            semanticIntent: 'NAVIGATION',
            label: scLabel,
            isMainContent: false,
            provenance: defaultProvenance,
          });
          continue;
        }

        const ctrlId = sc.controlId || `CTRL-${sc.controlType.toLowerCase()}-${scLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        if (!group.primaryControls.has(ctrlId)) {
          const cat = sc.controlType === 'PRIMARY_ACTION_BUTTON'
            ? 'BUTTON'
            : sc.controlType === 'FILTER_CONTROL'
            ? 'SELECT'
            : sc.controlType === 'SEARCH_INPUT'
            ? 'INPUT_FIELD'
            : 'BUTTON';

          const intent = sc.controlType === 'PRIMARY_ACTION_BUTTON'
            ? 'DATA_MUTATION'
            : sc.controlType === 'FILTER_CONTROL' || sc.controlType === 'SEARCH_INPUT'
            ? 'FILTER'
            : 'USER_INPUT';

          group.primaryControls.set(ctrlId, {
            controlId: ctrlId,
            selector: `text="${scLabel}"`,
            stableSelector: `role=button[name="${scLabel}"]`,
            category: cat,
            semanticIntent: intent,
            label: scLabel,
            isMainContent: true,
            provenance: defaultProvenance,
          });
        }
      }
    }
  }

  // 2. Process CrawledModuleSummaries
  const crawledSummaries: CrawledModuleSummary[] = result.discoveredModules || [];
  for (const cs of crawledSummaries) {
    const group = getOrCreateGroup(cs.pagePath || '/', cs.moduleName);
    for (const h of cs.headings) group.summaries.add(h);

    for (const inp of cs.inputs) {
      if (isNoiseUiControlOrInternalId(inp.name || inp.labelText, noiseRules)) continue;
      const ctrlId = `CTRL-${(inp.name || 'input').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (!group.primaryControls.has(ctrlId)) {
        group.primaryControls.set(ctrlId, {
          controlId: ctrlId,
          selector: inp.selector,
          stableSelector: inp.selector,
          category: inp.type === 'select' ? 'SELECT' : 'INPUT_FIELD',
          semanticIntent: 'USER_INPUT',
          label: inp.labelText || formatHumanFieldLabel(inp.name, inp.placeholder, undefined, inp.type),
          placeholder: inp.placeholder,
          htmlType: inp.type,
          required: inp.required,
          isMainContent: true,
          provenance: defaultProvenance,
        });
      }
    }

    for (const btnText of cs.buttons) {
      if (isNoiseUiControlOrInternalId(btnText, noiseRules)) {
        globalNavControls.push({
          controlId: `NAV-BTN-${btnText.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          selector: `button:has-text("${btnText}")`,
          stableSelector: `role=button[name="${btnText}"]`,
          category: 'BUTTON',
          semanticIntent: 'NAVIGATION',
          label: btnText,
          isMainContent: false,
          provenance: defaultProvenance,
        });
        continue;
      }
      const ctrlId = `CTRL-BTN-${btnText.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (!group.primaryControls.has(ctrlId)) {
        group.primaryControls.set(ctrlId, {
          controlId: ctrlId,
          selector: `button:has-text("${btnText}")`,
          stableSelector: `role=button[name="${btnText}"]`,
          category: 'BUTTON',
          semanticIntent: 'DATA_MUTATION',
          label: btnText,
          isMainContent: true,
          provenance: defaultProvenance,
        });
      }
    }

    for (const tabText of cs.tabs) {
      const subId = `SUB-TAB-${tabText.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (!group.subStates.has(subId)) {
        group.subStates.set(subId, {
          subStateId: subId,
          type: 'TAB',
          name: tabText,
          triggerSelector: `[role="tab"]:has-text("${tabText}")`,
          associatedControls: [],
          provenance: defaultProvenance,
        });
      }
    }
  }

  // 3. Process discoveredPages fallback if moduleGroups is sparse
  if (result.discoveredPages && result.discoveredPages.length > 0) {
    for (const pageUrl of result.discoveredPages) {
      getOrCreateGroup(pageUrl);
    }
  }

  // Ensure root / fallback module exists if empty
  if (moduleGroups.size === 0) {
    getOrCreateGroup('/', 'Dashboard Utama');
  }

  // 4. Construct sorted final SystemIrModule list
  const modules: SystemIrModule[] = [];
  let modIdx = 1;

  for (const [canonicalRoute, group] of moduleGroups.entries()) {
    const moduleId = `MOD-${String(modIdx++).padStart(2, '0')}`;
    
    // Determine friendly name
    let friendlyName = Array.from(group.names)[0];
    if (!friendlyName || friendlyName === canonicalRoute) {
      const cleanSegments = canonicalRoute
        .replace(/^[/#]+/, '')
        .split('/')
        .filter((s) => Boolean(s) && !s.startsWith(':'));
      if (cleanSegments.length > 0) {
        friendlyName = cleanSegments
          .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
          .join(' ');
      } else {
        friendlyName = 'Dashboard Utama';
      }
    }

    const rawList = Array.from(group.rawRoutes);
    if (rawList.length === 0) rawList.push(canonicalRoute);

    const summaryText =
      Array.from(group.summaries)[0] ||
      `Modul fitur untuk ${friendlyName} (${canonicalRoute})`;

    modules.push({
      moduleId,
      name: friendlyName,
      routePath: canonicalRoute,
      rawRoutePaths: rawList,
      summary: summaryText,
      primaryControls: Array.from(group.primaryControls.values()),
      subStates: Array.from(group.subStates.values()),
      verifiedScreenshot: group.screenshots[0],
      anomalies: group.anomalies.length > 0 ? group.anomalies : undefined,
      endpoints: [],
      entities: [],
      provenance: defaultProvenance,
    });
  }

  return { modules, globalNavControls };
}

/**
 * Extracts and parameterizes unique API endpoints from crawl results.
 */
export function extractSystemIrEndpoints(
  result: BlindCrawlResult,
  modules: SystemIrModule[]
): SystemIrEndpoint[] {
  const endpointMap = new Map<string, {
    canonicalKey: string;
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'HEAD';
    path: string;
    rawUrls: Set<string>;
    triggerControlId?: string;
    triggerAction?: string;
    requestSchema?: Record<string, unknown>;
    responseSchema?: Record<string, unknown>;
    authRequired: boolean;
    sourceLocation?: string;
    statusCodes: Set<number>;
    provenance: EvidenceProvenance;
  }>();

  const rawApis: DiscoveredApiEndpoint[] = result.extractedApis || [];
  const apis: DiscoveredApiEndpoint[] = canonicalizeAndReindexEndpoints(rawApis);

  for (const api of apis) {
    const rawPath = api.path || '/';
    const canonicalPath = parameterizeRoutePath(rawPath);
    const method = (api.method || 'GET').toUpperCase() as SystemIrEndpoint['method'];
    const key = `${method} ${canonicalPath}`;

    let ep = endpointMap.get(key);
    if (!ep) {
      ep = {
        canonicalKey: key,
        method,
        path: canonicalPath,
        rawUrls: new Set(),
        triggerControlId: undefined,
        triggerAction: api.triggerAction || api.triggerPhase || 'INITIAL_LOAD',
        requestSchema: (api.requestBodySchema as Record<string, unknown>) || undefined,
        responseSchema: (api.responseSchemas || api.responseSchema as Record<string, unknown>) || undefined,
        authRequired: Boolean(api.authRequired),
        sourceLocation: api.controllerPath ? `${api.controllerPath}:${api.lineNumber || 1}` : undefined,
        statusCodes: new Set(),
        provenance: 'NETWORK_XHR_INTERCEPT',
      };
      endpointMap.set(key, ep);
    }

    if (rawPath) ep.rawUrls.add(rawPath);
    if (api.requestBodySchema && !ep.requestSchema) ep.requestSchema = api.requestBodySchema as any;
    if ((api.responseSchemas || api.responseSchema) && !ep.responseSchema) {
      ep.responseSchema = (api.responseSchemas || api.responseSchema) as any;
    }
  }

  // Construct final SystemIrEndpoint list
  const endpoints: SystemIrEndpoint[] = [];
  let epIdx = 1;

  for (const ep of endpointMap.values()) {
    const endpointId = `EP-${String(epIdx++).padStart(2, '0')}`;

    // Link to module if route matches or is prefix
    let linkedModuleId: string | undefined;
    for (const mod of modules) {
      if (mod.rawRoutePaths.some((rp) => ep.path.startsWith(rp) || ep.rawUrls.has(rp))) {
        linkedModuleId = mod.moduleId;
        mod.endpoints.push(endpointId);
        break;
      }
    }

    endpoints.push({
      endpointId,
      method: ep.method,
      path: ep.path,
      rawUrls: Array.from(ep.rawUrls),
      triggerControlId: ep.triggerControlId,
      triggerAction: ep.triggerAction,
      requestSchema: ep.requestSchema,
      responseSchema: ep.responseSchema,
      authRequired: ep.authRequired,
      sourceLocation: ep.sourceLocation,
      moduleId: linkedModuleId,
      statusCodes: ep.statusCodes.size > 0 ? Array.from(ep.statusCodes) : [200],
      provenance: ep.provenance,
    });
  }

  return endpoints;
}

/**
 * Extracts data model entities, strictly separating physical database tables
 * from inferred API payload models.
 */
export function extractSystemIrEntities(
  result: BlindCrawlResult,
  modules: SystemIrModule[]
): SystemIrEntity[] {
  const entities: SystemIrEntity[] = [];
  let entIdx = 1;

  // 1. Physical Database Tables (DB_CATALOG_LIVE / ORM_MIGRATION_AST)
  const physicalTables: DatabaseErdTable[] = result.databaseTables || [];
  for (const table of physicalTables) {
    const entityId = `ENT-DB-${String(entIdx++).padStart(2, '0')}`;
    const fields: SystemIrField[] = (table.columns || []).map((col) => ({
      name: col.name,
      type: col.type || 'VARCHAR',
      nullable: Boolean(col.isNullable),
      primaryKey: Boolean(col.isPrimaryKey || table.primaryKeys?.includes(col.name)),
      foreignKey: Boolean(col.isForeignKey || col.foreignKeyTarget),
      references: col.foreignKeyTarget
        ? {
            entity: col.foreignKeyTarget.table,
            field: col.foreignKeyTarget.column,
          }
        : undefined,
    }));

    // Find linked modules matching table name
    const associatedModuleIds: string[] = [];
    const tblLower = table.tableName.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const mod of modules) {
      const modLower = mod.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const routeLower = mod.routePath.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (modLower.includes(tblLower) || tblLower.includes(modLower) || routeLower.includes(tblLower)) {
        associatedModuleIds.push(mod.moduleId);
        mod.entities.push(entityId);
      }
    }

    const prov = table.provenance || (table.kind === 'API_PAYLOAD_MODEL' ? 'INFERRED' : 'DB_CATALOG_LIVE');
    const entityKind = table.kind === 'API_PAYLOAD_MODEL' ? 'API_PAYLOAD_MODEL' : 'PHYSICAL_DB_TABLE';
    const source =
      prov === 'INFERRED' || prov === 'INFERRED_HAR' || entityKind === 'API_PAYLOAD_MODEL'
        ? 'INFERRED_HAR'
        : prov === 'ORM_MIGRATION_AST'
        ? 'ORM_MIGRATION_AST'
        : 'DB_CATALOG_LIVE';

    entities.push({
      entityId,
      name: table.tableName,
      kind: entityKind,
      source,
      fields,
      primaryKeys: table.primaryKeys || [],
      rowCountEstimate: table.rowCountEstimate,
      associatedModuleIds,
      provenance: prov,
    });
  }

  // 2. Inferred API Payload Models (INFERRED_HAR)
  // Check extractedApis response schemas or extractedEntities
  const payloadModelCandidates = new Map<string, Record<string, unknown>>();

  if (result.extractedEntities && Array.isArray(result.extractedEntities)) {
    for (const ee of result.extractedEntities) {
      if (ee.entityName && ee.attributes) {
        payloadModelCandidates.set(ee.entityName, ee.attributes);
      }
    }
  }

  // Infer models from non-empty JSON schemas in extracted APIs
  if (result.extractedApis) {
    for (const api of result.extractedApis) {
      const schema = api.responseSchema || api.responseSchemas;
      if (schema && typeof schema === 'object' && Object.keys(schema).length > 0) {
        const segs = api.path.split('/').filter(Boolean);
        const modelName = `${segs[segs.length - 1] || 'resource'}PayloadModel`;
        if (!payloadModelCandidates.has(modelName)) {
          payloadModelCandidates.set(modelName, schema);
        }
      }
    }
  }

  for (const [modelName, schema] of payloadModelCandidates.entries()) {
    const entityId = `ENT-API-${String(entIdx++).padStart(2, '0')}`;
    const fields: SystemIrField[] = [];

    const properties = (schema.properties as Record<string, any>) || schema;
    if (typeof properties === 'object') {
      for (const [fieldName, fieldDef] of Object.entries(properties)) {
        const fType = typeof fieldDef === 'object' && fieldDef && 'type' in fieldDef
          ? String((fieldDef as any).type)
          : typeof fieldDef;
        fields.push({
          name: fieldName,
          type: fType || 'string',
          nullable: true,
          primaryKey: fieldName === 'id' || fieldName === '_id',
        });
      }
    }

    entities.push({
      entityId,
      name: modelName,
      kind: 'API_PAYLOAD_MODEL',
      source: 'INFERRED_HAR',
      fields,
      associatedModuleIds: [],
      provenance: 'INFERRED_HAR',
    });
  }

  return entities;
}

/**
 * Extracts and filters validation rules, ensuring all rules pass noise filters.
 */
export function extractSystemIrValidationRules(
  result: BlindCrawlResult,
  noiseRules?: NoiseRules
): SystemIrValidationRule[] {
  const rules: SystemIrValidationRule[] = [];
  const contracts: ValidationRuleContract[] = result.inferredValidationContracts || [];
  const seen = new Set<string>();
  let vrIdx = 1;

  for (const c of contracts) {
    const fieldName = c.fieldName || (c as any).field || '';
    const constraintExpr = c.constraintExpression || (c as any).constraintExpr || '';
    if (isNoiseUiControlOrInternalId(fieldName, noiseRules)) continue;
    if (isNoiseUiControlOrInternalId(constraintExpr, noiseRules)) continue;

    const key = `${fieldName}::${constraintExpr}`;
    if (seen.has(key)) continue;
    seen.add(key);

    rules.push({
      ruleId: `VR-${String(vrIdx++).padStart(2, '0')}`,
      field: fieldName,
      constraintExpr,
      errorMessage: c.exactUiErrorString || c.errorCode,
      httpStatus: c.httpStatus,
      provenance: 'PLAYWRIGHT_DOM_CRAWL',
    });
  }

  return rules;
}

/**
 * Main Entry Point: Converts any BlindCrawlResult into a Canonical SystemIR.
 */
export function convertToSystemIr(
  result: BlindCrawlResult,
  options?: SystemIrConversionOptions
): SystemIR {
  const appName = options?.appName || result.appName || 'Enterprise Application';
  const targetUrl = options?.targetUrl || result.targetUrl || 'http://localhost:3000';
  const noiseRules = options?.noiseRules;
  const defaultProvenance = options?.defaultProvenance || 'DEEP_SPA_CRAWL';

  const { modules, globalNavControls } = extractSystemIrModules(result, noiseRules, defaultProvenance);
  const endpoints = extractSystemIrEndpoints(result, modules);
  const entities = extractSystemIrEntities(result, modules);
  const validationRules = extractSystemIrValidationRules(result, noiseRules);

  const physicalTablesCount = entities.filter((e) => e.kind === 'PHYSICAL_DB_TABLE').length;
  const apiPayloadModelsCount = entities.filter((e) => e.kind === 'API_PAYLOAD_MODEL').length;
  const totalPrimaryControls = modules.reduce((sum, m) => sum + m.primaryControls.length, 0);

  const systemIr: SystemIR = {
    version: '1.0.0',
    appName,
    targetUrl,
    capturedAt: result.crawledAt || new Date().toISOString(),
    modules,
    endpoints,
    entities,
    validationRules,
    globalNavControls: globalNavControls.length > 0 ? globalNavControls : undefined,
    stats: {
      totalModules: modules.length,
      totalEndpoints: endpoints.length,
      totalPhysicalTables: physicalTablesCount,
      totalApiPayloadModels: apiPayloadModelsCount,
      totalValidationRules: validationRules.length,
      totalPrimaryControls,
    },
  };

  if (!isSystemIr(systemIr)) {
    throw new Error('Generated representation failed SystemIR structural validation.');
  }

  return systemIr;
}
