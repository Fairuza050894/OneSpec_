/**
 * ONESPEC V5 W-11 — Scripts, CI Hygiene & font-mono Reduction Tests
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('W-11: package.json uses glob test:unit, distinct lint script, audit script, CI gates, and reduced font-mono', () => {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };

  assert.ok(pkg.scripts['test:unit'].includes('src/__tests__/*.test.ts'));
  assert.notEqual(pkg.scripts.lint, 'tsc --noEmit');
  assert.ok(pkg.scripts.lint.includes('scripts/lint.ts'));
  assert.ok(pkg.scripts.audit.includes('pnpm audit'));
  assert.equal(pkg.scripts['test:types'], 'tsc --noEmit');

  const ci = fs.readFileSync(path.join(root, '.github', 'workflows', 'onespec-ci.yml'), 'utf8');
  assert.ok(ci.includes('pnpm test:types'));
  assert.ok(ci.includes('pnpm lint'));
  assert.ok(ci.includes('pnpm test:unit'));
  assert.ok(ci.includes('pnpm run check:i18n'));
  assert.ok(ci.includes('pnpm benchmark'));
  assert.ok(ci.includes('pnpm audit'));
  assert.ok(ci.includes('pnpm test:e2e'));

  // Count font-mono across src/components
  let count = 0;
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.tsx')) {
        const m = fs.readFileSync(full, 'utf8').match(/\bfont-mono\b/g);
        if (m) count += m.length;
      }
    }
  };
  walk(path.join(root, 'src', 'components'));
  assert.ok(count <= 260, `Expected font-mono count <= 260, got ${count}`);
});
