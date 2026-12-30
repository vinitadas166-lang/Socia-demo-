'use client';
import { useEffect } from 'react';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
}) {
  const isChunkError =
    error?.name === 'ChunkLoadError' ||
    /Loading chunk .* failed|ChunkLoadError|Unexpected token '<'/i.test(
      error?.message || ''
    );

  useEffect(() => {
    console.error('[SOCIA GlobalError]', {
      message: error?.message,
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

  return (
    <html lang="en">
      <head>
        <title>Something went wrong | SOCIA</title>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      </head>
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          backgroundColor: '#0B0F17',
          color: '#F8FAFC',
          fontFamily: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '440px',
            width: '100%',
            backgroundColor: '#121826',
            border: '1px solid #1E293B',
            borderRadius: '14px',
            padding: '32px',
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '20px' }}>
            <LogoTextComponent />
          </div>
          <h1 style={{ fontSize: '20px', fontWeight: 700, margin: '0 0 8px' }}>
            {isChunkError ? 'App updated — reloading' : 'Something went wrong'}
          </h1>
          <p style={{ fontSize: '14px', color: '#94A3B8', margin: '0 0 24px', lineHeight: 1.6 }}>
            {isChunkError
              ? 'A page module was updated on the server. Reload the page to continue.'
              : 'Socia hit an unexpected error. Please reload the page or try again.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            {(reset || isChunkError) && (
              <button
                type="button"
                onClick={() =>
                  isChunkError ? window.location.reload() : reset?.()
                }
                style={{
                  backgroundColor: '#2563EB',
                  color: '#FFFFFF',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '10px 18px',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {isChunkError ? 'Reload page' : 'Try again'}
              </button>
            )}
            <a
              href="/"
              style={{
                backgroundColor: '#1E293B',
                color: '#F8FAFC',
                textDecoration: 'none',
                borderRadius: '8px',
                padding: '10px 18px',
                fontSize: '14px',
                fontWeight: 600,
              }}
            >
              Back to SOCIA
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
