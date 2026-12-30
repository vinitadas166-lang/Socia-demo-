'use client';

import React, { useEffect } from 'react';
import { Logo } from '@gitroom/frontend/components/new-layout/logo';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const rawMsg =
    error?.message || 'An unexpected error occurred while loading the dashboard.';
  const isChunkError =
    error?.name === 'ChunkLoadError' ||
    /Loading chunk .* failed|ChunkLoadError|Unexpected token '<'/i.test(rawMsg);

  useEffect(() => {
    console.error('[SOCIA Dashboard Error]', {
      name: error?.name || 'Error',
      message: error?.message || 'Unexpected dashboard error',
      digest: error?.digest,
    });

    if (isChunkError && typeof window !== 'undefined') {
      try {
        const key = 'socia_chunk_reload_at';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - last > 15_000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore storage restrictions
      }
    }
  }, [error, isChunkError]);

  const category = isChunkError
    ? 'Application Update Required'
    : rawMsg.includes('503')
      ? 'Backend Service Unavailable (HTTP 503)'
      : rawMsg.toLowerCase().includes('fetch') || rawMsg.toLowerCase().includes('network')
        ? 'Network / API Connection Error'
        : 'Dashboard Runtime Error';

  const displayMsg = isChunkError
    ? 'A page module was updated or reloaded on the server. Click Reload page to continue.'
    : rawMsg;

  return (
    <div className="flex flex-col items-center justify-center min-h-screen w-screen bg-[#0B0F17] text-white p-6">
      <div className="w-full max-w-[460px] rounded-[12px] bg-[#121826] border border-[#1E293B] p-6 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Logo />
          <div>
            <div className="text-[12px] font-[700] uppercase tracking-[0.14em] text-red-400">
              {category}
            </div>
            <h1 className="text-[20px] font-[600] text-white">
              Something went wrong loading SOCIA
            </h1>
          </div>
        </div>
        <p className="text-[14px] text-slate-300 leading-relaxed">{displayMsg}</p>
        {error?.digest && (
          <p className="text-[12px] font-mono text-slate-400">
            Reference: {error.digest}
          </p>
        )}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => (isChunkError ? window.location.reload() : reset())}
            className="flex-1 min-h-[44px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] hover:opacity-90 cursor-pointer touch-manipulation"
          >
            {isChunkError ? 'Reload page' : 'Try again'}
          </button>
          <a
            href="/auth/logout"
            className="flex-1 min-h-[44px] rounded-[8px] border border-[#334155] text-slate-200 text-[14px] font-[500] inline-flex items-center justify-center hover:bg-white/5 touch-manipulation"
          >
            Sign in again
          </a>
        </div>
      </div>
    </div>
  );
}
