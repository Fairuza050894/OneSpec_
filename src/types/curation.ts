/**
 * OneSpec SDLC Studio — Technical Writer Human Curation & Corporate Document Control Types
 * Locks manually verified copy, SOP prerequisites, business notes, interactive pin coordinates,
 * and corporate header/sign-off metadata against overwrite during automated re-crawls.
 */

export type CuratableField =
  | 'title'
  | 'narrative'
  | 'sopSteps'
  | 'prerequisites'
  | 'businessRule'
  | 'buttonDescription'
  | 'calloutPins';

export interface ManualPinOverride {
  pinId: string;
  xPercent: number;
  yPercent: number;
  hidden?: boolean;
  customLabel?: string;
}

export interface ManualModuleOverride {
  moduleId: string;
  sopSteps?: string[];
  controlDescriptions?: Record<string, string>;
  prerequisites?: string[];
  businessNotes?: string;
  pinOverrides?: ManualPinOverride[];
  metadata: {
    provenance: 'HUMAN_VERIFIED';
    verifiedBy: string;
    verifiedAt: string;
  };
}

export interface CuratedPinAdjustment {
  calloutNumber: number;
  label: string;
  kind: 'BUTTON' | 'FILTER' | 'SUB_TAB';
  xPercent: number;
  yPercent: number;
  summary?: string;
  hidden?: boolean;
}

export interface HumanCuratedOverride {
  projectId: string;
  moduleId: string;
  entityKey: string; // e.g. 'MOD-01', 'REQ-01', 'SOP-01', 'PIN-01', 'BTN:Simpan'
  field: CuratableField;
  value: string | CuratedPinAdjustment[] | Record<string, string>;
  verifiedBy: string;
  verifiedAt: string;
  provenance: 'HUMAN_VERIFIED';
  sourceFingerprint?: string;
  sourceDriftDetected?: boolean;
}

export interface CorporateDocMetadata {
  companyName: string;
  documentCode: string;
  department: string;
  author: string;
  reviewer: string;
  approver: string;
  classification?: string;
  verifiedBy?: string;
  updatedAt?: string;
}

export interface ProjectCurationBundle {
  projectId: string;
  updatedAt: string;
  corporateMetadata?: CorporateDocMetadata;
  overrides: HumanCuratedOverride[];
}
