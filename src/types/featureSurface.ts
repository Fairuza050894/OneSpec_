/**
 * Shared feature-surface anomaly contract used by ISO requirement artifacts and System IR.
 */
export interface FeatureSurfaceAnomaly {
  type: 'HTTP_ERROR' | 'CONSOLE_ERROR' | 'SLOW_RESPONSE' | 'MISSING_VALIDATION' | 'EMPTY_TABLE_ERROR';
  title: string;
  severity: 'CRITICAL' | 'MAJOR' | 'MINOR';
  stepsToReproduce: string[];
  expectedBehavior: string;
  actualBehavior: string;
  technicalEvidence: string;
}
