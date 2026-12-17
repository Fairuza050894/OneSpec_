export type AdrStatus = 'PROPOSED' | 'ACCEPTED' | 'REJECTED' | 'SUPERSEDED' | 'DEPRECATED';

export interface AdrInput {
  id: string;
  title: string;
  status: AdrStatus;
  date: string;
  deciders: string[];
  context: string;
  decision: string;
  consequences: string[];
  alternativesConsidered?: Array<{ option: string; reasonRejected: string }>;
  relatedRequirements?: string[];
  supersedes?: string[];
}

export interface FeasibilityOption {
  name: string;
  scores: Record<string, number>;
  estimatedCost: number;
  estimatedBenefit: number | null;
  notes?: string;
}

export interface FeasibilityResult {
  provenance: 'USER_PROVIDED_INPUT_CALCULATION';
  criteria: string[];
  normalizedWeights: Record<string, number>;
  ranking: Array<{
    rank: number;
    name: string;
    weightedScore: number;
    estimatedCost: number;
    estimatedBenefit: number | null;
    benefitCostRatio: number | null;
    notes?: string;
  }>;
  decision: string;
}

export interface BenefitsPlanItem {
  kpi: string;
  unit: string;
  baseline: number;
  target: number;
  actual: number | null;
  owner: string;
  reviewDate: string;
  direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER';
}

export interface BenefitsRealizationPlan {
  provenance: 'USER_PROVIDED_INPUT_CALCULATION';
  items: Array<BenefitsPlanItem & { realizationPercent: number | null; status: 'MEASURED' | 'NOT_MEASURED' }>;
  totalEstimatedCost: number | null;
  totalEstimatedBenefit: number | null;
  roiPercent: number | null;
  note: string;
}

const ADR_STATUSES: AdrStatus[] = ['PROPOSED', 'ACCEPTED', 'REJECTED', 'SUPERSEDED', 'DEPRECATED'];

export function generateAdrMarkdown(input: AdrInput): string {
  if (!/^ADR-\d{3,}$/i.test(input.id)) throw new Error('ADR id must match ADR-001 style.');
  if (!input.title.trim() || !input.context.trim() || !input.decision.trim()) throw new Error('ADR title, context, and decision are required.');
  if (!ADR_STATUSES.includes(input.status)) throw new Error('Unsupported ADR status.');
  if (!Number.isFinite(Date.parse(input.date))) throw new Error('ADR date must be a valid ISO date.');
  if (!Array.isArray(input.deciders) || input.deciders.length === 0) throw new Error('ADR deciders are required.');
  if (!Array.isArray(input.consequences) || input.consequences.length === 0) throw new Error('ADR consequences are required.');
  const lines = [
    `# ${input.id}: ${input.title.trim()}`,
    '',
    `- Status: ${input.status}`,
    `- Date: ${new Date(input.date).toISOString().slice(0, 10)}`,
    `- Deciders: ${input.deciders.map((d) => d.trim()).filter(Boolean).join(', ')}`,
    ...(input.supersedes?.length ? [`- Supersedes: ${input.supersedes.join(', ')}`] : []),
    '',
    '## Context and Problem Statement',
    input.context.trim(),
    '',
    '## Decision',
    input.decision.trim(),
    '',
    '## Consequences',
    ...input.consequences.map((c) => `- ${c.trim()}`),
  ];
  if (input.alternativesConsidered?.length) {
    lines.push('', '## Alternatives Considered');
    for (const alt of input.alternativesConsidered) {
      lines.push(`- ${alt.option.trim()}: ${alt.reasonRejected.trim()}`);
    }
  }
  if (input.relatedRequirements?.length) {
    lines.push('', '## Traceability', ...input.relatedRequirements.map((r) => `- ${r.trim()}`));
  }
  lines.push('', '## Architecture Governance', 'Recorded under ISO/IEC/IEEE 42010 architecture decision rationale. Review this ADR when the related requirements or architecture drivers change.');
  return `${lines.join('\n')}\n`;
}

export function evaluateFeasibility(input: {
  options: FeasibilityOption[];
  weights: Record<string, number>;
  decision: string;
}): FeasibilityResult {
  if (!Array.isArray(input.options) || input.options.length < 2) throw new Error('At least two feasibility options are required.');
  const criteria = Object.keys(input.weights);
  if (criteria.length === 0) throw new Error('Feasibility criteria weights are required.');
  for (const criterion of criteria) {
    const weight = input.weights[criterion];
    if (!Number.isFinite(weight) || weight <= 0) throw new Error(`Weight for "${criterion}" must be > 0.`);
  }
  const weightSum = criteria.reduce((sum, c) => sum + input.weights[c], 0);
  const normalizedWeights = Object.fromEntries(criteria.map((c) => [c, input.weights[c] / weightSum]));
  const ranking = input.options.map((option) => {
    for (const criterion of criteria) {
      const score = option.scores[criterion];
      if (!Number.isFinite(score) || score < 0 || score > 5) throw new Error(`Score for "${option.name}" / "${criterion}" must be between 0 and 5.`);
    }
    if (!Number.isFinite(option.estimatedCost) || option.estimatedCost < 0) throw new Error(`estimatedCost for "${option.name}" must be >= 0.`);
    if (option.estimatedBenefit !== null && (!Number.isFinite(option.estimatedBenefit) || option.estimatedBenefit < 0)) {
      throw new Error(`estimatedBenefit for "${option.name}" must be null or >= 0.`);
    }
    const weightedScore = criteria.reduce((sum, c) => sum + option.scores[c] * normalizedWeights[c], 0);
    const benefitCostRatio = option.estimatedBenefit !== null && option.estimatedCost > 0
      ? option.estimatedBenefit / option.estimatedCost
      : null;
    return { rank: 0, name: option.name, weightedScore: Number(weightedScore.toFixed(3)), estimatedCost: option.estimatedCost, estimatedBenefit: option.estimatedBenefit, benefitCostRatio: benefitCostRatio === null ? null : Number(benefitCostRatio.toFixed(3)), notes: option.notes };
  }).sort((a, b) => b.weightedScore - a.weightedScore || a.estimatedCost - b.estimatedCost)
    .map((row, idx) => ({ ...row, rank: idx + 1 }));
  if (!input.decision.trim()) throw new Error('Feasibility decision rationale is required.');
  return { provenance: 'USER_PROVIDED_INPUT_CALCULATION', criteria, normalizedWeights, ranking, decision: input.decision.trim() };
}

export function buildBenefitsRealizationPlan(input: {
  items: BenefitsPlanItem[];
  totalEstimatedCost?: number | null;
  totalEstimatedBenefit?: number | null;
}): BenefitsRealizationPlan {
  if (!Array.isArray(input.items) || input.items.length === 0) throw new Error('At least one benefits KPI is required.');
  const items = input.items.map((item) => {
    if (!item.kpi.trim() || !item.unit.trim() || !item.owner.trim()) throw new Error('Each KPI requires kpi, unit, and owner.');
    if (!Number.isFinite(item.baseline) || !Number.isFinite(item.target) || item.target === item.baseline) {
      throw new Error(`KPI "${item.kpi}" requires numeric baseline and target with target !== baseline.`);
    }
    if (!Number.isFinite(Date.parse(item.reviewDate))) throw new Error(`KPI "${item.kpi}" requires a valid reviewDate.`);
    if (item.actual !== null && !Number.isFinite(item.actual)) throw new Error(`KPI "${item.kpi}" actual must be numeric or null.`);
    const denominator = item.target - item.baseline;
    const numerator = item.actual === null ? null : item.actual - item.baseline;
    const realizationPercent = numerator === null ? null : Number(((numerator / denominator) * 100).toFixed(1));
    return { ...item, realizationPercent, status: item.actual === null ? 'NOT_MEASURED' as const : 'MEASURED' as const };
  });
  const cost = input.totalEstimatedCost ?? null;
  const benefit = input.totalEstimatedBenefit ?? null;
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) throw new Error('totalEstimatedCost must be >= 0.');
  if (benefit !== null && (!Number.isFinite(benefit) || benefit < 0)) throw new Error('totalEstimatedBenefit must be >= 0.');
  const roiPercent = cost !== null && benefit !== null && cost > 0 ? Number((((benefit - cost) / cost) * 100).toFixed(1)) : null;
  return {
    provenance: 'USER_PROVIDED_INPUT_CALCULATION',
    items,
    totalEstimatedCost: cost,
    totalEstimatedBenefit: benefit,
    roiPercent,
    note: 'Only supplied measurements are calculated; null actuals remain NOT_MEASURED and are never substituted with synthetic values.',
  };
}
