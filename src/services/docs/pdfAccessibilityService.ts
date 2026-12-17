export interface PdfAccessibilityFinding {
  ruleId: string;
  severity: 'CRITICAL' | 'SERIOUS' | 'MODERATE' | 'MINOR';
  message: string;
}

export interface PdfAccessibilityAudit {
  provenance: 'STATIC_HTML_PREFLIGHT';
  findings: PdfAccessibilityFinding[];
  passed: boolean;
  pdfAConformance: 'NOT_CERTIFIED';
  note: string;
}

export function auditPdfSourceHtml(html: string): PdfAccessibilityAudit {
  const findings: PdfAccessibilityFinding[] = [];
  if (!/<html[^>]*\blang\s*=\s*["'][^"']+["']/i.test(html)) {
    findings.push({ ruleId: 'HTML_LANG', severity: 'SERIOUS', message: 'Root html element must declare a non-empty lang attribute.' });
  }
  if (!/<title>\s*[^<]+\s*<\/title>/i.test(html)) {
    findings.push({ ruleId: 'DOCUMENT_TITLE', severity: 'SERIOUS', message: 'Document must contain a non-empty title element.' });
  }
  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>/gi)].map((m) => Number(m[1]));
  if (headings.length > 0) {
    if (headings[0] !== 1) findings.push({ ruleId: 'HEADING_FIRST', severity: 'MODERATE', message: 'First heading should be h1.' });
    for (let i = 1; i < headings.length; i += 1) {
      if (headings[i] - headings[i - 1] > 1) {
        findings.push({ ruleId: 'HEADING_SKIP', severity: 'MODERATE', message: `Heading level jumps from h${headings[i - 1]} to h${headings[i]}.` });
        break;
      }
    }
  }
  const tables = [...html.matchAll(/<table\b[\s\S]*?<\/table>/gi)].map((m) => m[0]);
  tables.forEach((table, idx) => {
    if (/<th\b[^>]*>/i.test(table) && !/<th\b[^>]*\bscope\s*=/i.test(table)) {
      findings.push({ ruleId: 'TABLE_TH_SCOPE', severity: 'MODERATE', message: `Table ${idx + 1} header cells must declare scope.` });
    }
    if (!/<caption\b[^>]*>/i.test(table)) {
      findings.push({ ruleId: 'TABLE_CAPTION', severity: 'MINOR', message: `Table ${idx + 1} is missing a caption.` });
    }
  });
  const images = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  images.forEach((img, idx) => {
    if (!/\balt\s*=\s*["'][^"']*["']/i.test(img)) {
      findings.push({ ruleId: 'IMAGE_ALT', severity: 'SERIOUS', message: `Image ${idx + 1} is missing an alt attribute.` });
    }
  });
  return {
    provenance: 'STATIC_HTML_PREFLIGHT',
    findings,
    passed: findings.filter((f) => f.severity === 'CRITICAL' || f.severity === 'SERIOUS').length === 0,
    pdfAConformance: 'NOT_CERTIFIED',
    note: 'Preflight audits the HTML source. Tagged/outline Chromium PDF output is generated, but PDF/A certification requires external veraPDF validation.',
  };
}

export function taggedPdfOptions() {
  return { tagged: true, outline: true, printBackground: true } as const;
}
