import crypto from 'node:crypto';

/**
 * LinkedIn OAuth 2.0 server-side helper for SOCIA (Next.js App Router).
 *
 * Security & AI Studio iframe invariants:
 * - redirect_uri is derived exclusively from process.env['APP_URL'] (never req.headers.host).
 * - Single-use CSRF `state` is bound to SHA-256 of an HttpOnly; Secure; SameSite=None
 *   (unpartitioned) `oauth_state_nonce` cookie in a bounded `globalThis` TTL Map.
 * - OAuth access/refresh tokens stay strictly server-side and are NEVER sent in postMessage
 *   or browser-facing API responses.
 */

export const LINKEDIN_STATE_COOKIE_NAME = 'oauth_state_nonce';
const LINKEDIN_AUTHORIZE_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const LINKEDIN_TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const LINKEDIN_API_VERSION = '202502';
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;

export type LinkedinAccountMode = 'personal' | 'organization';

export interface PendingLinkedinOAuthState {
  nonceHash: string;
  uid: string;
  email: string;
  displayName?: string;
  idToken?: string;
  integrationId?: string;
  mode: LinkedinAccountMode;
  expiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __sociaLinkedinPendingStates?: Map<string, PendingLinkedinOAuthState>;
};

const pendingStates = (globalOAuthStore.__sociaLinkedinPendingStates ??= new Map());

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

export function getLinkedinRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

export function getLinkedinOAuthConfig(mode: LinkedinAccountMode = 'personal'): {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  missingEnvVars: string[];
} {
  const clientId = (process.env['LINKEDIN_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['LINKEDIN_CLIENT_SECRET'] || '').trim();
  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push('LINKEDIN_CLIENT_ID');
  if (!clientSecret) missingEnvVars.push('LINKEDIN_CLIENT_SECRET');

  const customScopes = (process.env['LINKEDIN_SCOPES'] || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // LinkedIn rejects authorization with `unauthorized_scope_error` if any requested
  // scope is not enabled on the Developer App. Default personal flow uses standard
  // Sign In with LinkedIn using OpenID Connect + Share on LinkedIn scopes;
  // organization mode requests Community Management / Organization scopes.
  const defaultScopes =
    mode === 'organization'
      ? [
          'openid',
          'profile',
          'email',
          'w_member_social',
          'r_organization_social',
          'rw_organization_admin',
          'w_organization_social',
        ]
      : ['openid', 'profile', 'email', 'w_member_social'];

  const scopes = customScopes.length > 0 ? customScopes : defaultScopes;

  return {
    configured: missingEnvVars.length === 0,
    clientId,
    clientSecret,
    redirectUri: getLinkedinRedirectUri(),
    scopes,
    missingEnvVars,
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createLinkedinOAuthState(context: {
  uid: string;
  email: string;
  displayName?: string;
  idToken?: string;
  integrationId?: string;
  mode: LinkedinAccountMode;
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

export function consumeLinkedinOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): PendingLinkedinOAuthState | null {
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

export function buildLinkedinAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  scopes: string[];
  state: string;
}): string {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    state: params.state,
    scope: params.scopes.join(' '),
  });
  return `${LINKEDIN_AUTHORIZE_URL}?${query.toString()}`;
}

export interface LinkedinTokenResponse {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  refreshTokenExpiresIn?: number;
  scopes: string[];
}

export async function exchangeLinkedinAuthCode(
  code: string
): Promise<LinkedinTokenResponse> {
  const config = getLinkedinOAuthConfig();
  if (!config.configured) {
    throw new Error(
      `LinkedIn OAuth is not configured. Missing: ${config.missingEnvVars.join(', ')}`
    );
  }

  const res = await fetch(LINKEDIN_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }),
    cache: 'no-store',
  });

  const payload = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    refresh_token_expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !payload.access_token) {
    const reason =
      payload.error_description ||
      payload.error ||
      `LinkedIn token exchange failed (HTTP ${res.status})`;
    throw new Error(reason);
  }

  const scopes = String(payload.scope || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    accessToken: payload.access_token,
    expiresIn: Number(payload.expires_in) || 5184000, // LinkedIn default 60 days
    refreshToken: payload.refresh_token || undefined,
    refreshTokenExpiresIn: Number(payload.refresh_token_expires_in) || undefined,
    scopes,
  };
}

export async function refreshLinkedinAccessToken(
  refreshToken: string
): Promise<LinkedinTokenResponse> {
  const config = getLinkedinOAuthConfig();
  if (!config.configured) {
    throw new Error(
      `LinkedIn OAuth is not configured. Missing: ${config.missingEnvVars.join(', ')}`
    );
  }

  const res = await fetch(LINKEDIN_TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
    }),
    cache: 'no-store',
  });

  const payload = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    refresh_token_expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !payload.access_token) {
    const reason =
      payload.error_description ||
      payload.error ||
      `LinkedIn token refresh failed (HTTP ${res.status})`;
    throw new Error(reason);
  }

  const scopes = String(payload.scope || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    accessToken: payload.access_token,
    expiresIn: Number(payload.expires_in) || 5184000,
    refreshToken: payload.refresh_token || refreshToken,
    refreshTokenExpiresIn: Number(payload.refresh_token_expires_in) || undefined,
    scopes,
  };
}

export interface LinkedinMemberProfile {
  id: string;
  memberUrn: string;
  name: string;
  email?: string;
  picture: string;
  vanityName?: string;
}

export async function fetchLinkedinProfile(
  accessToken: string
): Promise<LinkedinMemberProfile> {
  const userInfoRes = await fetch('https://api.linkedin.com/v2/userinfo', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!userInfoRes.ok) {
    const text = await userInfoRes.text().catch(() => '');
    throw new Error(
      `Failed to fetch LinkedIn profile (HTTP ${userInfoRes.status})${text ? `: ${text.slice(0, 180)}` : ''}`
    );
  }

  const info = (await userInfoRes.json()) as {
    sub?: string;
    name?: string;
    given_name?: string;
    family_name?: string;
    email?: string;
    picture?: string;
  };

  if (!info.sub) {
    throw new Error('LinkedIn userinfo response did not include a member identifier.');
  }

  // Optional vanityName lookup (only succeeds when r_basicprofile is granted)
  let vanityName: string | undefined;
  try {
    const meRes = await fetch('https://api.linkedin.com/v2/me', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });
    if (meRes.ok) {
      const me = (await meRes.json()) as { vanityName?: string };
      if (me?.vanityName) {
        vanityName = me.vanityName;
      }
    }
  } catch {
    // Non-fatal: OpenID userinfo already provides member ID and display name
  }

  const fullName =
    info.name?.trim() ||
    [info.given_name, info.family_name].filter(Boolean).join(' ').trim() ||
    'LinkedIn Member';

  return {
    id: info.sub,
    memberUrn: `urn:li:person:${info.sub}`,
    name: fullName,
    email: info.email,
    picture: info.picture || '/icons/platforms/linkedin.png',
    vanityName,
  };
}

export interface LinkedinOrganizationSummary {
  id: string;
  organizationUrn: string;
  name: string;
  vanityName?: string;
  picture: string;
}

export async function fetchLinkedinOrganizations(
  accessToken: string
): Promise<{
  organizations: LinkedinOrganizationSummary[];
  permissionDenied: boolean;
}> {
  try {
    const res = await fetch(
      'https://api.linkedin.com/v2/organizationalEntityAcls?q=roleAssignee&state=APPROVED&projection=(elements*(role,organizationalTarget~(localizedName,vanityName,logoV2(original~:playableStreams))))',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Restli-Protocol-Version': '2.0.0',
          'LinkedIn-Version': LINKEDIN_API_VERSION,
          Accept: 'application/json',
        },
        cache: 'no-store',
      }
    );

    if (res.status === 401 || res.status === 403) {
      return { organizations: [], permissionDenied: true };
    }
    if (!res.ok) {
      return { organizations: [], permissionDenied: false };
    }

    const data = (await res.json()) as { elements?: any[] };
    const orgs: LinkedinOrganizationSummary[] = (data.elements || [])
      .filter(
        (el: any) =>
          el?.['organizationalTarget~'] &&
          ['ADMINISTRATOR', 'CONTENT_ADMINISTRATOR', 'DIRECT_SPONSORED_CONTENT_POSTER'].includes(
            el.role
          )
      )
      .map((el: any) => {
        const urn = String(el.organizationalTarget || '');
        const orgId = urn.split(':').pop() || '';
        const target = el['organizationalTarget~'];
        const logoUrl =
          target?.logoV2?.['original~']?.elements?.[0]?.identifiers?.[0]?.identifier ||
          '/icons/platforms/linkedin-page.png';
        return {
          id: orgId,
          organizationUrn: urn || `urn:li:organization:${orgId}`,
          name: target?.localizedName || `LinkedIn Page ${orgId}`,
          vanityName: target?.vanityName,
          picture: logoUrl,
        };
      })
      .filter((o: LinkedinOrganizationSummary) => /^\d+$/.test(o.id));

    return { organizations: orgs, permissionDenied: false };
  } catch {
    return { organizations: [], permissionDenied: false };
  }
}

export function renderLinkedinOAuthCallbackHtml(
  success: boolean,
  details?: {
    error?: string;
    integrationId?: string;
    accountName?: string;
    accountType?: LinkedinAccountMode;
  }
): string {
  const payload = success
    ? {
        type: 'OAUTH_AUTH_SUCCESS',
        provider: 'linkedin',
        integrationId: details?.integrationId || '',
        accountName: details?.accountName || '',
        accountType: details?.accountType || 'personal',
      }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'linkedin',
        error: details?.error || 'LinkedIn authentication failed',
      };

  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'LinkedIn connected successfully. This window will close automatically.'
    : 'LinkedIn connection did not complete. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SOCIA — LinkedIn Connection</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #0f1115; color: #f3f4f6; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .card { max-width: 420px; background: #181b22; border: 1px solid #2b303c; border-radius: 12px; padding: 24px; }
      p { margin: 8px 0 0; color: #9ca3af; font-size: 14px; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <strong>${success ? 'LinkedIn Connected' : 'Connection Failed'}</strong>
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
