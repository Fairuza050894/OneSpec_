'use client';

import React from 'react';
import { Terminal, ChevronDown } from 'lucide-react';
import type { DiscoveredApiEndpoint, DatabaseErdTable } from '@/types/sdlc';

interface BottomTerminalDrawerProps {
  copy: any;
  activeDrawerTab: 'TERMINAL' | 'AST_OUTPUT' | 'REA_STREAM';
  setActiveDrawerTab: (tab: 'TERMINAL' | 'AST_OUTPUT' | 'REA_STREAM') => void;
  setIsTerminalExpanded: (expanded: boolean) => void;
  terminalLogs: string[];
  discoveryResult: {
    apiEndpoints: DiscoveredApiEndpoint[];
    databaseTables: DatabaseErdTable[];
  };
}

export const BottomTerminalDrawer: React.FC<BottomTerminalDrawerProps> = ({
  copy,
  activeDrawerTab,
  setActiveDrawerTab,
  setIsTerminalExpanded,
  terminalLogs,
  discoveryResult,
}) => {
  return (
    <div
      data-testid="bottom-terminal-drawer"
      className="h-[220px] min-h-[220px] bg-[#0E1015] border-t border-[#22262E] flex flex-col font-mono text-xs z-30 shrink-0"
    >
      {/* Expanded Terminal Header */}
      <div className="h-[28px] bg-[#16191F] border-b border-[#22262E] px-4 flex items-center justify-between text-[#EDEDED] select-none">
        <div className="flex items-center gap-3">
          <Terminal className="h-3.5 w-3.5 text-[#3B82F6]" />
          {[
            { key: 'TERMINAL', label: copy.terminal.tabConsole },
            { key: 'AST_OUTPUT', label: copy.terminal.tabAst },
            { key: 'REA_STREAM', label: copy.terminal.tabStream },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveDrawerTab(tab.key as any)}
              className={`px-2.5 py-0.5 rounded-[2px] transition-colors cursor-pointer ${
                activeDrawerTab === tab.key
                  ? 'bg-[#111317] text-[#EDEDED] font-bold border border-[#22262E]'
                  : 'text-[#707070] hover:text-[#EDEDED]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[#707070]">
          <span className="text-xs tabular-nums">{'ws://127.0.0.1:8080/ws/runner-stream (ONLINE)'}</span>
          <button
            type="button"
            onClick={() => setIsTerminalExpanded(false)}
            className="hover:text-white cursor-pointer"
            title={copy.terminal.collapse}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Terminal Body */}
      <div className="flex-1 overflow-y-auto p-3 text-[#A1A1A1] space-y-1 font-mono select-text">
        {activeDrawerTab === 'TERMINAL' && (
          <div>
            {terminalLogs.map((log, i) => (
              <div key={i} className="whitespace-pre-wrap leading-relaxed">
                {log}
              </div>
            ))}
          </div>
        )}
        {activeDrawerTab === 'AST_OUTPUT' && (
          <div>
            <div className="text-[#3B82F6]">[AST INSPECTOR] Discovered routes and models from Prisma &amp; Next.js:</div>
            <pre className="text-xs text-[#EDEDED] mt-1 whitespace-pre-wrap">
              {JSON.stringify(
                {
                  routes: (discoveryResult?.apiEndpoints || []).map((e) => ({
                    method: e.method,
                    path: e.path,
                    controller: e.controllerPath,
                  })),
                  tables: (discoveryResult?.databaseTables || []).map((t) => t.tableName),
                },
                null,
                2
              )}
            </pre>
          </div>
        )}
        {activeDrawerTab === 'REA_STREAM' && (
          <div>
            <div className="text-[#059669]">{'[WEBSOCKET STREAM] Connected to ws://127.0.0.1:8080/ws/runner-stream'}</div>
            <div className="text-[#707070] mt-1">
              Active Listeners: [Playwright POM Runner] ➔ [API Gateway] ➔ [AST Service Logic] ➔ [PostgreSQL DB Query]
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
