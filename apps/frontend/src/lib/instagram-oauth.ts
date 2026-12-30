import crypto from 'node:crypto';

/**
 * Meta Instagram OAuth 2.0 server-side helper for SOCIA (Next.js App Router).
 * Updated to Meta Graph API v21.0 and Facebook Login for Business Configuration ID.
 */

export const INSTAGRAM_STATE_COOKIE_NAME = 'instagram_oauth_state_nonce';
const FACEBOOK_DIALOG_URL = 'https://www.facebook.com/v21.0/dialog/oauth';
const FACEBOOK_GRAPH_URL = 'https://graph.facebook.com/v21.0';
const META_CONFIG_ID = '2241678219715916';
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;

export type InstagramAccountMode = 'instagram' | 'instagram-standalone';

export interface PendingInstagramOAuthState {
  nonceHash: string;
  uid: string;
  email: string;
  displayName?: string;
  idToken?: string;
  integrationId?: string;
  mode: InstagramAccountMode;
  expiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __sociaInstagramPendingStates?: Map<string, PendingInstagramOAuthState>;
};

const pendingStates = (globalOAuthStore.__sociaInstagramPendingStates ??= new Map());

export function getAppUrl(): string {
  const raw =
    process.env['APP_URL'] ||
    process.env['FRONTEND_URL'] ||
    'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | null | undefined): boolean {
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getInstagramRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

export function getInstagramOAuthConfig(mode: InstagramAccountMode = 'instagram'): {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  configId: string;
  missingEnvVars: string[];
} {
  const clientId = (process.env['INSTAGRAM_CLIENT_ID'] || process.env['FACEBOOK_APP_ID'] || '').trim();
  const clientSecret = (process.env['INSTAGRAM_CLIENT_SECRET'] || process.env['FACEBOOK_APP_SECRET'] || '').trim();
  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push('INSTAGRAM_CLIENT_ID (or FACEBOOK_APP_ID)');
  if (!clientSecret) missingEnvVars.push('INSTAGRAM_CLIENT_SECRET (or FACEBOOK_APP_SECRET)');

  const configId = (process.env['META_CONFIG_ID'] || META_CONFIG_ID).trim();

  return {
    configured: missingEnvVars.length === 0,
    clientId,
    clientSecret,
    redirectUri: getInstagramRedirectUri(),
    configId,
    missingEnvVars,
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createInstagramOAuthState(context: {
  uid: string;
  email: string;
  displayName?: string;
  idToken?: string;
  integrationId?: string;
  mode: InstagramAccountMode;
}): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) {
      pendingStates.delete(key);
    }
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    uid: context.uid,
    email: context.email,
    displayName: context.displayName,
    idToken: context.idToken,
    integrationId: context.integrationId,
    mode: context.mode,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce };
}

export function consumeInstagramOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): PendingInstagramOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState); // Strictly single-use
  if (entry.expiresAt <= Date.now()) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return null;
  }

  return entry;
}

export function buildInstagramAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  configId: string;
  state: string;
}): string {
  const query = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    config_id: params.configId,
    state: params.state,
  });
  return `${FACEBOOK_DIALOG_URL}?${query.toString()}`;
}

export interface InstagramTokenResponse {
  accessToken: string;
  expiresIn: number;
  scopes: string[];
}

export async function exchangeInstagramAuthCode(
  code: string
): Promise<InstagramTokenResponse> {
  const config = getInstagramOAuthConfig();
  if (!config.configured) {
    throw new Error(
      `Instagram OAuth is not configured. Missing: ${config.missingEnvVars.join(', ')}`
    );
  }

  const tokenUrl = `${FACEBOOK_GRAPH_URL}/oauth/access_token`;
  const query = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    code,
  });

  const res = await fetch(`${tokenUrl}?${query.toString()}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  const payload = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string; type?: string };
  };

  if (!res.ok || !payload.access_token) {
    const reason =
      payload.error?.message ||
      `Instagram token exchange failed (HTTP ${res.status})`;
    throw new Error(reason);
  }

  return {
    accessToken: payload.access_token,
    expiresIn: Number(payload.expires_in) || 5184000,
    scopes: ['instagram_basic', 'instagram_content_publish'],
  };
}

export interface InstagramAccountSummary {
  id: string;
  instagramBusinessId: string;
  name: string;
  username: string;
  picture: string;
}

export async function fetchInstagramAccounts(
  accessToken: string
): Promise<InstagramAccountSummary[]> {
  const accounts: InstagramAccountSummary[] = [];

  try {
    // Query assigned Instagram accounts for Meta Unified Login / Facebook Login for Business
    const assignedRes = await fetch(
      `${FACEBOOK_GRAPH_URL}/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url&access_token=${encodeURIComponent(accessToken)}`,
      { cache: 'no-store' }
    );

    if (assignedRes.ok) {
      const data = (await assignedRes.json()) as {
        data?: Array<{
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        }>;
      };
      const assigned = data.data || [];
      for (const ig of assigned) {
        if (ig && ig.id) {
          accounts.push({
            id: ig.id,
            instagramBusinessId: ig.id,
            name: ig.name || ig.username || 'Instagram Account',
            username: ig.username || ig.id,
            picture: ig.profile_picture_url || '/icons/platforms/instagram.png',
          });
        }
      }
    }

    // Fallback to page-based discovery if assigned accounts endpoint returns empty
    if (accounts.length === 0) {
      const pagesRes = await fetch(`${FACEBOOK_GRAPH_URL}/me/accounts?access_token=${encodeURIComponent(accessToken)}`, {
        cache: 'no-store',
      });
      if (pagesRes.ok) {
        const pagesData = (await pagesRes.json()) as { data?: Array<{ id: string; name: string }> };
        const pages = pagesData.data || [];
        for (const page of pages) {
          try {
            const igRes = await fetch(
              `${FACEBOOK_GRAPH_URL}/${page.id}?fields=instagram_business_account{id,username,name,profile_picture_url}&access_token=${encodeURIComponent(accessToken)}`,
              { cache: 'no-store' }
            );
            if (igRes.ok) {
              const igData = (await igRes.json()) as {
                instagram_business_account?: {
                  id: string;
                  username?: string;
                  name?: string;
                  profile_picture_url?: string;
                };
              };
              const ig = igData.instagram_business_account;
              if (ig && ig.id) {
                accounts.push({
                  id: page.id,
                  instagramBusinessId: ig.id,
                  name: ig.name || ig.username || page.name || 'Instagram Account',
                  username: ig.username || ig.id,
                  picture: ig.profile_picture_url || '/icons/platforms/instagram.png',
                });
              }
            }
          } catch {}
        }
      }
    }
  } catch {}

  return accounts;
}

export function renderInstagramOAuthCallbackHtml(
  success: boolean,
  details?: {
    error?: string;
    integrationId?: string;
    accountName?: string;
  }
): string {
  const payload = success
    ? {
        type: 'OAUTH_AUTH_SUCCESS',
        provider: 'instagram',
        integrationId: details?.integrationId || '',
        accountName: details?.accountName || '',
      }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'instagram',
        error: details?.error || 'Instagram authentication failed',
      };

  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Instagram connected successfully. This window will close automatically.'
    : 'Instagram connection did not complete. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SOCIA — Instagram Connection</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #0f1115; color: #f3f4f6; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .card { max-width: 420px; background: #181b22; border: 1px solid #2b303c; border-radius: 12px; padding: 24px; }
      p { margin: 8px 0 0; color: #9ca3af; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <strong>${success ? 'Instagram Connected' : 'Connection Failed'}</strong>
      <p>${statusText}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
            window.close();
            return;
          }
        } catch (e) {}
        window.location.href = '/analytics';
      })();
    </script>
  </body>
</html>`;
}
