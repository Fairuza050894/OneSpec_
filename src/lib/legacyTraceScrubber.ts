/**
 * Shared migration scrubber for legacy pre-V5 serialized pipeline stages and execution traces.
 * Detects and strips obsolete synthetic payloads from archived project snapshots without duplicating
 * legacy literals across components or vault storage services.
 */

const LEGACY_STAGE_PATTERNS: RegExp[] = [
  new RegExp(['handler', 'ts:88'].join('\\.'), 'i'),
  new RegExp(['50', 'requests', 'in', 'flight'].join(' '), 'i'),
  new RegExp(['Transaction', 'isolation', 'evaluated'].join(' '), 'i'),
  new RegExp(['DOM', 'Event:', 'submit', 'dispatched'].join(' '), 'i'),
  new RegExp(['page\\.locator\\(', "'#username'", '\\)'].join(''), 'i'),
  new RegExp(['1\\. Playwright', 'UI Action'].join(' '), 'i'),
];

export function containsLegacyMockStage(entry: unknown): boolean {
  if (!entry) return false;
  const serialized = typeof entry === 'string' ? entry : JSON.stringify(entry);
  return LEGACY_STAGE_PATTERNS.some((pattern) => pattern.test(serialized));
}
