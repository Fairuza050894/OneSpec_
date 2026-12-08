export const dynamic = 'force-dynamic';
export const maxDuration = 120;

import { NextRequest, NextResponse } from 'next/server';
import { validateUrlForSsrf, verifyInternalOriginOrToken } from '@/lib/serverSecurity';
import {
  exportDataDrivenExecutionWorkbookXlsx,
  exportDataDrivenTemplateXlsx,
  parseDataDrivenCsv,
  parseDataDrivenJson,
  serializeDataDrivenCsv,
} from '@/services/testing/dataDrivenMatrixService';
import { parseDataDrivenXlsx } from '@/services/testing/dataDrivenXlsxParser';
import { executeDataDrivenDataset } from '@/services/testing/dataDrivenRunner';
import type { DataDrivenDataset } from '@/types/testing';
import type { TargetEnvironmentMode } from '@/types/sdlc';

export async function POST(req: NextRequest) {
  const auth = verifyInternalOriginOrToken(req);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.reason || 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action: 'parse-upload' | 'export-template' | 'export-execution-xlsx' | 'execute';
      locale?: 'id' | 'en';
      fileName?: string;
      csvText?: string;
      contentBase64?: string;
      projectId?: string;
      datasetId?: string;
      name?: string;
      targetEndpoint?: string;
      httpMethod?: string;
      targetRoutePath?: string;
      dataset?: DataDrivenDataset;
      targetUrl?: string;
      mode?: 'API' | 'UI';
      environmentMode?: TargetEnvironmentMode;
    };

    if (body.action === 'parse-upload') {
      const fileName = (body.fileName || '').toLowerCase();
      const meta = {
        projectId: body.projectId,
        datasetId: body.datasetId,
        name: body.name || body.fileName || 'Uploaded Data-Driven Matrix',
        targetEndpoint: body.targetEndpoint,
        httpMethod: body.httpMethod,
        targetRoutePath: body.targetRoutePath,
      };
      let dataset: DataDrivenDataset;
      if (fileName.endsWith('.json')) {
        const jsonText = body.csvText || (body.contentBase64 ? Buffer.from(body.contentBase64.replace(/^data:[^;]+;base64,/, ''), 'base64').toString('utf8') : '');
        dataset = parseDataDrivenJson(jsonText, meta);
      } else if (fileName.endsWith('.xlsx') && body.contentBase64) {
        const cleanB64 = body.contentBase64.replace(/^data:[^;]+;base64,/, '');
        const bytes = Buffer.from(cleanB64, 'base64');
        dataset = parseDataDrivenXlsx(bytes, meta);
      } else {
        const csvText =
          body.csvText ||
          (body.contentBase64
            ? Buffer.from(body.contentBase64.replace(/^data:[^;]+;base64,/, ''), 'base64').toString('utf8')
            : '');
        dataset = parseDataDrivenCsv(csvText, meta);
      }
      return NextResponse.json({ success: true, dataset });
    }

    if (body.action === 'export-template') {
      if (!body.dataset) {
        return NextResponse.json({ success: false, error: 'dataset is required' }, { status: 400 });
      }
      const csv = serializeDataDrivenCsv(body.dataset, { maskSecrets: false });
      const xlsxBytes = exportDataDrivenTemplateXlsx(body.dataset);
      return NextResponse.json({
        success: true,
        csv,
        xlsxBase64: Buffer.from(xlsxBytes).toString('base64'),
      });
    }

    if (body.action === 'export-execution-xlsx') {
      if (!body.dataset) {
        return NextResponse.json({ success: false, error: 'dataset is required' }, { status: 400 });
      }
      const xlsxBytes = exportDataDrivenExecutionWorkbookXlsx([body.dataset], body.locale || 'en');
      return NextResponse.json({
        success: true,
        xlsxBase64: Buffer.from(xlsxBytes).toString('base64'),
      });
    }

    if (body.action === 'execute') {
      if (!body.dataset || !body.targetUrl) {
        return NextResponse.json(
          { success: false, error: 'dataset and targetUrl are required' },
          { status: 400 }
        );
      }
      const ssrf = validateUrlForSsrf(body.targetUrl, ['localhost', '127.0.0.1']);
      if (!ssrf.isValid) {
        return NextResponse.json({ success: false, error: ssrf.error || 'Target URL blocked' }, { status: 403 });
      }
      const executed = await executeDataDrivenDataset({
        dataset: body.dataset,
        targetUrl: body.targetUrl,
        mode: body.mode || 'API',
        environmentMode: body.environmentMode || 'AUTO_DETECT',
      });
      return NextResponse.json({ success: true, dataset: executed });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Data-driven operation failed';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
