'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  flexRender,
  ColumnDef,
  RowSelectionState,
} from '@tanstack/react-table';
import {
  Download,
  Filter,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  ChevronDown,
  ChevronUp,
  Layers,
  Bug,
  ShieldCheck,
  Save,
  Camera,
  AlertTriangle,
  Zap,
  Plus,
  Play,
  FileSpreadsheet,
} from 'lucide-react';
import {
  normalizeBilingualScenarioText,
  type SynthesizedRtmRow,
  type RtmScenarioType,
} from '@/services/rtmSynthesizer';
import type { DataDictionaryEntry } from '@/services/sdlcKnowledgeGraphService';
import type {
  TestScenarioItem,
  TestSuiteProfile,
  BugReportTicket,
  UatFeatureFlow,
  FeatureModuleSurface,
} from '@/types/sdlc';
import { classifyDefaultSuiteType } from '@/services/testing/executionProfileService';
import { useStudioLocale } from '@/lib/i18n';
import { changeImpactService, type ChangeImpactAnalysisReport } from '@/services/changeImpactService';
import type { CompiledSdlcState } from '@/services/sdlcCompiler';
import { ModuleScreenshot } from '@/components/shared/ModuleScreenshot';
import { buildFeatureModuleBlueprintSvgDataUrl } from '@/lib/featureModuleBlueprint';
export type RtmWorkbookTabId =
  | 'SCENARIO_MATRIX'
  | 'DETAILED_CASES'
  | 'BUG_REPORTS'
  | 'SPEC_GAPS'
  | 'UAT_SIGNOFF'
  | 'DATA_DRIVEN';

interface RtmSpreadsheetGridProps {
  displayMode?: 'EXECUTIVE' | 'TECHNICAL';
  initialTab?: RtmWorkbookTabId;
  activeTab?: RtmWorkbookTabId;
  onTabChange?: (tab: RtmWorkbookTabId) => void;
  dataDrivenSlot?: React.ReactNode;
  dataDrivenRowCount?: number;
  data: SynthesizedRtmRow[];
  testScenarios?: TestScenarioItem[];
  bugReports?: BugReportTicket[];
  specificationGaps?: import('@/types/sdlc').AuditDiscrepancyItem[];
  uatFlows?: UatFeatureFlow[];
  featureModules?: FeatureModuleSurface[];
  dataDictionary?: DataDictionaryEntry[];
  appName?: string;
  targetUrl?: string;
  selectedRowId?: string;
  onRowSelect?: (row: SynthesizedRtmRow, selectedRows: SynthesizedRtmRow[]) => void;
  onExportAction?: (actionName: string) => void;
  onUpdateBugStatus?: (bugId: string, nextStatus: 'OPEN' | 'FIXED' | 'VERIFIED') => void;
  onUpdateUat?: (uatId: string, status: UatFeatureFlow['uatStatus'], testerNotes: string) => void;
  onSaveOverridesToVault?: () => void;
  hasUnsavedOverrides?: boolean;
  compiledState?: CompiledSdlcState | null;
  onMergeChangeRequest?: (report: ChangeImpactAnalysisReport) => void;
  onRunSanityForModule?: (moduleId: string) => void;
  onUpdateTestSuiteType?: (testId: string, suiteType: TestSuiteProfile) => void;
}

function humanizeScenarioCategory(raw: string, isId: boolean): string {
  const k = (raw || '').toUpperCase().trim();
  const map: Record<string, { id: string; en: string }> = {
    AUTH_RENDER: { id: 'Autentikasi: Render', en: 'Authentication: Render' },
    AUTH_NEGATIVE: { id: 'Autentikasi: Negatif', en: 'Authentication: Negative' },
    AUTH_POSITIVE: { id: 'Autentikasi: Positif', en: 'Authentication: Positive' },
    POSITIVE_HAPPY_PATH: { id: 'Positif: Alur Utama', en: 'Positive: Happy Path' },
    POSITIVE_VIEW_TABLE: { id: 'Positif: Tampilan & Tabel', en: 'Positive: Table & View' },
    NEGATIVE_VALIDATION: { id: 'Negatif: Validasi Input', en: 'Negative: Input Validation' },
    NEGATIVE_MANDATORY_VALIDATION: { id: 'Negatif: Field Wajib', en: 'Negative: Required Fields' },
    BOUNDARY_FORMAT: { id: 'Batas & Format (BVA)', en: 'Boundary & Format (BVA)' },
    BOUNDARY_BVA: { id: 'Batas & Format (BVA)', en: 'Boundary Values (BVA)' },
    BVA_PAGINATION: { id: 'Batas: Paginasi', en: 'Boundary: Pagination' },
    STATE_TRANSITION: { id: 'Transisi State & Status', en: 'State Transition' },
    CONCURRENCY_RACE: { id: 'Konkurensi & Idempotensi', en: 'Concurrency & Race Safety' },
    SECURITY_INJECTION: { id: 'Keamanan: Injeksi & Sanitasi', en: 'Security: Injection & Sanitization' },
    SECURITY_API_CONTRACT: { id: 'Keamanan: Kontrak API', en: 'Security: API Contract' },
    API_CONTRACT_FUZZ: { id: 'Kontrak API & Fuzzing', en: 'API Contract & Fuzzing' },
    RESILIENCE_TIMEOUT: { id: 'Ketahanan & Timeout', en: 'Resilience & Timeout' },
    CARD_DETAIL_WORKFLOW: { id: 'Alur Detail & Kartu', en: 'Detail Card Workflow' },
    MULTI_TAB_INTEGRITY: { id: 'Integritas Multi-Tab', en: 'Multi-Tab Integrity' },
    FILTER_COMBINATION_MATRIX: { id: 'Kombinasi Filter & Cari', en: 'Filter & Search Matrix' },
  };
  if (map[k]) return isId ? map[k].id : map[k].en;
  if (k.includes('AUTH') && k.includes('NEG')) return isId ? 'Autentikasi: Negatif' : 'Authentication: Negative';
  if (k.includes('AUTH')) return isId ? 'Autentikasi: Render' : 'Authentication: Render';
  if (k.startsWith('POSITIVE')) return isId ? 'Positif: Alur Fungsional' : 'Positive: Functional Flow';
  if (k.startsWith('NEGATIVE')) return isId ? 'Negatif: Validasi & Penolakan' : 'Negative: Validation & Rejection';
  if (k.includes('BOUNDARY') || k.includes('BVA')) return isId ? 'Batas & Format (BVA)' : 'Boundary Values (BVA)';
  if (k.includes('SECURITY')) return isId ? 'Keamanan & Kontrak' : 'Security & Contract';
  return k
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

export function RtmSpreadsheetGrid({
  displayMode = 'TECHNICAL',
  initialTab = 'SCENARIO_MATRIX',
  activeTab,
  onTabChange,
  dataDrivenSlot,
  dataDrivenRowCount = 0,
  data,
  testScenarios = [],
  bugReports = [],
  specificationGaps = [],
  uatFlows = [],
  featureModules = [],
  dataDictionary = [],
  appName = 'Active Project',
  targetUrl = 'http://localhost:3000/',
  selectedRowId,
  onRowSelect,
  onExportAction,
  onUpdateBugStatus,
  onUpdateUat,
  onSaveOverridesToVault,
  hasUnsavedOverrides = false,
  compiledState,
  onMergeChangeRequest,
  onRunSanityForModule,
  onUpdateTestSuiteType,
}: RtmSpreadsheetGridProps) {
  const { locale, copy } = useStudioLocale();
  const isId = locale === 'id';
  const [internalWorkbookTab, setInternalWorkbookTab] = useState<RtmWorkbookTabId>(initialTab);
  const effectiveWorkbookTab: RtmWorkbookTabId = activeTab ?? internalWorkbookTab;
  const selectWorkbookTab = (tab: RtmWorkbookTabId) => {
    setInternalWorkbookTab(tab);
    onTabChange?.(tab);
  };
  const [selectedModuleFilter, setSelectedModuleFilter] = useState<string>('ALL');
  const [suiteFilter, setSuiteFilter] = useState<'ALL' | TestSuiteProfile>('ALL');
  const [levelFilter, setLevelFilter] = useState<'ALL' | 'FUNCTIONAL' | 'SMOKE'>('ALL');
  const [suiteOverrides, setSuiteOverrides] = useState<Record<string, TestSuiteProfile>>({});
  const [globalFilter, setGlobalFilter] = useState('');
  const [scenarioFilter, setScenarioFilter] = useState<string>('ALL');
  const [parityFilter, setParityFilter] = useState<string>('ALL');
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [isCrOpen, setIsCrOpen] = useState(false);
  const [p0SmokeOnly, setP0SmokeOnly] = useState(false);
  const [crModuleId, setCrModuleId] = useState('MOD-01');
  const [crTitle, setCrTitle] = useState('');
  const [crDescription, setCrDescription] = useState('');
  const [crReport, setCrReport] = useState<ChangeImpactAnalysisReport | null>(null);
  const [expandedGherkinSpecId, setExpandedGherkinSpecId] = useState<string | null>(null);
  const [copiedGherkinId, setCopiedGherkinId] = useState<string | null>(null);
  const stakeholderAcceptanceScenarios = compiledState?.uatAcceptanceScenarios || [];

  // Build normalized module filter chips (Strictly matching state.discoveredFeatureModules.length)
  const moduleOptions = useMemo(() => {
    if (featureModules && featureModules.length > 0) {
      return featureModules.map((fm) => ({ id: fm.moduleId, name: fm.moduleName }));
    }
    const seen = new Map<string, string>();
    for (const sc of testScenarios) {
      if (!seen.has(sc.moduleId)) seen.set(sc.moduleId, sc.moduleName);
    }
    for (const r of data) {
      const id = r.moduleId || r.moduleName || 'MOD-01';
      if (!seen.has(id)) seen.set(id, r.moduleName || 'Core System');
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [featureModules, testScenarios, data]);

  // Fallback derived scenarios & UAT flows when default pre-crawl rows are rendered
  const effectiveScenarios: TestScenarioItem[] = useMemo(() => {
    if (testScenarios.length > 0) return testScenarios;
    return data.map((r, idx) => ({
      scenarioId: r.scenarioId || `TS-MOD01-${String(idx + 1).padStart(2, '0')}`,
      moduleId: r.moduleId || 'MOD-01',
      moduleName: r.moduleName || 'Core System',
      routePath: r.pagePath || '/',
      category: r.scenarioType.includes('BOUNDARY')
        ? 'BOUNDARY_FORMAT'
        : r.scenarioType.includes('SECURITY')
        ? 'SECURITY_API_CONTRACT'
        : r.scenarioType.includes('NEGATIVE')
        ? 'NEGATIVE_MANDATORY_VALIDATION'
        : 'POSITIVE_VIEW_TABLE',
      title: r.testTitle,
      description: r.testObjective,
      linkedTestCaseIds: [r.testId],
    }));
  }, [testScenarios, data]);

  const effectiveUatFlows: UatFeatureFlow[] = useMemo(() => {
    if (uatFlows.length > 0) return uatFlows;
    const modGroups = new Map<string, SynthesizedRtmRow[]>();
    for (const r of data) {
      const k = r.moduleName || 'Core System';
      const arr = modGroups.get(k) || [];
      arr.push(r);
      modGroups.set(k, arr);
    }
    return Array.from(modGroups.entries()).map(([modName, items], idx) => ({
      uatId: `UAT-${String(idx + 1).padStart(3, '0')}`,
      moduleId: items[0]?.moduleId || `MOD-${String(idx + 1).padStart(2, '0')}`,
      moduleName: modName,
      routePath: items[0]?.pagePath || '/',
      userRole: 'Authenticated Operator',
      businessScenarioTitle: `End-to-End Business Flow: ${modName}`,
      endToEndJourneySteps: items.slice(0, 4).map((i, sIdx) => `${sIdx + 1}. ${i.testTitle}`),
      acceptanceCriteria: [
        {
          criterion: `${modName} satisfies ${items.length} synthesized contract checks`,
          expected: items[0]?.expectedOutcome || 'HTTP 200 OK',
          actual: items[0]?.actualObservedResult || 'Not executed',
          passed: items.some((i) => i.executionVerdict === 'FAILED') ? false : items.every((i) => i.executionVerdict === 'PASSED') ? true : null,
        },
      ],
      uatStatus: 'NOT_RUN',
      testerNotes: `${items.length} test cases mapped to ${modName}.`,
    }));
  }, [uatFlows, data]);

  const matchesModule = (modId?: string, modName?: string) => {
    if (selectedModuleFilter === 'ALL') return true;
    const selectedObj = moduleOptions.find((m) => m.id === selectedModuleFilter);
    return modId === selectedModuleFilter || (selectedObj && modName === selectedObj.name);
  };

  const resolveRowSuite = (row: Partial<SynthesizedRtmRow>): TestSuiteProfile => {
    if (row.testId && suiteOverrides[row.testId]) return suiteOverrides[row.testId];
    return row.suiteType || classifyDefaultSuiteType(row);
  };

  const resolveScenarioSuite = (sc: TestScenarioItem): TestSuiteProfile => {
    const linkedTcId = sc.linkedTestCaseIds?.[0];
    if (linkedTcId && suiteOverrides[linkedTcId]) return suiteOverrides[linkedTcId];
    const linkedRow = linkedTcId ? data.find((r) => r.testId === linkedTcId) : undefined;
    if (linkedRow) return resolveRowSuite(linkedRow);
    return sc.suiteType || classifyDefaultSuiteType({ scenarioType: sc.category, title: sc.title, category: sc.category });
  };

  const filteredScenarios = useMemo(() => {
    const q = globalFilter.trim().toLowerCase();
    return effectiveScenarios.filter((sc) => {
      if (!matchesModule(sc.moduleId, sc.moduleName)) return false;
      if (suiteFilter !== 'ALL' && resolveScenarioSuite(sc) !== suiteFilter) return false;
      if (q && !`${sc.scenarioId} ${sc.moduleName} ${sc.title} ${sc.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [effectiveScenarios, selectedModuleFilter, suiteFilter, suiteOverrides, globalFilter, moduleOptions, data]);

  const filteredBugs = useMemo(() => {
    const q = globalFilter.trim().toLowerCase();
    return bugReports.filter((b) => {
      if (selectedModuleFilter !== 'ALL' && b.moduleId !== 'GAP-AUDIT' && !matchesModule(b.moduleId, b.moduleName)) return false;
      if (q && !`${b.bugId} ${b.moduleName} ${b.title} ${b.actualResult}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [bugReports, selectedModuleFilter, globalFilter, moduleOptions]);

  const filteredUats = useMemo(() => {
    const q = globalFilter.trim().toLowerCase();
    return effectiveUatFlows.filter((u) => {
      if (!matchesModule(u.moduleId, u.moduleName)) return false;
      if (q && !`${u.uatId} ${u.moduleName} ${u.businessScenarioTitle}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [effectiveUatFlows, selectedModuleFilter, globalFilter, moduleOptions]);

  // Multi-column & scenario filtering supporting all 8 ISO 29119-4 techniques
  const filteredData = useMemo(() => {
    return data.filter((item) => {
      if (!matchesModule(item.moduleId, item.moduleName) || (p0SmokeOnly && item.executionPriorityTier !== 'P0_CRITICAL_SMOKE')) return false;
      if (suiteFilter !== 'ALL' && resolveRowSuite(item) !== suiteFilter) return false;
      if (levelFilter === 'FUNCTIONAL' && item.assertionLevel !== 'FUNCTIONAL') return false;
      if (levelFilter === 'SMOKE' && item.assertionLevel !== 'SMOKE') return false;
      let matchScenario = true;
      if (scenarioFilter === 'POSITIVE') {
        matchScenario = item.scenarioType.startsWith('POSITIVE');
      } else if (scenarioFilter === 'BOUNDARY') {
        matchScenario = item.scenarioType.includes('BOUNDARY');
      } else if (scenarioFilter === 'NEGATIVE') {
        matchScenario = item.scenarioType.includes('NEGATIVE');
      } else if (scenarioFilter === 'STATE_CONCURRENCY') {
        matchScenario = item.scenarioType === 'STATE_TRANSITION' || item.scenarioType === 'CONCURRENCY_RACE';
      } else if (scenarioFilter === 'SECURITY_FUZZ') {
        matchScenario = ['SECURITY_INJECTION', 'API_CONTRACT_FUZZ', 'RESILIENCE_TIMEOUT'].includes(item.scenarioType);
      }

      const matchParity = parityFilter === 'ALL' || item.automationParityStatus === parityFilter;
      return matchScenario && matchParity;
    });
  }, [data, selectedModuleFilter, suiteFilter, levelFilter, suiteOverrides, scenarioFilter, parityFilter, moduleOptions, p0SmokeOnly]);
  const columns = useMemo<ColumnDef<SynthesizedRtmRow>[]>(
    () => [
      {
        accessorKey: 'testId',
        header: 'TC ID',
        size: 88,
        cell: (info) => (
          <span className="font-bold text-[#3B82F6] whitespace-nowrap">
            {info.getValue() as string}
          </span>
        ),
      },
      {
        id: 'suiteType',
        header: copy.step04.colSuite,
        size: 130,
        cell: (info) => {
          const row = info.row.original;
          const activeSuite = resolveRowSuite(row);
          const assertionLvl = row.assertionLevel || 'NONE';
          const pillCls =
            activeSuite === 'SMOKE'
              ? 'bg-cyan-950/70 border-cyan-700/60 text-cyan-300'
              : activeSuite === 'SANITY'
              ? 'bg-amber-950/70 border-amber-700/60 text-amber-300'
              : 'bg-indigo-950/70 border-indigo-700/60 text-indigo-300';
          return (
            <div className="space-y-1">
              <select
                aria-label={`Suite classification for ${row.testId}`}
                data-testid={`rtm-suite-select-${row.testId}`}
                value={activeSuite}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const nextSuite = e.target.value as TestSuiteProfile;
                  setSuiteOverrides((prev) => ({ ...prev, [row.testId]: nextSuite }));
                  onUpdateTestSuiteType?.(row.testId, nextSuite);
                }}
                className={`px-1.5 py-0.5 border text-[11px] font-sans font-bold rounded-[2px] outline-none cursor-pointer ${pillCls}`}
              >
                <option value="SMOKE" className="bg-[#111317] text-cyan-300">SMOKE</option>
                <option value="SANITY" className="bg-[#111317] text-amber-300">SANITY</option>
                <option value="REGRESSION" className="bg-[#111317] text-indigo-300">REGRESSION</option>
              </select>
              <div className="text-[11px] font-sans text-[#94A3B8]">
                {assertionLvl === 'FUNCTIONAL'
                  ? copy.step07.levelFunctional
                  : assertionLvl === 'SMOKE'
                  ? copy.step07.levelSmoke
                  : copy.step07.levelNone}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'scenarioType',
        header: isId ? 'Kategori Skenario' : 'Scenario Category',
        size: 165,
        cell: (info) => {
          const type = String(info.getValue() || '');
          const humanLabel = humanizeScenarioCategory(type, isId);
          let badgeClass = 'bg-[#16191F] border-[#22262E] text-[#EDEDED]';
          if (type.startsWith('POSITIVE')) badgeClass = 'bg-[#059669]/15 border-[#059669] text-[#34D399]';
          else if (type.includes('BOUNDARY')) badgeClass = 'bg-[#D97706]/15 border-[#D97706] text-[#FBBF24]';
          else if (type.includes('NEGATIVE')) badgeClass = 'bg-[#DC2626]/15 border-[#DC2626] text-[#F87171]';
          else if (type === 'STATE_TRANSITION') badgeClass = 'bg-[#6366F1]/15 border-[#6366F1] text-[#818CF8]';
          else if (type === 'CONCURRENCY_RACE') badgeClass = 'bg-[#06B6D4]/15 border-[#06B6D4] text-[#22D3EE]';
          else if (type === 'SECURITY_INJECTION') badgeClass = 'bg-[#E11D48]/15 border-[#E11D48] text-[#FB7185]';
          else if (type === 'API_CONTRACT_FUZZ') badgeClass = 'bg-[#8B5CF6]/15 border-[#8B5CF6] text-[#A78BFA]';
          else if (type === 'RESILIENCE_TIMEOUT') badgeClass = 'bg-[#F97316]/15 border-[#F97316] text-[#FB923C]';
          return (
            <div>
              <span className={`inline-block px-2 py-0.5 border text-xs font-sans font-semibold rounded-[2px] leading-tight whitespace-nowrap ${badgeClass}`}>
                {humanLabel}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: 'testTitle',
        header: isId ? 'Judul Pengujian & Langkah Aksi' : 'Test Title & Step-by-Step Actions',
        size: 290,
        cell: (info) => (
          <div className="space-y-1 py-0.5">
            <div className="font-sans font-semibold text-[#EDEDED] text-xs leading-snug break-words whitespace-normal">
              {info.getValue() as string}
            </div>
            {info.row.original.manualSteps && info.row.original.manualSteps.length > 0 && (
              <ol className="text-xs text-[#B4BAC8] font-sans space-y-0.5 pl-3 list-decimal">
                {info.row.original.manualSteps.map((st) => (
                  <li key={st.stepNumber}>{st.action}</li>
                ))}
              </ol>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'testDataInput',
        header: isId ? 'Data Uji' : 'Test Data',
        size: 165,
        cell: (info) => (
          <code className="text-[#38BDF8] text-xs font-mono break-all py-0.5 block leading-tight whitespace-pre-wrap">
            {info.getValue() as string}
          </code>
        ),
      },
      {
        accessorKey: 'expectedOutcome',
        header: isId ? 'Hasil yang Diharapkan' : 'Expected Result',
        size: 220,
        cell: (info) => (
          <div className="text-[#E5E7EB] text-xs leading-snug py-0.5 break-words whitespace-normal font-sans">
            {info.getValue() as string}
          </div>
        ),
      },
      {
        accessorKey: 'actualObservedResult',
        header: isId ? 'Hasil Aktual (Observasi Live)' : 'Actual Result (Live Web)',
        size: 220,
        cell: (info) => (
          <div className="text-[#B4BAC8] text-xs leading-snug py-0.5 break-words whitespace-normal font-sans">
            {(info.getValue() as string) || info.row.original.verificationLayers?.uiResult || '—'}
          </div>
        ),
      },
      {
        accessorKey: 'executionVerdict',
        header: isId ? 'Verdict Hasil' : 'Verdict',
        size: 105,
        cell: (info) => {
          const verdict = (info.getValue() as string) || 'NOT_RUN';
          return (
            <span
              className={`inline-block px-2 py-0.5 text-xs font-bold rounded-[2px] whitespace-nowrap border ${
                verdict === 'PASSED'
                  ? 'bg-[#059669]/20 text-[#34D399] border-[#059669]'
                  : verdict === 'FAILED'
                  ? 'bg-[#DC2626]/20 text-[#F87171] border-[#DC2626]'
                  : verdict === 'WARNING'
                  ? 'bg-[#D97706]/20 text-[#FBBF24] border-[#D97706]'
                  : 'bg-zinc-800/80 text-[#8D94A5] border-zinc-600/50'
              }`}
            >
              {verdict}
            </span>
          );
        },
      },
    ],
    [isId, displayMode, suiteOverrides, copy, onUpdateTestSuiteType]
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    state: {
      globalFilter,
      rowSelection,
    },
    onGlobalFilterChange: setGlobalFilter,
    onRowSelectionChange: setRowSelection,
    enableRowSelection: true,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  // Handle row click & keyboard navigation
  const handleRowClick = (row: SynthesizedRtmRow, rowIndex: number) => {
    setRowSelection({ [rowIndex]: true });
    if (onRowSelect) {
      onRowSelect(row, [row]);
    }
  };

  // Keyboard arrow navigation (ArrowUp / ArrowDown)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }
      const rows = table.getRowModel().rows;
      if (!rows.length) return;

      const currentIdx = rows.findIndex(
        (r, i) => selectedRowId === r.original.testId || rowSelection[i]
      );

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < rows.length - 1 ? currentIdx + 1 : 0;
        const targetRow = rows[nextIdx];
        if (targetRow) {
          setRowSelection({ [nextIdx]: true });
          onRowSelect?.(targetRow.original, [targetRow.original]);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = currentIdx > 0 ? currentIdx - 1 : rows.length - 1;
        const targetRow = rows[prevIdx];
        if (targetRow) {
          setRowSelection({ [prevIdx]: true });
          onRowSelect?.(targetRow.original, [targetRow.original]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [table, selectedRowId, rowSelection, onRowSelect]);

  return (
    <div className="w-full h-full flex flex-col bg-[#111317] border border-[#22262E] rounded-[2px] overflow-hidden select-none">
      {/* ROW 1 (Full-Width Navigation): 5 Tabs including Data-Driven Matrix without clipping on 1280px–1440px */}
      <div
        data-testid="rtm-primary-tabs-row"
        className="min-h-[42px] px-2.5 bg-[#111317] border-b border-[#22262E] flex items-center justify-between gap-2 text-xs font-sans shrink-0 select-none"
      >
        <div className="flex items-center gap-1.5 sm:gap-2 h-10 min-w-0 flex-1 overflow-x-auto">
          <button
            type="button"
            data-testid="rtm-tab-SCENARIO_MATRIX"
            onClick={() => selectWorkbookTab('SCENARIO_MATRIX')}
            className={`h-full px-2.5 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-xs border-b-2 -mb-px ${
              effectiveWorkbookTab === 'SCENARIO_MATRIX'
                ? 'border-blue-500 text-white font-semibold'
                : 'border-transparent text-[#B4BAC8] hover:text-white font-medium'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-blue-400 shrink-0" />
            <span>{copy.step04.tabScenarios}</span>
            <span className="text-xs text-[#8D94A5]">({filteredScenarios.length})</span>
          </button>

          <button
            type="button"
            data-testid="rtm-tab-DETAILED_CASES"
            onClick={() => selectWorkbookTab('DETAILED_CASES')}
            className={`h-full px-2.5 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-xs border-b-2 -mb-px ${
              effectiveWorkbookTab === 'DETAILED_CASES'
                ? 'border-blue-500 text-white font-semibold'
                : 'border-transparent text-[#B4BAC8] hover:text-white font-medium'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>{copy.step04.tabCases}</span>
            <span className="text-xs text-[#8D94A5]">({filteredData.length})</span>
          </button>

          <button
            type="button"
            data-testid="rtm-tab-BUG_REPORTS"
            onClick={() => selectWorkbookTab('BUG_REPORTS')}
            className={`h-full px-2.5 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-xs border-b-2 -mb-px ${
              effectiveWorkbookTab === 'BUG_REPORTS'
                ? 'border-red-500 text-white font-semibold'
                : 'border-transparent text-[#B4BAC8] hover:text-white font-medium'
            }`}
          >
            <Bug className={`h-3.5 w-3.5 shrink-0 ${filteredBugs.length > 0 ? 'text-red-400' : 'text-[#8D94A5]'}`} />
            <span>{copy.step04.tabDefects}</span>
            <span className="text-xs text-[#8D94A5]">({filteredBugs.length})</span>
          </button>

          <button
            type="button"
            data-testid="rtm-tab-SPEC_GAPS"
            onClick={() => selectWorkbookTab('SPEC_GAPS')}
            className={`h-full px-2.5 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-xs border-b-2 -mb-px ${effectiveWorkbookTab === 'SPEC_GAPS' ? 'border-violet-500 text-white font-semibold' : 'border-transparent text-[#B4BAC8] hover:text-white font-medium'}`}
          >
            <span>{isId ? 'Gap Spesifikasi' : 'Spec Gaps'}</span>
            <span className="text-xs text-[#8D94A5]">({specificationGaps.length})</span>
          </button>

          <button
            type="button"
            data-testid="rtm-tab-UAT_SIGNOFF"
            onClick={() => selectWorkbookTab('UAT_SIGNOFF')}
            className={`h-full px-2.5 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-xs border-b-2 -mb-px ${
              effectiveWorkbookTab === 'UAT_SIGNOFF'
                ? 'border-amber-500 text-white font-semibold'
                : 'border-transparent text-[#B4BAC8] hover:text-white font-medium'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>{copy.step04.tabUat}</span>
            <span className="text-xs text-[#8D94A5]">({filteredUats.length})</span>
          </button>

          {dataDrivenSlot && (
            <button
              type="button"
              data-testid="rtm-tab-DATA_DRIVEN"
              onClick={() => selectWorkbookTab('DATA_DRIVEN')}
              className={`h-full px-2.5 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 text-xs border-b-2 -mb-px ${
                effectiveWorkbookTab === 'DATA_DRIVEN'
                  ? 'border-emerald-500 text-white font-semibold'
                  : 'border-transparent text-[#B4BAC8] hover:text-white font-medium'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>{copy.dataDriven.tabLabel}</span>
              <span className="text-xs text-[#8D94A5]">({dataDrivenRowCount})</span>
            </button>
          )}
        </div>

        {onSaveOverridesToVault && hasUnsavedOverrides && (
          <button
            type="button"
            onClick={onSaveOverridesToVault}
            className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-[3px] text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
            title={isId ? 'Simpan perubahan ke Vault' : 'Save overrides to Vault'}
          >
            <Save className="h-3 w-3" />
            <span>{isId ? 'Simpan' : 'Save'}</span>
          </button>
        )}
      </div>

      {/* ROW 2 (Compact Filter & CR Toolbar): Suite | Module | Level | Search | CR Impact */}
      {effectiveWorkbookTab === 'SPEC_GAPS' && (
        <div className="flex-1 overflow-auto bg-[#0E1015] p-3">
          {specificationGaps.filter((gap) => gap.verdict !== 'COMPLIANT').length === 0 ? (
            <p className="p-4 text-xs text-[#A1A1A1]">{isId ? 'Tidak ada gap spesifikasi yang dilaporkan.' : 'No specification gaps reported.'}</p>
          ) : <table className="w-full text-left text-xs border-collapse"><thead><tr>{(isId ? ['Gap ID', 'Referensi', 'Target', 'Temuan', 'Ekspektasi', 'Bukti', 'Severity', 'Tindak lanjut'] : ['Gap ID', 'Reference', 'Target', 'Finding', 'Expected', 'Evidence', 'Severity', 'Action']).map((h) => <th key={h} className="p-2 border-b border-[#333]">{h}</th>)}</tr></thead><tbody>{specificationGaps.filter((gap) => gap.verdict !== 'COMPLIANT').map((gap) => <tr key={gap.id} className="border-b border-[#22262E] align-top"><td className="p-2">{gap.id}</td><td className="p-2">{gap.ruleRef}</td><td className="p-2">{gap.targetEntity}</td><td className="p-2">{gap.discrepancyTitle}: {gap.discrepancyDescription}</td><td className="p-2">{gap.expectedSpec}</td><td className="p-2">{gap.verdict} · {gap.actualImplementation}</td><td className="p-2">{gap.severity}</td><td className="p-2">{gap.remediationAction}</td></tr>)}</tbody></table>}
        </div>
      )}

      {effectiveWorkbookTab !== 'DATA_DRIVEN' && effectiveWorkbookTab !== 'SPEC_GAPS' && (
      <>
      <div
        data-testid="rtm-filter-toolbar-row"
        className="min-h-[38px] px-3 py-1.5 bg-[#0E1015] border-b border-[#22262E] flex flex-wrap items-center justify-between gap-2 text-xs font-sans shrink-0 select-none"
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Suite Filter Pills */}
          <div className="flex items-center gap-0.5 bg-[#0B0C0E] border border-white/[0.08] p-0.5 rounded-[3px]">
            <span className="px-1.5 text-[11px] font-semibold text-[#8D94A5]">
              {copy.step04.suiteFilterLabel}:
            </span>
            {(
              [
                { id: 'ALL', label: copy.step04.suiteAll },
                { id: 'SMOKE', label: copy.step04.suiteSmoke },
                { id: 'SANITY', label: copy.step04.suiteSanity },
                { id: 'REGRESSION', label: copy.step04.suiteRegression },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`rtm-suite-filter-${opt.id}`}
                onClick={() => setSuiteFilter(opt.id)}
                className={`px-2 py-0.5 rounded-[2px] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  suiteFilter === opt.id
                    ? opt.id === 'SMOKE'
                      ? 'bg-cyan-600 text-white'
                      : opt.id === 'SANITY'
                      ? 'bg-amber-600 text-white'
                      : opt.id === 'REGRESSION'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-[#B4BAC8] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Module Dropdown */}
          <div className="flex items-center gap-1.5 bg-[#0B0C0E] border border-white/[0.08] px-2 py-1 rounded-[3px]">
            <Filter className="h-3 w-3 text-[#8D94A5] shrink-0" />
            <select
              aria-label="Filter by Feature Module"
              value={selectedModuleFilter}
              onChange={(e) => setSelectedModuleFilter(e.target.value)}
              className="bg-transparent text-zinc-200 text-xs font-medium outline-none cursor-pointer max-w-[160px] truncate"
            >
              <option value="ALL" className="bg-[#111317] text-white">
                {copy.step04.allModules} ({moduleOptions.length})
              </option>
              {moduleOptions.map((mod) => (
                <option key={mod.id} value={mod.id} className="bg-[#111317] text-white">
                  {mod.id}: {mod.name}
                </option>
              ))}
            </select>
          </div>

          {/* Assertion Level Filter */}
          <div className="flex items-center gap-1.5 bg-[#0B0C0E] border border-white/[0.08] px-2 py-1 rounded-[3px]">
            <span className="text-[11px] text-[#8D94A5] font-medium">{copy.step04.levelFilterLabel}:</span>
            <select
              aria-label="Filter by Assertion Level"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as 'ALL' | 'FUNCTIONAL' | 'SMOKE')}
              className="bg-transparent text-zinc-200 text-xs font-medium outline-none cursor-pointer"
            >
              <option value="ALL" className="bg-[#111317] text-white">{copy.step04.levelAll}</option>
              <option value="FUNCTIONAL" className="bg-[#111317] text-white">{copy.step07.levelFunctional}</option>
              <option value="SMOKE" className="bg-[#111317] text-white">{copy.step07.levelSmoke}</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Global Search */}
          <div className="flex items-center gap-1 bg-[#0B0C0E] border border-white/[0.08] px-2 py-1 rounded-[3px]">
            <Search className="h-3 w-3 text-[#8D94A5] shrink-0" />
            <input
              type="text"
              value={globalFilter ?? ''}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={copy.step04.searchPlaceholder}
              className="bg-transparent border-none outline-none text-zinc-200 text-xs w-32 sm:w-44 font-sans placeholder:text-[#8D94A5]"
            />
          </div>

          {/* Change Request (CR) Simulation Button */}
          <button
            type="button"
            onClick={() => setIsCrOpen((prev) => !prev)}
            className={`h-7 px-2.5 border rounded-[3px] text-xs font-medium cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              isCrOpen
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'bg-[#16191F] border-amber-500/40 hover:border-amber-400 text-amber-300'
            }`}
            title="Simulasi Change Request (CR) & Analisis Dampak Regresi"
          >
            <Zap className="h-3 w-3" />
            <span>{isId ? 'Simulasi CR' : 'CR Impact'}</span>
          </button>
        </div>
      </div>

      {/* COLLAPSIBLE CHANGE REQUEST (CR) & BLAST-RADIUS IMPACT ANALYZER */}
      {isCrOpen && (
        <div className="bg-[#0B0C0E] border-b border-[#F59E0B]/40 px-3 py-2.5 space-y-2.5 font-sans text-xs shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[#F59E0B] font-bold">
              <Zap className="h-3.5 w-3.5" />
              <span>
                {isId
                  ? 'Simulasi Change Request (CR) & Analisis Dampak Regresi'
                  : 'Change Request (CR) & Blast-Radius Impact Analyzer'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <select
              value={crModuleId}
              onChange={(e) => setCrModuleId(e.target.value)}
              aria-label="Target Module for Change Request"
              className="md:col-span-3 h-8 px-2 bg-[#111317] border border-[#22262E] text-[#EDEDED] rounded-[2px] outline-none cursor-pointer"
            >
              {moduleOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}: {m.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={crTitle}
              onChange={(e) => setCrTitle(e.target.value)}
              placeholder={
                isId
                  ? 'Judul CR (mis. Tambah validasi diskon maks 15% & filter tanggal)'
                  : 'CR Title (e.g. Add max 15% discount & date filter)'
              }
              className="md:col-span-4 h-8 px-2.5 bg-[#111317] border border-[#22262E] text-[#EDEDED] rounded-[2px] outline-none select-text"
            />
            <input
              type="text"
              value={crDescription}
              onChange={(e) => setCrDescription(e.target.value)}
              placeholder={isId ? 'Detail field / API terdampak...' : 'Affected fields / APIs...'}
              className="md:col-span-3 h-8 px-2.5 bg-[#111317] border border-[#22262E] text-[#EDEDED] rounded-[2px] outline-none select-text"
            />
            <button
              type="button"
              onClick={() => {
                const report = changeImpactService.analyzeChangeRequestImpact(compiledState, {
                  targetModuleId: crModuleId || moduleOptions[0]?.id || 'MOD-01',
                  changeTitle: crTitle || 'Perubahan Aturan & Filter Modul',
                  changeDescription: crDescription || crTitle || 'Penambahan aturan validasi dan filter baru',
                  affectedFieldsOrApis: crDescription,
                });
                setCrReport(report);
              }}
              className="md:col-span-2 h-8 px-2.5 bg-[#D97706] hover:bg-[#B45309] text-white font-bold rounded-[2px] cursor-pointer flex items-center justify-center gap-1"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>{isId ? 'Analisis Dampak & Generate Test Case CR' : 'Analyze Impact & Generate CR TCs'}</span>
            </button>
          </div>
          {crReport && (
            <div className="p-2.5 bg-[#111317] border border-[#22262E] rounded-[2px] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#F59E0B]">
                  {crReport.crId}: {crReport.targetModuleName} ({crReport.regressionTestCasesToReRun.length} regresi, {crReport.newlySynthesizedTestCases.length} TC baru)
                </span>
                {onMergeChangeRequest && (
                  <button
                    type="button"
                    onClick={() => onMergeChangeRequest(crReport)}
                    className="h-7 px-3 bg-[#059669] hover:bg-[#047857] text-white font-bold rounded-[2px] cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {isId
                        ? `Tambahkan ${crReport.newlySynthesizedTestCases.length} Test Case CR Ini ke Matriks Project & Simpan ke Vault`
                        : `Add ${crReport.newlySynthesizedTestCases.length} CR Test Cases to Project Matrix & Save Vault`}
                    </span>
                  </button>
                )}
              </div>
              <p className="text-[#D4D4D8] font-sans text-xs">
                {isId ? crReport.plainImpactSummaryId : crReport.plainImpactSummaryEn}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-xs">
                <div className="p-2 bg-[#0B0C0E] border border-[#22262E] rounded-[2px]">
                  <span className="text-[#8D94A5] uppercase font-bold block">API Terdampak ({crReport.impactedApis.length})</span>
                  <span className="text-[#60A5FA]">{crReport.impactedApis.join(', ')}</span>
                </div>
                <div className="p-2 bg-[#0B0C0E] border border-[#22262E] rounded-[2px]">
                  <span className="text-[#8D94A5] uppercase font-bold block">Tabel DB & BRD/VR</span>
                  <span className="text-[#10B981]">{crReport.impactedTables.join(', ')} · {crReport.impactedBrdAndVrIds.slice(0, 4).join(', ')}</span>
                </div>
                <div className="p-2 bg-[#0B0C0E] border border-[#22262E] rounded-[2px]">
                  <span className="text-[#8D94A5] uppercase font-bold block">Wajib Re-Test ({crReport.regressionTestCasesToReRun.length})</span>
                  <span className="text-[#F59E0B]">{crReport.regressionTestCasesToReRun.slice(0, 6).map((r) => r.testId).join(', ')}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* TAB 1: Test Scenario Matrix (Grouped Per Module + Humanized Category) */}
      {effectiveWorkbookTab === 'SCENARIO_MATRIX' && (
        <div className="flex-1 overflow-auto bg-[#0E1015]">
          <table className="w-full text-left font-sans text-xs border-collapse">
            <thead className="bg-[#16191F] text-[#B4BAC8] border-b border-[#22262E] sticky top-0 z-10">
              <tr className="h-[32px]">
                <th className="py-1.5 px-3 w-[135px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colScenarioId}</th>
                <th className="py-1.5 px-3 w-[200px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colCategory}</th>
                <th className="py-1.5 px-3 border-r border-[#22262E] uppercase text-xs">{copy.step04.colScenarioCoverage}</th>
                <th className="py-1.5 px-3 w-[145px] uppercase text-xs">{copy.step04.colLinkedTcs}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#22262E] bg-[#111317]">
              {filteredScenarios.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-16 px-6 text-center">
                    <div className="max-w-md mx-auto space-y-1.5">
                      <div className="text-sm font-semibold text-[#EDEDED]">{copy.step04.emptyScenariosTitle}</div>
                      <p className="text-xs text-[#94A3B8] leading-relaxed">{copy.step04.emptyScenariosHint}</p>
                    </div>
                  </td>
                </tr>
              ) : (
              Array.from(
                filteredScenarios.reduce((map, sc) => {
                  const grp = `${sc.moduleName || 'Core'}||${sc.routePath || '/'}`;
                  const list = map.get(grp) || [];
                  list.push(sc);
                  map.set(grp, list);
                  return map;
                }, new Map<string, TestScenarioItem[]>())
              ).map(([groupKey, groupScenarios]) => {
                const [modName, routePath] = groupKey.split('||');
                return (
                  <React.Fragment key={`sc-grp-${groupKey}`}>
                    <tr className="bg-[#171B24] border-y border-[#262B36]">
                      <td colSpan={4} className="py-2 px-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Layers className="h-3.5 w-3.5 text-[#4C7DFF]" />
                            <span className="font-semibold text-[#E8EAF0]">{modName}</span>
                            <span className="text-xs font-mono text-[#8D94A5]">{routePath}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-[#8D94A5]">{groupScenarios.length} scenarios</span>
                            {onRunSanityForModule && groupScenarios[0]?.moduleId && (
                              <button
                                type="button"
                                data-testid={`run-sanity-module-${groupScenarios[0].moduleId}`}
                                onClick={() => onRunSanityForModule(groupScenarios[0].moduleId)}
                                className="px-2 py-0.5 rounded-[2px] bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 text-amber-200 text-xs font-sans font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Play className="w-3 h-3" />
                                <span>{copy.step04.runSanityModuleBtn}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                    {groupScenarios.map((sc) => {
                      const localizedTitle = isId
                        ? sc.titleId || normalizeBilingualScenarioText(sc.title, 'id')
                        : sc.titleEn || normalizeBilingualScenarioText(sc.title, 'en');
                      const localizedDesc = isId
                        ? sc.descriptionId || normalizeBilingualScenarioText(sc.description, 'id')
                        : sc.descriptionEn || normalizeBilingualScenarioText(sc.description, 'en');
                      const scSuite = resolveScenarioSuite(sc);
                      return (
                      <tr
                        key={sc.scenarioId}
                        onClick={() => {
                          const targetTc = data.find((r) => sc.linkedTestCaseIds.includes(r.testId));
                          selectWorkbookTab('DETAILED_CASES');
                          if (targetTc && onRowSelect) onRowSelect(targetTc, [targetTc]);
                        }}
                        className="hover:bg-[#16191F] cursor-pointer transition-colors"
                      >
                        <td className="py-2 px-3 font-bold text-[#3B82F6] border-r border-[#22262E] whitespace-nowrap align-top">
                          <div>{sc.scenarioId}</div>
                          <span
                            className={`mt-1 inline-block px-1.5 py-0.2 rounded-[2px] border text-xs font-sans font-bold ${
                              scSuite === 'SMOKE'
                                ? 'bg-cyan-950/70 border-cyan-700/60 text-cyan-300'
                                : scSuite === 'SANITY'
                                ? 'bg-amber-950/70 border-amber-700/60 text-amber-300'
                                : 'bg-indigo-950/70 border-indigo-700/60 text-indigo-300'
                            }`}
                          >
                            {scSuite}
                          </span>
                        </td>
                        <td className="py-2 px-3 border-r border-[#22262E] align-top">
                          <span
                            className={`inline-block px-2 py-0.5 text-xs font-sans font-semibold rounded-[2px] border ${
                              sc.category.startsWith('POSITIVE') || sc.category === 'CARD_DETAIL_WORKFLOW'
                                ? 'bg-[#059669]/15 text-[#34D399] border-[#059669]/50'
                                : sc.category.startsWith('NEGATIVE')
                                ? 'bg-[#DC2626]/15 text-[#F87171] border-[#DC2626]/50'
                                : sc.category === 'BOUNDARY_FORMAT' || sc.category === 'BVA_PAGINATION'
                                ? 'bg-[#D97706]/15 text-[#FBBF24] border-[#D97706]/50'
                                : sc.category === 'MULTI_TAB_INTEGRITY' || sc.category === 'FILTER_COMBINATION_MATRIX'
                                ? 'bg-[#2563EB]/15 text-[#60A5FA] border-[#2563EB]/50'
                                : 'bg-[#8B5CF6]/15 text-[#A78BFA] border-[#8B5CF6]/50'
                            }`}
                          >
                            {humanizeScenarioCategory(sc.category, isId)}
                          </span>
                        </td>
                        <td className="py-2 px-3 border-r border-[#22262E] align-top font-sans">
                          <div className="text-[#EDEDED] font-semibold text-xs">{localizedTitle}</div>
                          <div className="text-[#B4BAC8] text-xs mt-0.5">{localizedDesc}</div>
                        </td>
                        <td className="py-2 px-3 align-top">
                          <div className="flex flex-wrap gap-1">
                            {sc.linkedTestCaseIds.map((tcId) => (
                              <span key={tcId} className="px-1.5 py-0.5 bg-[#2563EB]/20 text-[#60A5FA] border border-[#2563EB]/40 rounded-[2px] text-xs font-bold">
                                {tcId}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );})}
                  </React.Fragment>
                );
              }))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: Detailed Test Cases & Test Report (Grouped Per Module, Zero Repeated Column) */}
      {effectiveWorkbookTab === 'DETAILED_CASES' && (
        <>
          <div className="min-h-[34px] py-1.5 bg-[#111317] border-b border-[#22262E] px-3 flex flex-wrap items-center justify-between gap-2 font-sans text-xs shrink-0">
            <div className="flex items-center gap-1 bg-[#0B0C0E] border border-[#22262E] p-0.5 rounded-[2px] overflow-x-auto">
              <button
                type="button"
                aria-pressed={p0SmokeOnly}
                onClick={() => setP0SmokeOnly((active) => !active)}
                className={`px-2 py-0.5 rounded-[2px] text-xs font-sans font-bold whitespace-nowrap cursor-pointer ${p0SmokeOnly ? 'bg-[#059669] text-white' : 'text-[#B4BAC8] hover:text-white'}`}
              >
                P0 CRITICAL SMOKE {p0SmokeOnly ? 'ON' : 'OFF'}
              </button>
              {[
                { id: 'ALL', label: 'ALL' },
                { id: 'POSITIVE', label: 'POSITIVE' },
                { id: 'BOUNDARY', label: 'BOUNDARY (BVA)' },
                { id: 'NEGATIVE', label: 'NEGATIVE' },
                { id: 'STATE_CONCURRENCY', label: 'STATE & CONCURRENCY' },
                { id: 'SECURITY_FUZZ', label: 'SECURITY & FUZZ' },
              ].map((sc) => (
                <button
                  key={sc.id}
                  onClick={() => setScenarioFilter(sc.id)}
                  className={`px-2 py-0.5 rounded-[2px] text-xs font-sans font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    scenarioFilter === sc.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#8D94A5] hover:text-[#EDEDED]'
                  }`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <span className="px-2 py-0.5 bg-[#0B0C0E] border border-[#22262E] text-xs font-mono font-bold text-[#3B82F6] rounded-[2px] tabular-nums">
              {table.getRowModel().rows.length} / {data.length} TEST CASES
            </span>
          </div>
          <div className="flex-1 overflow-auto bg-[#0E1015] relative">
            <table className="w-full text-left font-sans text-xs border-collapse">
              <thead className="bg-[#16191F] text-[#B4BAC8] border-b border-[#22262E] sticky top-0 z-10 shadow-sm">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id} className="h-[30px]">
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        style={{ width: header.getSize() }}
                        className="py-1.5 px-2.5 border-r border-[#22262E] font-semibold text-xs uppercase tracking-wider text-[#B4BAC8] truncate whitespace-nowrap"
                      >
                        {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-[#22262E] bg-[#111317]">
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="text-center py-12 text-[#8D94A5]">
                      {copy.step04.noMatchingCases}
                    </td>
                  </tr>
                ) : (
                  Array.from(
                    table.getRowModel().rows.reduce((groups, row, flatIdx) => {
                      const modKey = row.original.moduleName || 'Core';
                      const bucket = groups.get(modKey) || [];
                      bucket.push({ row, flatIdx });
                      groups.set(modKey, bucket);
                      return groups;
                    }, new Map<string, Array<{ row: ReturnType<typeof table.getRowModel>['rows'][number]; flatIdx: number }>>())
                  ).map(([modName, groupedItems]) => (
                    <React.Fragment key={`tc-grp-${modName}`}>
                      <tr className="bg-[#171B24] border-y border-[#262B36]">
                        <td colSpan={columns.length} className="py-2 px-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Layers className="h-3.5 w-3.5 text-[#4C7DFF]" />
                              <span className="font-semibold text-[#E8EAF0]">{modName}</span>
                              {groupedItems[0]?.row.original.pagePath && (
                                <span className="text-xs text-[#8D94A5]">{groupedItems[0].row.original.pagePath}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-[#8D94A5]">{groupedItems.length} test cases</span>
                              {onRunSanityForModule && groupedItems[0]?.row.original.moduleId && (
                                <button
                                  type="button"
                                  data-testid={`run-sanity-cases-module-${groupedItems[0].row.original.moduleId}`}
                                  onClick={() => onRunSanityForModule(groupedItems[0].row.original.moduleId!)}
                                  className="px-2 py-0.5 rounded-[2px] bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 text-amber-200 text-xs font-sans font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  <Play className="w-3 h-3" />
                                  <span>{copy.step04.runSanityModuleBtn}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                      {groupedItems.map(({ row, flatIdx }) => {
                        const isSelected = selectedRowId === row.original.testId || rowSelection[flatIdx];
                        return (
                          <tr
                            key={row.id}
                            onClick={() => handleRowClick(row.original, flatIdx)}
                            className={`min-h-[36px] cursor-pointer transition-colors ${
                              isSelected ? 'bg-[#16191F] border-l-2 border-l-[#2563EB]' : 'hover:bg-[#16191F]/60'
                            }`}
                          >
                            {row.getVisibleCells().map((cell) => (
                              <td key={cell.id} className="py-1.5 px-2.5 border-r border-[#22262E] align-top">
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 3: Bug Report & Defect Log */}
      {effectiveWorkbookTab === 'BUG_REPORTS' && (
        <div className="flex-1 overflow-auto bg-[#0E1015]">
          {filteredBugs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center font-sans space-y-2">
              <CheckCircle2 className="h-7 w-7 text-[#10B981]" />
              <div className="text-[#EDEDED] font-bold text-[12px]">{copy.step04.noDefectsTitle}</div>
              <div className="text-[#8D94A5] text-xs">{copy.step04.noDefectsDesc}</div>
            </div>
          ) : (
            <table className="w-full text-left font-sans text-xs border-collapse">
              <thead className="bg-[#16191F] text-[#8D94A5] border-b border-[#22262E] sticky top-0 z-10">
                <tr className="h-[30px]">
                  <th className="py-1.5 px-3 w-[90px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colBugId}</th>
                  <th className="py-1.5 px-3 w-[160px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colFeatureModule}</th>
                  <th className="py-1.5 px-3 w-[110px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colSeverity}</th>
                  <th className="py-1.5 px-3 w-[210px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colDefectSteps}</th>
                  <th className="py-1.5 px-3 w-[230px] border-r border-[#22262E] uppercase text-xs">{copy.step04.colExpectedActual}</th>
                  <th className="py-1.5 px-3 uppercase text-xs">{copy.step04.colEvidenceFix}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#22262E] bg-[#111317]">
                {filteredBugs.map((bug) => (
                  <tr key={bug.bugId} className="hover:bg-[#16191F]">
                    <td className="py-2.5 px-3 font-bold text-[#EF4444] border-r border-[#22262E] align-top whitespace-nowrap">
                      {bug.bugId}
                      <div className="text-xs text-[#8D94A5] mt-0.5">{bug.priority}</div>
                      <select
                        aria-label={`Bug status for ${bug.bugId}`}
                        value={bug.status}
                        onChange={(e) => onUpdateBugStatus?.(bug.bugId, e.target.value as 'OPEN' | 'FIXED' | 'VERIFIED')}
                        className={`mt-1 px-1.5 py-0.5 rounded-[2px] border text-xs font-bold outline-none cursor-pointer ${
                          bug.status === 'VERIFIED'
                            ? 'bg-[#059669]/20 text-[#10B981] border-[#059669]'
                            : bug.status === 'FIXED'
                            ? 'bg-[#2563EB]/20 text-[#60A5FA] border-[#2563EB]'
                            : 'bg-[#DC2626]/20 text-[#EF4444] border-[#DC2626]'
                        }`}
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="FIXED">FIXED</option>
                        <option value="VERIFIED">VERIFIED</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#22262E] align-top">
                      <div className="text-[#EDEDED] font-bold">{bug.moduleName}</div>
                      <div className="text-xs text-[#60A5FA] break-all">{bug.featureUrl}</div>
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#22262E] align-top">
                      <span
                        className={`inline-block px-1.5 py-0.5 text-xs font-bold rounded-[2px] border ${
                          bug.severity === 'CRITICAL'
                            ? 'bg-[#DC2626]/25 text-[#EF4444] border-[#EF4444]'
                            : bug.severity === 'MAJOR'
                            ? 'bg-[#D97706]/20 text-[#F59E0B] border-[#D97706]'
                            : 'bg-[#2563EB]/20 text-[#60A5FA] border-[#2563EB]'
                        }`}
                      >
                        {bug.severity}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#22262E] align-top font-sans">
                      <div className="text-[#EDEDED] font-semibold text-xs">{bug.title}</div>
                      <ol className="text-xs text-[#A1A1A1] mt-1 pl-3.5 list-decimal space-y-0.5">
                        {bug.stepsToReproduce.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </td>
                    <td className="py-2.5 px-3 border-r border-[#22262E] align-top font-sans text-xs space-y-1">
                      <div>
                        <span className="text-[#10B981] font-sans font-bold text-xs">EXPECTED: </span>
                        <span className="text-[#EDEDED]">{bug.expectedResult}</span>
                      </div>
                      <div>
                        <span className="text-[#EF4444] font-sans font-bold text-xs">ACTUAL: </span>
                        <span className="text-[#F87171]">{bug.actualResult}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top space-y-1">
                      <code className="block text-xs text-[#38BDF8] bg-[#0B0C0E] p-1.5 border border-[#22262E] rounded-[2px] break-all">
                        {bug.technicalEvidence}
                      </code>
                      <div className="text-xs text-[#10B981] font-sans">Fix: {bug.recommendedFix}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 4: E2E & UAT Sign-Off Matrix */}
      {effectiveWorkbookTab === 'UAT_SIGNOFF' && (
        <div className="flex-1 overflow-auto bg-[#0E1015] p-3 space-y-4">
          {/* Section A: Stakeholder-Authored Acceptance Scenarios (SOURCE_REQUIREMENT) */}
          <div
            data-testid="uat-stakeholder-gherkin-section"
            className="bg-[#111317] border border-violet-500/30 rounded-[3px] p-3 space-y-2.5 font-sans text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#22262E]">
              <div>
                <h4 className="font-sans text-xs font-bold text-[#EDEDED]">
                  {copy.step04.uatStakeholderSectionTitle}
                </h4>
                <p className="font-sans text-xs text-[#94A3B8] mt-0.5">
                  {copy.step04.uatStakeholderSectionSub}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-[2px] border border-violet-500/40 bg-violet-950/50 text-violet-300 font-semibold text-xs">
                  {copy.step03.originStakeholderChip}
                </span>
                <span className="font-mono tabular-nums text-xs text-[#A1A1A1]">
                  ({stakeholderAcceptanceScenarios.length})
                </span>
              </div>
            </div>

            {stakeholderAcceptanceScenarios.length === 0 ? (
              <p className="font-sans text-xs text-[#94A3B8] py-1">
                {copy.step04.uatNoGherkinNotice}
              </p>
            ) : (
              <div className="space-y-2.5">
                {stakeholderAcceptanceScenarios.map((sc) => {
                  const isBlocked = sc.status === 'BLOCKED_UNMAPPED';
                  const isExpanded = expandedGherkinSpecId === sc.acceptanceId;
                  return (
                    <div
                      key={sc.acceptanceId}
                      data-testid={`uat-gherkin-card-${sc.acceptanceId}`}
                      className="bg-[#0B0C0E] border border-[#22262E] rounded-[3px] p-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-bold text-violet-300">{sc.acceptanceId}</span>
                          <span className="font-semibold text-[#EDEDED]">{sc.featureName}: {sc.scenarioTitle}</span>
                          <span className="px-1.5 py-0.5 rounded-[2px] border border-violet-500/40 bg-violet-950/40 text-violet-200 text-[11px]">
                            {sc.provenance}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-[2px] border text-[11px] font-semibold ${
                              sc.environmentMode === 'SANDBOX_AUTONOMOUS'
                                ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
                                : 'border-amber-700/60 bg-amber-950/40 text-amber-300'
                            }`}
                          >
                            {sc.environmentMode === 'SANDBOX_AUTONOMOUS'
                              ? copy.step04.uatEnvSandbox
                              : copy.step04.uatEnvProdReadOnly}
                          </span>
                          <span
                            data-testid={`uat-gherkin-status-${sc.acceptanceId}`}
                            className={`px-2 py-0.5 rounded-[2px] border text-[11px] font-bold ${
                              isBlocked
                                ? 'border-amber-500/60 bg-amber-950/60 text-amber-300'
                                : 'border-emerald-500/60 bg-emerald-950/60 text-emerald-300'
                            }`}
                          >
                            {sc.status}
                          </span>
                        </div>
                      </div>

                      {isBlocked && sc.blockedReason && (
                        <div className="px-2.5 py-1.5 rounded-[2px] border border-amber-500/40 bg-amber-950/30 text-amber-200 text-xs">
                          <strong className="font-semibold">{copy.step04.uatBlockedReasonLabel}:</strong>{' '}
                          <span>{sc.blockedReason}</span>
                        </div>
                      )}

                      <div className="space-y-1 pt-1">
                        <div className="text-[11px] uppercase font-bold text-[#8D94A5]">
                          {copy.step04.uatMappedStepsLabel}
                        </div>
                        {sc.steps.map((st) => (
                          <div
                            key={st.stepIndex}
                            className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded-[2px] bg-[#111317] border border-[#22262E]/70 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-violet-300 mr-1.5">
                                {st.rawKeyword}
                              </span>
                              <span className="text-[#EDEDED]">{st.text}</span>
                            </div>
                            {st.mapped ? (
                              <span className="text-[11px] text-emerald-300 shrink-0">
                                {st.matchedRoutePath || ''}{' '}
                                {st.matchedSelector ? `· ${st.matchedSelector}` : ''}{' '}
                                {st.matchedEndpoint ? `· ${st.matchedEndpoint}` : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-amber-300 shrink-0">
                                {copy.step04.uatStatusBlocked}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>

                      {sc.playwrightSpecCode && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedGherkinSpecId(isExpanded ? null : sc.acceptanceId)
                              }
                              className="px-2 py-1 rounded-[2px] bg-[#16191F] border border-[#22262E] text-[#60A5FA] hover:border-[#3B82F6] text-xs cursor-pointer"
                            >
                              {isExpanded ? copy.step04.uatHideSpecBtn : copy.step04.uatShowSpecBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(sc.playwrightSpecCode || '');
                                setCopiedGherkinId(sc.acceptanceId);
                                setTimeout(() => setCopiedGherkinId(null), 1500);
                              }}
                              className="px-2 py-1 rounded-[2px] bg-[#16191F] border border-[#22262E] text-emerald-300 hover:border-emerald-500 text-xs cursor-pointer"
                            >
                              {copiedGherkinId === sc.acceptanceId
                                ? copy.step04.uatCopiedSpecBtn
                                : copy.step04.uatCopySpecBtn}
                            </button>
                          </div>
                          {isExpanded && (
                            <pre className="p-2 bg-[#090A0D] border border-[#22262E] rounded-[2px] text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[240px]">
                              {sc.playwrightSpecCode}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section B: As-Built End-to-End Business Sign-Off Flows */}
          <div data-testid="uat-asbuilt-flows-section" className="space-y-2.5">
            <h4 className="font-sans text-xs font-bold uppercase text-[#94A3B8] px-1">
              {copy.step04.uatAsBuiltSectionTitle} ({filteredUats.length})
            </h4>
            {filteredUats.map((uat) => {
            const matchedModSurface = featureModules.find(
              (fm) => fm.moduleId === uat.moduleId || fm.moduleName === uat.moduleName || fm.routePath === uat.routePath
            );
            return (
            <div key={uat.uatId} className="bg-[#111317] border border-[#22262E] rounded-[3px] p-3 space-y-2.5 font-sans text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#22262E]">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#3B82F6]">{uat.uatId}</span>
                  <span className="font-bold text-[#EDEDED]">{uat.moduleName}</span>
                  <span className="text-xs text-[#60A5FA] bg-[#0B0C0E] px-1.5 py-0.5 border border-[#22262E] rounded-[2px]">
                    {uat.routePath}
                  </span>
                  <span className="text-xs text-[#8D94A5]">{uat.userRole}</span>
                </div>
                <select
                  aria-label={`UAT status for ${uat.uatId}`}
                  value={uat.uatStatus}
                  onChange={(e) => onUpdateUat?.(uat.uatId, e.target.value as UatFeatureFlow['uatStatus'], uat.testerNotes)}
                  className={`px-2 py-0.5 text-xs font-bold rounded-[2px] border outline-none cursor-pointer ${
                    uat.uatStatus === 'ACCEPTED'
                      ? 'bg-[#059669]/20 text-[#10B981] border-[#059669]'
                      : uat.uatStatus === 'ACCEPTED_WITH_NOTES'
                      ? 'bg-[#D97706]/20 text-[#F59E0B] border-[#D97706]'
                      : uat.uatStatus === 'NOT_RUN'
                      ? 'bg-[#475569]/20 text-[#CBD5E1] border-[#475569]'
                      : 'bg-[#DC2626]/20 text-[#EF4444] border-[#DC2626]'
                  }`}
                >
                  <option value="NOT_RUN">NOT_RUN</option>
                  <option value="ACCEPTED">ACCEPTED</option>
                  <option value="ACCEPTED_WITH_NOTES">ACCEPTED_WITH_NOTES</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 font-sans">
                <div className={`${matchedModSurface?.screenshotDataUrl ? 'lg:col-span-4' : 'lg:col-span-6'} bg-[#0B0C0E] border border-[#22262E] p-2.5 rounded-[2px] space-y-1`}>
                  <div className="font-sans text-xs text-[#8D94A5] uppercase font-bold">{copy.step04.uatJourneyHeader}</div>
                  <div className="text-[#EDEDED] font-semibold text-xs">{uat.businessScenarioTitle}</div>
                  <div className="space-y-0.5 text-xs text-[#A1A1A1] pt-1">
                    {uat.endToEndJourneySteps.map((st, idx) => (
                      <div key={idx}>{st}</div>
                    ))}
                  </div>
                </div>

                <div className={`${matchedModSurface?.screenshotDataUrl ? 'lg:col-span-5' : 'lg:col-span-6'} bg-[#0B0C0E] border border-[#22262E] p-2.5 rounded-[2px] space-y-1.5`}>
                  <div className="font-sans text-xs text-[#8D94A5] uppercase font-bold">{copy.step04.uatCriteriaHeader}</div>
                  {uat.acceptanceCriteria.map((ac, idx) => (
                    <div key={idx} className="flex items-start justify-between gap-2 text-xs border-b border-[#22262E]/60 pb-1 last:border-b-0">
                      <div className="min-w-0">
                        <div className="text-[#EDEDED] font-medium">{ac.criterion}</div>
                        <div className="text-xs text-[#A1A1A1]">
                          Exp: {ac.expected} · <span className={ac.passed === null ? 'text-[#94A3B8]' : ac.passed ? 'text-[#10B981]' : 'text-[#EF4444]'}>Actual: {ac.actual}</span>
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.2 rounded-[2px] text-xs font-sans font-bold shrink-0 ${
                          ac.passed === null ? 'bg-[#475569]/20 text-[#CBD5E1]' : ac.passed ? 'bg-[#059669]/20 text-[#10B981]' : 'bg-[#DC2626]/20 text-[#EF4444]'
                        }`}
                      >
                        {ac.passed === null ? 'NOT_RUN' : ac.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                  ))}
                </div>

                {matchedModSurface?.screenshotDataUrl && (
                  <div className="lg:col-span-3 bg-[#0B0C0E] border border-[#22262E] p-2 rounded-[2px] flex flex-col gap-1.5">
                    <div className="font-sans text-xs text-[#10B981] uppercase font-bold flex items-center gap-1">
                      <Camera className="h-3 w-3" />
                      <span>{isId ? 'Bukti Visual UAT' : 'UAT Visual Proof'}</span>
                    </div>
                    <ModuleScreenshot
                      src={matchedModSurface.screenshotDataUrl}
                      blueprintDataUrl={buildFeatureModuleBlueprintSvgDataUrl({
                        moduleName: matchedModSurface.moduleName,
                        routePath: matchedModSurface.routePath,
                        pageHeading: matchedModSurface.moduleName,
                      })}
                      alt={uat.moduleName}
                      className="w-full h-28 object-cover object-top rounded-[2px] border border-[#22262E] bg-[#0F172A]"
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-[#A1A1A1] font-sans">
                <strong className="font-sans text-xs text-[#8D94A5] shrink-0">{copy.step04.uatTesterNotes}</strong>
                <input
                  type="text"
                  aria-label={`Tester notes for ${uat.uatId}`}
                  value={uat.testerNotes}
                  onChange={(e) => onUpdateUat?.(uat.uatId, uat.uatStatus, e.target.value)}
                  className="flex-1 bg-[#0B0C0E] border border-[#22262E] focus:border-[#3B82F6] text-[#EDEDED] px-2 py-1 rounded-[2px] outline-none text-xs select-text"
                />
              </div>
            </div>
          );
          })}
          </div>
        </div>
      )}

      {/* TAB 5: Data-Driven Test Matrix (P2-02) */}
      {effectiveWorkbookTab === 'DATA_DRIVEN' && dataDrivenSlot && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0E1015]">
          {dataDrivenSlot}
        </div>
      )}

      {/* Grid Footer Status Bar */}
      <div className="min-h-[26px] py-1 bg-[#16191F] border-t border-[#22262E] px-3 flex items-center justify-between gap-3 text-xs font-sans text-[#8D94A5] shrink-0">
        <div className="flex items-center gap-3 tabular-nums whitespace-nowrap shrink-0">
          <span>ISO/IEC/IEEE 29119-3:2022</span>
          <span>{copy.step04.modulesStat} <strong className="text-[#3B82F6]">{moduleOptions.length}</strong> · {copy.step04.defectsStat} <strong className={filteredBugs.length > 0 ? 'text-[#EF4444]' : 'text-[#10B981]'}>{filteredBugs.length}</strong></span>
        </div>
        <div className="truncate text-right">
          <span>{copy.step04.footerHint}</span>
        </div>
      </div>
    </div>
  );
}
