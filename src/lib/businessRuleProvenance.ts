import type { BrdMatrixRow, RequirementOrigin, RuleEvidenceRef } from '@/types/sdlc';

/**
 * Checks whether an evidenceRef points to real empirical crawl observations
 * (URL paired with a DOM selector, HAR request id + HTTP response status, or HTTP response).
 */
export function hasValidObservedEvidence(ref?: RuleEvidenceRef | null): boolean {
  if (!ref) return false;
  const hasUrl = Boolean(ref.url && ref.url.trim().length > 0);
  const hasSelector = Boolean(ref.selector && ref.selector.trim().length > 0);
  const hasHar = Boolean(
    ref.harId &&
      ref.harId.trim().length > 0 &&
      typeof ref.responseStatus === 'number' &&
      ref.responseStatus > 0
  );
  const hasResponse = typeof ref.responseStatus === 'number' && ref.responseStatus > 0;
  return hasUrl && (hasHar || hasSelector || hasResponse);
}

/**
 * Formats an explicit Linked Source string grounded strictly in observed artifacts
 * (`URL + selector + HAR id`). Never falls back to "Domain Brain".
 */
export function formatEvidenceSourceLine(
  ref?: RuleEvidenceRef | null,
  fallbackNote?: string
): string {
  if (hasValidObservedEvidence(ref) && ref) {
    const parts: string[] = [`URL: ${ref.url!.trim()}`];
    if (ref.selector && ref.selector.trim()) {
      parts.push(`selector: ${ref.selector.trim()}`);
    }
    if (ref.harId && ref.harId.trim()) {
      const httpSuffix =
        typeof ref.responseStatus === 'number' && ref.responseStatus > 0
          ? ` (HTTP ${ref.responseStatus})`
          : '';
      parts.push(`HAR: ${ref.harId.trim()}${httpSuffix}`);
    } else if (typeof ref.responseStatus === 'number' && ref.responseStatus > 0) {
      parts.push(`HTTP ${ref.responseStatus}`);
    }
    return parts.join(' · ');
  }

  const sanitizedFallback = sanitizeLinkedSourceText(fallbackNote);
  return sanitizedFallback || 'Template saran heuristik (belum terbukti)';
}

/**
 * Removes legacy "Domain Brain" phrasing or fabricated MoM lines on non-stakeholder rows.
 */
export function sanitizeLinkedSourceText(text?: string | null): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (/^domain brain\b/i.test(clean)) {
    const inner = clean.replace(/^domain brain\s*\(?/i, '').replace(/\)$/, '').trim();
    return inner
      ? `Saran template heuristik (${inner}; belum terbukti)`
      : 'Saran template heuristik (belum terbukti)';
  }
  return clean;
}

const GENERIC_UNGROUNDED_KPI_RE =
  /^(?:—|-|n\/a|none|input rejection accuracy:\s*100\.00%|duplicate transactions:\s*0\.00%|availability sla\s*>\s*99\.90%|p95 latency\s*<\s*500ms|100(?:\.00)?%\s*(?:functional conformance|input validation accuracy|data integrity|protected access gate|auth gate enforcement|tab state consistency|stock integrity|audit log coverage|vendor verification|pii access enforcement|valid state transitions|audit coverage|driver-vehicle traceability|backend dto enforcement)|0%\s*(?:duplicate active tariff|overpayment|over-receipt anomaly|negative leave balance|stale \/ orphan telemetry|invalid record persistence|orphan foreign key rows)|0 unauthorized bypass|0\.00 idr rounding variance|p95 latency\s*<\s*1500ms|protected session gate)/i;

/**
 * Only returns a Target KPI when the rule originates from a genuine stakeholder requirement
 * with an explicitly stated KPI. Non-stakeholder or ungrounded rules always resolve to `'—'`.
 */
export function sanitizeBusinessRuleKpi(
  kpi: string | undefined | null,
  origin?: RequirementOrigin | 'AS_BUILT_DISCOVERED'
): string {
  if (origin !== 'STAKEHOLDER_SOURCE') {
    return '—';
  }
  const trimmed = (kpi || '').trim();
  if (!trimmed || GENERIC_UNGROUNDED_KPI_RE.test(trimmed)) {
    return '—';
  }
  return trimmed;
}

/**
 * Extracts explicit Target KPI clause from stakeholder notes only when explicitly written.
 */
export function extractStakeholderKpiFromText(text?: string | null): string {
  if (!text) return '—';
  const match = text.match(/(?:target\s+kpi|kpi)\s*[:=]\s*([^.,;\n]+)/i);
  const extracted = match?.[1]?.trim();
  return extracted && extracted.length > 0 ? extracted : '—';
}

/**
 * Resolves the strict runtime provenance origin of a business rule row.
 * Guarantees `'OBSERVED'` is assigned ONLY when `evidenceRef` passes empirical checks.
 */
export function resolveEffectiveOrigin(
  rule: Partial<Pick<BrdMatrixRow, 'origin' | 'provenance' | 'evidenceRef' | 'sourceQuote'>> & {
    origin?: RequirementOrigin | 'AS_BUILT_DISCOVERED';
  }
): RequirementOrigin {
  if (
    rule.origin === 'STAKEHOLDER_SOURCE' ||
    rule.provenance === 'SOURCE_REQUIREMENT'
  ) {
    return 'STAKEHOLDER_SOURCE';
  }
  if (hasValidObservedEvidence(rule.evidenceRef)) {
    return 'OBSERVED';
  }
  return 'TEMPLATE_HEURISTIC';
}
