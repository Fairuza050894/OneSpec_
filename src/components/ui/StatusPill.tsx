'use client';

import React from 'react';
import {
  CheckCircle2,
  AlertOctagon,
  AlertTriangle,
  Clock,
  RotateCw,
  CircleDashed,
} from 'lucide-react';

export type StatusPillType =
  | 'PASS'
  | 'COMPLETED'
  | 'FAIL'
  | 'BLOCKED'
  | 'WARN'
  | 'WARNING'
  | 'STALE'
  | 'RUNNING'
  | 'NOT_RUN';

export interface StatusPillProps {
  status?: StatusPillType | string | null;
  label?: string;
  icon?: React.ReactNode;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  title?: string;
  locale?: 'en' | 'id';
}

export function StatusPill({
  status = 'NOT_RUN',
  label,
  icon,
  size = 'sm',
  className = '',
  title,
  locale = 'id',
}: StatusPillProps) {
  const isId = locale === 'id';
  const st = String(status || 'NOT_RUN').toUpperCase();

  const isCompleted = st === 'PASS' || st === 'COMPLETED' || st === 'PASSED';
  const isBlocked = st === 'FAIL' || st === 'FAILED' || st === 'BLOCKED';
  const isWarn = st === 'WARN' || st === 'WARNING';
  const isStale = st === 'STALE';
  const isRunning = st === 'RUNNING';

  const sizeClass =
    size === 'xs'
      ? 'text-[11px] px-1.5 py-0.2 gap-1'
      : size === 'md'
      ? 'text-xs px-2.5 py-1 gap-1.5'
      : 'text-xs px-2 py-0.5 gap-1.5';

  const iconSize = size === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  if (isCompleted) {
    return (
      <span
        data-testid="status-pill"
        data-status="COMPLETED"
        title={title || (isId ? 'Selesai' : 'Completed')}
        className={`inline-flex items-center rounded font-medium bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 shrink-0 ${sizeClass} ${className}`}
      >
        {icon || <CheckCircle2 className={`${iconSize} text-emerald-400 shrink-0`} />}
        <span>{label || (isId ? 'Selesai' : 'Completed')}</span>
      </span>
    );
  }

  if (isBlocked) {
    return (
      <span
        data-testid="status-pill"
        data-status="BLOCKED"
        title={title || (isId ? 'Terblokir' : 'Blocked')}
        className={`inline-flex items-center rounded font-semibold bg-rose-500/10 border border-rose-500/30 text-rose-400 shrink-0 ${sizeClass} ${className}`}
      >
        {icon || <AlertOctagon className={`${iconSize} text-rose-400 shrink-0`} />}
        <span>{label || (isId ? 'Terblokir' : 'Blocked')}</span>
      </span>
    );
  }

  if (isWarn) {
    return (
      <span
        data-testid="status-pill"
        data-status="WARN"
        title={title || (isId ? 'Peringatan' : 'Warning')}
        className={`inline-flex items-center rounded font-medium bg-amber-500/10 border border-amber-500/30 text-amber-300 shrink-0 ${sizeClass} ${className}`}
      >
        {icon || <AlertTriangle className={`${iconSize} text-amber-400 shrink-0`} />}
        <span>{label || (isId ? 'Peringatan' : 'Warning')}</span>
      </span>
    );
  }

  if (isStale) {
    return (
      <span
        data-testid="status-pill"
        data-status="STALE"
        title={title || (isId ? 'Data Basi' : 'Stale Data')}
        className={`inline-flex items-center rounded font-semibold bg-amber-500/10 border border-amber-500/30 text-amber-300 shrink-0 ${sizeClass} ${className}`}
      >
        {icon || <Clock className={`${iconSize} text-amber-400 shrink-0`} />}
        <span>{label || (isId ? 'Basi' : 'Stale')}</span>
      </span>
    );
  }

  if (isRunning) {
    return (
      <span
        data-testid="status-pill"
        data-status="RUNNING"
        title={title || (isId ? 'Sedang berjalan' : 'Running')}
        className={`inline-flex items-center rounded font-medium bg-sky-500/10 border border-sky-500/30 text-sky-400 shrink-0 ${sizeClass} ${className}`}
      >
        {icon || <RotateCw className={`${iconSize} text-sky-400 animate-spin shrink-0`} />}
        <span>{label || (isId ? 'Berjalan' : 'Running')}</span>
      </span>
    );
  }

  return (
    <span
      data-testid="status-pill"
      data-status="NOT_RUN"
      title={title || (isId ? 'Belum dijalankan' : 'Not Run')}
      className={`inline-flex items-center rounded font-normal bg-zinc-900 border border-zinc-700/80 text-zinc-400 shrink-0 ${sizeClass} ${className}`}
    >
      {icon || <CircleDashed className={`${iconSize} text-zinc-500 shrink-0`} />}
      <span>{label || (isId ? 'Belum' : 'Not Run')}</span>
    </span>
  );
}
