import type { Page } from 'playwright';
import type { CapturedNetworkRequest } from './networkCapture';

/**
 * Expand collapsible sidebars and menu accordions
 */
export async function expandSidebarMenus(page: Page): Promise<void> {
  if (page.isClosed()) return;
  try {
    const expandSelector =
      'aside [aria-expanded="false"]:visible, nav [aria-expanded="false"]:visible, .sidebar [aria-expanded="false"]:visible, .el-sub-menu__title:visible, .ant-menu-submenu-title:visible, .v-list-group__header:visible, .sidebar .has-submenu:visible, aside li > div[role="button"]:visible, aside details:not([open]) > summary:visible';
    const expandables = await page.locator(expandSelector).all().catch(() => []);
    for (const item of expandables) {
      if (page.isClosed()) break;
      try {
        const isExpanded = await item.getAttribute('aria-expanded').catch(() => null);
        if (isExpanded === 'true') continue;
        await item.click({ timeout: 1500 }).catch(() => {});
        await page.waitForTimeout(400);
      } catch {}
    }
  } catch {}
}

/**
 * Normalize & filter SPA route paths so dynamic wildcards, static assets, and auth exit paths are excluded
 */
export function normalizeDiscoveredRoutePath(rawPath: string, currentOrigin?: string): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  let clean = rawPath.trim();
  if (!clean || clean === '#' || clean.startsWith('javascript:') || clean.startsWith('mailto:')) return null;
  if (clean.startsWith('#/')) clean = clean.slice(1);
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    try {
      const parsed = new URL(clean);
      if (currentOrigin && parsed.origin !== currentOrigin) return null;
      clean = parsed.pathname;
    } catch {
      return null;
    }
  } else if (!clean.startsWith('/')) {
    clean = `/${clean}`;
  }
  clean = clean.split('?')[0].split('#')[0];
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  if (
    !clean ||
    clean.includes(':') ||
    clean.includes('*') ||
    clean.includes('//') ||
    clean.startsWith('/_nuxt') ||
    clean.startsWith('/_next') ||
    clean.startsWith('/api/') ||
    clean.startsWith('/v1/') ||
    clean.startsWith('/v2/') ||
    clean.startsWith('/static/') ||
    clean.startsWith('/assets/') ||
    clean.startsWith('/images/') ||
    clean.startsWith('/fonts/') ||
    clean.startsWith('/favicon') ||
    /\.(js|mjs|cjs|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|eot|map|json|xml|pdf)$/i.test(clean)
  ) {
    return null;
  }
  if (/^\/(login|signin|sign-in|logout|signout|sign-out|register|signup|forgot-password|reset-password|auth\/callback)(\/|$)/i.test(clean)) {
    return null;
  }
  return clean;
}

/**
 * Resolve human-readable feature module name from page heading, fallback title, or URL path
 * Prevents generic app titles ("Beranda · Mobospace") from being stamped onto sub-routes
 */
export function resolveFeatureModuleName(pageHeading: string, routePath: string, fallbackTitle?: string): string {
  const cleanHeading = (pageHeading || '').trim().replace(/\s+/g, ' ');
  const cleanFallback = (fallbackTitle || '').trim().replace(/\s+/g, ' ');
  const isGeneric = (label: string) => {
    if (!label) return true;
    if (/^(masuk|login|sign\s*in|welcome|app|home)$/i.test(label)) return true;
    if (/^beranda(\s*[·|-].*)?$/i.test(label) && routePath !== '/' && !routePath.includes('beranda')) return true;
    if (/^dashboard\s*enterprise\s*portal$/i.test(label) && routePath !== '/' && !routePath.includes('dashboard')) return true;
    return false;
  };
  if (!isGeneric(cleanHeading) && cleanHeading.length <= 70) return cleanHeading;
  if (!isGeneric(cleanFallback) && cleanFallback.length <= 70) return cleanFallback;
  if (routePath && routePath !== '/') {
    const segments = routePath
      .replace(/^\/+/, '')
      .split('/')
      .filter(Boolean)
      .map((seg) =>
        seg
          .split(/[-_]+/)
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
      );
    if (segments.length > 0) return segments.join(' - ');
  }
  return cleanHeading || cleanFallback || 'Dashboard Overview';
}

/**
 * Fetch up to 30 same-origin JS chunks (also collecting script[src] from DOM) for route + API AST inspection
 */
export async function fetchJsChunksForRoutesAndApis(
  page: Page,
  currentOrigin: string,
  discoveredJsChunks: string[],
  rawJsSnippets: Array<{ chunkUrl: string; jsCode: string }>,
  discoveredJsApis: Array<{ path: string; sourceChunk: string }>
): Promise<string[]> {
  if (page.isClosed()) return rawJsSnippets.map((s) => s.jsCode);
  try {
    const domScripts = await page
      .evaluate(() =>
        Array.from(document.querySelectorAll('script[src]'))
          .map((s) => (s as HTMLScriptElement).src)
          .filter(Boolean)
      )
      .catch(() => [] as string[]);
    for (const sUrl of domScripts) {
      if (sUrl.startsWith(currentOrigin) && !discoveredJsChunks.includes(sUrl)) {
        discoveredJsChunks.push(sUrl);
      }
    }
  } catch {}

  const jsTexts: string[] = rawJsSnippets.map((s) => s.jsCode);
  for (const chunkUrl of discoveredJsChunks.slice(0, 30)) {
    if (page.isClosed()) break;
    try {
      if (rawJsSnippets.some((s) => s.chunkUrl === chunkUrl)) continue;
      const resp = await page.request.get(chunkUrl, { timeout: 2500 }).catch(() => null);
      if (resp && resp.ok()) {
        const jsText = await resp.text();
        if (jsText && jsText.length > 50) {
          jsTexts.push(jsText);
          if (rawJsSnippets.length < 24) {
            rawJsSnippets.push({ chunkUrl, jsCode: jsText.slice(0, 80000) });
          }
          const apiRegex = /(?:['"`])(\/(?:api|v1|v2|auth)[a-zA-Z0-9_\-\/{}:]*)(?:['"`])/g;
          let match;
          while ((match = apiRegex.exec(jsText)) !== null) {
            const apiPath = match[1];
            if (
              !discoveredJsApis.some((a) => a.path === apiPath) &&
              !apiPath.includes('node_modules') &&
              !apiPath.endsWith('.js')
            ) {
              discoveredJsApis.push({ path: apiPath, sourceChunk: chunkUrl });
            }
          }
        }
      }
    } catch {}
  }
  return jsTexts;
}

/**
 * LAYER 1: SPA Router Memory (Vue 3 / Nuxt 3 / Next.js / React Router) & JS Bundle Route Introspection
 */
export async function extractAllSpaRoutes(
  page: Page,
  currentOrigin: string,
  jsChunksText: string[] = []
): Promise<Array<{ path: string; title: string }>> {
  const rawRoutes: Array<{ path: string; title: string }> = [];
  if (!page.isClosed()) {
    const memRoutes = await page
      .evaluate(() => {
        const out: Array<{ path: string; title: string }> = [];
        const pushRoute = (p: unknown, t: unknown) => {
          if (typeof p === 'string' && p.trim()) {
            out.push({ path: p.trim(), title: typeof t === 'string' ? t.trim() : '' });
          }
        };
        // Vue 3 / Nuxt 3 Router Introspection
        const roots = [
          document.querySelector('#__nuxt'),
          document.querySelector('#app'),
          ...Array.from(document.querySelectorAll('body > div')),
        ].filter(Boolean) as any[];
        for (const root of roots) {
          const vueApp = root?.__vue_app__;
          const gp = vueApp?.config?.globalProperties;
          const router = gp?.$router || gp?.router;
          if (router && typeof router.getRoutes === 'function') {
            try {
              const routes = router.getRoutes();
              if (Array.isArray(routes)) {
                for (const r of routes) {
                  pushRoute(r?.path, r?.meta?.title || r?.meta?.label || r?.name || '');
                }
              }
            } catch {}
          }
          const vRouter = root?.__vueParentComponent?.appContext?.config?.globalProperties?.$router;
          if (vRouter && typeof vRouter.getRoutes === 'function') {
            try {
              for (const r of vRouter.getRoutes()) {
                pushRoute(r?.path, r?.meta?.title || r?.meta?.label || r?.name || '');
              }
            } catch {}
          }
        }
        // Nuxt 2 / __NUXT__ fallback
        const w = window as any;
        if (w.$nuxt?.$router?.options?.routes && Array.isArray(w.$nuxt.$router.options.routes)) {
          for (const r of w.$nuxt.$router.options.routes) {
            pushRoute(r?.path, r?.meta?.title || r?.name || '');
          }
        }
        if (w.__NUXT__ && typeof w.__NUXT__.routePath === 'string') {
          pushRoute(w.__NUXT__.routePath, '');
        }
        // Next.js / React Router Introspection
        const sortedPages = w.__BUILD_MANIFEST?.sortedPages;
        if (Array.isArray(sortedPages)) {
          for (const p of sortedPages) pushRoute(p, '');
        }
        if (w.__NEXT_DATA__ && typeof w.__NEXT_DATA__.page === 'string') {
          pushRoute(w.__NEXT_DATA__.page, '');
        }
        const nextScript = document.getElementById('__NEXT_DATA__');
        if (nextScript?.textContent) {
          try {
            const nd = JSON.parse(nextScript.textContent);
            if (typeof nd?.page === 'string') pushRoute(nd.page, '');
          } catch {}
        }
        // Inline script route definitions
        const routeRegex = /(?:path|to|href)\s*:\s*['"](\/[a-zA-Z0-9_\-\/]+)['"]/g;
        document.querySelectorAll('script:not([src])').forEach((sc) => {
          const txt = sc.textContent || '';
          let m;
          while ((m = routeRegex.exec(txt)) !== null) {
            pushRoute(m[1], '');
          }
        });
        return out;
      })
      .catch(() => [] as Array<{ path: string; title: string }>);
    rawRoutes.push(...memRoutes);
  }

  // Client JS Bundle Route Regex Scan
  const bundleRouteRegex = /(?:path|to|href)\s*:\s*['"](\/[a-zA-Z0-9_\-\/]+)['"]/g;
  for (const jsCode of jsChunksText) {
    let match;
    bundleRouteRegex.lastIndex = 0;
    while ((match = bundleRouteRegex.exec(jsCode)) !== null) {
      rawRoutes.push({ path: match[1], title: '' });
    }
  }

  const routeMap = new Map<string, string>();
  for (const item of rawRoutes) {
    const norm = normalizeDiscoveredRoutePath(item.path, currentOrigin);
    if (!norm) continue;
    const prev = routeMap.get(norm);
    const title = item.title && !isGenericRouteName(item.title) ? item.title : resolveFeatureModuleName('', norm, '');
    if (!prev || (prev === resolveFeatureModuleName('', norm, '') && item.title)) {
      routeMap.set(norm, title);
    }
  }

  return Array.from(routeMap.entries()).map(([p, title]) => ({ path: p, title }));

  function isGenericRouteName(t: string): boolean {
    return /^(index|default|layout|page|root)$/i.test(t.trim());
  }
}

/**
 * LAYER 2: Recursive Left-Sidebar Accordion Expander (Geometric x < 320 + DOM discovery)
 * Expands collapsed v-if accordions and harvests both <a href> and @click router.push items
 */
export async function expandAllSidebarMenusAndHarvestLinks(
  page: Page,
  currentOrigin: string
): Promise<Array<{ path: string; title: string }>> {
  if (page.isClosed()) return [];
  const harvested = new Map<string, string>();
  const recordRoute = (rawHref: string | null | undefined, label: string) => {
    if (!rawHref) return;
    const norm = normalizeDiscoveredRoutePath(rawHref, currentOrigin);
    if (norm) {
      const cleanLabel = (label || '').trim().replace(/\s+/g, ' ');
      const title = cleanLabel && cleanLabel.length <= 60 ? cleanLabel : resolveFeatureModuleName('', norm, '');
      if (!harvested.has(norm) || (harvested.get(norm) === resolveFeatureModuleName('', norm, '') && cleanLabel)) {
        harvested.set(norm, title);
      }
    }
  };

  try {
    for (let pass = 1; pass <= 3; pass++) {
      if (page.isClosed()) break;
      const passItems = await page
        .evaluate((baseOrigin) => {
          const out: Array<{ href: string; text: string }> = [];
          const isVisible = (el: Element): boolean => {
            const h = el as HTMLElement;
            const st = window.getComputedStyle(h);
            const r = h.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && r.width > 0 && r.height > 0;
          };

          const sidebarRoots = Array.from(
            document.querySelectorAll('aside, nav, .sidebar, .sidebar-wrapper, [role="navigation"], [class*="sidebar" i], [class*="layout-menu" i]')
          ).filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < 360 && r.width > 40 && isVisible(el);
          });

          const searchContainers = sidebarRoots.length > 0 ? sidebarRoots : [document.body];

          for (const container of searchContainers) {
            container.querySelectorAll('a[href]').forEach((a) => {
              if (!isVisible(a)) return;
              const href = a.getAttribute('href') || '';
              const text = (a.textContent || '').trim().replace(/\s+/g, ' ');
              if (href && !href.startsWith('javascript:') && href !== '#') {
                try {
                  const full = href.startsWith('#/') ? `${baseOrigin}/${href.slice(2)}` : new URL(href, baseOrigin).href;
                  out.push({ href: full, text });
                } catch {}
              }
            });

            container.querySelectorAll('[data-href], [data-path], [data-to], [data-route]').forEach((el) => {
              if (!isVisible(el)) return;
              const val = el.getAttribute('data-href') || el.getAttribute('data-path') || el.getAttribute('data-to') || el.getAttribute('data-route') || '';
              const text = (el.textContent || '').trim().replace(/\s+/g, ' ');
              if (val) out.push({ href: val, text });
            });
          }
          return out;
        }, currentOrigin)
        .catch(() => [] as Array<{ href: string; text: string }>);

      for (const item of passItems) {
        recordRoute(item.href, item.text);
      }

      await expandSidebarMenus(page);
    }
  } catch {}

  return Array.from(harvested.entries()).map(([p, title]) => ({ path: p, title }));
}

/**
 * LAYER 3: Command Palette ("Search pages..." / Ctrl+K / Cmd+K) Route Harvester
 */
export async function harvestCommandPaletteRoutes(
  page: Page,
  currentOrigin: string
): Promise<Array<{ path: string; title: string }>> {
  if (page.isClosed()) return [];
  const harvested = new Map<string, string>();
  try {
    const triggerLoc = page
      .locator(
        'button:has-text("Search pages"):visible, input[placeholder*="Search pages" i]:visible, [aria-label*="Search pages" i]:visible, button:has-text("⌘K"):visible, button:has-text("Ctrl+K"):visible'
      )
      .first();
    let opened = false;
    if (await triggerLoc.isVisible().catch(() => false)) {
      await triggerLoc.click({ timeout: 1500 }).catch(() => {});
      opened = true;
    } else {
      await page.keyboard.press('Control+KeyK').catch(() => {});
      await page.waitForTimeout(250);
      const hasDialog = await page
        .locator('[role="dialog"]:visible, [cmdk-dialog]:visible, [role="listbox"]:visible')
        .first()
        .isVisible()
        .catch(() => false);
      if (!hasDialog) {
        await page.keyboard.press('Meta+KeyK').catch(() => {});
      }
      opened = true;
    }

    if (opened) {
      await page.waitForTimeout(500);
      const items = await page
        .evaluate((baseOrigin) => {
          const isVis = (el: Element): boolean => {
            const h = el as HTMLElement;
            const st = window.getComputedStyle(h);
            const r = h.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0' && r.width > 0 && r.height > 0;
          };
          const modals = Array.from(
            document.querySelectorAll('[role="dialog"], [cmdk-dialog], .modal, [role="listbox"], [data-radix-popper-content-wrapper]')
          ).filter((m) => isVis(m));
          const found: Array<{ href: string; title: string }> = [];
          for (const m of modals) {
            m.querySelectorAll('a[href]').forEach((a) => {
              const href = a.getAttribute('href') || '';
              const title = (a.textContent || '').trim().replace(/\s+/g, ' ');
              if (href && !href.startsWith('javascript:') && href !== '#') {
                try {
                  const full = href.startsWith('#/') ? `${baseOrigin}/${href.slice(2)}` : new URL(href, baseOrigin).href;
                  found.push({ href: full, title });
                } catch {}
              }
            });
            m.querySelectorAll('[data-href], [data-path], [data-to], [role="option"], [cmdk-item]').forEach((opt) => {
              const raw = opt.getAttribute('data-href') || opt.getAttribute('data-path') || opt.getAttribute('data-to') || '';
              const title = (opt.textContent || '').trim().replace(/\s+/g, ' ');
              if (raw) {
                found.push({ href: raw, title });
              } else {
                const pathMatch = title.match(/(\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)/i);
                if (pathMatch) found.push({ href: pathMatch[1], title: title.replace(pathMatch[1], '').trim() || pathMatch[1] });
              }
            });
          }
          return found;
        }, currentOrigin)
        .catch(() => [] as Array<{ href: string; title: string }>);

      for (const item of items) {
        const norm = normalizeDiscoveredRoutePath(item.href, currentOrigin);
        if (norm) harvested.set(norm, item.title || resolveFeatureModuleName('', norm, ''));
      }
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(250);
    }
  } catch {}
  return Array.from(harvested.entries()).map(([p, title]) => ({ path: p, title }));
}

/**
 * Parameterizes route paths to prevent explosive duplication of detail pages.
 * Converts numeric IDs (/12345), UUIDs, and Mongo ObjectIds (24 hex) into :id.
 * Correctly preserves SPA hash routes (e.g. #/orders/123 -> #/orders/:id).
 * Preserves semantic non-ID words (e.g. /orders/create, /users/new, /admin/settings).
 */
export function parameterizeRoutePath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  let str = rawPath.trim();
  if (!str) return '/';

  // Extract hash part if present
  let prefix = '';
  let pathPart = str;

  // Strip query string from pathPart
  const queryIndex = pathPart.indexOf('?');
  if (queryIndex !== -1) {
    pathPart = pathPart.slice(0, queryIndex);
  }

  // Handle SPA Hash routes e.g. /#/orders/123 or #/orders/123 or /app/#/orders/123
  const hashIdx = pathPart.indexOf('#');
  if (hashIdx !== -1) {
    prefix = pathPart.slice(0, hashIdx + 1); // e.g. '#' or '/#' or '/app/#'
    pathPart = pathPart.slice(hashIdx + 1);
    if (!pathPart.startsWith('/')) {
      prefix += '/';
      pathPart = '/' + pathPart;
    }
  }

  // Normalize leading slash for parameterization
  const hadLeadingSlash = pathPart.startsWith('/');
  const segments = pathPart.split('/').filter(Boolean);

  const parameterizedSegments = segments.map((seg) => {
    // If already parameterized like :id, :code, keep it
    if (seg.startsWith(':')) return seg;

    // 1. Pure numeric segment of any length e.g. 12345, 1, 999
    if (/^\d+$/.test(seg)) {
      return ':id';
    }

    // 2. Standard UUID format (8-4-4-4-12 hex)
    if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(seg)) {
      return ':id';
    }

    // 3. Mongo ObjectId (24 hex characters)
    if (/^[0-9a-fA-F]{24}$/.test(seg)) {
      return ':id';
    }

    // 4. NanoID / CUID / Alphanumeric hash IDs (>= 16 characters containing both numbers and letters)
    if (seg.length >= 16 && /^[a-zA-Z0-9_-]+$/.test(seg) && /[0-9]/.test(seg) && /[a-zA-Z]/.test(seg)) {
      return ':id';
    }

    // 5. Business prefixed alphanumeric IDs e.g. ORD-001, INV-2024, USR-1234
    if (/^[a-zA-Z]{2,8}-\d+$/i.test(seg)) {
      return ':id';
    }

    // 6. OpenAPI / Laravel / FastAPI path params e.g. {id}, {order_id}
    if (/^\{[a-zA-Z0-9_]+\}$/.test(seg)) {
      return ':id';
    }

    // 6. Next.js App / Pages router dynamic segments e.g. [id], [...slug]
    if (/^\[\.{0,3}[a-zA-Z0-9_]+\]$/.test(seg)) {
      return ':id';
    }

    return seg;
  });

  let joined = parameterizedSegments.join('/');
  if (hadLeadingSlash || !prefix) {
    joined = '/' + joined;
  }

  if (prefix) {
    if (prefix.endsWith('/') && joined.startsWith('/')) {
      return prefix + joined.slice(1);
    }
    return prefix + joined;
  }

  // Trailing slash cleanup: keep single '/' as '/', otherwise no trailing slash
  if (joined.length > 1 && joined.endsWith('/')) {
    joined = joined.slice(0, -1);
  }

  return joined;
}
