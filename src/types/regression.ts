export type ChangeClassification =
  | 'INITIAL_BASELINE'
  | 'MAJOR_BREAKING_UPDATE'
  | 'MINOR_FEATURE_ENHANCEMENT'
  | 'PATCH_DEFECT_FIX'
  | 'NO_STRUCTURAL_CHANGE';

export interface ModifiedApiContractDiffItem {
  endpoint: string;
  changeType: 'NEW_ENDPOINT' | 'SCHEMA_UPDATED' | 'REMOVED_ENDPOINT';
  beforeSignature: string;
  afterSignature: string;
  impactNote: string;
}

export interface RegressionDiffSummary {
  comparedAgainstSnapshotId: string;
  comparedAgainstLabel: string;
  comparedAgainstTimestamp: string;
  previousVersion: string;
  newVersion: string;
  autoChangeRequestId: string;
  changeClassification: ChangeClassification;
  newModulesAdded: string[];
  removedModules: string[];
  newApisAdded: string[];
  removedApis: string[];
  newBugsIntroduced: string[];
  bugsResolved: string[];
  passRateDelta: number;
  addedButtonsAndActions: string[];
  removedButtonsAndActions: string[];
  addedSubTabs: string[];
  addedOrModifiedFiltersAndInputs: string[];
  modifiedApiContracts: ModifiedApiContractDiffItem[];
  modifiedValidationAndErrorRules: string[];
  modifiedUserManualSops: string[];
  administrativeAuditNarrativeId: string;
  administrativeAuditNarrativeEn: string;
  plainDiffSummary: string;
  plainDiffSummaryEn: string;
}
