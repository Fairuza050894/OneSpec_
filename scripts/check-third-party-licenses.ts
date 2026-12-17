import fs from 'node:fs';
import path from 'node:path';

export interface LicenseRegisterEntry {
  name: string;
  version: string;
  scope: 'runtime' | 'development';
  declaredLicense: string;
  resolvedLicense: string;
  policyStatus: 'ALLOWED' | 'ALLOWED_WITH_DOCUMENTED_EXCEPTION' | 'FORBIDDEN';
  obligations: string;
  licenseSource: string;
}

export interface LicenseException {
  package: string;
  scope: 'runtime' | 'development';
  license: string;
  decision: 'ALLOW_WITH_OBLIGATIONS' | 'BLOCK';
  obligations: string;
  legalReviewStatus: string;
}

const PERMISSIVE = [/^MIT$/i, /^ISC$/i, /^BSD-[23]-Clause$/i, /^Apache-2\.0$/i, /^0BSD$/i, /^BlueOak-1\.0\.0$/i];
const WEAK_COPYLEFT = [/^EPL-2\.0(\s+OR\s+GPL-3\.0-or-later)?$/i, /^MPL-2\.0$/i];
const STRONG_COPYLEFT = [/GPL/i, /AGPL/i];

function normalizeDeclared(licenseField: unknown, licensesField: unknown): string {
  if (typeof licenseField === 'string' && licenseField.trim()) return licenseField.trim();
  if (licenseField && typeof licenseField === 'object' && typeof (licenseField as { type?: string }).type === 'string') return (licenseField as { type: string }).type;
  if (Array.isArray(licensesField)) return licensesField.map((l) => (typeof l === 'string' ? l : (l as { type?: string })?.type)).filter(Boolean).join(' OR ');
  return 'UNKNOWN';
}

function resolveLicenseFromFile(packageDir: string, declared: string): { resolved: string; source: string; text: string } {
  const seeLicense = declared.match(/^SEE LICENSE IN (.+)$/i);
  const candidates = seeLicense ? [seeLicense[1]] : ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'COPYING'];
  for (const candidate of candidates) {
    const filePath = path.join(packageDir, candidate);
    if (!fs.existsSync(filePath)) continue;
    const text = fs.readFileSync(filePath, 'utf8');
    const normalized = text.replace(/\s+/g, ' ');
    if (/Permission to use, copy, modify, and\/or distribute this software for any purpose with or without fee is hereby granted/i.test(normalized)) return { resolved: 'ISC', source: candidate, text };
    if (/Permission is hereby granted, free of charge/i.test(normalized)) return { resolved: 'MIT', source: candidate, text };
    if (/Eclipse Public License - v 2\.0/i.test(text)) return { resolved: 'EPL-2.0', source: candidate, text };
    if (/Apache License\s+Version 2\.0/i.test(text)) return { resolved: 'Apache-2.0', source: candidate, text };
  }
  return { resolved: declared, source: 'package.json', text: '' };
}

function obligationsFor(license: string): string {
  if (/MIT|ISC|BSD|0BSD/i.test(license)) return 'Preserve copyright and permission notice in distributions.';
  if (/Apache-2\.0/i.test(license)) return 'Preserve NOTICE/LICENSE; include patent grant terms; state changes if modified.';
  if (/MPL-2\.0/i.test(license)) return 'File-level copyleft; share modifications to MPL-covered files; keep license notices.';
  if (/EPL-2\.0/i.test(license)) return 'Weak copyleft at module level; unmodified dependency use permitted with license notice; share changes to EPL-covered modules.';
  return 'Review required before distribution.';
}

export function buildThirdPartyLicenseRegister(repoDir: string = process.cwd()): { entries: LicenseRegisterEntry[]; exceptions: LicenseException[]; violations: LicenseRegisterEntry[] } {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoDir, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const exceptionsPath = path.join(repoDir, 'docs', 'license-exceptions.json');
  const exceptions = fs.existsSync(exceptionsPath) ? JSON.parse(fs.readFileSync(exceptionsPath, 'utf8')) as LicenseException[] : [];
  const entries: LicenseRegisterEntry[] = [];
  for (const scope of ['runtime', 'development'] as const) {
    const deps = scope === 'runtime' ? pkg.dependencies || {} : pkg.devDependencies || {};
    for (const name of Object.keys(deps).sort()) {
      const packageDir = path.join(repoDir, 'node_modules', name);
      const packageJsonPath = path.join(packageDir, 'package.json');
      if (!fs.existsSync(packageJsonPath)) throw new Error(`Dependency ${name} is not installed under node_modules; run pnpm install first.`);
      const depPkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as { version: string; license?: unknown; licenses?: unknown };
      const declaredLicense = normalizeDeclared(depPkg.license, depPkg.licenses);
      const resolvedFile = resolveLicenseFromFile(packageDir, declaredLicense);
      const resolvedLicense = resolvedFile.resolved;
      const exception = exceptions.find((ex) => ex.package === name && ex.scope === scope);
      let policyStatus: LicenseRegisterEntry['policyStatus'] = 'FORBIDDEN';
      if (PERMISSIVE.some((re) => re.test(resolvedLicense))) policyStatus = 'ALLOWED';
      else if (WEAK_COPYLEFT.some((re) => re.test(resolvedLicense))) {
        if (exception && exception.decision === 'ALLOW_WITH_OBLIGATIONS') policyStatus = 'ALLOWED_WITH_DOCUMENTED_EXCEPTION';
      } else if (STRONG_COPYLEFT.some((re) => re.test(resolvedLicense)) && /EPL-2\.0/.test(resolvedLicense) && !/GPL-3\.0-or-later/i.test(resolvedLicense)) {
        policyStatus = exception ? 'ALLOWED_WITH_DOCUMENTED_EXCEPTION' : 'FORBIDDEN';
      }
      entries.push({
        name,
        version: depPkg.version,
        scope,
        declaredLicense,
        resolvedLicense,
        policyStatus,
        obligations: exception?.obligations || obligationsFor(resolvedLicense),
        licenseSource: resolvedFile.source,
      });
    }
  }
  return { entries, exceptions, violations: entries.filter((e) => e.policyStatus === 'FORBIDDEN') };
}

export function renderLicenseRegisterMarkdown(result: { entries: LicenseRegisterEntry[]; exceptions: LicenseException[] }): string {
  const lines = [
    '# Third-Party License Register — OneSpec SDLC Studio',
    '',
    '> Generated from local installed package metadata and LICENSE files. This register is an engineering compliance artifact, not legal advice. Legal counsel review is tracked for weak-copyleft exceptions.',
    '',
    '| Package | Version | Scope | Declared | Resolved | Policy | Obligations | Source |',
    '|---|---|---|---|---|---|---|---|',
    ...result.entries.map((e) => `| ${e.name} | ${e.version} | ${e.scope} | ${e.declaredLicense} | ${e.resolvedLicense} | ${e.policyStatus} | ${e.obligations.replace(/\|/g, '/')} | ${e.licenseSource} |`),
    '',
    '## Documented Exceptions',
    '',
    ...(result.exceptions.length === 0 ? ['No exceptions recorded.'] : result.exceptions.map((ex) => `- **${ex.package}** (${ex.scope}, ${ex.license}): ${ex.decision} — ${ex.obligations} (legal review: ${ex.legalReviewStatus})`)),
    '',
    '## Integration Boundary',
    '',
    '- Third-party QA artifacts (QA Force, Testaccino, PerformanceTest) are imported only as user-exported data; no third-party source/binaries are embedded.',
    '- PremanTerminal scanner/SOC tools are invoked only as isolated external lab processes under explicit authorization; no GPL code is copied into OneSpec.',
    '',
  ];
  return lines.join('\n');
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('check-third-party-licenses.ts')) {
  const result = buildThirdPartyLicenseRegister();
  const docsDir = path.join(process.cwd(), 'docs');
  fs.writeFileSync(path.join(docsDir, 'third-party-license-register.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), entries: result.entries, exceptions: result.exceptions, violations: result.violations }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(docsDir, 'THIRD_PARTY_LICENSE_REGISTER.md'), renderLicenseRegisterMarkdown(result), 'utf8');
  console.log(`License register written: ${result.entries.length} entries, ${result.exceptions.length} exceptions, ${result.violations.length} violations.`);
  if (result.violations.length > 0) {
    console.error(result.violations.map((v) => `${v.name}@${v.version} (${v.resolvedLicense})`).join('\n'));
    process.exit(1);
  }
}
