import type { BrdMatrixRow, TestScenarioItem } from '@/types/sdlc';
import type { Iso29119Technique } from '@/services/rtmSynthesizer';

export type SpecializedDomainPackId =
  | 'LOGISTICS_COMMERCIAL_PRICING'
  | 'FINANCE_INVOICING_BILLING'
  | 'WAREHOUSE_INVENTORY_WMS'
  | 'PROCUREMENT_VENDOR_PO'
  | 'HRIS_ATTENDANCE_PAYROLL'
  | 'APPROVAL_WORKFLOW_TICKETING'
  | 'OPERATIONAL_FLEET_TRACKING';

export interface DomainPackInvariantTemplate {
  category: BrdMatrixRow['category'];
  statementTemplate: string;
  /**
   * Optional advisory reference stored strictly inside domain pack metadata.
   * Never emitted as a verified Target KPI unless backed by stakeholder MoM.
   */
  advisoryMetricNote?: string;
}

export interface DomainPackManualStepTemplate {
  stepNumber: number;
  actionTemplate: string;
  expectedResult: string;
}

export interface DomainPackScenarioTemplate {
  category: TestScenarioItem['category'];
  scenarioTitle: string;
  scenarioDesc: string;
  scenarioType: Iso29119Technique;
  testTitleTemplate: string;
  testObjective: string;
  testDataTemplate: Record<string, unknown>;
  expectedOutcome: string;
  actualObservedDefault: string;
  httpStatus?: number;
  manualStepsTemplate: DomainPackManualStepTemplate[];
}

export interface DomainPackManualRuleTemplate {
  ruleCode: string;
  ruleTitleId: string;
  ruleTitleEn: string;
  plainHumanConditionId: string;
  plainHumanConditionEn: string;
  logicExplanationId: string;
  logicExplanationEn: string;
  formulaOrCondition: string;
  failureImpactId: string;
  failureImpactEn: string;
}

export interface DomainPackDefinition {
  id: SpecializedDomainPackId;
  enabledByDefault: boolean;
  label: string;
  labelId: string;
  summaryId: string;
  summaryEn: string;
  defaultRoleId: string;
  detectionKeywords: string[];
  routeCardPriority?: boolean;
  invariants: DomainPackInvariantTemplate[];
  scenarios: DomainPackScenarioTemplate[];
  uatStepsTemplate: string[];
  manualSection7Rules?: DomainPackManualRuleTemplate[];
}

export function interpolatePackTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => vars[key] ?? '');
}
