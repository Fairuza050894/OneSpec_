import type { Page } from 'playwright';
import { isNoiseUiControlOrInternalId } from '@/lib/noiseFilter';
import type { BlindCrawlDiscoveredForm, CrawledModuleSummary } from '@/types/sdlc';

export interface ScrapedInput {
  name: string;
  id: string;
  type: string;
  placeholder: string;
  labelText?: string;
  required: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  selector: string;
  stableSelector?: string;
  isMainContent?: boolean;
  testId?: string;
  pagePath?: string;
  moduleName?: string;
}

export interface ScrapedTableHeader {
  tableName: string;
  columns: string[];
  moduleName?: string;
  pagePath?: string;
}

export interface ScrapedButton {
  text: string;
  selector: string;
  stableSelector?: string;
  isMainContent?: boolean;
  testId?: string;
  type: string;
  moduleName?: string;
  pagePath?: string;
}

export interface ScrapedTab {
  text: string;
  selector: string;
  stableSelector?: string;
  isMainContent?: boolean;
  testId?: string;
  moduleName?: string;
  pagePath?: string;
}

export function formatHumanFieldLabel(
  rawName: string,
  placeholder?: string,
  labelText?: string,
  type?: string,
  index: number = 1
): string {
  if (isNoiseUiControlOrInternalId(rawName) && isNoiseUiControlOrInternalId(labelText) && isNoiseUiControlOrInternalId(placeholder)) {
    return '';
  }
  const cleanLbl = (labelText || '').trim().replace(/\s+/g, ' ');
  if (cleanLbl && !isNoiseUiControlOrInternalId(cleanLbl)) {
    return cleanLbl;
  }
  const cleanPh = (placeholder || '').trim().replace(/\s+/g, ' ');
  if (cleanPh && !isNoiseUiControlOrInternalId(cleanPh)) {
    return cleanPh;
  }
  const raw = (rawName || '').trim();
  if (isNoiseUiControlOrInternalId(raw)) {
    return '';
  }
  const selectMatch = raw.match(/^(?:select|dropdown|filter)[_-]?(\d+)$/i);
  if (selectMatch) return `Filter Pilihan #${selectMatch[1]}`;
  const fieldMatch = raw.match(/^(?:modal_)?field[_-]?(\d+)$/i);
  if (fieldMatch) return `Kolom Isian #${fieldMatch[1]}`;

  if (!raw) {
    return type === 'select' ? `Filter Pilihan #${index}` : `Kolom Isian #${index}`;
  }

  const tokens = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[-_\s.]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) return `Kolom Isian #${index}`;

  const dict: Record<string, string> = {
    search: 'Pencarian',
    cari: 'Pencarian',
    catalog: 'Katalog',
    katalog: 'Katalog',
    nav: 'Navigasi',
    navigation: 'Navigasi',
    button: 'Tombol',
    btn: 'Tombol',
    select: 'Pilihan',
    dropdown: 'Pilihan',
    filter: 'Filter',
    date: 'Tanggal',
    tanggal: 'Tanggal',
    range: 'Rentang',
    password: 'Kata Sandi',
    sandi: 'Kata Sandi',
    pass: 'Kata Sandi',
    username: 'Nama Pengguna',
    user: 'Pengguna',
    email: 'Alamat Email',
    status: 'Status',
    group: 'Grup',
    driver: 'Pengemudi',
    quota: 'Kuota',
    min: 'Minimum',
    max: 'Maksimum',
    code: 'Kode',
    kode: 'Kode',
    name: 'Nama',
    nama: 'Nama',
    title: 'Judul',
    amount: 'Nominal',
    total: 'Total',
  };

  const filtered = tokens.filter((t) => !(t === 'input' && tokens.length > 1));
  if (filtered.length === 2 && filtered[0] === 'catalog' && filtered[1] === 'search') {
    return 'Pencarian Katalog';
  }
  if (filtered.length >= 2 && filtered[0] === 'nav' && filtered[1] === 'button') {
    const rest = filtered.slice(2).map((t) => dict[t] || t.charAt(0).toUpperCase() + t.slice(1)).join(' ');
    return rest ? `Tombol Navigasi ${rest}` : 'Tombol Navigasi';
  }
  return filtered
    .map((t) => dict[t] || t.charAt(0).toUpperCase() + t.slice(1))
    .join(' ');
}

export async function scrapeDomElements(
  page: Page,
  scrapedInputs: ScrapedInput[],
  scrapedButtons: ScrapedButton[],
  scrapedTabs: ScrapedTab[],
  discoveredForms: BlindCrawlDiscoveredForm[],
  scrapedTableHeaders?: ScrapedTableHeader[],
  scrapedHeadings?: string[],
  moduleName?: string,
  moduleMap?: Map<string, CrawledModuleSummary>
): Promise<void> {
  if (page.isClosed()) return;
  try {
    const extracted = await page.evaluate(() => {
      // 1. Scrape forms
      const formsData: Array<{
        formId: string;
        action: string;
        method: string;
        inputs: Array<{
          name: string;
          selector: string;
          type: string;
          required: boolean;
          validationAttrs?: Record<string, string>;
        }>;
        submitSelector: string;
      }> = [];

      const isVisibleDom = (el: Element): boolean => {
        const htmlEl = el as HTMLElement;
        if (!htmlEl) return false;
        const st = window.getComputedStyle(htmlEl);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = htmlEl.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };

      const isMainContentEl = (el: Element): boolean => {
        return !el.closest('nav, aside, header, .sidebar, .navbar, .topbar, .app-header, [role="navigation"]');
      };

      const getTestId = (el: Element): string => {
        return el.getAttribute('data-testid') || el.getAttribute('data-test') || el.getAttribute('data-cy') || '';
      };

      document.querySelectorAll('form').forEach((form, idx) => {
        if (!isVisibleDom(form)) return;
        const action = form.getAttribute('action') || '/api/submit';
        const method = (form.getAttribute('method') || 'POST').toUpperCase();
        const formId = form.getAttribute('id') || `form-${idx + 1}`;
        const inputsList: any[] = [];

        form.querySelectorAll('input, select, textarea').forEach((inp: any) => {
          if (!isVisibleDom(inp)) return;
          const name = inp.getAttribute('name') || '';
          const id = inp.getAttribute('id') || '';
          const type = inp.getAttribute('type') || (inp.tagName.toLowerCase() === 'select' ? 'select' : 'text');
          const placeholder = inp.getAttribute('placeholder') || '';
          const required = inp.hasAttribute('required');
          const testId = getTestId(inp);
          const selector = testId
            ? `[data-testid="${testId}"]`
            : name
            ? `form ${inp.tagName.toLowerCase()}[name="${name}"]`
            : id
            ? `#${id}`
            : placeholder
            ? `${inp.tagName.toLowerCase()}[placeholder="${placeholder}"]`
            : `${inp.tagName.toLowerCase()}[type="${type}"]`;
          inputsList.push({
            name: name || id || `field_${inputsList.length + 1}`,
            selector,
            type,
            required,
            placeholder,
          });
        });

        const submitBtn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type="button"])');
        const submitSelector = submitBtn ? 'form button[type="submit"]' : 'form button';

        if (inputsList.length > 0) {
          formsData.push({
            formId,
            action,
            method,
            inputs: inputsList,
            submitSelector,
          });
        }
      });

      // 2. Scrape standalone inputs
      const inputsData: any[] = [];
      document.querySelectorAll('input, select, textarea').forEach((el: any) => {
        if (!isVisibleDom(el)) return;
        const name = el.getAttribute('name') || '';
        const id = el.getAttribute('id') || '';
        const type = el.getAttribute('type') || (el.tagName.toLowerCase() === 'select' ? 'select' : 'text');
        if (type === 'hidden') return;
        const placeholder = el.getAttribute('placeholder') || '';
        const required = el.hasAttribute('required');
        const minLength = el.getAttribute('minlength') ? parseInt(el.getAttribute('minlength')!, 10) : undefined;
        const maxLength = el.getAttribute('maxlength') ? parseInt(el.getAttribute('maxlength')!, 10) : undefined;
        const pattern = el.getAttribute('pattern') || undefined;
        const testId = getTestId(el);
        const isMainContent = isMainContentEl(el);

        let labelText: string | undefined;
        if (id) {
          const lbl = document.querySelector(`label[for="${id}"]`);
          if (lbl) labelText = lbl.textContent?.trim();
        }
        if (!labelText && el.parentElement?.tagName.toLowerCase() === 'label') {
          labelText = el.parentElement.textContent?.trim();
        }

        const stableSelector = testId
          ? `[data-testid="${testId}"]`
          : labelText
          ? `internal:role=textbox[name="${labelText}"]`
          : name
          ? `${el.tagName.toLowerCase()}[name="${name}"]`
          : id
          ? `#${id}`
          : placeholder
          ? `${el.tagName.toLowerCase()}[placeholder="${placeholder}"]`
          : `${el.tagName.toLowerCase()}[type="${type}"]`;

        const selector = name
          ? `${el.tagName.toLowerCase()}[name="${name}"]`
          : id
          ? `#${id}`
          : placeholder
          ? `${el.tagName.toLowerCase()}[placeholder="${placeholder}"]`
          : `${el.tagName.toLowerCase()}[type="${type}"]`;

        inputsData.push({
          name: name || id || placeholder || `input_${inputsData.length + 1}`,
          id: id || name,
          type,
          placeholder,
          labelText,
          required,
          minLength,
          maxLength,
          pattern,
          selector,
          stableSelector,
          isMainContent,
          testId: testId || undefined,
        });
      });

      // 3. Scrape buttons
      const buttonsData: any[] = [];
      document.querySelectorAll('button, a[role="button"], input[type="button"], input[type="submit"]').forEach((b: any) => {
        if (!isVisibleDom(b)) return;
        const txt = (b.innerText || b.textContent || b.getAttribute('value') || '').trim();
        if (txt && txt.length < 50) {
          const id = b.getAttribute('id');
          const testId = getTestId(b);
          const isMainContent = isMainContentEl(b);
          const stableSelector = testId
            ? `[data-testid="${testId}"]`
            : txt
            ? `button:has-text("${txt}")`
            : id
            ? `#${id}`
            : 'button';

          buttonsData.push({
            text: txt,
            selector: id ? `#${id}` : `button:has-text("${txt}")`,
            stableSelector,
            isMainContent,
            testId: testId || undefined,
            type: b.getAttribute('type') || 'button',
          });
        }
      });

      // 4. Scrape tabs
      const tabsData: any[] = [];
      document.querySelectorAll('[role="tab"], .tab, .nav-link').forEach((t: any) => {
        if (!isVisibleDom(t)) return;
        const txt = (t.innerText || t.textContent || '').trim();
        if (txt && txt.length < 40) {
          const testId = getTestId(t);
          const isMainContent = isMainContentEl(t);
          const stableSelector = testId ? `[data-testid="${testId}"]` : `[role="tab"]:has-text("${txt}")`;
          tabsData.push({
            text: txt,
            selector: `[role="tab"]:has-text("${txt}")`,
            stableSelector,
            isMainContent,
            testId: testId || undefined,
          });
        }
      });

      // 5. Scrape table headers
      const tablesData: any[] = [];
      document.querySelectorAll('table').forEach((tbl, tIdx) => {
        if (!isVisibleDom(tbl)) return;
        const ths = Array.from(tbl.querySelectorAll('th'))
          .map((th) => (th.innerText || th.textContent || '').trim())
          .filter(Boolean);
        if (ths.length > 0) {
          const prevHeading = tbl.closest('section, div')?.querySelector('h1, h2, h3, h4, h5')?.textContent?.trim();
          tablesData.push({
            tableName: prevHeading || `Tabel Data #${tIdx + 1}`,
            columns: ths,
          });
        }
      });

      // 6. Scrape headings
      const headingsData: string[] = [];
      document.querySelectorAll('h1, h2, h3, h4').forEach((h) => {
        if (!isVisibleDom(h)) return;
        const txt = (h.textContent || '').trim();
        if (txt && txt.length < 80) headingsData.push(txt);
      });

      return {
        formsData,
        inputsData,
        buttonsData,
        tabsData,
        tablesData,
        tableHeadersData: tablesData,
        headingsData,
      };
    });

      if (extracted) {
        let pagePath = '/';
        try {
          pagePath = new URL(page.url()).pathname;
        } catch {}

        const effectiveModuleName = moduleName || extracted.headingsData[0] || pagePath || 'Main Module';
        let modEntry: CrawledModuleSummary | undefined;
        if (moduleMap) {
          const modKey = `${effectiveModuleName}::${pagePath}`;
          modEntry = moduleMap.get(modKey);
          if (!modEntry) {
            modEntry = {
              moduleName: effectiveModuleName,
              pagePath,
              headings: [],
              inputs: [],
              buttons: [],
              tabs: [],
              tables: [],
              apis: [],
            };
            moduleMap.set(modKey, modEntry);
          }
        }

        for (const f of extracted.formsData) {
          const formKey = `${pagePath}::${f.formId}`;
          if (!discoveredForms.some((df) => `${df.formId}::${df.action}` === `${f.formId}::${f.action}` || df.formId === formKey)) {
            discoveredForms.push(f as any);
          }
        }
        for (let idx = 0; idx < extracted.inputsData.length; idx++) {
          const inp = extracted.inputsData[idx];
          const humanLabel = formatHumanFieldLabel(
            inp.name || inp.id || '',
            inp.placeholder,
            inp.labelText,
            inp.type,
            idx + 1
          );
          inp.labelText = humanLabel;
          const key = `${pagePath}::${inp.name || inp.id || inp.placeholder || inp.selector}`;
          if (!scrapedInputs.some((existing) => `${existing.pagePath || ''}::${existing.name || existing.id || existing.placeholder || existing.selector}` === key)) {
            inp.pagePath = pagePath;
            inp.moduleName = effectiveModuleName;
            scrapedInputs.push(inp);
          }
          if (modEntry && !modEntry.inputs.some((mi) => mi.selector === inp.selector && mi.name === inp.name)) {
            modEntry.inputs.push({
              name: inp.name || inp.id || humanLabel,
              selector: inp.selector,
              type: inp.type,
              required: !!inp.required,
              labelText: humanLabel,
              placeholder: inp.placeholder,
            });
          }
        }
        for (const b of extracted.buttonsData) {
          if (!scrapedButtons.some((existing) => existing.text === b.text && existing.pagePath === pagePath)) {
            b.pagePath = pagePath;
            b.moduleName = effectiveModuleName;
            scrapedButtons.push(b);
          }
          if (modEntry && !modEntry.buttons.includes(b.text)) {
            modEntry.buttons.push(b.text);
          }
        }
        for (const t of extracted.tabsData) {
          if (!scrapedTabs.some((existing) => existing.text === t.text)) {
            t.pagePath = pagePath;
            t.moduleName = effectiveModuleName;
            scrapedTabs.push(t);
          }
          if (modEntry && !modEntry.tabs.includes(t.text)) {
            modEntry.tabs.push(t.text);
          }
        }
        if (scrapedTableHeaders && extracted.tableHeadersData) {
          for (const tbl of extracted.tableHeadersData) {
            if (!scrapedTableHeaders.some((existing) => existing.tableName === tbl.tableName)) {
              scrapedTableHeaders.push({
                ...tbl,
                moduleName: effectiveModuleName,
                pagePath,
              });
            }
            if (modEntry && !modEntry.tables.some((mt) => mt.tableName === tbl.tableName)) {
              modEntry.tables.push(tbl);
            }
          }
        }
        if (scrapedHeadings && extracted.headingsData) {
          for (const heading of extracted.headingsData) {
            if (!scrapedHeadings.includes(heading)) {
              scrapedHeadings.push(heading);
            }
            if (modEntry && !modEntry.headings.includes(heading)) {
              modEntry.headings.push(heading);
            }
          }
        }
      }
  } catch {}
}

export async function verifyUniqueLocator(
  page: Page,
  selector: string,
  fallback?: string
): Promise<{ selector: string; isUnique: boolean; count: number }> {
  if (page.isClosed()) {
    return { selector, isUnique: false, count: 0 };
  }
  try {
    const count = await page.locator(selector).count();
    if (count === 1) {
      return { selector, isUnique: true, count: 1 };
    }
    if (fallback) {
      const fallbackCount = await page.locator(fallback).count();
      if (fallbackCount === 1) {
        return { selector: fallback, isUnique: true, count: 1 };
      }
      return { selector, isUnique: false, count };
    }
    return { selector, isUnique: false, count };
  } catch {
    return { selector, isUnique: false, count: 0 };
  }
}
