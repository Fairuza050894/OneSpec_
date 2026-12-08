'use client';

import React from 'react';
import type { LiveStreamLogEntry } from './LiveRunnerWorkbench';

export interface RunnerTerminalDrawerProps {
  isStreamExpanded: boolean;
  activeRunningItem: string | null;
  streamFilter: 'ALL' | 'AI_PILLAR' | 'TOOL_RUNNER' | 'E2E_K6';
  setStreamFilter: (filter: 'ALL' | 'AI_PILLAR' | 'TOOL_RUNNER' | 'E2E_K6') => void;
  filteredStreamLogs: LiveStreamLogEntry[];
}

export function RunnerTerminalDrawer({
  isStreamExpanded,
  activeRunningItem,
  streamFilter,
  setStreamFilter,
  filteredStreamLogs,
}: RunnerTerminalDrawerProps) {
  if (!isStreamExpanded) return null;

  return (
    <div className="bg-[#0B0C0E] border border-white/[0.08] rounded-lg p-2.5 shrink-0 space-y-2 max-h-56 overflow-hidden flex flex-col font-mono text-xs">
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-1.5 text-xs text-zinc-400">
        <div className="flex items-center gap-2 font-semibold text-zinc-200">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>Real-Time Execution &amp; Telemetry Stream</span>
          {activeRunningItem && (
            <span className="text-amber-400 font-mono text-xs">[{activeRunningItem}]</span>
          )}
        </div>

        <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded p-0.5 text-xs">
          {(['ALL', 'AI_PILLAR', 'TOOL_RUNNER', 'E2E_K6'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setStreamFilter(cat)}
              className={`px-1.5 py-0.5 rounded text-xs font-semibold cursor-pointer transition-colors ${
                streamFilter === cat ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {cat === 'ALL' ? 'All' : cat === 'AI_PILLAR' ? 'Pillars' : cat === 'TOOL_RUNNER' ? 'Tools' : 'E2E/k6'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-1 font-mono text-xs pr-1">
        {filteredStreamLogs.map((log) => (
          <div
            key={log.id}
            className="flex items-center justify-between gap-2 py-0.5 border-b border-white/[0.02]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-zinc-400 text-xs shrink-0">{log.timestamp}</span>
              <span
                className={`px-1 py-0.2 rounded text-xs font-bold shrink-0 ${
                  log.category === 'AI_PILLAR'
                    ? 'bg-purple-950/80 text-purple-300'
                    : log.category === 'TOOL_RUNNER'
                    ? 'bg-sky-950/80 text-sky-300'
                    : 'bg-emerald-950/80 text-emerald-300'
                }`}
              >
                {log.engineOrTool}
              </span>
              <span className="text-zinc-300 truncate">{log.message}</span>
            </div>
            <span className="text-zinc-400 text-xs shrink-0 tabular-nums">
              {log.latencyMs}ms
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
