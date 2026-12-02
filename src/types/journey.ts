/**
 * ONESPEC SDLC STUDIO — INTERACTIVE JOURNEY RECORDER CONTRACTS (P1-01)
 * Single user session recording producing 3 synchronized artifacts:
 *   1. Annotated User Manual SOPs (ISO/IEC/IEEE 26514) with bounding-box highlights
 *   2. UAT Execution Evidence table (with masked sensitive inputs & redacted API headers)
 *   3. Typed Playwright Page Object Model (.page.ts) + executable E2E test spec (.spec.ts)
 */

export type JourneyActionType =
  | 'navigate'
  | 'click'
  | 'fill'
  | 'select'
  | 'check'
  | 'submit';

export type LocatorStrategy =
  | 'getByTestId'
  | 'getByRole'
  | 'getByLabel'
  | 'css';

export interface LocatorCandidate {
  strategy: LocatorStrategy;
  /** Ready-to-use Playwright locator expression rooted at `page`, e.g. `page.getByTestId('save-btn')` */
  expression: string;
  /** Raw attribute/role/CSS selector fragment used inside the POM getter */
  rawSelector: string;
  /** Verified uniqueness count on DOM at capture time (1 = unambiguous) */
  uniqueCount: number;
  role?: string;
  name?: string;
}

export interface JourneyBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface JourneyTriggeredApi {
  method: string;
  url: string;
  path: string;
  status: number;
  latencyMs: number;
  timestamp: number;
  headersRedacted: Record<string, string>;
  responseSample?: string;
}

export interface JourneyStep {
  stepIndex: number;
  action: JourneyActionType;
  url: string;
  routePath: string;
  moduleName: string;
  timestamp: number;
  isoTimestamp: string;
  targetLabel: string;
  inputName?: string;
  inputType?: string;
  isSensitive?: boolean;
  inputValueMasked?: string;
  selectedOptionLabel?: string;
  locatorCandidates: LocatorCandidate[];
  primaryLocator: string;
  boundingBox?: JourneyBoundingBox | null;
  screenshotAssetUrl?: string;
  highlightedScreenshotAssetUrl?: string;
  triggeredApis: JourneyTriggeredApi[];
  expectedOutcome?: string;
  actualOutcome?: string;
  verdict: 'PASSED' | 'FAILED' | 'RECORDED';
}

export interface JourneyUatEvidenceRow {
  stepIndex: number;
  step: string;
  action: string;
  inputMasked: string;
  expectedUiOrApi: string;
  actual: string;
  screenshotRef: string;
  timestamp: string;
  verdict: 'PASSED' | 'FAILED' | 'RECORDED';
}

export interface GeneratedPomArtifacts {
  moduleSlug: string;
  journeySlug: string;
  className: string;
  pageObjectPath: string;
  pageObjectCode: string;
  specPath: string;
  specCode: string;
  combinedRunnableSpec: string;
}

export interface RecordedJourney {
  journeyId: string;
  projectId: string;
  projectSlug: string;
  title: string;
  moduleName: string;
  startUrl: string;
  finalUrl: string;
  startedAt: string;
  completedAt?: string;
  steps: JourneyStep[];
  uatEvidenceRows: JourneyUatEvidenceRow[];
  generatedPom?: GeneratedPomArtifacts;
  provenance: 'EMPIRICAL_JOURNEY_RECORDING';
}
