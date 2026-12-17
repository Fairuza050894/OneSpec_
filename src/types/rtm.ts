import type { AssertionLevel, TestSuiteProfile } from '@/types/sdlc';
import type { Provenance } from '@/types/provenance';

export type Iso29119Technique =
  | 'POSITIVE'
  | 'BOUNDARY_3PT'
  | 'NEGATIVE_INPUT'
  | 'STATE_TRANSITION'
  | 'CONCURRENCY_RACE'
  | 'SECURITY_INJECTION'
  | 'API_CONTRACT_FUZZ'
  | 'RESILIENCE_TIMEOUT';

export type AutomationParityStatus = 'READY_FOR_STAGE_2' | 'LINKED_TO_DOM_API';

export interface Expected3LayerVerification {
  uiResult: string;
  apiResponse: string;
  databaseOutcome: string;
}

export interface ManualTestStep {
  stepNumber: number;
  action: string;
  testData?: string;
  expectedResult: string;
}

export type RtmScenarioType = Iso29119Technique;

export interface SynthesizedRtmRow {
  testId: string;
  moduleId?: string;
  moduleName?: string;
  pagePath?: string;
  scenarioId?: string;
  brdRef: string;
  prdRef: string;
  validationRef: string;
  scenarioType: Iso29119Technique;
  testTitle: string;
  testObjective: string;
  objective?: string;
  preconditions: string;
  testDataInput: string;
  expectedOutcome: string;
  actualObservedResult?: string;
  executionVerdict?: 'PASSED' | 'FAILED' | 'WARNING' | 'BOTTLENECK' | 'NOT_RUN';
  assertionLevel?: AssertionLevel;
  provenance?: Provenance;
  suiteType?: TestSuiteProfile;
  durationMs?: number | null;
  verificationLayers: Expected3LayerVerification;
  expected3LayerVerification?: Expected3LayerVerification;
  manualSteps: ManualTestStep[];
  automationParityStatus: AutomationParityStatus;
  gherkinSnippet: string;
  domSelector?: string;
  apiEndpoint?: string;
  httpStatus?: number;
  executionPriorityTier: 'P0_CRITICAL_SMOKE' | 'P1_CORE_REGRESSION' | 'P2_EDGE_AND_BVA';
  mlRiskPriorityScore: number;
  locatorStabilityScore: number;
  selfHealingLocatorChain: string[];
}
