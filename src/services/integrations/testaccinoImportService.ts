export type TestAccinoArtifactKind = 'PLAYWRIGHT_SPEC' | 'GHERKIN_FEATURE' | 'TESTRAIL_CSV';

export interface ImportedTestCase {
  caseId: string;
  title: string;
  module: string;
  sourceKind: TestAccinoArtifactKind;
  sourceFile: string;
  priority: string | null;
  selectors: string[];
  steps: string[];
  status: 'IMPORTED_UNEXECUTED';
  provenance: 'USER_EXPORTED_ARTIFACT';
}

export interface TestAccinoImportSummary {
  provenance: 'USER_EXPORTED_ARTIFACT_IMPORT';
  acquisitionMode: 'EXPORT_ONLY_NO_BINARY_EMBEDDING';
  licenseBoundary: 'No Testaccino binaries, source archives, or proprietary runtime are accepted or embedded. Only user-exported test artifacts are parsed.';
  sourceFile: string;
  kind: TestAccinoArtifactKind;
  cases: ImportedTestCase[];
  warnings: string[];
  totalCases: number;
}

const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
const ALLOWED_EXTENSIONS: Record<string, TestAccinoArtifactKind> = {
  '.spec.ts': 'PLAYWRIGHT_SPEC',
  '.feature': 'GHERKIN_FEATURE',
  '.csv': 'TESTRAIL_CSV',
};

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i];
    if (inQuotes) {
      if (ch === '"' && csv[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csv[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function makeCaseId(prefix: string, index: number): string {
  return `${prefix}-${String(index + 1).padStart(3, '0')}`;
}

function parsePlaywrightSpec(content: string, sourceFile: string): ImportedTestCase[] {
  const cases: ImportedTestCase[] = [];
  const describeRe = /test\.describe\(\s*(['"`])(.*?)\1/g;
  const describePositions: Array<{ index: number; title: string }> = [];
  let describeMatch: RegExpExecArray | null;
  while ((describeMatch = describeRe.exec(content)) !== null) {
    describePositions.push({ index: describeMatch.index, title: describeMatch[2] });
  }
  const currentDescribeAt = (index: number): string => {
    let active = 'playwright';
    for (const d of describePositions) {
      if (d.index <= index) active = d.title;
      else break;
    }
    return active;
  };
  const testRe = /\btest\(\s*(['"`])(.*?)\1/g;
  const testStarts: Array<{ index: number; title: string }> = [];
  let testMatch: RegExpExecArray | null;
  while ((testMatch = testRe.exec(content)) !== null) {
    testStarts.push({ index: testMatch.index, title: testMatch[2] });
  }
  testStarts.forEach((test, idx) => {
    const blockEnd = testStarts[idx + 1]?.index ?? content.length;
    const block = content.slice(test.index, blockEnd);
    const selectors = [...new Set(
      [...block.matchAll(/getBy(?:Role|Label|TestId|PlaceholderText|Text)\([^)]*\)|locator\(\s*(['"`])(.*?)\1\s*\)/g)]
        .map((m) => m[0].trim())
        .filter(Boolean)
    )];
    const steps = [...block.matchAll(/\.(click|fill|press|selectOption|check|uncheck|goto|expect)\(([^)]*)\)/g)]
      .slice(0, 30)
      .map((m) => `${m[1]}(${m[2].slice(0, 120)})`);
    cases.push({
      caseId: makeCaseId('IMP-PW', cases.length),
      title: test.title,
      module: currentDescribeAt(test.index),
      sourceKind: 'PLAYWRIGHT_SPEC',
      sourceFile,
      priority: null,
      selectors,
      steps,
      status: 'IMPORTED_UNEXECUTED',
      provenance: 'USER_EXPORTED_ARTIFACT',
    });
  });
  if (cases.length === 0) throw new Error('No Playwright test(...) declarations found in .spec.ts artifact.');
  return cases;
}

function parseGherkinFeature(content: string, sourceFile: string): ImportedTestCase[] {
  const featureMatch = content.match(/^\s*Feature:\s*(.+)$/m);
  const featureTitle = featureMatch ? featureMatch[1].trim() : 'feature';
  const scenarioParts = content.split(/^\s*Scenario(?: Outline)?:\s*/m).slice(1);
  const cases: ImportedTestCase[] = [];
  for (const part of scenarioParts) {
    const lines = part.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    const title = lines[0];
    const steps = lines.slice(1).filter((line) => /^(Given|When|Then|And|But|\*)\b/i.test(line));
    cases.push({
      caseId: makeCaseId('IMP-GH', cases.length),
      title,
      module: featureTitle,
      sourceKind: 'GHERKIN_FEATURE',
      sourceFile,
      priority: null,
      selectors: [],
      steps,
      status: 'IMPORTED_UNEXECUTED',
      provenance: 'USER_EXPORTED_ARTIFACT',
    });
  }
  if (cases.length === 0) throw new Error('No Scenario blocks found in .feature artifact.');
  return cases;
}

function parseTestRailCsv(content: string, sourceFile: string): ImportedTestCase[] {
  const rows = parseCsvRows(content);
  if (rows.length < 2) throw new Error('CSV artifact requires a header row and at least one data row.');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const findIndex = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const titleIdx = findIndex('title', 'name', 'test case');
  if (titleIdx < 0) throw new Error('CSV artifact must include a Title or Name column.');
  const idIdx = findIndex('id', 'case id', 'testrail id');
  const sectionIdx = findIndex('section', 'section name', 'module');
  const priorityIdx = findIndex('priority');
  return rows.slice(1).map((row, idx) => {
    const title = (row[titleIdx] || '').trim();
    if (!title) throw new Error(`CSV row ${idx + 2} is missing a test title.`);
    return {
      caseId: idIdx >= 0 && row[idIdx]?.trim() ? row[idIdx].trim() : makeCaseId('IMP-CSV', idx),
      title,
      module: sectionIdx >= 0 && row[sectionIdx]?.trim() ? row[sectionIdx].trim() : 'testrail-import',
      sourceKind: 'TESTRAIL_CSV',
      sourceFile,
      priority: priorityIdx >= 0 && row[priorityIdx]?.trim() ? row[priorityIdx].trim() : null,
      selectors: [],
      steps: [],
      status: 'IMPORTED_UNEXECUTED',
      provenance: 'USER_EXPORTED_ARTIFACT',
    };
  });
}

export function importTestAccinoArtifact(input: { filename: string; content: string }): TestAccinoImportSummary {
  const filename = input.filename.trim();
  if (!filename || filename.includes('..')) throw new Error('A safe filename is required.');
  const lower = filename.toLowerCase();
  if (/\.(zip|tar|gz|tgz|exe|dmg|msi|bin|asar|node_modules)$/.test(lower)) {
    throw new Error('UNSUPPORTED_ACQUISITION: binary or source archive artifacts are rejected; export .spec.ts, .feature, or .csv from the tool instead.');
  }
  const matchedExt = Object.keys(ALLOWED_EXTENSIONS).find((ext) => lower.endsWith(ext));
  if (!matchedExt) throw new Error('Unsupported artifact type. Accepted user exports: .spec.ts, .feature, .csv.');
  if (Buffer.byteLength(input.content, 'utf8') > MAX_CONTENT_BYTES) throw new Error('Artifact exceeds 2 MiB import limit.');
  const kind = ALLOWED_EXTENSIONS[matchedExt];
  const warnings: string[] = [];
  let cases: ImportedTestCase[];
  if (kind === 'PLAYWRIGHT_SPEC') cases = parsePlaywrightSpec(input.content, filename);
  else if (kind === 'GHERKIN_FEATURE') cases = parseGherkinFeature(input.content, filename);
  else cases = parseTestRailCsv(input.content, filename);
  if (cases.length > 5000) throw new Error('Artifact contains more than 5000 test cases; split the export.');
  if (cases.some((c) => c.status !== 'IMPORTED_UNEXECUTED')) warnings.push('Imported cases must be executed in OneSpec before any verdict is claimed.');
  return {
    provenance: 'USER_EXPORTED_ARTIFACT_IMPORT',
    acquisitionMode: 'EXPORT_ONLY_NO_BINARY_EMBEDDING',
    licenseBoundary: 'No Testaccino binaries, source archives, or proprietary runtime are accepted or embedded. Only user-exported test artifacts are parsed.',
    sourceFile: filename,
    kind,
    cases,
    warnings,
    totalCases: cases.length,
  };
}
