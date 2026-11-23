import type { Page } from 'playwright';
import type {
  FeatureModuleSurface,
  FeatureSurfaceInput,
  ScreenControlCatalogItem,
  SubTabCatalogItem,
} from '@/types/sdlc';

export interface HarvestedLoginInput {
  name: string;
  id: string;
  type: string;
  placeholder: string;
  label: string;
  required: boolean;
  selector: string;
  xPercent: number;
  yPercent: number;
}

export interface HarvestedLoginDropdown {
  name: string;
  label: string;
  selector: string;
  isCustom: boolean;
  options: string[];
  xPercent: number;
  yPercent: number;
}

export interface HarvestedLoginTab {
  label: string;
  selector: string;
  xPercent: number;
  yPercent: number;
}

export interface HarvestedLoginSubmit {
  text: string;
  selector: string;
  xPercent: number;
  yPercent: number;
}

export interface LoginSurfaceSnapshot {
  screenshotDataUrl?: string;
  inputs: HarvestedLoginInput[];
  dropdowns: HarvestedLoginDropdown[];
  tabs: HarvestedLoginTab[];
  submitButton?: HarvestedLoginSubmit;
  controls: ScreenControlCatalogItem[];
  capturedAt: string;
}

export async function harvestLoginSurface(page: Page): Promise<LoginSurfaceSnapshot> {
  // Give the SPA login form time to hydrate/render before screenshot + control harvest.
  await page.waitForTimeout(800).catch(() => {});

  const buf = await page
    .screenshot({ type: 'jpeg', quality: 55, fullPage: false })
    .catch(() => null);
  const screenshotDataUrl = buf ? `data:image/jpeg;base64,${buf.toString('base64')}` : undefined;

  const raw = await page
    .evaluate(() => {
      const isVisible = (el: Element | null): boolean => {
        if (!el) return false;
        const htmlEl = el as HTMLElement;
        const style = window.getComputedStyle(htmlEl);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        const rect = htmlEl.getBoundingClientRect();
        return rect.width > 1 && rect.height > 1;
      };
      const coord = (el: Element): { xPercent: number; yPercent: number } => {
        const rect = el.getBoundingClientRect();
        const w = Math.max(window.innerWidth, 1);
        const h = Math.max(window.innerHeight, 1);
        const x = ((rect.left + rect.width / 2) / w) * 100;
        const y = ((rect.top + rect.height / 2) / h) * 100;
        return {
          xPercent: Math.round(Math.min(98, Math.max(2, x)) * 10) / 10,
          yPercent: Math.round(Math.min(98, Math.max(2, y)) * 10) / 10,
        };
      };
      const makeSelector = (el: Element, tagFallback: string): string => {
        const id = el.getAttribute('id');
        if (id && document.querySelectorAll(`#${CSS.escape(id)}`).length === 1) return `#${CSS.escape(id)}`;
        const name = el.getAttribute('name');
        if (name) {
          const sel = `${tagFallback}[name="${name.replace(/["\\]/g, '\\$&')}"]`;
          if (document.querySelectorAll(sel).length === 1) return sel;
        }
        const testId = el.getAttribute('data-testid');
        if (testId) {
          const sel = `[data-testid="${testId.replace(/["\\]/g, '\\$&')}"]`;
          if (document.querySelectorAll(sel).length === 1) return sel;
        }
        const placeholder = el.getAttribute('placeholder');
        if (placeholder) {
          const sel = `${tagFallback}[placeholder="${placeholder.replace(/["\\]/g, '\\$&')}"]`;
          if (document.querySelectorAll(sel).length === 1) return sel;
        }
        const parts: string[] = [];
        let cur: Element | null = el;
        while (cur && cur.tagName.toLowerCase() !== 'html') {
          const tag = cur.tagName.toLowerCase();
          const curId = cur.getAttribute('id');
          if (curId && document.querySelectorAll(`#${CSS.escape(curId)}`).length === 1) {
            parts.unshift(`#${CSS.escape(curId)}`);
            break;
          }
          const parent: Element | null = cur.parentElement;
          if (parent) {
            const siblings = Array.from(parent.children).filter((c) => c.tagName.toLowerCase() === tag);
            const pos = siblings.indexOf(cur) + 1;
            parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${pos})` : tag);
          } else {
            parts.unshift(tag);
          }
          cur = parent;
        }
        return parts.join(' > ') || tagFallback;
      };
      const findLabel = (el: Element): string => {
        const id = el.getAttribute('id');
        if (id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(id)}"]`);
          const txt = lbl?.textContent?.trim();
          if (txt) return txt.replace(/\s+/g, ' ');
        }
        const aria = el.getAttribute('aria-label') || '';
        if (aria.trim()) return aria.trim();
        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
          const txt = labelledBy
            .split(/\s+/)
            .map((lid) => document.getElementById(lid)?.textContent || '')
            .join(' ')
            .trim();
          if (txt) return txt.replace(/\s+/g, ' ');
        }
        const parentLabel = el.closest('label')?.textContent?.trim();
        if (parentLabel) return parentLabel.replace(/\s+/g, ' ');
        const prev = el.previousElementSibling;
        if (prev && (prev.tagName === 'LABEL' || prev.tagName === 'SPAN') && prev.textContent?.trim()) {
          return prev.textContent.trim().replace(/\s+/g, ' ');
        }
        const parentPrev = el.parentElement?.previousElementSibling;
        if (parentPrev && (parentPrev.tagName === 'LABEL' || parentPrev.tagName === 'SPAN') && parentPrev.textContent?.trim()) {
          return parentPrev.textContent.trim().replace(/\s+/g, ' ');
        }
        return '';
      };
      const harvestOptionTexts = (el: Element): string[] => {
        const texts: string[] = [];
        const push = (value: string | null | undefined) => {
          const clean = (value || '').trim().replace(/\s+/g, ' ');
          if (clean && clean.length <= 80 && !texts.includes(clean)) texts.push(clean);
        };
        if (el.tagName.toLowerCase() === 'select') {
          Array.from((el as HTMLSelectElement).options).forEach((o) => {
            if (!o.disabled && o.value.trim() !== '') push(o.textContent || o.value);
          });
          return texts;
        }
        // Radix / custom listbox referenced through aria-controls / aria-owns.
        const ownedIds = `${el.getAttribute('aria-controls') || ''} ${el.getAttribute('aria-owns') || ''}`.trim().split(/\s+/);
        for (const oid of ownedIds) {
          if (!oid) continue;
          const owned = document.getElementById(oid);
          if (owned) {
            Array.from(owned.querySelectorAll('[role="option"], li, .ant-select-item-option, .el-select-dropdown__item')).forEach((o) =>
              push(o.textContent)
            );
          }
        }
        // Already-open custom dropdowns expose visible options globally.
        Array.from(
          document.querySelectorAll(
            '[role="option"], .ant-select-item-option, .el-select-dropdown__item, .v-list-item, ul[role="listbox"] li, [data-radix-collection-item]'
          )
        ).forEach((o) => {
          if (isVisible(o)) push(o.textContent);
        });
        // Static markup fallback for closed custom selects (e.g. hidden listbox next to trigger).
        const siblingList = el.parentElement?.querySelectorAll('[role="option"], li, .ant-select-item-option, .el-select-dropdown__item');
        siblingList?.forEach((o) => push(o.textContent));
        return texts;
      };

      const inputs: Array<{
        name: string;
        id: string;
        type: string;
        placeholder: string;
        label: string;
        required: boolean;
        selector: string;
        xPercent: number;
        yPercent: number;
        role?: string;
        ariaLabel?: string;
        min?: number;
        max?: number;
      }> = [];
      document.querySelectorAll('input:not([type="hidden"])').forEach((el) => {
        if (!isVisible(el)) return;
        const inp = el as HTMLInputElement;
        const type = (inp.getAttribute('type') || 'text').toLowerCase();
        if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) return;
        const label = findLabel(inp) || inp.getAttribute('placeholder') || inp.getAttribute('name') || inp.getAttribute('id') || `Field ${inputs.length + 1}`;
        inputs.push({
          name: inp.getAttribute('name') || inp.getAttribute('id') || `field_${inputs.length + 1}`,
          id: inp.getAttribute('id') || '',
          type,
          placeholder: inp.getAttribute('placeholder') || '',
          label,
          required: inp.hasAttribute('required') || inp.getAttribute('aria-required') === 'true',
          selector: makeSelector(inp, 'input'),
          ...coord(inp),
        });
      });

      const dropdowns: Array<{
        name: string;
        label: string;
        selector: string;
        isCustom: boolean;
        options: string[];
        xPercent: number;
        yPercent: number;
      }> = [];

      document.querySelectorAll('select').forEach((el) => {
        if (!isVisible(el)) return;
        const label = findLabel(el) || el.getAttribute('name') || el.getAttribute('id') || 'Pilihan Akses / Peran';
        dropdowns.push({
          name: el.getAttribute('name') || el.getAttribute('id') || 'select',
          label,
          selector: makeSelector(el, 'select'),
          isCustom: false,
          options: harvestOptionTexts(el),
          ...coord(el),
        });
      });

      const customDropdownCandidates = Array.from(
        document.querySelectorAll(
          '[role="combobox"], [role="listbox"], .ant-select, .v-select, .el-select, [aria-haspopup="listbox"], [data-slot="select-trigger"], button[id*="role" i], button[id*="tenant" i], button[id*="branch" i]'
        )
      ).filter((el) => el.tagName.toLowerCase() !== 'select' && isVisible(el));
      customDropdownCandidates.forEach((el) => {
        const label =
          findLabel(el) ||
          el.getAttribute('aria-label') ||
          el.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40) ||
          'Pilihan Akses / Peran';
        dropdowns.push({
          name: el.getAttribute('name') || el.getAttribute('id') || 'access_role_dropdown',
          label,
          selector: makeSelector(el, el.tagName.toLowerCase()),
          isCustom: true,
          options: harvestOptionTexts(el),
          ...coord(el),
        });
      });

      const tabs: Array<{ label: string; selector: string; xPercent: number; yPercent: number }> = [];
      document.querySelectorAll('[role="tab"], .tabs button, .nav-tabs button, [data-tab]').forEach((el) => {
        if (!isVisible(el)) return;
        const text = (el.textContent || '').trim().replace(/\s+/g, ' ');
        if (!text || text.length > 48) return;
        if (/^(masuk|login|sign\s*in|submit|reset|batal|cancel)$/i.test(text)) return;
        if (tabs.some((t) => t.label.toLowerCase() === text.toLowerCase())) return;
        tabs.push({ label: text, selector: makeSelector(el, el.tagName.toLowerCase()), ...coord(el) });
      });

      let submitButton: { text: string; selector: string; xPercent: number; yPercent: number } | undefined;
      const submitCandidates = Array.from(
        document.querySelectorAll('button[type="submit"], input[type="submit"], form button, button')
      ).filter(isVisible);
      for (const el of submitCandidates) {
        const typeAttr = (el.getAttribute('type') || '').toLowerCase();
        const rawText = el instanceof HTMLInputElement ? el.value : el.textContent || '';
        const text = rawText.trim().replace(/\s+/g, ' ');
        if (
          typeAttr === 'submit' ||
          /^(masuk|login|sign\s*in|submit|continue|lanjut|authenticate)$/i.test(text) ||
          /masuk|login|sign\s*in/i.test(text)
        ) {
          submitButton = { text: text || 'Submit', selector: makeSelector(el, el.tagName.toLowerCase()), ...coord(el) };
          break;
        }
      }

      return { inputs, dropdowns, tabs, submitButton };
    })
    .catch(() => ({
      inputs: [] as HarvestedLoginInput[],
      dropdowns: [] as HarvestedLoginDropdown[],
      tabs: [] as HarvestedLoginTab[],
      submitButton: undefined as HarvestedLoginSubmit | undefined,
    }));

  // Sequential Callout Pins (#1..#N) ordered top-to-bottom, left-to-right by viewport position.
  interface PinCandidate {
    controlName: string;
    controlType: ScreenControlCatalogItem['controlType'];
    screenLocation: ScreenControlCatalogItem['screenLocation'];
    availableOptionsOrSample: string;
    xPercent: number;
    yPercent: number;
  }
  const candidates: PinCandidate[] = [
    ...raw.inputs.map((inp) => ({
      controlName: inp.label || inp.name,
      controlType: 'MODAL_FORM_INPUT' as const,
      screenLocation: 'Dialog / Modal Filter & Form' as const,
      availableOptionsOrSample: inp.placeholder || inp.type || 'Input kredensial',
      xPercent: inp.xPercent,
      yPercent: inp.yPercent,
    })),
    ...raw.dropdowns.map((dd) => ({
      controlName: dd.label || dd.name,
      controlType: 'FILTER_CONTROL' as const,
      screenLocation: 'Dialog / Modal Filter & Form' as const,
      availableOptionsOrSample: dd.options.length > 0 ? dd.options.join(' | ') : dd.isCustom ? 'Dropdown dinamis (opsi dimuat saat dibuka)' : 'Dropdown pilihan',
      xPercent: dd.xPercent,
      yPercent: dd.yPercent,
    })),
    ...raw.tabs.map((tab) => ({
      controlName: tab.label,
      controlType: 'SUB_TAB' as const,
      screenLocation: 'Baris Sub-Tab Halaman' as const,
      availableOptionsOrSample: tab.label,
      xPercent: tab.xPercent,
      yPercent: tab.yPercent,
    })),
    ...(raw.submitButton
      ? [
          {
            controlName: raw.submitButton.text,
            controlType: 'PRIMARY_ACTION_BUTTON' as const,
            screenLocation: 'Area Konten / Kartu Data' as const,
            availableOptionsOrSample: 'Autentikasi / Eksekusi Aksi',
            xPercent: raw.submitButton.xPercent,
            yPercent: raw.submitButton.yPercent,
          },
        ]
      : []),
  ];
  const controls: ScreenControlCatalogItem[] = candidates
    .sort((a, b) => a.yPercent - b.yPercent || a.xPercent - b.xPercent)
    .map((candidate, idx) => ({ ...candidate, calloutNumber: idx + 1 }));

  return {
    screenshotDataUrl,
    inputs: raw.inputs,
    dropdowns: raw.dropdowns,
    tabs: raw.tabs,
    submitButton: raw.submitButton,
    controls,
    capturedAt: new Date().toISOString(),
  };
}

export function buildLoginWireframeSvgDataUrl(appName: string, inputs: FeatureSurfaceInput[]): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const safeApp = esc((appName || 'Application').slice(0, 42));
  const rows = inputs.slice(0, 4).map((inp, idx) => {
    const y = 250 + idx * 66;
    return `<text x="300" y="${y}" fill="#A1A1A1" font-family="monospace" font-size="13">${esc(
      inp.labelText || inp.name
    )}</text>
    <rect x="300" y="${y + 12}" width="600" height="38" rx="3" fill="#0B0C0E" stroke="#22262E" />
    <text x="316" y="${y + 37}" fill="#707070" font-family="monospace" font-size="12">${esc(
      inp.placeholder || inp.type
    ).slice(0, 70)}</text>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760" viewBox="0 0 1200 760">
    <rect width="1200" height="760" fill="#0B0C0E" />
    <rect x="0" y="0" width="1200" height="36" fill="#16191F" />
    <text x="16" y="23" fill="#A1A1A1" font-family="monospace" font-size="12">OneSpec Visual Manual · ${safeApp}</text>
    <rect x="260" y="130" width="680" height="480" rx="4" fill="#111317" stroke="#22262E" />
    <text x="300" y="190" fill="#EDEDED" font-family="sans-serif" font-size="24" font-weight="700">Sign in</text>
    <text x="300" y="216" fill="#707070" font-family="monospace" font-size="12">Authentication &amp; Login · ISO/IEC/IEEE 26514:2022</text>
    ${rows.join('')}
    <rect x="300" y="${250 + inputs.slice(0, 4).length * 66 + 8}" width="600" height="42" rx="3" fill="#2563EB" />
    <text x="600" y="${250 + inputs.slice(0, 4).length * 66 + 35}" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="14" font-weight="700">Masuk / Login</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

export function composeLoginFeatureModule(params: {
  surface?: LoginSurfaceSnapshot | null;
  routePath: string;
  fullUrl: string;
  appName: string;
  triggeredApis?: FeatureModuleSurface['triggeredApis'];
  capturedAt?: string;
}): FeatureModuleSurface {
  const { surface } = params;
  const inputs: FeatureSurfaceInput[] = [
    ...(surface?.inputs ?? []).map((inp) => ({
      name: inp.name,
      id: inp.id,
      type: inp.type,
      placeholder: inp.placeholder,
      labelText: inp.label,
      required: inp.required,
      selector: inp.selector,
      pagePath: params.routePath,
      moduleName: 'Authentication & Login',
    })),
    ...(surface?.dropdowns ?? []).map((dd) => ({
      name: dd.name,
      id: dd.name,
      type: 'select',
      placeholder: dd.options.length > 0 ? dd.options.join(' | ') : dd.label,
      labelText: dd.label,
      required: false,
      selector: dd.selector,
      pagePath: params.routePath,
      moduleName: 'Authentication & Login',
    })),
  ];
  const fallbackInputs: FeatureSurfaceInput[] = [
    {
      name: 'username',
      id: 'username',
      type: 'text',
      placeholder: 'User ID / Email',
      labelText: 'User ID / Username',
      required: true,
      selector: 'input[name="username"], input[type="email"]',
      pagePath: params.routePath,
      moduleName: 'Authentication & Login',
    },
    {
      name: 'password',
      id: 'password',
      type: 'password',
      placeholder: 'Kata Sandi',
      labelText: 'Kata Sandi (Password)',
      required: true,
      selector: 'input[type="password"]',
      pagePath: params.routePath,
      moduleName: 'Authentication & Login',
    },
  ];
  const finalInputs = inputs.length > 0 ? inputs : fallbackInputs;
  const fallbackControls: ScreenControlCatalogItem[] = [
    ...finalInputs.map((inp, idx) => ({
      controlName: inp.labelText || inp.name,
      controlType: 'MODAL_FORM_INPUT' as const,
      screenLocation: 'Dialog / Modal Filter & Form' as const,
      availableOptionsOrSample: inp.placeholder || inp.type,
      calloutNumber: idx + 1,
      xPercent: 34,
      yPercent: 36 + idx * 9,
    })),
    {
      controlName: surface?.submitButton?.text || 'Masuk / Login',
      controlType: 'PRIMARY_ACTION_BUTTON' as const,
      screenLocation: 'Area Konten / Kartu Data' as const,
      availableOptionsOrSample: 'Autentikasi / Eksekusi Aksi',
      calloutNumber: finalInputs.length + 1,
      xPercent: 50,
      yPercent: 62,
    },
  ];
  const subTabsCatalog: SubTabCatalogItem[] | undefined =
    surface && surface.tabs.length > 0
      ? surface.tabs.map((tab) => ({
          tabName: tab.label,
          description: `Pilihan mode autentikasi / peran akses "${tab.label}" pada layar login.`,
          columnsOrCards: ['Formulir kredensial', 'Pilihan otorisasi'],
          actionButtons: [surface.submitButton?.text || 'Masuk / Login'],
        }))
      : undefined;
  return {
    moduleId: 'MOD-01',
    moduleName: 'Authentication & Login',
    routePath: params.routePath,
    fullUrl: params.fullUrl,
    pageHeading: 'Authentication & Login Surface',
    hasDataTable: false,
    tableColumns: [],
    sampleRowData: [],
    hasSearchOrFilter: (surface?.dropdowns.length ?? 0) > 0,
    searchFilterSelectors: (surface?.dropdowns ?? []).map((d) => d.selector),
    subTabsCatalog,
    formsAndModals: [
      {
        formTitle: 'Authentication Login Form',
        inputs: finalInputs,
        submitButtonText: surface?.submitButton?.text || 'Masuk / Login',
      },
    ],
    screenControlsCatalog: surface && surface.controls.length > 0 ? surface.controls : fallbackControls,
    screenshotDataUrl:
      surface?.screenshotDataUrl || buildLoginWireframeSvgDataUrl(params.appName, finalInputs),
    capturedAt: params.capturedAt || surface?.capturedAt || new Date().toISOString(),
    triggeredApis: params.triggeredApis ?? [],
    observedAnomalies: [],
  };
}

export async function selectAccessRoleOrTenant(page: Page, accessRoleOrTenant?: string): Promise<void> {
  if (page.isClosed()) return;
  const roleHint = (accessRoleOrTenant || '').trim();

  // 1. Native <select> elements on login page
  const selectElements = await page.locator('select:visible').all().catch(() => []);
  for (const sel of selectElements) {
    try {
      const options = await sel.evaluate((node) => {
        const s = node as HTMLSelectElement;
        return Array.from(s.options).map((o) => ({
          value: o.value,
          text: (o.textContent || '').trim(),
          disabled: o.disabled,
        }));
      });
      const validOptions = options.filter((o) => !o.disabled && o.value.trim() !== '');
      if (validOptions.length === 0) continue;
      const matched = roleHint
        ? validOptions.find(
            (o) =>
              o.text.toLowerCase().includes(roleHint.toLowerCase()) ||
              o.value.toLowerCase().includes(roleHint.toLowerCase())
          )
        : validOptions[0];
      if (matched) {
        await sel.selectOption(matched.value).catch(() => {});
        await page.waitForTimeout(250);
      }
    } catch {}
  }

  // 2. Custom dropdowns (combobox, listbox, Ant, Vue, Element UI)
  const customDropdowns = await page
    .locator(
      '[role="combobox"]:visible:not(select), [role="listbox"]:visible:not(select), .ant-select:visible, .v-select:visible, .el-select:visible, [aria-haspopup="listbox"]:visible:not(select)'
    )
    .all()
    .catch(() => []);
  for (const dd of customDropdowns.slice(0, 2)) {
    try {
      await dd.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(300);
      const optionSelectors =
        '[role="option"]:visible, .ant-select-item-option:visible, .el-select-dropdown__item:visible, .v-list-item:visible, ul[role="listbox"] li:visible, [data-radix-collection-item]:visible';
      const optTarget = roleHint
        ? page
            .locator(optionSelectors)
            .filter({ hasText: new RegExp(roleHint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') })
            .first()
        : page.locator(optionSelectors).first();
      if (await optTarget.isVisible().catch(() => false)) {
        await optTarget.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(250);
      } else {
        await page.keyboard.press('Escape').catch(() => {});
      }
    } catch {}
  }

  // 3. Tenant / access tab buttons matching accessRoleOrTenant
  if (roleHint) {
    const escapedRole = roleHint.replace(/"/g, '\\"');
    const tabCandidate = page
      .locator(`button:has-text("${escapedRole}"):visible, [role="tab"]:has-text("${escapedRole}"):visible`)
      .first();
    if (await tabCandidate.isVisible().catch(() => false)) {
      await tabCandidate.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }
}

export async function fillReactiveCredentials(page: Page, username: string, password: string): Promise<boolean> {
  if (page.isClosed()) return false;
  const userField = page
    .locator(
      'input[placeholder*="User" i]:visible, input[name*="user" i]:visible, input[type="email"]:visible, input[name*="email" i]:visible, input[name*="login" i]:visible, input[type="text"]:visible'
    )
    .first();
  const passField = page
    .locator('input[type="password"]:visible, input[placeholder*="sandi" i]:visible, input[name*="pass" i]:visible')
    .first();

  const hasUser = await userField.isVisible().catch(() => false);
  const hasPass = await passField.isVisible().catch(() => false);
  if (!hasUser || !hasPass) return false;

  await userField.click({ timeout: 2000 }).catch(() => {});
  await userField.fill(username).catch(() => {});
  await userField
    .evaluate((el: HTMLInputElement, val: string) => {
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, username)
    .catch(() => {});

  await passField.click({ timeout: 2000 }).catch(() => {});
  await passField.fill(password).catch(() => {});
  await passField
    .evaluate((el: HTMLInputElement, val: string) => {
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, password)
    .catch(() => {});

  return true;
}

export async function waitForPostLoginSettlement(page: Page, preLoginUrl: string): Promise<string> {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && !page.isClosed()) {
    const currentUrl = page.url();
    const passwordVisible = await page.locator('input[type="password"]:visible').first().isVisible().catch(() => false);
    const leftLoginPath = currentUrl !== preLoginUrl && !/\/login|\/signin|\/auth/i.test(new URL(currentUrl).pathname);
    if (leftLoginPath || (!passwordVisible && currentUrl !== preLoginUrl) || !passwordVisible) {
      break;
    }
    await page.waitForTimeout(400);
  }
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(3000);

  let settledTitle = await page.title().catch(() => '');
  if (!settledTitle || /masuk|login|sign\s*in/i.test(settledTitle)) {
    const headingTitle = await page
      .evaluate(() => {
        const h = document.querySelector('main h1, main h2, .page-title, [data-testid="page-title"], h1, h2');
        return h?.textContent?.trim() || '';
      })
      .catch(() => '');
    if (headingTitle && !/masuk|login|sign\s*in/i.test(headingTitle)) {
      settledTitle = headingTitle;
    }
  }
  return settledTitle || 'Dashboard';
}
