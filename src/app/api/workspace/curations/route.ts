export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyInternalOriginOrToken } from '@/lib/serverSecurity';
import {
  curationStoreService,
  InvalidProjectSlugError,
} from '@/services/docs/curationStoreService';
import type { CorporateDocMetadata, CuratableField, HumanCuratedOverride } from '@/types/curation';

export async function GET(req: NextRequest) {
  try {
    const projectId = req.nextUrl.searchParams.get('projectId') || '';
    if (!projectId) {
      return NextResponse.json({ success: false, error: 'projectId query parameter is required' }, { status: 400 });
    }
    const bundle = curationStoreService.loadCurations(projectId);
    return NextResponse.json({ success: true, bundle });
  } catch (err) {
    if (err instanceof InvalidProjectSlugError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : 'Failed to load curations';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = verifyInternalOriginOrToken(req);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.reason || 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      projectId?: string;
      action?: 'UPSERT_OVERRIDE' | 'SAVE_BATCH' | 'SAVE_CORPORATE_METADATA';
      override?: {
        moduleId: string;
        entityKey: string;
        field: CuratableField;
        value: HumanCuratedOverride['value'];
        verifiedBy?: string;
        sourceFingerprint?: string;
      };
      overrides?: Array<{
        moduleId: string;
        entityKey: string;
        field: CuratableField;
        value: HumanCuratedOverride['value'];
        verifiedBy?: string;
        sourceFingerprint?: string;
      }>;
      corporateMetadata?: CorporateDocMetadata;
    };

    const projectId = body.projectId || '';
    if (!projectId) {
      return NextResponse.json({ success: false, error: 'projectId is required' }, { status: 400 });
    }

    if (body.corporateMetadata) {
      const bundle = curationStoreService.saveCorporateMetadata(projectId, body.corporateMetadata);
      if (body.action === 'SAVE_CORPORATE_METADATA' && !body.override && !body.overrides?.length) {
        return NextResponse.json({ success: true, bundle });
      }
    }

    let latestBundle = curationStoreService.loadCurations(projectId);
    if (body.override) {
      latestBundle = curationStoreService.upsertOverride(projectId, {
        ...body.override,
        verifiedBy: body.override.verifiedBy || 'Technical Writer',
      });
    }
    if (Array.isArray(body.overrides)) {
      for (const item of body.overrides) {
        latestBundle = curationStoreService.upsertOverride(projectId, {
          ...item,
          verifiedBy: item.verifiedBy || 'Technical Writer',
        });
      }
    }

    return NextResponse.json({ success: true, bundle: latestBundle });
  } catch (err) {
    if (err instanceof InvalidProjectSlugError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : 'Failed to save curations';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = verifyInternalOriginOrToken(req);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.reason || 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      projectId?: string;
      moduleId?: string;
      entityKey?: string;
      field?: CuratableField;
    };
    const projectId = body.projectId || req.nextUrl.searchParams.get('projectId') || '';
    const moduleId = body.moduleId || req.nextUrl.searchParams.get('moduleId') || '';
    const entityKey = body.entityKey || req.nextUrl.searchParams.get('entityKey') || undefined;
    const field = (body.field || req.nextUrl.searchParams.get('field') || undefined) as
      | CuratableField
      | undefined;

    if (!projectId || !moduleId) {
      return NextResponse.json(
        { success: false, error: 'projectId and moduleId are required' },
        { status: 400 }
      );
    }

    const bundle = curationStoreService.deleteOverride(projectId, {
      moduleId,
      entityKey,
      field,
    });
    return NextResponse.json({ success: true, bundle });
  } catch (err) {
    if (err instanceof InvalidProjectSlugError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : 'Failed to delete curation';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
