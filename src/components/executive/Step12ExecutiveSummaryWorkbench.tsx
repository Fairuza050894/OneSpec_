'use client';

import React, { useState } from 'react';
import { Network, Compass, ShieldCheck } from 'lucide-react';
import { ProductKnowledgeMonitorHub } from '@/components/portal/ProductKnowledgeMonitorHub';
import {
  UniversalKnowledgeGraphWorkbench,
  type UniversalKnowledgeGraphWorkbenchProps,
} from '@/components/ontology/UniversalKnowledgeGraphWorkbench';
import { ExecutiveOverviewCanvas } from './ExecutiveOverviewCanvas';
import { EnterpriseReadinessWorkbench } from './EnterpriseReadinessWorkbench';

export interface Step12ExecutiveSummaryWorkbenchProps extends UniversalKnowledgeGraphWorkbenchProps {
  locale: 'en' | 'id';
  displayMode?: 'EXECUTIVE' | 'TECHNICAL';
  initialView?: 'KNOWLEDGE_GRAPH' | 'PRODUCT_KNOWLEDGE' | 'EXECUTIVE_SUMMARY' | 'ENTERPRISE_READINESS';
  activeVaultProjectId?: string;
  isStale?: boolean;
  onRecaptureScreenshots?: () => void;
  isRecapturingScreenshots?: boolean;
}

export function Step12ExecutiveSummaryWorkbench({
  locale,
  displayMode = 'TECHNICAL',
  initialView = 'KNOWLEDGE_GRAPH',
  activeVaultProjectId = '',
  isStale = false,
  onRecaptureScreenshots,
  isRecapturingScreenshots = false,
  ...graphProps
}: Step12ExecutiveSummaryWorkbenchProps) {
  const [step12View, setStep12View] = useState<'KNOWLEDGE_GRAPH' | 'PRODUCT_KNOWLEDGE' | 'EXECUTIVE_SUMMARY' | 'ENTERPRISE_READINESS'>(
    displayMode === 'EXECUTIVE' ? 'EXECUTIVE_SUMMARY' : initialView
  );

  return (
    <div className="h-full flex flex-col space-y-2 min-h-0 overflow-hidden font-sans text-xs">
      <div className="h-10 min-h-[40px] px-2 flex items-center gap-1.5 overflow-x-auto min-w-0 bg-[#0F1218] border border-white/[0.08] rounded-lg text-xs shrink-0">
        <button
          type="button"
          onClick={() => setStep12View('KNOWLEDGE_GRAPH')}
          className={`h-7 px-3 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'KNOWLEDGE_GRAPH'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
          }`}
        >
          <Network className="h-3.5 w-3.5 shrink-0" />
          <span>
            {locale === 'id'
              ? 'Ringkasan & Library A–Z'
              : 'Executive Hub & A–Z Library'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStep12View('PRODUCT_KNOWLEDGE')}
          className={`h-7 px-3 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'PRODUCT_KNOWLEDGE'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
          }`}
        >
          <Compass className="h-3.5 w-3.5 shrink-0" />
          <span>
            {locale === 'id'
              ? 'Product Knowledge & Lineage'
              : 'Product Knowledge & Lineage'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStep12View('EXECUTIVE_SUMMARY')}
          className={`h-7 px-3 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'EXECUTIVE_SUMMARY'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>
            {locale === 'id'
              ? 'Tampilan Ringkas & Sign-Off'
              : 'Executive Quick View & Sign-Off'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStep12View('ENTERPRISE_READINESS')}
          data-testid="step12-view-readiness-btn"
          className={`h-7 px-3 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'ENTERPRISE_READINESS'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>
            {locale === 'id'
              ? 'Kesiapan Enterprise & Integrasi'
              : 'Enterprise Readiness & Integrations'}
          </span>
        </button>
        <span className="ml-auto text-xs text-zinc-400 hidden xl:inline whitespace-nowrap shrink-0">
          {locale === 'id'
            ? 'Alur kerja end-to-end · CRUD Modul × DB · Lineage UI → API → DB'
            : 'End-to-end workflow · Module × DB CRUD · UI → API → DB lineage'}
        </span>
      </div>

      {step12View === 'ENTERPRISE_READINESS' ? (
        <div className="flex-1 min-h-0">
          <EnterpriseReadinessWorkbench
            locale={locale}
            appName={graphProps.appName}
            projectId={activeVaultProjectId}
          />
        </div>
      ) : step12View === 'EXECUTIVE_SUMMARY' ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ExecutiveOverviewCanvas
            compiledState={graphProps.compiledState || null}
            locale={locale}
            isStale={isStale}
            activeVaultProjectId={activeVaultProjectId}
            onApproveReleaseSignOff={graphProps.onApproveReleaseSignOff}
            onNavigateToStep={graphProps.onNavigateToStep}
          />
        </div>
      ) : step12View === 'PRODUCT_KNOWLEDGE' ? (
        <div className="flex-1 min-h-0">
          <ProductKnowledgeMonitorHub
            compiledState={graphProps.compiledState || null}
            regressionDiff={graphProps.regressionDiffSummary}
            locale={locale}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0">
          <UniversalKnowledgeGraphWorkbench
            {...graphProps}
            onRecaptureScreenshots={onRecaptureScreenshots}
            isRecapturingScreenshots={isRecapturingScreenshots}
          />
        </div>
      )}
    </div>
  );
}
