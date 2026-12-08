'use client';

import React from 'react';
import { Command } from 'cmdk';
import {
  FileText,
  GitBranch,
  Layers,
  FileSpreadsheet,
  Globe,
  GitCompare,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Code2,
  Users,
  Share2,
  Database,
  Sliders,
} from 'lucide-react';

interface CommandPaletteModalProps {
  isCmdkOpen: boolean;
  setIsCmdkOpen: (open: boolean) => void;
  locale: 'id' | 'en';
  copy: any;
  setActiveStep: (step: number) => void;
  handleSeedBenchmark: () => void;
  setIsInspectorOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isCmdkOpen,
  setIsCmdkOpen,
  locale,
  copy,
  setActiveStep,
  handleSeedBenchmark,
  setIsInspectorOpen,
}) => {
  if (!isCmdkOpen) return null;

  const isId = locale === 'id';

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center pt-24 pointer-events-auto"
      onClick={() => setIsCmdkOpen(false)}
    >
      <div onClick={(e) => e.stopPropagation()} className="pointer-events-auto">
        <Command label="SDLC Command Palette">
          <Command.Input
            placeholder={
              isId
                ? 'Ketik langkah, perintah, atau artefak untuk melompat...'
                : 'Type a step, command, or artifact to jump to...'
            }
            autoFocus
          />
          <Command.List>
            <Command.Empty>
              {isId ? 'Tidak ada perintah SDLC yang cocok.' : 'No matching SDLC command found.'}
            </Command.Empty>

            <Command.Group
              heading={
                isId
                  ? 'Navigasi Stepper SDLC (Langkah 1–12)'
                  : 'SDLC Stepper Navigation (Steps 1–12)'
              }
            >
              <Command.Item
                onSelect={() => {
                  setActiveStep(1);
                  setIsCmdkOpen(false);
                }}
              >
                <FileText className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>{copy?.nav?.steps?.[0]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(2);
                  setIsCmdkOpen(false);
                }}
              >
                <GitBranch className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>{copy?.nav?.steps?.[1]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(3);
                  setIsCmdkOpen(false);
                }}
              >
                <Layers className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>{copy?.nav?.steps?.[2]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(4);
                  setIsCmdkOpen(false);
                }}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>{copy?.nav?.steps?.[3]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(5);
                  setIsCmdkOpen(false);
                }}
              >
                <Globe className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>{copy?.nav?.steps?.[4]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(6);
                  setIsCmdkOpen(false);
                }}
              >
                <GitCompare className="h-3.5 w-3.5 text-[#DC2626]" />
                <span>{copy?.nav?.steps?.[5]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(7);
                  setIsCmdkOpen(false);
                }}
              >
                <Activity className="h-3.5 w-3.5 text-[#10B981]" />
                <span>{copy?.nav?.steps?.[6]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(8);
                  setIsCmdkOpen(false);
                }}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                <span>{copy?.nav?.steps?.[7]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(9);
                  setIsCmdkOpen(false);
                }}
              >
                <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444]" />
                <span>{copy?.nav?.steps?.[8]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(10);
                  setIsCmdkOpen(false);
                }}
              >
                <Code2 className="h-3.5 w-3.5 text-[#10B981]" />
                <span>{copy?.nav?.steps?.[9]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(11);
                  setIsCmdkOpen(false);
                }}
              >
                <Users className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span>{copy?.nav?.steps?.[10]?.title}</span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setActiveStep(12);
                  setIsCmdkOpen(false);
                }}
              >
                <Share2 className="h-3.5 w-3.5 text-[#8B5CF6]" />
                <span>{copy?.nav?.steps?.[11]?.title}</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading={isId ? 'Aksi Cepat' : 'Quick Actions'}>
              <Command.Item
                onSelect={() => {
                  handleSeedBenchmark();
                  setIsCmdkOpen(false);
                }}
              >
                <Database className="h-3.5 w-3.5 text-[#3B82F6]" />
                <span>
                  {isId
                    ? 'Seed Data Sampel (Engine Arsitektur Greenfield)'
                    : 'Seed Sample Data (Greenfield Architecture Engine)'}
                </span>
              </Command.Item>
              <Command.Item
                onSelect={() => {
                  setIsInspectorOpen(true);
                  setIsCmdkOpen(false);
                }}
              >
                <Sliders className="h-3.5 w-3.5 text-[#A1A1A1]" />
                <span>
                  {isId
                    ? 'Buka/Tutup Drawer Inspector Kontekstual'
                    : 'Toggle Contextual Inspector Drawer'}
                </span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
};
