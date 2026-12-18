/**
 * ONESPEC SDLC STUDIO — INTERACTIVE JOURNEY RECORDER (P1-01)
 * Passively captures live human browser interactions alongside Playwright locator candidates,
 * bounding-box Sharp SVG highlight overlays, redacted 1500ms-window API correlations,
 * masked inputs, UAT evidence rows, and Playwright Page Object Model artifacts.
 */

import { redactSensitiveText, redactUrlSecrets } from '@/lib/presentationSanitizer';
import sharp from 'sharp';
import type { BrowserContext, Page } from 'playwright';
import {
  persistBase64ScreenshotToDisk,
  sanitizeProjectSlug,
} from '@/services/assetStoreService';
import {
  generatePlaywrightPomFromJourney,
  selectOrderedLocatorCandidates,
} from '@/services/testing/pomGenerator';
import type {
  JourneyActionType,
  JourneyBoundingBox,
  JourneyStep,
  JourneyTriggeredApi,
  JourneyUatEvidenceRow,
  LocatorCandidate,
  RecordedJourney,
} from '@/types/journey';

export interface SensitiveFieldMeta {
  type?: string;
  name?: string;
  id?: string;
  label?: string;
  placeholder?: string;
  autocomplete?: string;
}

export interface DomTargetDescriptor extends SensitiveFieldMeta {
  tagName?: string;
  targetLabel?: string;
  dataTestId?: string;
  dataTestIdCount?: number;
  ariaRole?: string;
  accessibleName?: string;
  roleCount?: number;
  labelText?: string;
  labelCount?: number;
  uniqueCssSelector?: string;
  uniqueCssCount?: number;
}

export interface RawNetworkCaptureInput {
  method: string;
  url: string;
  path?: string;
  status: number;
  latencyMs?: number;
  timestamp: number;
  headers?: Record<string, string | undefined>;
  responseSample?: string;
}

export interface RecordJourneyStepInput {
  action: JourneyActionType;
  url: string;
  moduleName?: string;
  timestamp?: number;
  target: DomTargetDescriptor;
  rawInputValue?: string;
  selectedOptionLabel?: string;
  boundingBox?: JourneyBoundingBox | null;
  screenshotDataUrl?: string;
}

const SENSITIVE_FIELD_REGEX =
  /password|passwd|kata[\s_-]*sandi|sandi|secret|token|api[\s_-]?key|private[\s_-]?key|otp|pin\b|cvv|passphrase|credential/i;

const SENSITIVE_HEADER_REGEX =
  /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token|x-access-token|api-key)$/i;

function escapeSingleQuotes(value: string): string {
  return (value || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

function escapeXml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isSensitiveField(meta: SensitiveFieldMeta | undefined | null): boolean {
  if (!meta) return false;
  if ((meta.type || '').toLowerCase() === 'password') return true;
  if (
    meta.autocomplete &&
    /current-password|new-password|one-time-code/i.test(meta.autocomplete)
  ) {
    return true;
  }
  const combined = `${meta.name || ''} ${meta.id || ''} ${meta.label || ''} ${meta.placeholder || ''}`;
  return SENSITIVE_FIELD_REGEX.test(combined);
}

export function maskInputValue(
  rawValue: string | undefined | null,
  meta: SensitiveFieldMeta | undefined | null
): { masked: string; isSensitive: boolean } {
  const sensitive = isSensitiveField(meta);
  const strVal = typeof rawValue === 'string' ? rawValue : '';
  if (sensitive) {
    return {
      masked: strVal.length > 0 ? '••••••' : '',
      isSensitive: true,
    };
  }

  let sanitized = strVal.slice(0, 120);
  if (/Bearer\s+[A-Za-z0-9._-]+/i.test(sanitized)) {
    sanitized = sanitized.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
  }
  return {
    masked: sanitized,
    isSensitive: false,
  };
}

export function redactSensitiveHeaders(
  headers: Record<string, string | undefined> | undefined | null
): Record<string, string> {
  if (!headers || typeof headers !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    const lower = k.toLowerCase().trim();
    if (
      SENSITIVE_HEADER_REGEX.test(lower) ||
      /token|secret|password|cookie|auth/i.test(lower)
    ) {
      result[lower] = '[REDACTED]';
    } else {
      result[lower] = String(v);
    }
  }
  return result;
}

export function buildOrderedLocatorCandidates(
  target: DomTargetDescriptor
): LocatorCandidate[] {
  const candidates: LocatorCandidate[] = [];

  if (target.dataTestId && target.dataTestId.trim()) {
    const raw = target.dataTestId.trim();
    candidates.push({
      strategy: 'getByTestId',
      expression: `page.getByTestId('${escapeSingleQuotes(raw)}')`,
      rawSelector: raw,
      uniqueCount: target.dataTestIdCount ?? 1,
    });
  }

  if (target.ariaRole && target.ariaRole.trim() && target.accessibleName && target.accessibleName.trim()) {
    const role = target.ariaRole.trim();
    const name = target.accessibleName.trim().slice(0, 80);
    candidates.push({
      strategy: 'getByRole',
      expression: `page.getByRole('${escapeSingleQuotes(role)}', { name: '${escapeSingleQuotes(name)}' })`,
      rawSelector: `${role}[name="${name}"]`,
      uniqueCount: target.roleCount ?? 1,
      role,
      name,
    });
  }

  if (target.labelText && target.labelText.trim()) {
    const lbl = target.labelText.trim().slice(0, 80);
    candidates.push({
      strategy: 'getByLabel',
      expression: `page.getByLabel('${escapeSingleQuotes(lbl)}')`,
      rawSelector: lbl,
      uniqueCount: target.labelCount ?? 1,
    });
  }

  if (target.uniqueCssSelector && target.uniqueCssSelector.trim()) {
    const css = target.uniqueCssSelector.trim();
    const count = target.uniqueCssCount ?? 1;
    if (count === 1 || candidates.length === 0) {
      candidates.push({
        strategy: 'css',
        expression: `page.locator('${escapeSingleQuotes(css)}')`,
        rawSelector: css,
        uniqueCount: count,
      });
    }
  }

  return selectOrderedLocatorCandidates(candidates);
}

export function correlateApisWithinWindow(
  networkEvents: RawNetworkCaptureInput[],
  actionTimestampMs: number,
  windowMs: number = 1500
): JourneyTriggeredApi[] {
  const matched: JourneyTriggeredApi[] = [];
  const seen = new Set<string>();

  for (const ev of networkEvents) {
    if (
      typeof ev.timestamp !== 'number' ||
      ev.timestamp < actionTimestampMs ||
      ev.timestamp > actionTimestampMs + windowMs
    ) {
      continue;
    }

    let resolvedPath = ev.path || '';
    if (!resolvedPath) {
      try {
        resolvedPath = new URL(ev.url).pathname;
      } catch {
        resolvedPath = ev.url || '/';
      }
    }

    const method = (ev.method || 'GET').toUpperCase();
    const dedupKey = `${method}::${resolvedPath}::${ev.status}::${ev.timestamp}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    matched.push({
      method,
      url: redactUrlSecrets(ev.url),
      path: resolvedPath,
      status: ev.status,
      latencyMs: Math.max(0, Math.round(ev.latencyMs ?? ev.timestamp - actionTimestampMs)),
      timestamp: ev.timestamp,
      headersRedacted: redactSensitiveHeaders(ev.headers),
      responseSample: ev.responseSample ? redactSensitiveText(ev.responseSample).slice(0, 400) : undefined,
    });
  }

  return matched.sort((a, b) => a.timestamp - b.timestamp);
}

export function renderStepHighlightSvgOverlay(
  canvasWidth: number,
  canvasHeight: number,
  box: JourneyBoundingBox,
  stepIndex: number,
  label: string
): string {
  const safeW = Math.max(120, Math.round(canvasWidth || 1280));
  const safeH = Math.max(80, Math.round(canvasHeight || 720));
  const scaleX = box.viewportWidth && box.viewportWidth > 0 ? safeW / box.viewportWidth : 1;
  const scaleY = box.viewportHeight && box.viewportHeight > 0 ? safeH / box.viewportHeight : 1;

  const rx = Math.max(2, Math.min(safeW - 12, Math.round(box.x * scaleX)));
  const ry = Math.max(2, Math.min(safeH - 12, Math.round(box.y * scaleY)));
  const rw = Math.max(12, Math.min(safeW - rx - 2, Math.round(box.width * scaleX)));
  const rh = Math.max(12, Math.min(safeH - ry - 2, Math.round(box.height * scaleY)));

  const badgeText = `#${stepIndex} ${(label || 'Action').slice(0, 22)}`;
  const badgeW = Math.min(safeW - 8, Math.max(54, badgeText.length * 7 + 16));
  const badgeH = 22;
  const badgeX = Math.max(4, Math.min(safeW - badgeW - 4, rx));
  const badgeY = ry > badgeH + 6 ? ry - badgeH - 4 : Math.min(safeH - badgeH - 4, ry + rh + 4);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeW}" height="${safeH}" viewBox="0 0 ${safeW} ${safeH}">
  <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="4" fill="rgba(37, 99, 235, 0.16)" stroke="#F59E0B" stroke-width="3" stroke-dasharray="6 3" />
  <rect x="${badgeX}" y="${badgeY}" width="${badgeW}" height="${badgeH}" rx="4" fill="#1D4ED8" stroke="#FFFFFF" stroke-width="1.5" />
  <text x="${badgeX + 8}" y="${badgeY + 15}" fill="#FFFFFF" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700">${escapeXml(badgeText)}</text>
</svg>`;
}

export async function createHighlightedStepScreenshot(
  baseImageDataUrl: string | undefined,
  boundingBox: JourneyBoundingBox | null | undefined,
  stepIndex: number,
  projectSlug: string,
  label: string = ''
): Promise<{ screenshotAssetUrl?: string; highlightedScreenshotAssetUrl?: string }> {
  const cleanSlug = sanitizeProjectSlug(projectSlug);
  const rawDataUrl = (baseImageDataUrl || '').trim();
  const hasValidBox =
    Boolean(boundingBox) &&
    typeof boundingBox?.width === 'number' &&
    typeof boundingBox?.height === 'number' &&
    boundingBox.width > 0 &&
    boundingBox.height > 0;

  let screenshotAssetUrl: string | undefined;
  let highlightedScreenshotAssetUrl: string | undefined;

  if (rawDataUrl.startsWith('data:image/')) {
    screenshotAssetUrl = persistBase64ScreenshotToDisk(
      rawDataUrl,
      cleanSlug,
      `journey_step_${stepIndex}`
    );
  }

  if (hasValidBox && boundingBox) {
    const rasterMatch = rawDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
    if (rasterMatch) {
      try {
        const rawBuf = Buffer.from(rasterMatch[2], 'base64');
        const meta = await sharp(rawBuf).metadata();
        const imgW = meta.width || boundingBox.viewportWidth || 1280;
        const imgH = meta.height || boundingBox.viewportHeight || 720;
        const overlaySvg = renderStepHighlightSvgOverlay(
          imgW,
          imgH,
          boundingBox,
          stepIndex,
          label
        );
        const compositedPng = await sharp(rawBuf)
          .composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }])
          .png()
          .toBuffer();
        const compositedDataUrl = `data:image/png;base64,${compositedPng.toString('base64')}`;
        highlightedScreenshotAssetUrl = persistBase64ScreenshotToDisk(
          compositedDataUrl,
          cleanSlug,
          `journey_step_${stepIndex}_highlight`
        );
      } catch {
        // Leave highlightedScreenshotAssetUrl falling back to standalone SVG overlay
      }
    }

    if (!highlightedScreenshotAssetUrl) {
      const overlaySvg = renderStepHighlightSvgOverlay(
        boundingBox.viewportWidth || 1280,
        boundingBox.viewportHeight || 720,
        boundingBox,
        stepIndex,
        label
      );
      const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(overlaySvg, 'utf8').toString('base64')}`;
      highlightedScreenshotAssetUrl = persistBase64ScreenshotToDisk(
        svgDataUrl,
        cleanSlug,
        `journey_step_${stepIndex}_overlay`
      );
    }
  }

  return {
    screenshotAssetUrl,
    highlightedScreenshotAssetUrl: highlightedScreenshotAssetUrl || screenshotAssetUrl,
  };
}

export function buildUatEvidenceRows(steps: JourneyStep[]): JourneyUatEvidenceRow[] {
  return (steps || []).map((s) => {
    const apis = s.triggeredApis || [];
    const hasHttpError = apis.some((a) => a.status >= 400);
    const inputMasked = s.inputValueMasked
      ? s.inputValueMasked
      : s.selectedOptionLabel
      ? s.selectedOptionLabel
      : '—';

    const expectedUiOrApi =
      s.expectedOutcome ||
      (apis.length > 0
        ? apis.map((a) => `${a.method} ${a.path} returns HTTP 2xx`).join(' | ')
        : s.action === 'navigate'
        ? `Page renders ${s.routePath} without console/HTTP errors`
        : `UI control "${s.targetLabel}" responds cleanly (${s.primaryLocator})`);

    const actual =
      s.actualOutcome ||
      (apis.length > 0
        ? apis.map((a) => `HTTP ${a.status} on ${a.method} ${a.path} (${a.latencyMs}ms)`).join(' | ')
        : `Captured ${s.action.toUpperCase()} on ${s.routePath}`);

    const verdict: JourneyUatEvidenceRow['verdict'] = hasHttpError
      ? 'FAILED'
      : apis.length > 0 || s.locatorCandidates.length > 0 || s.action === 'navigate'
      ? 'PASSED'
      : 'RECORDED';

    return {
      stepIndex: s.stepIndex,
      step: `STEP-${String(s.stepIndex).padStart(2, '0')} · ${s.moduleName || 'Core'}`,
      action: `${s.action.toUpperCase()} → ${s.targetLabel || s.routePath}`,
      inputMasked,
      expectedUiOrApi,
      actual,
      screenshotRef: s.highlightedScreenshotAssetUrl || s.screenshotAssetUrl || '—',
      timestamp: s.isoTimestamp,
      verdict,
    };
  });
}

function resolveRoutePath(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    return u.pathname || '/';
  } catch {
    return urlStr.startsWith('/') ? urlStr : '/';
  }
}

function inferModuleNameFromRoute(routePath: string): string {
  if (!routePath || routePath === '/') return 'Main Portal';
  return routePath
    .replace(/^\/+|\/+$/g, '')
    .split(/[/_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export class JourneyRecorder {
  private readonly journeyId: string;
  private readonly projectId: string;
  private readonly projectSlug: string;
  private readonly startUrl: string;
  private readonly startedAt: string;
  private readonly networkBuffer: RawNetworkCaptureInput[] = [];
  private readonly steps: JourneyStep[] = [];
  private title: string;
  private moduleName: string;
  private finalUrl: string;
  private exposedPages = new WeakSet<Page>();

  constructor(options: {
    journeyId?: string;
    projectId: string;
    projectSlug?: string;
    title?: string;
    moduleName?: string;
    startUrl: string;
  }) {
    this.journeyId = options.journeyId || `JRN-${Date.now().toString(36).toUpperCase()}`;
    this.projectId = options.projectId;
    this.projectSlug = sanitizeProjectSlug(options.projectSlug || options.projectId);
    this.startUrl = redactUrlSecrets(options.startUrl || 'http://localhost:3000/');
    this.finalUrl = this.startUrl;
    this.startedAt = new Date().toISOString();
    this.title = options.title || 'Interactive User Journey';
    this.moduleName =
      options.moduleName || inferModuleNameFromRoute(resolveRoutePath(this.startUrl));
  }

  public recordNetworkResponse(event: RawNetworkCaptureInput): void {
    this.networkBuffer.push({
      ...event,
      headers: redactSensitiveHeaders(event.headers),
    });
  }

  public async recordStep(input: RecordJourneyStepInput): Promise<JourneyStep> {
    const timestamp = input.timestamp ?? Date.now();
    const stepIndex = this.steps.length + 1;
    const routePath = resolveRoutePath(redactUrlSecrets(input.url));
    const modName = input.moduleName || inferModuleNameFromRoute(routePath);
    this.finalUrl = redactUrlSecrets(input.url || this.finalUrl);
    if (this.steps.length === 0 && modName) {
      this.moduleName = modName;
      this.title = `${modName} Recorded Journey`;
    }

    const candidates = buildOrderedLocatorCandidates(input.target);
    const primaryLocator =
      candidates[0]?.expression ||
      (input.target.uniqueCssSelector
        ? `page.locator('${escapeSingleQuotes(input.target.uniqueCssSelector)}')`
        : "page.locator('body')");

    const { masked, isSensitive } = maskInputValue(input.rawInputValue, input.target);
    const triggeredApis = correlateApisWithinWindow(this.networkBuffer, timestamp, 1500);
    const targetLabel =
      (
        input.target.targetLabel ||
        input.target.accessibleName ||
        input.target.labelText ||
        input.target.placeholder ||
        input.target.name ||
        routePath
      ).trim() || `Step ${stepIndex}`;

    const shotAssets = await createHighlightedStepScreenshot(
      input.screenshotDataUrl,
      input.boundingBox,
      stepIndex,
      this.projectSlug,
      targetLabel
    );

    const hasError = triggeredApis.some((a) => a.status >= 400);
    const step: JourneyStep = {
      stepIndex,
      action: input.action,
      url: redactUrlSecrets(input.url),
      routePath,
      moduleName: modName,
      timestamp,
      isoTimestamp: new Date(timestamp).toISOString(),
      targetLabel,
      inputName: input.target.name || input.target.id,
      inputType: input.target.type,
      isSensitive,
      inputValueMasked: input.rawInputValue !== undefined || isSensitive ? masked : undefined,
      selectedOptionLabel: input.selectedOptionLabel,
      locatorCandidates: candidates,
      primaryLocator,
      boundingBox: input.boundingBox ?? null,
      screenshotAssetUrl: shotAssets.screenshotAssetUrl,
      highlightedScreenshotAssetUrl: shotAssets.highlightedScreenshotAssetUrl,
      triggeredApis,
      verdict: hasError ? 'FAILED' : triggeredApis.length > 0 || candidates.length > 0 ? 'PASSED' : 'RECORDED',
    };

    this.steps.push(step);
    return step;
  }

  public recorrelateAllApis(windowMs: number = 1500): void {
    for (const step of this.steps) {
      step.triggeredApis = correlateApisWithinWindow(
        this.networkBuffer,
        step.timestamp,
        windowMs
      );
      const hasError = step.triggeredApis.some((a) => a.status >= 400);
      step.verdict = hasError
        ? 'FAILED'
        : step.triggeredApis.length > 0 || step.locatorCandidates.length > 0 || step.action === 'navigate'
        ? 'PASSED'
        : 'RECORDED';
    }
  }

  public getSnapshot(): RecordedJourney {
    this.recorrelateAllApis(1500);
    const uatEvidenceRows = buildUatEvidenceRows(this.steps);
    const baseJourney: RecordedJourney = {
      journeyId: this.journeyId,
      projectId: this.projectId,
      projectSlug: this.projectSlug,
      title: this.title,
      moduleName: this.moduleName,
      startUrl: this.startUrl,
      finalUrl: this.finalUrl,
      startedAt: this.startedAt,
      steps: [...this.steps],
      uatEvidenceRows,
      provenance: 'EMPIRICAL_JOURNEY_RECORDING',
    };
    baseJourney.generatedPom = generatePlaywrightPomFromJourney(baseJourney);
    return baseJourney;
  }

  public finalize(): RecordedJourney {
    const snap = this.getSnapshot();
    snap.completedAt = new Date().toISOString();
    return snap;
  }

  public async attachToPage(
    page: Page,
    context?: BrowserContext
  ): Promise<void> {
    if (this.exposedPages.has(page)) return;
    this.exposedPages.add(page);

    interface BrowserCapturedPayload {
      action: JourneyActionType;
      url: string;
      timestamp: number;
      target: DomTargetDescriptor;
      rawInputValue?: string;
      selectedOptionLabel?: string;
      boundingBox?: JourneyBoundingBox | null;
    }

    await page
      .exposeFunction('__onespec_record_journey_step', async (payload: BrowserCapturedPayload) => {
        if (page.isClosed()) return;
        let screenshotDataUrl: string | undefined;
        try {
          const buf = await page.screenshot({ type: 'jpeg', quality: 68 });
          if (buf && buf.length > 100) {
            screenshotDataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
          }
        } catch {
          // Non-fatal if screenshot occurs mid-navigation
        }
        await this.recordStep({
          action: payload.action,
          url: redactUrlSecrets(payload.url || page.url()),
          timestamp: payload.timestamp || Date.now(),
          target: payload.target || {},
          rawInputValue: payload.rawInputValue,
          selectedOptionLabel: payload.selectedOptionLabel,
          boundingBox: payload.boundingBox ?? null,
          screenshotDataUrl,
        }).catch(() => {});
      })
      .catch(() => {});

    const initScriptFn = () => {
      const win = window as unknown as {
        __onespecJourneyInit?: boolean;
        __onespec_record_journey_step?: (payload: unknown) => Promise<void>;
      };
      if (win.__onespecJourneyInit) return;
      win.__onespecJourneyInit = true;

      const SENSITIVE_RE = /password|passwd|sandi|secret|token|api[_-]?key|otp|pin|cvv/i;

      const buildCssPath = (el: Element): { selector: string; count: number } => {
        const htmlEl = el as HTMLElement;
        if (htmlEl.id && document.querySelectorAll(`#${CSS.escape(htmlEl.id)}`).length === 1) {
          return { selector: `#${CSS.escape(htmlEl.id)}`, count: 1 };
        }
        const nameAttr = htmlEl.getAttribute('name');
        if (nameAttr) {
          const candidate = `${htmlEl.tagName.toLowerCase()}[name="${nameAttr.replace(/"/g, '\\"')}"]`;
          const c = document.querySelectorAll(candidate).length;
          if (c === 1) return { selector: candidate, count: 1 };
        }
        const parts: string[] = [];
        let cur: Element | null = el;
        while (cur && cur.nodeType === 1 && cur.tagName.toLowerCase() !== 'body') {
          let part = cur.tagName.toLowerCase();
          const parent: HTMLElement | null = cur.parentElement;
          if (parent) {
            const sameTag = Array.from(parent.children).filter((s) => s.tagName === cur!.tagName);
            if (sameTag.length > 1) {
              part += `:nth-of-type(${sameTag.indexOf(cur) + 1})`;
            }
          }
          parts.unshift(part);
          const joined = parts.join(' > ');
          if (document.querySelectorAll(joined).length === 1) {
            return { selector: joined, count: 1 };
          }
          cur = parent;
        }
        const full = parts.join(' > ') || htmlEl.tagName.toLowerCase();
        return { selector: full, count: document.querySelectorAll(full).length };
      };

      const inferRole = (el: Element): string => {
        const explicit = el.getAttribute('role');
        if (explicit) return explicit;
        const tag = el.tagName.toLowerCase();
        if (tag === 'button') return 'button';
        if (tag === 'a' && el.hasAttribute('href')) return 'link';
        if (tag === 'select') return 'combobox';
        if (tag === 'textarea') return 'textbox';
        if (tag === 'input') {
          const t = (el as HTMLInputElement).type?.toLowerCase() || 'text';
          if (t === 'submit' || t === 'button') return 'button';
          if (t === 'checkbox') return 'checkbox';
          if (t === 'radio') return 'radio';
          return 'textbox';
        }
        return '';
      };

      const extractMeta = (el: Element) => {
        const htmlEl = el as HTMLElement;
        const inputEl = el as HTMLInputElement;
        const id = htmlEl.id || '';
        const name = htmlEl.getAttribute('name') || '';
        const type = (htmlEl.getAttribute('type') || '').toLowerCase();
        const placeholder = htmlEl.getAttribute('placeholder') || '';
        const ariaLabel = htmlEl.getAttribute('aria-label') || '';
        const autocomplete = htmlEl.getAttribute('autocomplete') || '';
        const dataTestId = htmlEl.getAttribute('data-testid') || '';

        let labelText = '';
        if (id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(id)}"]`);
          if (lbl) labelText = (lbl.textContent || '').trim();
        }
        if (!labelText) {
          const wrapLbl = htmlEl.closest('label');
          if (wrapLbl) labelText = (wrapLbl.textContent || '').trim();
        }
        if (!labelText) labelText = ariaLabel || placeholder;

        const textContent = (htmlEl.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
        const accessibleName = (ariaLabel || labelText || inputEl.value || textContent).trim();
        const ariaRole = inferRole(el);
        const cssInfo = buildCssPath(el);
        const rect = htmlEl.getBoundingClientRect();

        return {
          target: {
            tagName: el.tagName.toLowerCase(),
            type,
            name,
            id,
            label: labelText,
            placeholder,
            autocomplete,
            targetLabel: accessibleName || name || id || el.tagName.toLowerCase(),
            dataTestId: dataTestId || undefined,
            dataTestIdCount: dataTestId
              ? document.querySelectorAll(`[data-testid="${dataTestId.replace(/"/g, '\\"')}"]`).length
              : 0,
            ariaRole: ariaRole || undefined,
            accessibleName: accessibleName || undefined,
            labelText: labelText || undefined,
            uniqueCssSelector: cssInfo.selector,
            uniqueCssCount: cssInfo.count,
          },
          boundingBox:
            rect && rect.width > 0 && rect.height > 0
              ? {
                  x: rect.x,
                  y: rect.y,
                  width: rect.width,
                  height: rect.height,
                  viewportWidth: window.innerWidth,
                  viewportHeight: window.innerHeight,
                }
              : null,
        };
      };

      const maskIfSecret = (el: Element, raw: string): string => {
        const inputEl = el as HTMLInputElement;
        const t = (inputEl.type || '').toLowerCase();
        const sig = `${inputEl.name || ''} ${inputEl.id || ''} ${inputEl.placeholder || ''}`;
        if (t === 'password' || SENSITIVE_RE.test(sig)) {
          return raw ? '••••••' : '';
        }
        return raw;
      };

      document.addEventListener(
        'click',
        (ev) => {
          const rawTarget = ev.target as Element | null;
          if (!rawTarget || rawTarget.closest('#onespec-dock')) return;
          const clickable =
            rawTarget.closest('button, a, [role="button"], [role="tab"], input[type="submit"], input[type="button"]') ||
            rawTarget;
          const tag = clickable.tagName.toLowerCase();
          if (tag === 'input' && !['submit', 'button', 'checkbox', 'radio'].includes((clickable as HTMLInputElement).type)) {
            return;
          }
          if (tag === 'select' || tag === 'textarea') return;
          const meta = extractMeta(clickable);
          win.__onespec_record_journey_step?.({
            action: (clickable as HTMLInputElement).type === 'submit' ? 'submit' : 'click',
            url: window.location.href,
            timestamp: Date.now(),
            target: meta.target,
            boundingBox: meta.boundingBox,
          });
        },
        true
      );

      document.addEventListener(
        'change',
        (ev) => {
          const rawTarget = ev.target as Element | null;
          if (!rawTarget || rawTarget.closest('#onespec-dock')) return;
          const tag = rawTarget.tagName.toLowerCase();
          const meta = extractMeta(rawTarget);

          if (tag === 'select') {
            const sel = rawTarget as HTMLSelectElement;
            const optText = sel.selectedOptions?.[0]?.textContent?.trim() || sel.value;
            win.__onespec_record_journey_step?.({
              action: 'select',
              url: window.location.href,
              timestamp: Date.now(),
              target: meta.target,
              rawInputValue: optText,
              selectedOptionLabel: optText,
              boundingBox: meta.boundingBox,
            });
            return;
          }

          if (tag === 'input' || tag === 'textarea') {
            const inp = rawTarget as HTMLInputElement;
            const t = (inp.type || 'text').toLowerCase();
            if (t === 'checkbox' || t === 'radio') {
              win.__onespec_record_journey_step?.({
                action: 'check',
                url: window.location.href,
                timestamp: Date.now(),
                target: meta.target,
                rawInputValue: inp.checked ? 'checked' : 'unchecked',
                boundingBox: meta.boundingBox,
              });
              return;
            }
            win.__onespec_record_journey_step?.({
              action: 'fill',
              url: window.location.href,
              timestamp: Date.now(),
              target: meta.target,
              rawInputValue: maskIfSecret(rawTarget, inp.value || ''),
              boundingBox: meta.boundingBox,
            });
          }
        },
        true
      );
    };

    if (context) {
      await context.addInitScript(initScriptFn).catch(() => {});
    }
    await page.addInitScript(initScriptFn).catch(() => {});
    page.on('domcontentloaded', () => {
      page.evaluate(initScriptFn).catch(() => {});
    });
    page.on('framenavigated', (frame) => {
      if (frame !== page.mainFrame()) return;
      const navUrl = frame.url();
      if (!navUrl || navUrl.startsWith('about:')) return;
      const last = this.steps[this.steps.length - 1];
      if (last && last.action === 'navigate' && last.url === navUrl) return;
      this.recordStep({
        action: 'navigate',
        url: navUrl,
        timestamp: Date.now(),
        target: {
          tagName: 'document',
          targetLabel: inferModuleNameFromRoute(resolveRoutePath(navUrl)),
        },
      }).catch(() => {});
    });
  }
}

export interface JourneyGherkinDraftResult {
  featureText: string;
  pageObjectCode: string;
  pageObjectFileName: string;
  testDataPrefix: 'ONESPEC_TEST_';
  stepCount: number;
}

/**
 * Converts a recorded Guided Browser journey into an editable Gherkin UAT draft + Playwright POM.
 * Prefixes non-secret fill values with ONESPEC_TEST_ and embeds user-supplied Then acceptance criteria.
 */
export function convertJourneyToGherkinDraft(
  journey: RecordedJourney,
  acceptanceCriteriaByStep: Record<number, string> = {}
): JourneyGherkinDraftResult {
  const pom = generatePlaywrightPomFromJourney(journey);
  const featureName = journey.title || `Recorded Business Journey (${journey.journeyId})`;
  const scenarioTitle = `UAT E2E Flow: ${featureName}`;
  const lines: string[] = [
    `Feature: ${featureName}`,
    `  Scenario: ${scenarioTitle}`,
  ];

  const steps = journey.steps || [];
  steps.forEach((step, idx) => {
    const stepNum = step.stepIndex ?? idx + 1;
    const label = step.targetLabel || step.routePath || step.action;
    if (step.action === 'navigate') {
      lines.push(`    Given user navigates to "${step.routePath || step.url}"`);
    } else if (step.action === 'fill') {
      const val =
        step.isSensitive
          ? 'ONESPEC_TEST_SECRET_MASKED'
          : step.inputValueMasked && step.inputValueMasked.startsWith('ONESPEC_TEST_')
          ? step.inputValueMasked
          : `ONESPEC_TEST_${(step.inputValueMasked || 'VALUE').replace(/\s+/g, '_')}`;
      lines.push(`    When user enters "${val}" into "${label}"`);
    } else if (step.action === 'select') {
      lines.push(`    When user selects "${step.selectedOptionLabel || 'ONESPEC_TEST_OPTION'}" in "${label}"`);
    } else {
      lines.push(`    When user clicks "${label}"`);
    }

    const customThen = acceptanceCriteriaByStep[stepNum]?.trim();
    if (customThen) {
      lines.push(`    Then ${customThen}`);
    }
  });

  if (!Object.values(acceptanceCriteriaByStep).some((v) => v && v.trim())) {
    lines.push(`    Then the journey completes cleanly with zero runtime errors`);
  }

  return {
    featureText: `${lines.join('\n')}\n`,
    pageObjectCode: pom.pageObjectCode,
    pageObjectFileName: pom.pageObjectPath,
    testDataPrefix: 'ONESPEC_TEST_',
    stepCount: steps.length,
  };
}
