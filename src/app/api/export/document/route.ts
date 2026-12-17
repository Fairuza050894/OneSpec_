export const maxDuration = 300;
export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { launchResilientChromium, sanitizeRuntimeErrorMessage } from '@/services/crawler';
import { modernDocumentExporter } from '@/services/modernDocumentExporter';
import { sdlcKnowledgeGraphService } from '@/services/sdlcKnowledgeGraphService';
import { resolveAssetToBase64 } from '@/services/assetStoreService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import type { RegressionDiffSummary } from '@/services/workspaceVaultService';
import { auditPdfSourceHtml, taggedPdfOptions } from '@/services/docs/pdfAccessibilityService';
import { sanitizeFeatureModuleScreenshots } from '@/lib/featureModuleScreenshotSanitizer';
import { isBlankRasterDataUrl } from '@/services/screenshotIntegrityService';
import {
  exportErdDdl,
  exportErdMetadataJson,
  exportErdMermaid,
  exportStructurizrDsl,
  validateStructurizrDsl,
} from '@/services/architecture/structurizrExporter';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      format?: 'docx' | 'pdf' | 'structurizr' | 'erd-metadata' | 'erd-mermaid' | 'erd-ddl';
      compiledState?: CompiledSdlcState;
      regressionDiffSummary?: RegressionDiffSummary | null;
      locale?: 'en' | 'id';
    };

    const format = ['pdf', 'structurizr', 'erd-metadata', 'erd-mermaid', 'erd-ddl'].includes(body.format || '') ? body.format! : 'docx';
    const locale = body.locale === 'en' ? 'en' : 'id';
    const compiledState = body.compiledState;

    if (!compiledState || !compiledState.appName) {
      return NextResponse.json({ success: false, error: 'compiledState is required' }, { status: 400 });
    }

    if (formatIsArchitecture(format)) {
      const systemIr = compiledState.discoveryResult?.systemIr;
      if (!systemIr) return NextResponse.json({ success: false, error: 'SystemIR is required for architecture export' }, { status: 422 });
      const isDsl = body.format === 'structurizr';
      const isMermaid = body.format === 'erd-mermaid';
      const isDdl = body.format === 'erd-ddl';
      const content = isDsl
        ? exportStructurizrDsl(systemIr)
        : isMermaid
        ? exportErdMermaid(systemIr)
        : isDdl
        ? exportErdDdl(systemIr)
        : exportErdMetadataJson(systemIr);
      const extension = isDsl ? '.dsl' : isMermaid ? '.mmd' : isDdl ? '-erd.sql' : '-erd-metadata.json';
      const dslValidation = isDsl ? validateStructurizrDsl(content) : null;
      return new NextResponse(content, {
        headers: {
          'Content-Type': isDsl || isMermaid ? 'text/plain; charset=utf-8' : isDdl ? 'text/sql; charset=utf-8' : 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${compiledState.appName.replace(/[^a-z0-9_-]/gi, '_')}${extension}"`,
          ...(dslValidation ? { 'X-OneSpec-Structurizr-Status': dslValidation.status } : {}),
        },
      });
    }

    const slug = compiledState.appName.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'onespec_project';

    // A pixel-uniform capture would embed as a white page in DOCX/PDF; swap it for
    // the deterministic ISO 26514 blueprint before either renderer runs.
    const exportState: CompiledSdlcState = {
      ...compiledState,
      discoveredFeatureModules: await sanitizeFeatureModuleScreenshots(
        compiledState.discoveredFeatureModules || [],
        isBlankRasterDataUrl
      ),
    };

    // Embed all externalized disk assets as base64 for standalone document formats
    if (exportState.discoveredFeatureModules) {
      for (const m of exportState.discoveredFeatureModules) {
        if (m.screenshotDataUrl) {
          m.screenshotDataUrl = resolveAssetToBase64(m.screenshotDataUrl) || m.screenshotDataUrl;
        }
      }
    }
    if ((exportState as any).userManuals) {
      for (const um of (exportState as any).userManuals) {
        if (um.screenshotDataUrl) {
          um.screenshotDataUrl = resolveAssetToBase64(um.screenshotDataUrl) || um.screenshotDataUrl;
        }
      }
    }

    if (format === 'docx') {
      const docxBuffer = await modernDocumentExporter.generateNativeDocxBuffer(
        exportState,
        body.regressionDiffSummary,
        locale
      );
      return new NextResponse(new Uint8Array(docxBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'Content-Disposition': `attachment; filename="OneSpec_AZ_Documentation_${slug}.docx"`,
          'Content-Length': String(docxBuffer.byteLength),
        },
      });
    }

    // Native print-ready vector PDF via Playwright Chromium
    const html = sdlcKnowledgeGraphService.generateCompleteAzLibraryHtml(
      exportState,
      body.regressionDiffSummary,
      locale
    );

    const browser = await launchResilientChromium({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      await page.setContent(html, { waitUntil: 'load' });
      const pdfAudit = auditPdfSourceHtml(html);
      const pdfBytes = await page.pdf({
        format: 'A4',
        margin: {
          top: '14mm',
          right: '12mm',
          bottom: '14mm',
          left: '12mm',
        },
        ...taggedPdfOptions(),
      });
      return new NextResponse(new Uint8Array(pdfBytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="OneSpec_AZ_Documentation_${slug}.pdf"`,
          'Content-Length': String(pdfBytes.byteLength),
          'X-OneSpec-PDF-Accessibility': pdfAudit.passed ? 'PREFLIGHT_PASSED' : 'PREFLIGHT_REVIEW_REQUIRED',
          'X-OneSpec-PDF-A11y-Findings': String(pdfAudit.findings.length),
          'X-OneSpec-PDF-A-Conformance': 'NOT_CERTIFIED',
        },
      });
    } finally {
      await browser.close().catch(() => {});
    }
  } catch (err: unknown) {
    const message = sanitizeRuntimeErrorMessage(err) || 'Export failed';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

function formatIsArchitecture(format?: string): format is 'structurizr' | 'erd-metadata' | 'erd-mermaid' | 'erd-ddl' {
  return format === 'structurizr' || format === 'erd-metadata' || format === 'erd-mermaid' || format === 'erd-ddl';
}
