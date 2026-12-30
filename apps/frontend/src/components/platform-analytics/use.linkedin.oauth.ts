'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface LinkedinOAuthMissingConfig {
  missingEnvVars: string[];
  redirectUri: string;
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

export function useLinkedinOAuthPopup(options: {
  onSuccess?: (details?: { integrationId?: string; accountName?: string }) => void;
  onError?: (message: string) => void;
}) {
  const { onSuccess, onError } = options;
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missingConfig, setMissingConfig] = useState<LinkedinOAuthMissingConfig | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);

  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        setMissingConfig(null);
        onSuccessRef.current?.({
          integrationId: event.data.integrationId,
          accountName: event.data.accountName,
        });
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        const msg = event.data.error || 'LinkedIn authentication failed.';
        setError(msg);
        onErrorRef.current?.(msg);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [stopPolling]);

  const connect = useCallback(
    async (params?: { mode?: 'personal' | 'organization'; integrationId?: string }) => {
      if (connecting) return;
      setConnecting(true);
      setError(null);
      setMissingConfig(null);

      try {
        const query = new URLSearchParams();
        if (params?.mode) query.set('mode', params.mode);
        if (params?.integrationId) query.set('integrationId', params.integrationId);
        const res = await fetch(
          `/api/oauth/linkedin/url${query.toString() ? `?${query.toString()}` : ''}`,
          { credentials: 'include' }
        );
        const payload = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          url?: string;
          error?: string;
          missingEnvVars?: string[];
          redirectUri?: string;
        };

        if (!res.ok || !payload.configured || !payload.url) {
          setConnecting(false);
          if (payload.missingEnvVars?.length) {
            setMissingConfig({
              missingEnvVars: payload.missingEnvVars,
              redirectUri: payload.redirectUri || `${window.location.origin}/auth/callback`,
            });
          }
          const msg =
            payload.error ||
            'LinkedIn OAuth is not configured yet. Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in Settings > Secrets.';
          setError(msg);
          onErrorRef.current?.(msg);
          return;
        }

        // Open LinkedIn's OAuth authorization URL directly in a popup (never inside an iframe)
        const popup = window.open(
          payload.url,
          'socia_linkedin_oauth',
          'width=600,height=720,noopener=no,noreferrer=no'
        );

        if (!popup) {
          setConnecting(false);
          const msg = 'Please allow popups for this site to connect your LinkedIn account.';
          setError(msg);
          onErrorRef.current?.(msg);
          return;
        }

        popupRef.current = popup;
        stopPolling();
        pollTimerRef.current = window.setInterval(async () => {
          if (!popup.closed) return;
          stopPolling();
          popupRef.current = null;
          setConnecting(false);
          // Re-check server status in case LinkedIn COOP severed window.opener
          try {
            const statusRes = await fetch('/api/oauth/linkedin/status', {
              credentials: 'include',
            });
            if (statusRes.ok) {
              const statusJson = (await statusRes.json()) as { connected?: boolean };
              if (statusJson.connected) {
                onSuccessRef.current?.();
              }
            }
          } catch {
            // Ignore transient status errors on manual popup close
          }
        }, 500);
      } catch (err: any) {
        setConnecting(false);
        const msg = err?.message || 'Could not initiate LinkedIn OAuth flow.';
        setError(msg);
        onErrorRef.current?.(msg);
      }
    },
    [connecting, stopPolling]
  );

  return {
    connect,
    connecting,
    error,
    missingConfig,
    clearError: () => setError(null),
  };
}
