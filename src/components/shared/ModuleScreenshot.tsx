'use client';

import { useEffect, useRef, useState } from 'react';
import { isBlankOrMissingScreenshot } from '@/lib/featureModuleBlueprint';
import { detectBlankRasterDataUrl, isRasterDataUrl } from '@/lib/screenshotQuality';

export interface ModuleScreenshotProps {
  /** Captured SPA screenshot; may be missing or a uniform white frame. */
  src?: string | null;
  /** Deterministic ISO 26514 blueprint used when the capture carries no pixels. */
  blueprintDataUrl: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  title?: string;
  /** Shows a compact "blueprint" tag whenever the capture was replaced. */
  showSourceBadge?: boolean;
  onLoad?: (event: React.SyntheticEvent<HTMLImageElement>) => void;
  onError?: (event: React.SyntheticEvent<HTMLImageElement>) => void;
}

function buildSafeEncodedWireframeSvg(label: string): string {
  const safeLabel = (label || 'Module Visual Wireframe').replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#0B0C0E"/><rect x="0" y="0" width="1280" height="48" fill="#16191F"/><rect x="0" y="48" width="220" height="672" fill="#111317"/><rect x="248" y="74" width="1004" height="56" rx="4" fill="#16191F" stroke="#22262E"/><rect x="248" y="150" width="1004" height="536" rx="4" fill="#111317" stroke="#22262E" stroke-dasharray="6 4"/><text x="640" y="388" fill="#94A3B8" font-family="sans-serif" font-size="22" font-weight="700" text-anchor="middle">${safeLabel}</text><text x="640" y="422" fill="#64748B" font-family="monospace" font-size="14" text-anchor="middle">ISO 26514 UI WIREFRAME BLUEPRINT</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Renders a module visual with a three-stage guard:
 *   1. missing / unusably small capture  -> blueprint immediately
 *   2. decodable but pixel-uniform frame -> blueprint after canvas sampling
 *   3. load error                        -> valid encodeURIComponent SVG / inline React SVG fallback (never broken img icon)
 */
export function ModuleScreenshot({
  src,
  blueprintDataUrl,
  alt,
  className,
  containerClassName,
  title,
  showSourceBadge = true,
  onLoad,
  onError,
}: ModuleScreenshotProps) {
  const fallbackSvg = blueprintDataUrl || buildSafeEncodedWireframeSvg(alt);

  const isInvalid = !src || typeof src !== 'string' || isBlankOrMissingScreenshot(src);
  const initialSrc = isInvalid ? fallbackSvg : (src as string);
  const [resolvedSrc, setResolvedSrc] = useState(initialSrc);
  const [usedBlueprint, setUsedBlueprint] = useState(initialSrc === fallbackSvg);
  const [fatalImgError, setFatalImgError] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestRef.current;
    setFatalImgError(false);
    if (isBlankOrMissingScreenshot(src)) {
      setResolvedSrc(fallbackSvg);
      setUsedBlueprint(true);
      return;
    }
    const candidate = src as string;
    setResolvedSrc(candidate);
    setUsedBlueprint(false);
    if (!isRasterDataUrl(candidate)) return;

    let cancelled = false;
    void detectBlankRasterDataUrl(candidate).then((verdict) => {
      if (cancelled || requestId !== requestRef.current) return;
      if (verdict === 'BLANK') {
        setResolvedSrc(fallbackSvg);
        setUsedBlueprint(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src, fallbackSvg]);

  return (
    <div
      className={
        containerClassName ||
        'relative w-full min-h-[260px] bg-slate-950 flex items-center justify-center'
      }
    >
      {fatalImgError ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1280 720"
          role="img"
          aria-label={alt}
          data-screenshot-source="blueprint"
          className={`w-full h-full bg-slate-950 block ${className || ''}`}
        >
          <rect width="1280" height="720" fill="#0B0C0E" />
          <rect x="0" y="0" width="1280" height="48" fill="#16191F" />
          <rect x="0" y="48" width="220" height="672" fill="#111317" />
          <rect x="248" y="74" width="1004" height="56" rx="4" fill="#16191F" stroke="#22262E" />
          <rect
            x="248"
            y="150"
            width="1004"
            height="536"
            rx="4"
            fill="#111317"
            stroke="#22262E"
            strokeDasharray="6 4"
          />
          <text
            x="750"
            y="388"
            fill="#94A3B8"
            fontFamily="sans-serif"
            fontSize="22"
            fontWeight="700"
            textAnchor="middle"
          >
            {alt || 'Module Wireframe'}
          </text>
          <text
            x="750"
            y="422"
            fill="#64748B"
            fontFamily="monospace"
            fontSize="14"
            textAnchor="middle"
          >
            ISO 26514 UI WIREFRAME BLUEPRINT
          </text>
        </svg>
      ) : (
        <img
          src={resolvedSrc && resolvedSrc.trim() ? resolvedSrc : fallbackSvg}
          alt={alt}
          title={title}
          data-screenshot-source={usedBlueprint ? 'blueprint' : 'capture'}
          className={
            className || 'w-full min-h-[260px] bg-slate-950 object-contain block'
          }
          onLoad={onLoad}
          onError={(event) => {
            onError?.(event);
            const encodedFallback = buildSafeEncodedWireframeSvg(alt);
            if (!usedBlueprint && resolvedSrc !== fallbackSvg) {
              setResolvedSrc(fallbackSvg);
              setUsedBlueprint(true);
            } else if (resolvedSrc !== encodedFallback) {
              setResolvedSrc(encodedFallback);
              setUsedBlueprint(true);
            } else {
              setFatalImgError(true);
            }
          }}
        />
      )}
      {showSourceBadge && (usedBlueprint || fatalImgError) && (
        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-[2px] bg-[#0B0C0E]/90 border border-[#22262E] text-xs font-mono font-bold uppercase tracking-wide text-[#10B981] pointer-events-none z-10">
          ISO 26514 Blueprint
        </span>
      )}
    </div>
  );
}
