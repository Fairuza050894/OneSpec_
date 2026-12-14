import fs from 'node:fs';
import path from 'node:path';

function collectFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (cur: string) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
    }
  };
  walk(dir);
  return out;
}

const root = process.cwd();
const errors: string[] = [];
let fontMonoCount = 0;

const tsFiles = collectFiles(path.join(root, 'src'), ['.ts', '.tsx']);
for (const file of tsFiles) {
  const rel = path.relative(root, file);
  const content = fs.readFileSync(file, 'utf8');
  const firstLine = (content.split(/\r?\n/)[0] || '').trim();

  // 1. Broken JSDoc header check
  if (firstLine.startsWith('* ') && !firstLine.startsWith('/*')) {
    errors.push(`${rel}:1 broken JSDoc header missing opening "/**"`);
  }

  // 2. Client components using React hooks must have 'use client' on line 1
  if (
    rel.startsWith('src/components/') &&
    /\b(useState|useEffect|useRef|useCallback|useMemo)\s*\(/.test(content) &&
    firstLine !== "'use client';" &&
    firstLine !== '"use client";'
  ) {
    errors.push(`${rel}:1 missing 'use client'; directive on line 1`);
  }

  // 3. No arbitrary eval() / new Function() in services (allow Playwright .$eval/.$$eval and webpack guard eval('require'))
  if (rel.startsWith('src/services/')) {
    const cleaned = content
      .replace(/\.\$?\$/g, '.')
      .replace(/\.eval\s*\(/g, '.safeEval(')
      .replace(/eval\s*\(\s*['"]require['"]\s*\)/g, 'webpackRequire');
    if (/\beval\s*\(/.test(cleaned) || /\bnew\s+Function\s*\(/.test(cleaned)) {
      errors.push(`${rel}: forbidden dynamic eval/Function usage in service`);
    }
  }

  // 4. Component typography & font-mono budget
  if (rel.startsWith('src/components/')) {
    if (/text-\[(9|10)px\]/.test(content)) {
      errors.push(`${rel}: forbidden sub-11px text-[9px]/text-[10px] class`);
    }
    const matches = content.match(/\bfont-mono\b/g);
    if (matches) fontMonoCount += matches.length;
  }
}

if (fontMonoCount > 260) {
  errors.push(`src/components font-mono count (${fontMonoCount}) exceeds budget (260)`);
}

if (errors.length > 0) {
  console.error('❌ OneSpec lint failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`✅ OneSpec lint passed (${tsFiles.length} files checked, font-mono=${fontMonoCount} <= 260).`);
