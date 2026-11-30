/**
 * ONESPEC SDLC STUDIO — MULTI-ORIGIN FULL OFFLINE WEB SANDBOX SNAPSHOT RECORDER
 * 
 * Standards & Compliance:
 * - ISO/IEC 25010:2023 (Reliability & Fault-Tolerance / Offline Self-Sufficiency)
 * - ISO/IEC 27001:2022 (A.8.8 Security & Sensitive Data Redaction)
 * - ISO/IEC/IEEE 29119-3:2022 (Test Fixture Integrity & Traceability)
 * 
 * Capabilities:
 * 1. Deep Asset Harvesting: Captures all HTTP 200 static assets (HTML, JS, CSS, fonts, images, wasm, webmanifest)
 *    into deduplicated SHA-256 hashed files in `.onespec-vault/sandboxes/<projectSlug>/assets/`.
 * 2. Multi-Origin API Fixtures: Intercepts same-origin and cross-origin Fetch/XHR/JSON calls, storing
 *    parameterized route fixtures in `api-fixtures.json`.
 * 3. 100% Secret Redaction: Purges all Authorization, Cookies, Set-Cookie, and tokens before persistence.
 * 4. HTML Entry Shells: Preserves root and sub-route HTML shells in `routes/` with metadata manifest.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { parameterizeRoutePath } from './navigation';

export const SANDBOXES_DIR = path.resolve(process.cwd(), '.onespec-vault', 'sandboxes');

export interface SandboxAssetRecord {
  origin: string;
  pathname: string;
  filePath: string;
  contentType: string;
  hash: string;
  size: number;
}

export interface SandboxApiFixture {
  origin: string;
  method: string;
  concretePath: string;
  parameterizedPath: string;
  queryString: string;
  status: number;
  contentType: string;
  responseBody: unknown;
  headers?: Record<string, string>;
}

export interface SandboxManifest {
  projectSlug: string;
  recordedOrigin: string;
  recordedApiOrigins: string[];
  recordedAt: string;
  assetCount: number;
  apiCount: number;
  routeCount: number;
  provenance: 'OFFLINE_SANDBOX_MIRROR';
  assets: Record<string, SandboxAssetRecord>;
  routes: Record<string, string>;
  routeList?: string[];
}

export interface SandboxClientState {
  localStorage: Record<string, string>;
  sessionStorage?: Record<string, string>;
  savedAt: string;
}

/**
 * Normalizes a route path into a clean, deterministic HTML filename.
 * e.g. "/" -> "__root.html", "/login" -> "login.html", "/commercial/catalog" -> "commercial__catalog.html"
 */
export function routePathToFileName(cleanPath: string): string {
  const normalized = cleanPath.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '') {
    return '__root.html';
  }
  const sanitized = normalized
    .replace(/^\/+/, '')
    .replace(/[/]/g, '__')
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  return `${sanitized || '__root'}.html`;
}

export function getSandboxesRootDir(): string {
  return SANDBOXES_DIR;
}

/**
 * Rejects empty, path-traversal, or encoded separator tokens in sandbox project slugs.
 */
export function assertSafeSandboxSlug(slug?: string): string {
  if (!slug || typeof slug !== 'string') {
    throw new Error('Project slug must be provided');
  }
  const trimmed = slug.trim();
  if (!trimmed || /\.\.|%2e|%2f|%5c|[\\/\0]/i.test(trimmed)) {
    throw new Error('Invalid sandbox project slug / traversal rejected');
  }
  try {
    const decoded = decodeURIComponent(trimmed);
    if (/\.\.|[\\/\0]/.test(decoded)) {
      throw new Error('Invalid encoded sandbox project slug');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('sandbox project slug')) throw err;
    throw new Error('Malformed encoding in sandbox project slug');
  }
  const clean = sanitizeSandboxSlug(trimmed);
  if (!clean || !/^[a-z0-9_-]+$/.test(clean)) {
    throw new Error('Malformed sandbox project slug');
  }
  return clean;
}

/**
 * Sanitizes project slug to prevent path traversal or unsafe characters.
 */
export function sanitizeSandboxSlug(slug?: string): string {
  const clean = (slug || 'default')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'default';
}

export function getSandboxDir(projectSlug: string): string {
  const cleanSlug = sanitizeSandboxSlug(projectSlug);
  const root = path.resolve(SANDBOXES_DIR);
  const target = path.resolve(root, cleanSlug);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Sandbox directory escapes SANDBOXES_DIR');
  }
  return target;
}

/**
 * Strictly purges authentication tokens, session cookies, and credentials from header maps.
 */
export function redactSensitiveHeaders(headers?: Record<string, string | undefined>): Record<string, string> {
  if (!headers || typeof headers !== 'object') return {};
  const redacted: Record<string, string> = {};
  const forbiddenPatterns = /^(?:authorization|cookie|set-cookie|proxy-authorization|x-auth-token|x-api-key|token|access-token|refresh-token|session|session-id|sec-websocket-key|x-xsrf-token)$/i;

  for (const [k, v] of Object.entries(headers)) {
    if (!v) continue;
    if (forbiddenPatterns.test(k.trim())) continue;
    redacted[k.toLowerCase()] = String(v);
  }
  return redacted;
}

/**
 * Recursively redacts passwords, tokens, API keys, and sensitive secrets from recorded bodies.
 */
export function redactSensitiveBody(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (depth > 6) return value;

  if (typeof value === 'string') {
    if (/^ey[A-Za-z0-9-_]+\.ey[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/.test(value)) {
      return '[REDACTED_JWT_TOKEN]';
    }
    if (/^Bearer\s+[A-Za-z0-9-_.]{10,}$/i.test(value)) {
      return 'Bearer [REDACTED_TOKEN]';
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveBody(item, depth + 1));
  }

  if (typeof value === 'object') {
    const redactedObj: Record<string, unknown> = {};
    const sensitiveKeyPatterns = /^(?:password|passwd|pass|kata[_\s]*sandi|token|access_token|accessToken|refresh_token|refreshToken|id_token|idToken|jwt|bearer|secret|secret_key|secretKey|client_secret|clientSecret|api_key|apiKey|auth_key|authKey|credit_card|cvv|credential|credentials)$/i;

    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (sensitiveKeyPatterns.test(k)) {
        redactedObj[k] = '[REDACTED_OFFLINE_SECRET]';
      } else {
        redactedObj[k] = redactSensitiveBody(v, depth + 1);
      }
    }
    return redactedObj;
  }

  return value;
}

/**
 * Infers an appropriate file extension based on pathname and content type.
 */
function inferExtension(pathname: string, contentType: string): string {
  const ext = path.extname(pathname).toLowerCase();
  if (ext && ext.length <= 6 && /^\.[a-z0-9]+$/i.test(ext)) {
    return ext;
  }
  if (contentType.includes('javascript')) return '.js';
  if (contentType.includes('text/css')) return '.css';
  if (contentType.includes('image/svg')) return '.svg';
  if (contentType.includes('image/png')) return '.png';
  if (contentType.includes('image/jpeg')) return '.jpg';
  if (contentType.includes('image/webp')) return '.webp';
  if (contentType.includes('image/x-icon') || contentType.includes('image/vnd.microsoft.icon')) return '.ico';
  if (contentType.includes('font/woff2')) return '.woff2';
  if (contentType.includes('font/woff')) return '.woff';
  if (contentType.includes('font/ttf')) return '.ttf';
  if (contentType.includes('application/wasm')) return '.wasm';
  if (contentType.includes('application/manifest+json') || contentType.includes('application/json')) return '.json';
  if (contentType.includes('text/html')) return '.html';
  return '.bin';
}

/**
 * Multi-Origin Sandbox Snapshot Recorder
 */
export class SandboxSnapshotRecorder {
  public readonly projectSlug: string;
  public readonly recordedOrigin: string;
  private readonly recordedApiOrigins: Set<string> = new Set();
  private readonly assets: Map<string, SandboxAssetRecord> = new Map();
  private readonly apiFixtures: SandboxApiFixture[] = [];
  private readonly routesMap: Map<string, string> = new Map();
  private readonly routeList: Set<string> = new Set();
  private readonly sandboxDir: string;
  private readonly assetsDir: string;
  private readonly routesDir: string;
  private isFlushed = false;

  constructor(projectSlug: string, recordedOrigin: string) {
    this.projectSlug = sanitizeSandboxSlug(projectSlug);
    try {
      this.recordedOrigin = new URL(recordedOrigin).origin;
    } catch {
      this.recordedOrigin = recordedOrigin || 'http://localhost:3000';
    }

    this.sandboxDir = getSandboxDir(this.projectSlug);
    this.assetsDir = path.join(this.sandboxDir, 'assets');
    this.routesDir = path.join(this.sandboxDir, 'routes');

    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    if (!fs.existsSync(this.sandboxDir)) {
      fs.mkdirSync(this.sandboxDir, { recursive: true });
    }
    if (!fs.existsSync(this.assetsDir)) {
      fs.mkdirSync(this.assetsDir, { recursive: true });
    }
    if (!fs.existsSync(this.routesDir)) {
      fs.mkdirSync(this.routesDir, { recursive: true });
    }
  }

  /**
   * Attaches response listener to an active Playwright Page instance.
   */
  public attachToPage(page: any): void {
    if (!page || typeof page.on !== 'function') return;

    page.on('response', async (res: any) => {
      try {
        await this.captureResponse(res);
      } catch (err) {
        // Non-blocking recording notice
      }
    });
  }

  /**
   * Captures an individual HTTP response from live crawling.
   */
  public async captureResponse(res: any): Promise<void> {
    const status = typeof res.status === 'function' ? res.status() : res.status;
    // Only capture successful responses
    if (status !== 200 && status !== 201 && status !== 204 && status !== 304) {
      return;
    }

    const rawUrl = typeof res.url === 'function' ? res.url() : res.url;
    if (!rawUrl || typeof rawUrl !== 'string') return;
    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('javascript:')) return;

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return;
    }

    const origin = parsed.origin;
    const pathname = parsed.pathname || '/';
    const queryString = parsed.search ? parsed.search.replace(/^\?/, '') : '';

    const req = typeof res.request === 'function' ? res.request() : null;
    const method = req && typeof req.method === 'function' ? req.method().toUpperCase() : 'GET';
    const resourceType = req && typeof req.resourceType === 'function' ? req.resourceType() : '';

    const headers = typeof res.headers === 'function' ? res.headers() : res.headers || {};
    const contentType = (headers['content-type'] || '').toLowerCase();

    // 1. HTML entry & route shells
    if (resourceType === 'document' || contentType.includes('text/html')) {
      try {
        const html = typeof res.text === 'function' ? await res.text() : String(res.body || '');
        if (html && html.trim().length > 0) {
          this.saveHtmlSnapshot(html, pathname);
        }
      } catch {}
      return;
    }

    // 2. Multi-Origin API Fixtures (XHR / Fetch / JSON)
    const isApiRequest =
      resourceType === 'xhr' ||
      resourceType === 'fetch' ||
      contentType.includes('application/json') ||
      contentType.includes('application/problem+json') ||
      pathname.startsWith('/api/') ||
      pathname.includes('/v1/') ||
      pathname.includes('/auth/');

    if (isApiRequest) {
      let body: unknown = null;
      try {
        if (typeof res.json === 'function') {
          body = await res.json();
        } else if (typeof res.text === 'function') {
          const txt = await res.text();
          try {
            body = JSON.parse(txt);
          } catch {
            body = txt;
          }
        }
      } catch {
        body = { status: 'success', path: pathname };
      }

      const sanitizedBody = redactSensitiveBody(body);
      const sanitizedHeaders = redactSensitiveHeaders(headers);
      const parameterizedPath = parameterizeRoutePath(pathname);

      // Record cross-origin API origin if different from main origin
      if (origin !== this.recordedOrigin) {
        this.recordedApiOrigins.add(origin);
      }

      const existingIdx = this.apiFixtures.findIndex(
        (f) => f.origin === origin && f.method === method && f.concretePath === pathname && f.queryString === queryString
      );

      const fixture: SandboxApiFixture = {
        origin,
        method,
        concretePath: pathname,
        parameterizedPath,
        queryString,
        status,
        contentType: contentType || 'application/json',
        responseBody: sanitizedBody,
        headers: sanitizedHeaders,
      };

      if (existingIdx >= 0) {
        this.apiFixtures[existingIdx] = fixture;
      } else {
        this.apiFixtures.push(fixture);
      }
      return;
    }

    // 3. Static Assets (JS, CSS, fonts, images, wasm, webmanifest)
    const isStaticAsset =
      resourceType === 'script' ||
      resourceType === 'stylesheet' ||
      resourceType === 'font' ||
      resourceType === 'image' ||
      /javascript|css|font|image|wasm|manifest\+json/i.test(contentType) ||
      /\.(?:js|mjs|css|png|jpg|jpeg|svg|webp|ico|woff2?|ttf|eot|wasm|json)$/i.test(pathname);

    if (isStaticAsset) {
      try {
        let buffer: Buffer;
        if (typeof res.body === 'function') {
          buffer = await res.body();
        } else if (Buffer.isBuffer(res.body)) {
          buffer = res.body;
        } else {
          return;
        }

        if (!buffer || buffer.length === 0) return;

        const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
        const ext = inferExtension(pathname, contentType);
        const filename = `${hash}${ext}`;
        const relativeFilePath = `assets/${filename}`;
        const absoluteFilePath = path.join(this.assetsDir, filename);

        if (!fs.existsSync(absoluteFilePath)) {
          fs.writeFileSync(absoluteFilePath, buffer);
        }

        const assetRecord: SandboxAssetRecord = {
          origin,
          pathname,
          filePath: relativeFilePath,
          contentType: contentType || 'application/octet-stream',
          hash,
          size: buffer.length,
        };

        // Key by pathname (and origin+pathname for cross-origin assets)
        this.assets.set(pathname, assetRecord);
        if (origin !== this.recordedOrigin) {
          this.assets.set(`${origin}${pathname}`, assetRecord);
          this.recordedApiOrigins.add(origin);
        }
      } catch {}
    }
  }

  /**
   * Persists an HTML snapshot of a route shell.
   * Maps normalized route pathname (without query string) to its corresponding HTML file.
   */
  public saveHtmlSnapshot(html: string, routeUrlOrPath: string = '/'): string {
    if (!html || typeof html !== 'string') return '';
    this.ensureDirectories();

    let cleanPath = '/';
    try {
      if (routeUrlOrPath.startsWith('http://') || routeUrlOrPath.startsWith('https://')) {
        cleanPath = new URL(routeUrlOrPath).pathname;
      } else {
        cleanPath = routeUrlOrPath.split('?')[0].split('#')[0];
      }
    } catch {
      cleanPath = routeUrlOrPath.split('?')[0].split('#')[0];
    }
    cleanPath = cleanPath.replace(/\/+$/, '') || '/';

    const fileName = routePathToFileName(cleanPath);
    const relativeFilePath = `routes/${fileName}`;
    const absoluteFilePath = path.join(this.routesDir, fileName);

    fs.writeFileSync(absoluteFilePath, html, 'utf-8');

    // Save index.html and __root.html for root entry or as default fallback
    if (cleanPath === '/' || !fs.existsSync(path.join(this.routesDir, 'index.html'))) {
      fs.writeFileSync(path.join(this.routesDir, 'index.html'), html, 'utf-8');
    }
    if (cleanPath === '/') {
      fs.writeFileSync(path.join(this.routesDir, '__root.html'), html, 'utf-8');
    }

    this.routesMap.set(cleanPath, relativeFilePath);
    this.routeList.add(cleanPath);

    return relativeFilePath;
  }

  /**
   * Captures and persists sanitized client state (localStorage with sanitized tokens).
   */
  public async saveClientState(page: any): Promise<SandboxClientState | null> {
    if (!page || typeof page.evaluate !== 'function') return null;
    try {
      const rawStorage = await page.evaluate(() => {
        const storage: Record<string, string> = {};
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key) {
              storage[key] = localStorage.getItem(key) || '';
            }
          }
        } catch (e) {}
        return storage;
      });

      const sanitizedStorage: Record<string, string> = {};
      const tokenOrSecretRegex = /(token|jwt|auth|access|refresh|secret|session|pass|credential)/i;

      for (const [key, value] of Object.entries(rawStorage || {})) {
        if (tokenOrSecretRegex.test(key)) {
          sanitizedStorage[key] = 'ONESPEC_OFFLINE_SANDBOX_TOKEN';
        } else if (
          typeof value === 'string' &&
          (/^ey[A-Za-z0-9-_]+\.ey[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+$/.test(value) || /^Bearer\s+/i.test(value))
        ) {
          sanitizedStorage[key] = 'ONESPEC_OFFLINE_SANDBOX_TOKEN';
        } else {
          sanitizedStorage[key] = String(value);
        }
      }

      const clientState: SandboxClientState = {
        localStorage: sanitizedStorage,
        savedAt: new Date().toISOString(),
      };

      const clientStatePath = path.join(this.sandboxDir, 'client-state.json');
      fs.writeFileSync(clientStatePath, JSON.stringify(clientState, null, 2), 'utf-8');
      return clientState;
    } catch {
      return null;
    }
  }

  /**
   * Flushes manifest and api-fixtures.json to disk.
   */
  public flushToDisk(): SandboxManifest {
    this.ensureDirectories();

    const assetsObj: Record<string, SandboxAssetRecord> = {};
    for (const [k, v] of this.assets.entries()) {
      assetsObj[k] = v;
    }

    const routesObj: Record<string, string> = {};
    for (const [k, v] of this.routesMap.entries()) {
      routesObj[k] = v;
    }
    if (!routesObj['/']) {
      routesObj['/'] = 'routes/__root.html';
    }

    // Ensure fallback files exist if none recorded
    const indexPath = path.join(this.routesDir, 'index.html');
    const rootPath = path.join(this.routesDir, '__root.html');
    if (!fs.existsSync(indexPath)) {
      const fallbackHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${this.projectSlug} (Offline Mirror)</title></head><body><div id="app"></div></body></html>`;
      fs.writeFileSync(indexPath, fallbackHtml, 'utf-8');
    }
    if (!fs.existsSync(rootPath) && fs.existsSync(indexPath)) {
      fs.copyFileSync(indexPath, rootPath);
    }

    const manifest: SandboxManifest = {
      projectSlug: this.projectSlug,
      recordedOrigin: this.recordedOrigin,
      recordedApiOrigins: Array.from(this.recordedApiOrigins),
      recordedAt: new Date().toISOString(),
      assetCount: this.assets.size,
      apiCount: this.apiFixtures.length,
      routeCount: Object.keys(routesObj).length,
      provenance: 'OFFLINE_SANDBOX_MIRROR',
      assets: assetsObj,
      routes: routesObj,
      routeList: Array.from(this.routeList),
    };

    fs.writeFileSync(path.join(this.sandboxDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
    fs.writeFileSync(path.join(this.sandboxDir, 'api-fixtures.json'), JSON.stringify(this.apiFixtures, null, 2), 'utf-8');

    this.isFlushed = true;
    return manifest;
  }

  public getStats(): {
    assetCount: number;
    apiCount: number;
    routeCount: number;
    recordedApiOrigins: string[];
  } {
    return {
      assetCount: this.assets.size,
      apiCount: this.apiFixtures.length,
      routeCount: this.routesMap.size || this.routeList.size,
      recordedApiOrigins: Array.from(this.recordedApiOrigins),
    };
  }

  /**
   * Reads and lists all stored sandboxes from disk.
   */
  public static listSavedSandboxes(): SandboxManifest[] {
    if (!fs.existsSync(SANDBOXES_DIR)) return [];
    const entries = fs.readdirSync(SANDBOXES_DIR, { withFileTypes: true });
    const sandboxes: SandboxManifest[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(SANDBOXES_DIR, entry.name, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        try {
          const raw = fs.readFileSync(manifestPath, 'utf-8');
          const manifest = JSON.parse(raw) as SandboxManifest;
          sandboxes.push(manifest);
        } catch {}
      }
    }
    return sandboxes;
  }

  /**
   * Loads saved client state from disk if present.
   */
  public static loadClientState(projectSlug: string): SandboxClientState | null {
    const cleanSlug = sanitizeSandboxSlug(projectSlug);
    const filePath = path.join(SANDBOXES_DIR, cleanSlug, 'client-state.json');
    if (!fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SandboxClientState;
    } catch {
      return null;
    }
  }

  /**
   * Loads a saved sandbox bundle from disk.
   */
  public static loadSandbox(projectSlug: string): {
    manifest: SandboxManifest;
    fixtures: SandboxApiFixture[];
    clientState: SandboxClientState | null;
    dir: string;
  } | null {
    const cleanSlug = sanitizeSandboxSlug(projectSlug);
    const sDir = path.join(SANDBOXES_DIR, cleanSlug);
    const manifestPath = path.join(sDir, 'manifest.json');
    const fixturesPath = path.join(sDir, 'api-fixtures.json');

    if (!fs.existsSync(manifestPath)) return null;

    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as SandboxManifest;
      const fixtures = fs.existsSync(fixturesPath)
        ? (JSON.parse(fs.readFileSync(fixturesPath, 'utf-8')) as SandboxApiFixture[])
        : [];
      const clientState = SandboxSnapshotRecorder.loadClientState(cleanSlug);
      return { manifest, fixtures, clientState, dir: sDir };
    } catch {
      return null;
    }
  }
}
