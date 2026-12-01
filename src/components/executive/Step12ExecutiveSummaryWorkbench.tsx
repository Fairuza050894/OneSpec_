'use client';

import React, { useState } from 'react';
import { Network, Compass, ShieldCheck } from 'lucide-react';
import { ProductKnowledgeMonitorHub } from '@/components/portal/ProductKnowledgeMonitorHub';
import {
  UniversalKnowledgeGraphWorkbench,
  type UniversalKnowledgeGraphWorkbenchProps,
} from '@/components/ontology/UniversalKnowledgeGraphWorkbench';
import { ExecutiveOverviewCanvas } from './ExecutiveOverviewCanvas';

export interface Step12ExecutiveSummaryWorkbenchProps extends UniversalKnowledgeGraphWorkbenchProps {
  locale: 'en' | 'id';
  displayMode?: 'EXECUTIVE' | 'TECHNICAL';
  initialView?: 'KNOWLEDGE_GRAPH' | 'PRODUCT_KNOWLEDGE' | 'EXECUTIVE_SUMMARY';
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
  const [step12View, setStep12View] = useState<'KNOWLEDGE_GRAPH' | 'PRODUCT_KNOWLEDGE' | 'EXECUTIVE_SUMMARY'>(
    displayMode === 'EXECUTIVE' ? 'EXECUTIVE_SUMMARY' : initialView
  );

  return (
    <div className="h-full flex flex-col space-y-2 min-h-0 overflow-hidden font-sans text-xs">
      <div className="h-10 min-h-[40px] px-2 flex items-center gap-1.5 overflow-x-auto min-w-0 bg-[#101217] border border-white/[0.07] rounded-[4px] text-xs shrink-0">
        <button
          type="button"
          onClick={() => setStep12View('KNOWLEDGE_GRAPH')}
          className={`h-7 px-3 rounded-[3px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'KNOWLEDGE_GRAPH'
              ? 'bg-[#2563EB] text-white font-semibold'
              : 'text-[#B4BAC8] hover:text-[#E8EAF0] hover:bg-[#171B24]'
          }`}
        >
          <Network className="h-3.5 w-3.5 shrink-0" />
          <span>
            {locale === 'id'
              ? 'Knowledge Graph & Ontologi'
              : 'Knowledge Graph & Ontology'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setStep12View('PRODUCT_KNOWLEDGE')}
          className={`h-7 px-3 rounded-[3px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'PRODUCT_KNOWLEDGE'
              ? 'bg-[#2563EB] text-white font-semibold'
              : 'text-[#B4BAC8] hover:text-[#E8EAF0] hover:bg-[#171B24]'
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
          className={`h-7 px-3 rounded-[3px] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            step12View === 'EXECUTIVE_SUMMARY'
              ? 'bg-[#2563EB] text-white font-semibold'
              : 'text-[#B4BAC8] hover:text-[#E8EAF0] hover:bg-[#171B24]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>
            {locale === 'id'
              ? 'Ringkasan Eksekutif & Sign-Off'
              : 'Executive Summary & Sign-Off'}
          </span>
        </button>
        <span className="ml-auto text-xs text-[#8D94A5] hidden xl:inline whitespace-nowrap shrink-0">
          {locale === 'id'
            ? 'Alur kerja end-to-end · CRUD Modul × DB · Lineage UI → API → DB'
            : 'End-to-end workflow · Module × DB CRUD · UI → API → DB lineage'}
        </span>
      </div>

      {step12View === 'EXECUTIVE_SUMMARY' ? (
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
