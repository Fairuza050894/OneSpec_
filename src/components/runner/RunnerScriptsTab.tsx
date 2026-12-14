'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { FileCode, Cpu, Zap, Copy, Check, Download, Layers } from 'lucide-react';
import { EvidenceChip } from '@/components/ui/EvidenceChip';
import { useStudioLocale } from '@/lib/i18n';
import type { GeneratedPomFileEntry } from '@/services/testing/pomGenerator';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center font-sans text-xs text-[#707070] bg-[#0E1015]">
      Initializing Monaco Suite View...
    </div>
  ),
});

export interface RunnerScriptsTabProps {
  slug: string;
  activeScriptTab: 'PLAYWRIGHT' | 'POM' | 'CYPRESS' | 'REST_ASSURED' | 'K6';
  setActiveScriptTab: (tab: 'PLAYWRIGHT' | 'POM' | 'CYPRESS' | 'REST_ASSURED' | 'K6') => void;
  playwrightSpecCode: string;
  pomFiles?: GeneratedPomFileEntry[];
  cypressSpecCode: string;
  restAssuredJavaCode: string;
  k6ScriptCode: string;
  executedCount?: number;
  failedCount?: number;
  copiedKey: string | null;
  handleCopyCode: (text: string, key: string) => void;
  downloadFile: (filename: string, content: string, mimeType: string) => void;
}

export function RunnerScriptsTab({
  slug,
  activeScriptTab,
  setActiveScriptTab,
  playwrightSpecCode,
  pomFiles = [],
  cypressSpecCode,
  restAssuredJavaCode,
  k6ScriptCode,
  executedCount = 0,
  failedCount = 0,
  copiedKey,
  handleCopyCode,
  downloadFile,
}: RunnerScriptsTabProps) {
  const { locale, copy } = useStudioLocale();
  const [selectedPomPath, setSelectedPomPath] = useState<string>(pomFiles[0]?.filePath || '');
  const [scriptValidation, setScriptValidation] = useState<Record<string, string>>({});

  useEffect(() => {
    if (pomFiles.length > 0 && !pomFiles.some((f) => f.filePath === selectedPomPath)) {
      setSelectedPomPath(pomFiles[0].filePath);
    }
  }, [pomFiles, selectedPomPath]);

  useEffect(() => {
    let active = true;
    void Promise.all(['cypress', 'selenium', 'rest-assured', 'k6'].map(async (format) => {
      try {
        const response = await fetch(`/api/sdlc/automation-bundle?format=${format}&projectId=${encodeURIComponent(slug)}`);
        return [format, response.headers.get('X-OneSpec-Validation') || 'TEMPLATE_UNVALIDATED'] as const;
      } catch {
        return [format, 'NOT_RUN'] as const;
      }
    })).then((results) => {
      if (active) setScriptValidation(Object.fromEntries(results));
    });
    return () => { active = false; };
  }, [slug]);

  const formatValidationLabel = (status?: string) => {
    if (status === 'SYNTAX_OK') return copy.step07.validationSyntaxOk;
    if (status === 'SYNTAX_FAILED') return copy.step07.validationSyntaxFailed;
    if (status === 'EXECUTED_OK') return copy.step07.validationExecutedOk;
    if (status === 'EXECUTED_FAILED') return copy.step07.validationExecutedFailed;
    if (status === 'TEMPLATE_UNVALIDATED') return copy.step07.validationTemplateUnvalidated;
    return copy.step07.validationNotRun;
  };
  const activeValidation =
    activeScriptTab === 'CYPRESS'
      ? scriptValidation.cypress
      : activeScriptTab === 'REST_ASSURED'
      ? scriptValidation['rest-assured']
      : activeScriptTab === 'K6'
      ? scriptValidation.k6
      : undefined;

  const activePomEntry = pomFiles.find((f) => f.filePath === selectedPomPath) || pomFiles[0] || null;
  const pomFallbackCode = `import type { Page } from '@playwright/test';\n\nexport class AppPage {\n  constructor(readonly page: Page) {}\n}\n`;
  const playwrightProvenance =
    executedCount > 0
      ? failedCount === 0
        ? 'MEASURED_PLAYWRIGHT'
        : 'OBSERVED_TRAFFIC'
      : 'NOT_RUN';

  return (
    <div className="flex-1 flex flex-col border border-[#22262E] bg-[#111317] rounded-[4px] overflow-hidden min-h-0">
      {/* Script Selector Header */}
      <div className="min-h-[38px] py-1 bg-[#161922] border-b border-[#22262E] px-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            {
              id: 'PLAYWRIGHT' as const,
              name: `${slug}.spec.ts`,
              tag: 'Playwright E2E',
              provenance: playwrightProvenance,
              icon: <FileCode className="h-3 w-3 text-amber-400" />,
            },
            {
              id: 'POM' as const,
              name: `pages/*.page.ts (${pomFiles.length})`,
              tag: copy.step07.pomTabLabel,
              provenance: pomFiles.length > 0 ? 'STATIC_ANALYSIS' : 'NOT_RUN',
              icon: <Layers className="h-3 w-3 text-indigo-400" />,
            },
            {
              id: 'CYPRESS' as const,
              name: `${slug}.cy.ts`,
              tag: 'Cypress E2E',
              provenance: 'TEMPLATE_UNVALIDATED' as const,
              validation: scriptValidation.cypress || 'NOT_RUN',
              icon: <FileCode className="h-3 w-3 text-cyan-400" />,
            },
            {
              id: 'REST_ASSURED' as const,
              name: 'ApiContractTest.java',
              tag: 'REST-assured JUnit 5',
              provenance: 'TEMPLATE_UNVALIDATED' as const,
              validation: scriptValidation['rest-assured'] || 'TEMPLATE_UNVALIDATED',
              icon: <Cpu className="h-3 w-3 text-yellow-400" />,
            },
            {
              id: 'K6' as const,
              name: `${slug}.k6.js`,
              tag: 'k6 Load & Stress',
              provenance: 'TEMPLATE_UNVALIDATED' as const,
              validation: scriptValidation.k6 || 'NOT_RUN',
              icon: <Zap className="h-3 w-3 text-emerald-400" />,
            },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              data-testid={`scripts-tab-${s.id.toLowerCase()}`}
              onClick={() => setActiveScriptTab(s.id)}
              className={`h-7 px-2.5 rounded-[3px] flex items-center gap-1.5 transition-colors cursor-pointer text-xs font-bold ${
                activeScriptTab === s.id
                  ? 'bg-[#1E2330] text-[#EDEDED] border border-blue-500'
                  : 'text-[#8B9BB4] hover:text-[#EDEDED] border border-transparent hover:bg-[#111317]'
              }`}
            >
              {s.icon}
              <span>{s.name}</span>
              <span className="text-xs px-1 rounded bg-[#0B0C0E] text-[#8B9BB4]">{s.tag}</span>
              {'validation' in s && (
                <span className={`text-xs ${s.validation === 'SYNTAX_FAILED' ? 'text-red-400' : 'text-amber-300'}`}>
                  {formatValidationLabel(s.validation)}
                </span>
              )}
              <EvidenceChip provenance={s.provenance} locale={locale} />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {activeScriptTab === 'POM' && pomFiles.length > 0 && (
            <select
              aria-label="Select Page Object Model file"
              data-testid="pom-file-selector"
              value={activePomEntry?.filePath || ''}
              onChange={(e) => setSelectedPomPath(e.target.value)}
              className="h-6 px-2 text-xs bg-[#0B0C0E] border border-[#22262E] text-zinc-200 rounded-[2px] font-mono outline-none cursor-pointer max-w-[220px]"
            >
              {pomFiles.map((pom) => (
                <option key={pom.filePath} value={pom.filePath} className="bg-[#111317] text-white">
                  {pom.filePath} ({pom.moduleName})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              const code =
                activeScriptTab === 'PLAYWRIGHT'
                  ? playwrightSpecCode
                  : activeScriptTab === 'POM'
                  ? activePomEntry?.code || pomFallbackCode
                  : activeScriptTab === 'CYPRESS'
                  ? cypressSpecCode
                  : activeScriptTab === 'REST_ASSURED'
                  ? restAssuredJavaCode
                  : k6ScriptCode;
              handleCopyCode(code, activeScriptTab);
            }}
            className="flex items-center gap-1 h-6 px-2.5 text-xs text-[#A1A1A1] hover:text-white bg-[#0B0C0E] border border-[#22262E] rounded-[2px] cursor-pointer"
          >
            {copiedKey === activeScriptTab ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span className="text-emerald-400 font-bold">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy Script</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              if (activeScriptTab === 'PLAYWRIGHT') {
                downloadFile(`${slug}-e2e.spec.ts`, playwrightSpecCode, 'application/typescript');
              } else if (activeScriptTab === 'POM') {
                downloadFile(
                  activePomEntry?.fileName || `${slug}.page.ts`,
                  activePomEntry?.code || pomFallbackCode,
                  'application/typescript'
                );
              } else if (activeScriptTab === 'CYPRESS') {
                downloadFile(`${slug}-cypress.cy.ts`, cypressSpecCode, 'application/typescript');
              } else if (activeScriptTab === 'REST_ASSURED') {
                downloadFile('ApiContractTest.java', restAssuredJavaCode, 'text/x-java-source');
              } else {
                downloadFile(`${slug}-load.k6.js`, k6ScriptCode, 'application/javascript');
              }
            }}
            className="flex items-center gap-1 h-6 px-2.5 text-xs bg-blue-600 hover:bg-blue-500 text-white rounded-[2px] font-bold cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>Download</span>
          </button>
        </div>
      </div>

      {activeValidation === 'SYNTAX_FAILED' && (
        <div
          data-testid="script-syntax-warning"
          className="px-3 py-1.5 bg-red-950/50 border-b border-red-800/60 text-xs text-red-200 shrink-0"
        >
          {copy.step07.validationSyntaxWarning}
        </div>
      )}

      {/* Monaco Editor Container */}
      <div className="flex-1 min-h-0">
        <MonacoEditor
          height="100%"
          language={
            activeScriptTab === 'REST_ASSURED'
              ? 'java'
              : activeScriptTab === 'K6'
              ? 'javascript'
              : 'typescript'
          }
          theme="vs-dark"
          value={
            activeScriptTab === 'PLAYWRIGHT'
              ? playwrightSpecCode
              : activeScriptTab === 'POM'
              ? activePomEntry?.code || pomFallbackCode
              : activeScriptTab === 'CYPRESS'
              ? cypressSpecCode
              : activeScriptTab === 'REST_ASSURED'
              ? restAssuredJavaCode
              : k6ScriptCode
          }
          options={{
            readOnly: true,
            minimap: { enabled: true },
            fontSize: 11.5,
            fontFamily: 'JetBrains Mono, Menlo, monospace',
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
          }}
        />
      </div>
    </div>
  );
}
