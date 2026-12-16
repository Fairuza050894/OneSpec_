import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EvidenceChip } from '../components/ui/EvidenceChip';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const ZINC_400 = '#a1a1aa';
const DARK_SURFACES = ['#0B0D11', '#101217', '#131419'];

test('WCAG 2.2 AA contrast guard: NOT_RUN provenance chip and stage-nav status tokens stay >= 4.5:1', () => {
  for (const surface of DARK_SURFACES) {
    assert.ok(
      contrastRatio(ZINC_400, surface) >= 4.5,
      `zinc-400 must meet 4.5:1 on ${surface}, got ${contrastRatio(ZINC_400, surface).toFixed(2)}`
    );
  }

  const rendered = renderToStaticMarkup(React.createElement(EvidenceChip, { provenance: 'NOT_RUN' }));
  assert.match(rendered, /Not Run/);
  assert.match(rendered, /text-zinc-400/);
  assert.doesNotMatch(
    rendered,
    /text-zinc-(?:500|600|700)/,
    'NOT_RUN EvidenceChip must not use sub-AA zinc text colors'
  );

  const stageNavSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/shared/StageNav.tsx'),
    'utf8'
  );
  const notRunStart = stageNavSource.indexOf("case 'NOT_RUN':");
  assert.ok(notRunStart > -1, 'StageNav must define a NOT_RUN status badge branch');
  const notRunBlock = stageNavSource.slice(notRunStart, notRunStart + 600);
  assert.match(notRunBlock, /text-zinc-400/);
  assert.doesNotMatch(
    notRunBlock,
    /text-zinc-(?:500|600|700)/,
    'StageNav NOT_RUN badge must not use sub-AA zinc text colors'
  );

  const summaryStart = stageNavSource.indexOf('data-testid={`stage-summary-${stage.key}`}');
  assert.ok(summaryStart > -1, 'StageNav must render the stage summary counter');
  const summaryBlock = stageNavSource.slice(summaryStart, summaryStart + 1400);
  assert.doesNotMatch(
    summaryBlock,
    /text-zinc-(?:500|600|700)/,
    'StageNav stage summary counts must not use sub-AA zinc text colors'
  );
});
