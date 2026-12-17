export interface LiveStreamLogEntry {
  id: string;
  timestamp: string;
  engineOrTool: string;
  category: 'AI_PILLAR' | 'TOOL_RUNNER' | 'E2E_K6';
  message: string;
  latencyMs: number;
  status: 'RUNNING' | 'PASS' | 'WARN';
}
