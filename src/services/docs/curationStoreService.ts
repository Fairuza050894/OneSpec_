/**
 * Server-side persistent store for Technical Writer HUMAN_VERIFIED overrides,
 * interactive pin layouts, and corporate DOCX metadata.
 * Persists safely inside `.onespec-vault/curations/<projectSlug>.json` with strict
 * anti-path-traversal containment.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  CorporateDocMetadata,
  CuratableField,
  HumanCuratedOverride,
  ProjectCurationBundle,
} from '@/types/curation';
import { sanitizeProjectSlug } from '@/services/assetStoreService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import { mergeHumanCurationsIntoState } from '@/lib/curationMerge';

const VAULT_CURATIONS_DIR = path.resolve(process.cwd(), '.onespec-vault', 'curations');
const TRAVERSAL_RE = /\.\.|%2e|%5c|[/\\\0]/i;

export class InvalidProjectSlugError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidProjectSlugError';
  }
}

export function resolveSafeCurationPath(
  rawProjectId: string,
  baseDir: string = VAULT_CURATIONS_DIR
): { safeSlug: string; filePath: string; curationsRoot: string } {
  const trimmed = (rawProjectId || '').trim();
  if (!trimmed || TRAVERSAL_RE.test(trimmed)) {
    throw new InvalidProjectSlugError(`Invalid or unsafe projectId: "${rawProjectId}"`);
  }
  const safeSlug = sanitizeProjectSlug(trimmed);
  if (!safeSlug || TRAVERSAL_RE.test(safeSlug)) {
    throw new InvalidProjectSlugError(`Empty or unsafe project slug for "${rawProjectId}"`);
  }
  const curationsRoot = path.resolve(baseDir);
  const resolved = path.resolve(curationsRoot, `${safeSlug}.json`);
  if (!resolved.startsWith(curationsRoot + path.sep)) {
    throw new InvalidProjectSlugError('Path traversal containment check failed');
  }
  return { safeSlug, filePath: resolved, curationsRoot };
}

export class CurationStoreService {
  private static instance: CurationStoreService;

  private constructor() {}

  public static getInstance(): CurationStoreService {
    if (!CurationStoreService.instance) {
      CurationStoreService.instance = new CurationStoreService();
    }
    return CurationStoreService.instance;
  }

  public loadCurations(
    projectId: string,
    baseDir: string = VAULT_CURATIONS_DIR
  ): ProjectCurationBundle {
    const { safeSlug, filePath } = resolveSafeCurationPath(projectId, baseDir);
    if (!fs.existsSync(filePath)) {
      return {
        projectId: safeSlug,
        updatedAt: new Date(0).toISOString(),
        overrides: [],
      };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ProjectCurationBundle;
      return {
        projectId: parsed.projectId || safeSlug,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        corporateMetadata: parsed.corporateMetadata,
        overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
      };
    } catch {
      return {
        projectId: safeSlug,
        updatedAt: new Date().toISOString(),
        overrides: [],
      };
    }
  }

  private writeBundle(
    filePath: string,
    curationsRoot: string,
    bundle: ProjectCurationBundle
  ): ProjectCurationBundle {
    if (!fs.existsSync(curationsRoot)) {
      fs.mkdirSync(curationsRoot, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(bundle, null, 2), 'utf8');
    return bundle;
  }

  public upsertOverride(
    projectId: string,
    input: {
      moduleId: string;
      entityKey: string;
      field: CuratableField;
      value: HumanCuratedOverride['value'];
      verifiedBy: string;
      sourceFingerprint?: string;
    },
    baseDir: string = VAULT_CURATIONS_DIR
  ): ProjectCurationBundle {
    const { safeSlug, filePath, curationsRoot } = resolveSafeCurationPath(projectId, baseDir);
    const existing = this.loadCurations(safeSlug, baseDir);
    const now = new Date().toISOString();

    const record: HumanCuratedOverride = {
      projectId: safeSlug,
      moduleId: input.moduleId,
      entityKey: input.entityKey,
      field: input.field,
      value: input.value,
      verifiedBy: (input.verifiedBy || 'Technical Writer').trim(),
      verifiedAt: now,
      provenance: 'HUMAN_VERIFIED',
      sourceFingerprint: input.sourceFingerprint,
      sourceDriftDetected: false,
    };

    const nextOverrides = existing.overrides.filter(
      (o) => !(o.moduleId === record.moduleId && o.entityKey === record.entityKey && o.field === record.field)
    );
    nextOverrides.push(record);

    return this.writeBundle(filePath, curationsRoot, {
      ...existing,
      projectId: safeSlug,
      updatedAt: now,
      overrides: nextOverrides,
    });
  }

  public deleteOverride(
    projectId: string,
    target: { moduleId: string; entityKey?: string; field?: CuratableField },
    baseDir: string = VAULT_CURATIONS_DIR
  ): ProjectCurationBundle {
    const { safeSlug, filePath, curationsRoot } = resolveSafeCurationPath(projectId, baseDir);
    const existing = this.loadCurations(safeSlug, baseDir);
    const now = new Date().toISOString();

    const nextOverrides = existing.overrides.filter((o) => {
      if (o.moduleId !== target.moduleId) return true;
      if (target.entityKey && o.entityKey !== target.entityKey) return true;
      if (target.field && o.field !== target.field) return true;
      return false;
    });

    return this.writeBundle(filePath, curationsRoot, {
      ...existing,
      projectId: safeSlug,
      updatedAt: now,
      overrides: nextOverrides,
    });
  }

  public saveCorporateMetadata(
    projectId: string,
    metadata: CorporateDocMetadata,
    baseDir: string = VAULT_CURATIONS_DIR
  ): ProjectCurationBundle {
    const { safeSlug, filePath, curationsRoot } = resolveSafeCurationPath(projectId, baseDir);
    const existing = this.loadCurations(safeSlug, baseDir);
    const now = new Date().toISOString();

    return this.writeBundle(filePath, curationsRoot, {
      ...existing,
      projectId: safeSlug,
      updatedAt: now,
      corporateMetadata: {
        ...metadata,
        updatedAt: now,
      },
    });
  }

  public applySavedCurationsToState(
    projectId: string,
    state: CompiledSdlcState,
    baseDir: string = VAULT_CURATIONS_DIR
  ): CompiledSdlcState {
    const bundle = this.loadCurations(projectId, baseDir);
    return mergeHumanCurationsIntoState(state, bundle);
  }
}

export const curationStoreService = CurationStoreService.getInstance();
