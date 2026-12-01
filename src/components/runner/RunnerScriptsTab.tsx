'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { FileCode, Cpu, Zap, Copy, Check, Download } from 'lucide-react';
import { EvidenceChip } from '@/components/ui/EvidenceChip';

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
  activeScriptTab: 'PLAYWRIGHT' | 'CYPRESS' | 'REST_ASSURED' | 'K6';
  setActiveScriptTab: (tab: 'PLAYWRIGHT' | 'CYPRESS' | 'REST_ASSURED' | 'K6') => void;
  playwrightSpecCode: string;
  cypressSpecCode: string;
  restAssuredJavaCode: string;
  k6ScriptCode: string;
  copiedKey: string | null;
  handleCopyCode: (text: string, key: string) => void;
  downloadFile: (filename: string, content: string, mimeType: string) => void;
}

export function RunnerScriptsTab({
  slug,
  activeScriptTab,
  setActiveScriptTab,
  playwrightSpecCode,
  cypressSpecCode,
  restAssuredJavaCode,
  k6ScriptCode,
  copiedKey,
  handleCopyCode,
  downloadFile,
}: RunnerScriptsTabProps) {
  return (
    <div className="flex-1 flex flex-col border border-[#22262E] bg-[#111317] rounded-[4px] overflow-hidden min-h-0">
      {/* Script Selector Header */}
      <div className="min-h-[38px] py-1 bg-[#161922] border-b border-[#22262E] px-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            {
              id: 'PLAYWRIGHT',
              name: `${slug}.spec.ts`,
              tag: 'Playwright E2E',
              unvalidated: false,
              icon: <FileCode className="h-3 w-3 text-amber-400" />,
            },
            {
              id: 'CYPRESS',
              name: `${slug}.cy.ts`,
              tag: 'Cypress E2E',
              unvalidated: true,
              icon: <FileCode className="h-3 w-3 text-cyan-400" />,
            },
            {
              id: 'REST_ASSURED',
              name: 'ApiContractTest.java',
              tag: 'REST-assured JUnit 5',
              unvalidated: true,
              icon: <Cpu className="h-3 w-3 text-yellow-400" />,
            },
            {
              id: 'K6',
              name: `${slug}.k6.js`,
              tag: 'k6 Load & Stress',
              unvalidated: true,
              icon: <Zap className="h-3 w-3 text-emerald-400" />,
            },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveScriptTab(s.id as typeof activeScriptTab)}
              className={`h-7 px-2.5 rounded-[3px] flex items-center gap-1.5 transition-colors cursor-pointer text-xs font-bold ${
                activeScriptTab === s.id
                  ? 'bg-[#1E2330] text-[#EDEDED] border border-blue-500'
                  : 'text-[#8B9BB4] hover:text-[#EDEDED] border border-transparent hover:bg-[#111317]'
              }`}
            >
              {s.icon}
              <span>{s.name}</span>
              <span className="text-xs px-1 rounded bg-[#0B0C0E] text-[#8B9BB4]">{s.tag}</span>
              {s.unvalidated && <EvidenceChip provenance="TEMPLATE_UNVALIDATED" />}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const code =
                activeScriptTab === 'PLAYWRIGHT'
                  ? playwrightSpecCode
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
