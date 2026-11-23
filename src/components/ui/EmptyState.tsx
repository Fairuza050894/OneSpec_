'use client';

import React from 'react';
import { Camera, ImageOff, RefreshCw } from 'lucide-react';

export interface EmptyStateProps {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
  className?: string;
  actionDisabled?: boolean;
  actionLoading?: boolean;
}

export function EmptyState({
  title = 'Screenshot belum ada',
  description = 'Screenshot belum ada. Jalankan Re-Capture Screenshots',
  actionLabel,
  onAction,
  icon,
  className = '',
  actionDisabled = false,
  actionLoading = false,
}: EmptyStateProps) {
  return (
    <div
      role="region"
      aria-label={title}
      data-testid="empty-state"
      className={`w-full min-h-[260px] bg-[#0B0C0E] border border-[#22262E] rounded-[2px] p-6 flex flex-col items-center justify-center text-center space-y-3 ${className}`}
    >
      <div className="w-10 h-10 rounded-full bg-[#16191F] border border-[#22262E] flex items-center justify-center text-[#A1A1A1]">
        {icon || <ImageOff className="h-5 w-5 text-[#8D94A5]" />}
      </div>
      <div className="space-y-1 max-w-sm">
        <h4 className="text-[13px] font-bold text-[#EDEDED] font-sans">
          {title}
        </h4>
        {description && (
          <p className="text-[12px] text-[#8D94A5] font-sans leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          disabled={actionDisabled || actionLoading}
          className="mt-2 h-7 px-3 bg-[#171A21] hover:bg-[#1E232B] disabled:opacity-50 text-[#EDEDED] border border-[#2E3440] hover:border-[#388BFD] font-mono text-[11px] font-medium rounded-[3px] cursor-pointer flex items-center gap-1.5 transition-colors shadow-sm"
        >
          {actionLoading ? (
            <RefreshCw className="h-3 w-3 animate-spin text-[#388BFD]" />
          ) : (
            <Camera className="h-3 w-3 text-[#388BFD]" />
          )}
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}
