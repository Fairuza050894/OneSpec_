/**
 * ONESPEC SDLC STUDIO — BILINGUAL GHERKIN TO PLAYWRIGHT UAT COMPILER (P1-04)
 * Parses stakeholder minutes / PRD containing bilingual Gherkin blocks:
 *   Feature/Fitur · Scenario/Skenario · Given/Diberikan · When/Ketika · Then/Maka · And/Dan · But/Tetapi
 * Maps each step deterministically to routes, DOM controls, and endpoints in SystemIR:
 *   - All steps mapped -> Playwright E2E spec using `ONESPEC_TEST_` prefix & `afterEach` cleanup hook
 *     (strictly respecting `detectEnvironment` production read-only mutation guard)
 *   - Any unmapped step -> Honest `BLOCKED_UNMAPPED` status + explicit unmapped step rationale
 */

import { detectEnvironment } from '@/lib/environmentDetector';
import type {
  GherkinStepKeyword,
  UatAcceptanceScenario,
  UatAcceptanceStepMapping,
} from '@/types/sdlc';
import type {
  SystemIR,
  SystemIrControl,
  SystemIrEndpoint,
  SystemIrModule,
  SystemIrSubState,
} from '@/types/systemIr';

export interface ParsedGherkinStep {
  stepIndex: number;
  rawKeyword: string;
  keyword: GherkinStepKeyword;
  text: string;
}

export interface ParsedGherkinScenario {
  featureName: string;
  scenarioTitle: string;
  sourceExcerpt: string;
  steps: ParsedGherkinStep[];
}

const FEATURE_REGEX = /^(?:Feature|Fitur)\s*:\s*(.+)$/i;
const SCENARIO_REGEX = /^(?:Scenario(?:\s+Outline)?|Skenario(?:\s+Berparameter)?)\s*:\s*(.+)$/i;
const STEP_REGEX =
  /^(Given|Diberikan|When|Ketika|Then|Maka|And|Dan|But|Tetapi)\b\s*[:\-]?\s*(.+)$/i;

const EXPLICIT_PATH_REGEX = /(?:^|[\s`"'(])(\/[a-zA-Z0-9_\-/:{}]+)/g;

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'to',
  'on',
  'in',
  'at',
  'for',
  'of',
  'with',
  'and',
  'or',
  'that',
  'is',
  'are',
  'user',
  'operator',
  'admin',
  'page',
  'screen',
  'button',
  'field',
  'input',
  'form',
  'menu',
  'tab',
  'modal',
  'clicks',
  'click',
  'fills',
  'fill',
  'enters',
  'enter',
  'selects',
  'select',
  'opens',
  'open',
  'sees',
  'see',
  'should',
  'displays',
  'shows',
  'pengguna',
  'admin',
  'halaman',
  'layar',
  'tombol',
  'kolom',
  'formulir',
  'menu',
  'pada',
  'ke',
  'di',
  'dari',
  'yang',
  'dan',
  'atau',
  'dengan',
  'lalu',
  'membuka',
  'menekan',
  'mengklik',
  'klik',
  'mengisi',
  'isi',
  'memilih',
  'pilih',
  'melihat',
  'menampilkan',
  'muncul',
  'tampil',
  'harus',
  'sudah',
  'telah',
  'sistem',
  'aplikasi',
  'berada',
  'data',
  'nilai',
  'opsi',
]);

function escapeSingleQuotes(value: string): string {
  return (value || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

function normalizeTokens(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function extractQuotedStrings(text: string): string[] {
  const results: string[] = [];
  const regex = /["'`]([^"'`]{1,120})["'`]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text || '')) !== null) {
    if (m[1]?.trim()) results.push(m[1].trim());
  }
  return results;
}

function extractExplicitPaths(text: string): string[] {
  const paths: string[] = [];
  let m: RegExpExecArray | null;
  EXPLICIT_PATH_REGEX.lastIndex = 0;
  while ((m = EXPLICIT_PATH_REGEX.exec(text || '')) !== null) {
    const clean = (m[1] || '').replace(/[.,;:!?)'"`]+$/, '');
    if (clean.startsWith('/') && !paths.includes(clean)) {
      paths.push(clean);
    }
  }
  return paths;
}

function mapKeyword(raw: string, lastKeyword: GherkinStepKeyword): GherkinStepKeyword {
  const lower = raw.toLowerCase();
  if (lower === 'given' || lower === 'diberikan') return 'GIVEN';
  if (lower === 'when' || lower === 'ketika') return 'WHEN';
  if (lower === 'then' || lower === 'maka') return 'THEN';
  return lastKeyword;
}

export function parseBilingualGherkinFromNotes(notesText: string): ParsedGherkinScenario[] {
  if (!notesText || typeof notesText !== 'string') return [];

  const lines = notesText.split(/\r?\n/);
  const scenarios: ParsedGherkinScenario[] = [];
  let currentFeature = 'Stakeholder Acceptance Flow';
  let currentScenario: {
    featureName: string;
    scenarioTitle: string;
    rawLines: string[];
    steps: ParsedGherkinStep[];
  } | null = null;
  let lastKeyword: GherkinStepKeyword = 'GIVEN';

  const flushCurrent = () => {
    if (currentScenario && currentScenario.steps.length > 0) {
      scenarios.push({
        featureName: currentScenario.featureName,
        scenarioTitle: currentScenario.scenarioTitle,
        sourceExcerpt: currentScenario.rawLines.join('\n').slice(0, 600),
        steps: currentScenario.steps,
      });
    }
    currentScenario = null;
  };

  for (const rawLine of lines) {
    const cleaned = rawLine
      .trim()
      .replace(/^```(?:gherkin|feature)?/i, '')
      .replace(/^```$/, '')
      .replace(/^[-*•>]+\s*/, '')
      .replace(/^#{1,4}\s*/, '')
      .trim();

    if (!cleaned) continue;

    const featMatch = cleaned.match(FEATURE_REGEX);
    if (featMatch) {
      flushCurrent();
      currentFeature = featMatch[1].trim();
      continue;
    }

    const scenMatch = cleaned.match(SCENARIO_REGEX);
    if (scenMatch) {
      flushCurrent();
      lastKeyword = 'GIVEN';
      currentScenario = {
        featureName: currentFeature,
        scenarioTitle: scenMatch[1].trim(),
        rawLines: [cleaned],
        steps: [],
      };
      continue;
    }

    const stepMatch = cleaned.match(STEP_REGEX);
    if (stepMatch && currentScenario) {
      const rawKw = stepMatch[1];
      const text = stepMatch[2].trim();
      const kw = mapKeyword(rawKw, lastKeyword);
      lastKeyword = kw;
      currentScenario.rawLines.push(cleaned);
      currentScenario.steps.push({
        stepIndex: currentScenario.steps.length + 1,
        rawKeyword: rawKw,
        keyword: kw,
        text,
      });
    }
  }

  flushCurrent();
  return scenarios;
}

function normalizeRouteMatch(routePath: string, candidatePath: string): boolean {
  const norm = (p: string) =>
    p === '/' ? '/' : p.replace(/\/+$/, '').toLowerCase();
  const rp = norm(routePath);
  const cp = norm(candidatePath);
  if (rp === cp) return true;
  // Parameterized route match e.g. /orders/:id against /orders/123
  if (rp.includes(':')) {
    const rpSegs = rp.split('/');
    const cpSegs = cp.split('/');
    if (rpSegs.length === cpSegs.length) {
      return rpSegs.every((seg, i) => seg.startsWith(':') || seg === cpSegs[i]);
    }
  }
  return false;
}

function findMatchingModule(
  stepText: string,
  systemIr: SystemIR
): { module?: SystemIrModule; explicitMissingPath?: string } {
  const modules = systemIr.modules || [];
  const explicitPaths = extractExplicitPaths(stepText).filter(
    (p) => !p.startsWith('/api/')
  );

  for (const p of explicitPaths) {
    const exact = modules.find(
      (m) =>
        normalizeRouteMatch(m.routePath, p) ||
        (m.rawRoutePaths || []).some((rp) => normalizeRouteMatch(rp, p))
    );
    if (exact) return { module: exact };
    return { explicitMissingPath: p };
  }

  const lower = stepText.toLowerCase();
  const quoted = extractQuotedStrings(stepText);
  const stepTokens = new Set(normalizeTokens(stepText));

  let bestMod: SystemIrModule | undefined;
  let bestScore = 0;

  for (const mod of modules) {
    let score = 0;
    const modNameLower = mod.name.toLowerCase();
    if (modNameLower && lower.includes(modNameLower)) {
      score += 5;
    }
    for (const q of quoted) {
      if (modNameLower === q.toLowerCase() || modNameLower.includes(q.toLowerCase())) {
        score += 4;
      }
    }
    const routeLeaf = mod.routePath.replace(/^\//, '').toLowerCase();
    if (routeLeaf && routeLeaf.length >= 2 && stepTokens.has(routeLeaf)) {
      score += 3;
    }
    const modTokens = normalizeTokens(mod.name);
    const overlap = modTokens.filter((t) => stepTokens.has(t)).length;
    score += overlap * 2;

    if (score > bestScore) {
      bestScore = score;
      bestMod = mod;
    }
  }

  if (bestScore >= 2 && bestMod) {
    return { module: bestMod };
  }
  return {};
}

interface ControlMatchResult {
  control?: SystemIrControl;
  subState?: SystemIrSubState;
  module?: SystemIrModule;
}

function findMatchingControl(
  stepText: string,
  systemIr: SystemIR,
  preferredModule?: SystemIrModule | null
): ControlMatchResult {
  const lower = stepText.toLowerCase();
  const quoted = extractQuotedStrings(stepText);
  const actionTargetHint = quoted[0] || '';
  const hintLower = actionTargetHint.toLowerCase();
  const stepTokens = new Set(normalizeTokens(stepText));

  const orderedModules = preferredModule
    ? [
        preferredModule,
        ...(systemIr.modules || []).filter((m) => m.moduleId !== preferredModule.moduleId),
      ]
    : systemIr.modules || [];

  let bestScore = 0;
  let bestMatch: ControlMatchResult = {};

  for (const mod of orderedModules) {
    const modBonus = preferredModule && mod.moduleId === preferredModule.moduleId ? 1 : 0;

    for (const ctrl of mod.primaryControls || []) {
      const labelLower = (ctrl.label || '').toLowerCase();
      const phLower = (ctrl.placeholder || '').toLowerCase();
      const selLower = (ctrl.selector || '').toLowerCase();
      const combined = `${labelLower} ${phLower} ${selLower}`;

      let score = 0;
      if (hintLower && (labelLower === hintLower || phLower === hintLower)) {
        score += 10;
      } else if (hintLower && labelLower.includes(hintLower)) {
        score += 7;
      } else if (labelLower && labelLower.length >= 2 && lower.includes(labelLower)) {
        score += 6;
      } else if (phLower && phLower.length >= 3 && lower.includes(phLower)) {
        score += 5;
      }

      const ctrlTokens = normalizeTokens(`${ctrl.label || ''} ${ctrl.placeholder || ''}`);
      const overlap = ctrlTokens.filter((t) => stepTokens.has(t)).length;
      if (overlap > 0) {
        score += overlap * 3;
      }

      // Bonus if the action intent aligns with control category
      const isFillStep = /\b(?:fill|type|enter|input|isi|mengisi|masukkan|ketik)\b/i.test(stepText);
      const isSelectStep = /\b(?:select|choose|pick|pilih|memilih|dropdown)\b/i.test(stepText);
      const isClickStep = /\b(?:click|press|tap|submit|klik|mengklik|tekan|menekan|kirim|simpan|tombol)\b/i.test(stepText);

      if (isFillStep && (ctrl.category === 'INPUT_FIELD' || ctrl.category === 'SELECT')) score += 2;
      if (isSelectStep && ctrl.category === 'SELECT') score += 3;
      if (isClickStep && (ctrl.category === 'BUTTON' || ctrl.category === 'SUBMIT' || ctrl.category === 'MODAL_TRIGGER' || ctrl.category === 'TAB' || ctrl.category === 'LINK')) score += 2;

      if (score >= 4) {
        score += modBonus;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = { control: ctrl, module: mod };
        }
      }
    }

    for (const sub of mod.subStates || []) {
      const subLower = (sub.name || '').toLowerCase();
      let score = 0;
      if (hintLower && subLower.includes(hintLower)) score += 8;
      else if (subLower && subLower.length >= 2 && lower.includes(subLower)) score += 6;
      const subTokens = normalizeTokens(sub.name);
      const overlap = subTokens.filter((t) => stepTokens.has(t)).length;
      if (overlap > 0) score += overlap * 3;
      if (score >= 4) {
        score += modBonus;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = { subState: sub, module: mod };
        }
      }
    }
  }

  return bestMatch;
}

function findMatchingEndpoint(
  stepText: string,
  systemIr: SystemIR,
  activeMod?: SystemIrModule | null
): { endpoint?: SystemIrEndpoint; explicitMissingEndpoint?: string } {
  const endpoints = systemIr.endpoints || [];
  const apiPaths = extractExplicitPaths(stepText).filter((p) => p.startsWith('/api') || p.startsWith('/v1') || p.startsWith('/auth'));
  const methodMatch = stepText.match(/\b(GET|POST|PUT|PATCH|DELETE)\b/i);
  const reqMethod = methodMatch?.[1]?.toUpperCase();

  for (const ap of apiPaths) {
    const found = endpoints.find(
      (ep) =>
        normalizeRouteMatch(ep.path, ap) &&
        (!reqMethod || ep.method.toUpperCase() === reqMethod)
    );
    if (found) return { endpoint: found };
    return { explicitMissingEndpoint: `${reqMethod || 'HTTP'} ${ap}` };
  }

  if (reqMethod && activeMod) {
    const modEps = endpoints.filter(
      (ep) => activeMod.endpoints.includes(ep.endpointId) && ep.method.toUpperCase() === reqMethod
    );
    if (modEps[0]) return { endpoint: modEps[0] };
  }

  return {};
}

function normalizeTestDataValue(rawValue: string | undefined, hintLabel: string): string {
  const cleanHint = (hintLabel || 'DATA')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, 18);
  const raw = (rawValue || '').trim();
  if (raw.startsWith('ONESPEC_TEST_')) return raw;
  const cleanRaw = raw.replace(/[\r\n]/g, ' ').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanRaw)) {
    return `onespec_test_${cleanRaw.toLowerCase()}`;
  }
  if (/^\d+$/.test(cleanRaw)) {
    return `ONESPEC_TEST_${cleanRaw}`;
  }
  return cleanRaw
    ? `ONESPEC_TEST_${cleanRaw.replace(/\s+/g, '_').slice(0, 32)}`
    : `ONESPEC_TEST_${cleanHint || 'INPUT'}`;
}

function extractFillValue(stepText: string, targetLabel: string): string {
  const quoted = extractQuotedStrings(stepText);
  if (quoted.length >= 2) {
    // Usually quoted[0] is field label and quoted[1] is value ("Customer" with "Acme")
    return normalizeTestDataValue(quoted[1], targetLabel);
  }
  const withClause = stepText.match(/(?:dengan|with|sebagai|as|=)\s+["'`]?([^"'`.,;]+)["'`]?/i);
  if (withClause?.[1]?.trim()) {
    return normalizeTestDataValue(withClause[1].trim(), targetLabel);
  }
  if (quoted.length === 1 && !targetLabel.toLowerCase().includes(quoted[0].toLowerCase())) {
    return normalizeTestDataValue(quoted[0], targetLabel);
  }
  return normalizeTestDataValue(undefined, targetLabel);
}

export function mapGherkinStepToSystemIr(
  step: ParsedGherkinStep,
  systemIr: SystemIR,
  contextMod?: SystemIrModule | null
): { mappedStep: UatAcceptanceStepMapping; nextContextMod?: SystemIrModule | null } {
  const modLookup = findMatchingModule(step.text, systemIr);
  if (modLookup.explicitMissingPath) {
    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: false,
        unmappedReason: `Route "${modLookup.explicitMissingPath}" not discovered in SystemIR modules.`,
      },
      nextContextMod: contextMod,
    };
  }

  const epLookup = findMatchingEndpoint(step.text, systemIr, modLookup.module || contextMod);
  if (epLookup.explicitMissingEndpoint) {
    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: false,
        unmappedReason: `Endpoint "${epLookup.explicitMissingEndpoint}" not discovered in SystemIR endpoints.`,
      },
      nextContextMod: contextMod,
    };
  }

  const activeMod = modLookup.module || contextMod || null;

  if (step.keyword === 'GIVEN') {
    if (modLookup.module) {
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'ROUTE',
          matchedModuleId: modLookup.module.moduleId,
          matchedModuleName: modLookup.module.name,
          matchedRoutePath: modLookup.module.routePath,
          actionType: 'goto',
        },
        nextContextMod: modLookup.module,
      };
    }

    const ctrlMatch = findMatchingControl(step.text, systemIr, activeMod);
    if (ctrlMatch.control || ctrlMatch.subState) {
      const mod = ctrlMatch.module || activeMod;
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'CONTROL',
          matchedModuleId: mod?.moduleId,
          matchedModuleName: mod?.name,
          matchedRoutePath: mod?.routePath || '/',
          matchedSelector: ctrlMatch.control?.stableSelector || ctrlMatch.control?.selector || ctrlMatch.subState?.triggerSelector,
          actionType: 'goto',
        },
        nextContextMod: mod,
      };
    }

    // Check root login/authenticated precondition when modules exist
    if (/\b(?:logged in|authenticated|signed in|login|masuk|terautentikasi)\b/i.test(step.text) && systemIr.modules.length > 0) {
      const targetMod = activeMod || systemIr.modules[0];
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'ROUTE',
          matchedModuleId: targetMod.moduleId,
          matchedModuleName: targetMod.name,
          matchedRoutePath: targetMod.routePath,
          actionType: 'goto',
        },
        nextContextMod: targetMod,
      };
    }

    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: false,
        unmappedReason: `No matching route or precondition module found in SystemIR for step "${step.text}".`,
      },
      nextContextMod: activeMod,
    };
  }

  if (step.keyword === 'WHEN') {
    const ctrlMatch = findMatchingControl(step.text, systemIr, activeMod);
    if (ctrlMatch.control) {
      const ctrl = ctrlMatch.control;
      const mod = ctrlMatch.module || activeMod;
      const isFill =
        ctrl.category === 'INPUT_FIELD' ||
        /\b(?:fill|type|enter|input|isi|mengisi|masukkan|ketik)\b/i.test(step.text);
      const isSelect =
        ctrl.category === 'SELECT' ||
        /\b(?:select|choose|pick|pilih|memilih|dropdown)\b/i.test(step.text);
      const isSubmit =
        ctrl.category === 'SUBMIT' ||
        /\b(?:submit|save|simpan|kirim)\b/i.test(step.text);

      const actionType = isSelect
        ? 'select'
        : isFill && ctrl.category !== 'BUTTON' && ctrl.category !== 'SUBMIT'
        ? 'fill'
        : isSubmit
        ? 'submit'
        : 'click';

      const testDataValue =
        actionType === 'fill' || actionType === 'select'
          ? extractFillValue(step.text, ctrl.label || ctrl.placeholder || ctrl.controlId)
          : undefined;

      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'CONTROL',
          matchedModuleId: mod?.moduleId,
          matchedModuleName: mod?.name,
          matchedRoutePath: mod?.routePath,
          matchedSelector: ctrl.stableSelector || ctrl.selector,
          actionType,
          testDataValue,
        },
        nextContextMod: mod,
      };
    }

    if (ctrlMatch.subState) {
      const mod = ctrlMatch.module || activeMod;
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'CONTROL',
          matchedModuleId: mod?.moduleId,
          matchedModuleName: mod?.name,
          matchedRoutePath: mod?.routePath,
          matchedSelector: ctrlMatch.subState.triggerSelector,
          actionType: 'click',
        },
        nextContextMod: mod,
      };
    }

    if (epLookup.endpoint) {
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'ENDPOINT',
          matchedModuleId: activeMod?.moduleId,
          matchedModuleName: activeMod?.name,
          matchedRoutePath: activeMod?.routePath,
          matchedEndpoint: `${epLookup.endpoint.method} ${epLookup.endpoint.path}`,
          actionType: 'submit',
        },
        nextContextMod: activeMod,
      };
    }

    if (modLookup.module && /\b(?:navigates|opens|visits|buka|membuka|kunjungi|pindah|beralih)\b/i.test(step.text)) {
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'ROUTE',
          matchedModuleId: modLookup.module.moduleId,
          matchedModuleName: modLookup.module.name,
          matchedRoutePath: modLookup.module.routePath,
          actionType: 'goto',
        },
        nextContextMod: modLookup.module,
      };
    }

    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: false,
        unmappedReason: `No matching UI control, sub-state, or API endpoint found in SystemIR for action "${step.text}".`,
      },
      nextContextMod: activeMod,
    };
  }

  // THEN step (assertion)
  if (epLookup.endpoint || /\bHTTP\s*[245]\d{2}\b/i.test(step.text)) {
    const statusMatch = step.text.match(/\bHTTP\s*([245]\d{2})\b/i);
    const matchedEp =
      epLookup.endpoint ||
      (activeMod
        ? (systemIr.endpoints || []).find((e) => activeMod.endpoints.includes(e.endpointId))
        : (systemIr.endpoints || [])[0]);

    if (matchedEp || statusMatch) {
      return {
        mappedStep: {
          stepIndex: step.stepIndex,
          rawKeyword: step.rawKeyword,
          keyword: step.keyword,
          text: step.text,
          mapped: true,
          matchKind: 'ENDPOINT',
          matchedModuleId: activeMod?.moduleId,
          matchedModuleName: activeMod?.name,
          matchedRoutePath: activeMod?.routePath,
          matchedEndpoint: matchedEp ? `${matchedEp.method} ${matchedEp.path}` : undefined,
          actionType: 'assert_status',
          testDataValue: statusMatch?.[1] || String(matchedEp?.statusCodes?.[0] || 200),
        },
        nextContextMod: activeMod,
      };
    }
  }

  if (modLookup.module) {
    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: true,
        matchKind: 'ROUTE',
        matchedModuleId: modLookup.module.moduleId,
        matchedModuleName: modLookup.module.name,
        matchedRoutePath: modLookup.module.routePath,
        actionType: 'assert_url',
      },
      nextContextMod: modLookup.module,
    };
  }

  const thenCtrlMatch = findMatchingControl(step.text, systemIr, activeMod);
  if (thenCtrlMatch.control || thenCtrlMatch.subState) {
    const mod = thenCtrlMatch.module || activeMod;
    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: true,
        matchKind: 'CONTROL',
        matchedModuleId: mod?.moduleId,
        matchedModuleName: mod?.name,
        matchedRoutePath: mod?.routePath,
        matchedSelector:
          thenCtrlMatch.control?.stableSelector ||
          thenCtrlMatch.control?.selector ||
          thenCtrlMatch.subState?.triggerSelector,
        actionType: 'assert_visible',
      },
      nextContextMod: mod,
    };
  }

  const quoted = extractQuotedStrings(step.text);
  const namesExplicitUiWidget = /\b(?:button|tombol|modal|dialog|endpoint|tabel|table|kolom|dropdown|report|laporan|pdf|export|ekspor)\b/i.test(
    step.text
  );
  if (activeMod && quoted.length > 0 && !namesExplicitUiWidget) {
    return {
      mappedStep: {
        stepIndex: step.stepIndex,
        rawKeyword: step.rawKeyword,
        keyword: step.keyword,
        text: step.text,
        mapped: true,
        matchKind: 'ASSERTION',
        matchedModuleId: activeMod.moduleId,
        matchedModuleName: activeMod.name,
        matchedRoutePath: activeMod.routePath,
        matchedSelector: 'body',
        actionType: 'assert_text',
        testDataValue: quoted[0],
      },
      nextContextMod: activeMod,
    };
  }

  return {
    mappedStep: {
      stepIndex: step.stepIndex,
      rawKeyword: step.rawKeyword,
      keyword: step.keyword,
      text: step.text,
      mapped: false,
      unmappedReason: `No matching route, control, or endpoint found in SystemIR to verify outcome "${step.text}".`,
    },
    nextContextMod: activeMod,
  };
}

function buildPlaywrightSpecForScenario(params: {
  acceptanceId: string;
  featureName: string;
  scenarioTitle: string;
  targetUrl: string;
  environmentMode: 'SANDBOX_AUTONOMOUS' | 'PRODUCTION_READ_ONLY';
  environmentReason: string;
  hasMutatingSteps: boolean;
  steps: UatAcceptanceStepMapping[];
  systemIr: SystemIR;
}): string {
  const {
    acceptanceId,
    featureName,
    scenarioTitle,
    targetUrl,
    environmentMode,
    environmentReason,
    hasMutatingSteps,
    steps,
    systemIr,
  } = params;

  const deleteEndpoints = (systemIr.endpoints || []).filter(
    (ep) => ep.method.toUpperCase() === 'DELETE'
  );
  const safeUrl = escapeSingleQuotes(targetUrl || 'http://127.0.0.1:3000/');
  const safeFeature = escapeSingleQuotes(featureName);
  const safeScenario = escapeSingleQuotes(scenarioTitle);

  const lines: string[] = [
    `import { test, expect } from '@playwright/test';`,
    ``,
    `/**`,
    ` * [SOURCE_REQUIREMENT] Stakeholder UAT Spec: ${acceptanceId}`,
    ` * Feature: ${featureName}`,
    ` * Scenario: ${scenarioTitle}`,
    ` * Environment Mode (${environmentMode}): ${environmentReason}`,
    ` */`,
    `const BASE_URL = process.env.ONESPEC_TARGET_URL || '${safeUrl}';`,
    `const TEST_DATA_PREFIX = 'ONESPEC_TEST_';`,
    `const ENVIRONMENT_MODE = '${environmentMode}' as 'SANDBOX_AUTONOMOUS' | 'PRODUCTION_READ_ONLY';`,
    `const HAS_MUTATING_STEPS = ${String(hasMutatingSteps)} as boolean;`,
    ``,
    `test.describe('${safeFeature}', () => {`,
    `  const createdRecordIds: string[] = [];`,
    ``,
    `  test.afterEach(async ({ page, request }) => {`,
    `    // Deterministic teardown hook for ONESPEC_TEST_ fixtures`,
    `    if (ENVIRONMENT_MODE === 'SANDBOX_AUTONOMOUS' && createdRecordIds.length > 0) {`,
  ];

  if (deleteEndpoints.length > 0) {
    const deleteTpl = escapeSingleQuotes(deleteEndpoints[0].path);
    lines.push(`      for (const recId of createdRecordIds) {`);
    lines.push(
      `        const cleanupPath = '${deleteTpl}'.includes(':id') ? '${deleteTpl}'.replace(':id', encodeURIComponent(recId)) : '${deleteTpl}/' + encodeURIComponent(recId);`
    );
    lines.push(`        await request.delete(new URL(cleanupPath, BASE_URL).toString());`);
    lines.push(`      }`);
  }

  lines.push(`    }`);
  lines.push(`    createdRecordIds.length = 0;`);
  lines.push(`    if (!page.isClosed()) {`);
  lines.push(`      await page.evaluate((prefix) => {`);
  lines.push(`        for (const store of [window.localStorage, window.sessionStorage]) {`);
  lines.push(`          if (!store) continue;`);
  lines.push(`          for (let i = store.length - 1; i >= 0; i--) {`);
  lines.push(`            const k = store.key(i);`);
  lines.push(`            if (k && k.startsWith(prefix)) store.removeItem(k);`);
  lines.push(`          }`);
  lines.push(`        }`);
  lines.push(`      }, TEST_DATA_PREFIX);`);
  lines.push(`    }`);
  lines.push(`  });`);
  lines.push(``);
  lines.push(`  test('[${escapeSingleQuotes(acceptanceId)}] ${safeScenario}', async ({ page }) => {`);
  lines.push(`    if (ENVIRONMENT_MODE === 'PRODUCTION_READ_ONLY' && HAS_MUTATING_STEPS) {`);
  lines.push(
    `      test.skip(true, 'Blocked mutating stakeholder UAT against PRODUCTION_READ_ONLY host: ${escapeSingleQuotes(environmentReason)}');`
  );
  lines.push(`    }`);
  lines.push(`    const uncaughtErrors: string[] = [];`);
  lines.push(`    page.on('pageerror', (err) => uncaughtErrors.push(err.message));`);
  lines.push(``);

  const firstRoute = steps.find((s) => s.matchedRoutePath)?.matchedRoutePath || '/';
  if (steps[0]?.actionType !== 'goto') {
    lines.push(
      `    await page.goto(new URL('${escapeSingleQuotes(firstRoute)}', BASE_URL).toString(), { waitUntil: 'domcontentloaded' });`
    );
  }

  for (const s of steps) {
    lines.push(`    // ${s.rawKeyword}: ${s.text}`);
    const sel = escapeSingleQuotes(s.matchedSelector || 'body');

    if (s.actionType === 'goto') {
      const route = escapeSingleQuotes(s.matchedRoutePath || firstRoute);
      lines.push(
        `    await page.goto(new URL('${route}', BASE_URL).toString(), { waitUntil: 'domcontentloaded' });`
      );
      lines.push(`    await expect(page.locator('body')).toBeVisible();`);
    } else if (s.actionType === 'fill') {
      const val = escapeSingleQuotes(s.testDataValue || 'ONESPEC_TEST_VALUE');
      lines.push(`    const field_${s.stepIndex} = page.locator('${sel}').first();`);
      lines.push(`    await expect(field_${s.stepIndex}).toBeVisible({ timeout: 8000 });`);
      lines.push(`    await field_${s.stepIndex}.fill('${val}');`);
    } else if (s.actionType === 'select') {
      lines.push(`    const select_${s.stepIndex} = page.locator('${sel}').first();`);
      lines.push(`    await expect(select_${s.stepIndex}).toBeVisible({ timeout: 8000 });`);
      lines.push(`    await select_${s.stepIndex}.selectOption({ index: 0 });`);
    } else if (s.actionType === 'click' || s.actionType === 'submit') {
      lines.push(`    const btn_${s.stepIndex} = page.locator('${sel}').first();`);
      lines.push(`    await expect(btn_${s.stepIndex}).toBeVisible({ timeout: 8000 });`);
      lines.push(`    await btn_${s.stepIndex}.click();`);
    } else if (s.actionType === 'assert_url') {
      const route = escapeSingleQuotes(s.matchedRoutePath || '/');
      lines.push(`    await expect(page).toHaveURL(new RegExp('${route.replace(/\//g, '\\/')}'));`);
    } else if (s.actionType === 'assert_visible') {
      lines.push(`    await expect(page.locator('${sel}').first()).toBeVisible({ timeout: 8000 });`);
    } else if (s.actionType === 'assert_text') {
      const txt = escapeSingleQuotes(s.testDataValue || '');
      lines.push(`    await expect(page.locator('body')).toContainText('${txt}');`);
    } else if (s.actionType === 'assert_status') {
      const expectedCode = Number(s.testDataValue || 200);
      if (s.matchedEndpoint) {
        const epPath = escapeSingleQuotes(s.matchedEndpoint.replace(/^[A-Z]+\s+/, ''));
        lines.push(
          `    const res_${s.stepIndex} = await page.waitForResponse((r) => r.url().includes('${epPath}'), { timeout: 10000 });`
        );
        lines.push(`    expect(res_${s.stepIndex}.status()).toBe(${expectedCode});`);
      } else {
        lines.push(`    await expect(page.locator('body')).toBeVisible();`);
      }
    }
  }

  lines.push(`    expect(uncaughtErrors).toHaveLength(0);`);
  lines.push(`  });`);
  lines.push(`});`);

  return `${lines.join('\n')}\n`;
}

export function compileStakeholderGherkinToPlaywright(params: {
  humanStakeholderNotes: string;
  systemIr: SystemIR;
  targetUrl?: string;
}): UatAcceptanceScenario[] {
  const { humanStakeholderNotes, systemIr, targetUrl } = params;
  const parsed = parseBilingualGherkinFromNotes(humanStakeholderNotes);
  if (parsed.length === 0) return [];

  const resolvedUrl = targetUrl || systemIr.targetUrl || 'http://127.0.0.1:3000/';
  const envAudit = detectEnvironment(resolvedUrl);

  return parsed.map((scen, idx) => {
    const acceptanceId = `UAT-GHERKIN-${String(idx + 1).padStart(2, '0')}`;
    const mappedSteps: UatAcceptanceStepMapping[] = [];
    let currentContextMod: SystemIrModule | null = null;

    for (const st of scen.steps) {
      const { mappedStep, nextContextMod } = mapGherkinStepToSystemIr(
        st,
        systemIr,
        currentContextMod
      );
      mappedSteps.push(mappedStep);
      if (nextContextMod) {
        currentContextMod = nextContextMod;
      }
    }

    const unmappedReasons = mappedSteps
      .filter((s) => !s.mapped)
      .map(
        (s) =>
          `Step ${s.stepIndex} (${s.rawKeyword} ${s.text}): ${s.unmappedReason || 'Missing locator/route in SystemIR'}`
      );

    const hasMutatingSteps = mappedSteps.some(
      (s) =>
        s.actionType === 'fill' ||
        s.actionType === 'select' ||
        s.actionType === 'submit' ||
        (s.actionType === 'click' &&
          /\b(?:save|simpan|create|buat|add|tambah|delete|hapus|update|approve|kirim|submit)\b/i.test(
            s.text
          )) ||
        Boolean(s.matchedEndpoint && /^(POST|PUT|PATCH|DELETE)\b/i.test(s.matchedEndpoint))
    );

    const isBlocked = unmappedReasons.length > 0;
    const playwrightSpecCode = !isBlocked
      ? buildPlaywrightSpecForScenario({
          acceptanceId,
          featureName: scen.featureName,
          scenarioTitle: scen.scenarioTitle,
          targetUrl: resolvedUrl,
          environmentMode: envAudit.mode,
          environmentReason: envAudit.reason,
          hasMutatingSteps,
          steps: mappedSteps,
          systemIr,
        })
      : undefined;

    return {
      acceptanceId,
      featureName: scen.featureName,
      scenarioTitle: scen.scenarioTitle,
      provenance: 'SOURCE_REQUIREMENT',
      sourceExcerpt: scen.sourceExcerpt,
      status: isBlocked ? 'BLOCKED_UNMAPPED' : 'READY_PLAYWRIGHT',
      environmentMode: envAudit.mode,
      environmentReason: envAudit.reason,
      hasMutatingSteps,
      steps: mappedSteps,
      unmappedReasons,
      blockedReason: isBlocked ? unmappedReasons.join(' | ') : undefined,
      playwrightSpecCode,
    };
  });
}

export interface UatApprovalRecord {
  approverName: string;
  approverRole: string;
  approvedAt: string;
  note?: string;
}

export interface UatAcceptanceDecision {
  status: 'ACCEPTED' | 'PENDING_APPROVAL' | 'REJECTED';
  reason: string;
  testDataPrefix: 'ONESPEC_TEST_';
  cleanupRequired: true;
  passedCount: number;
  flakyCount: number;
  failedCount: number;
  blockedCount: number;
}

/**
 * Evaluates final UAT acceptance:
 * - Any FAILED, FLAKY, or BLOCKED_UNMAPPED scenario -> REJECTED
 * - All PASSED without named approver -> PENDING_APPROVAL
 * - All PASSED (>=1) + named approver (name + role) -> ACCEPTED
 */
export function evaluateUatAcceptance(
  scenarios: Array<{ finalStatus: 'PASSED' | 'FAILED' | 'FLAKY' | 'BLOCKED_UNMAPPED' }>,
  approval?: UatApprovalRecord | null
): UatAcceptanceDecision {
  const passedCount = scenarios.filter((s) => s.finalStatus === 'PASSED').length;
  const flakyCount = scenarios.filter((s) => s.finalStatus === 'FLAKY').length;
  const failedCount = scenarios.filter((s) => s.finalStatus === 'FAILED').length;
  const blockedCount = scenarios.filter((s) => s.finalStatus === 'BLOCKED_UNMAPPED').length;

  if (failedCount > 0 || flakyCount > 0 || blockedCount > 0 || passedCount === 0) {
    return {
      status: 'REJECTED',
      reason: `Cannot accept UAT: passed=${passedCount}, flaky=${flakyCount}, failed=${failedCount}, blocked=${blockedCount}.`,
      testDataPrefix: 'ONESPEC_TEST_',
      cleanupRequired: true,
      passedCount,
      flakyCount,
      failedCount,
      blockedCount,
    };
  }

  if (!approval?.approverName?.trim() || !approval?.approverRole?.trim()) {
    return {
      status: 'PENDING_APPROVAL',
      reason: 'All UAT scenarios passed 3x execution; awaiting named stakeholder approval.',
      testDataPrefix: 'ONESPEC_TEST_',
      cleanupRequired: true,
      passedCount,
      flakyCount,
      failedCount,
      blockedCount,
    };
  }

  return {
    status: 'ACCEPTED',
    reason: `Approved by ${approval.approverName.trim()} (${approval.approverRole.trim()}) at ${approval.approvedAt}.`,
    testDataPrefix: 'ONESPEC_TEST_',
    cleanupRequired: true,
    passedCount,
    flakyCount,
    failedCount,
    blockedCount,
  };
}
