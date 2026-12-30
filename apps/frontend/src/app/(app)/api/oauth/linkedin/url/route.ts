import { NextRequest, NextResponse } from 'next/server';
import { extractSessionToken } from '@gitroom/frontend/lib/auth-cookies';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';
import { verifyFirebaseIdToken } from '@gitroom/frontend/lib/firebase-token-verify';
import {
  buildLinkedinAuthorizeUrl,
  createLinkedinOAuthState,
  getLinkedinOAuthConfig,
  LINKEDIN_STATE_COOKIE_NAME,
  LinkedinAccountMode,
} from '@gitroom/frontend/lib/linkedin-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = extractSessionToken(request);
  const fbStatus = getFirebaseConfigStatus();

  let uid = 'user-local-1';
  let email = 'demo@socia.app';
  let displayName: string | undefined;

  if (fbStatus.configured) {
    if (!token) {
      return NextResponse.json(
        { error: 'Authentication required to connect LinkedIn.' },
        { status: 401 }
      );
    }
    try {
      const verified = await verifyFirebaseIdToken(token);
      uid = verified.uid;
      email = verified.email || 'user@socia.app';
    } catch {
      return NextResponse.json(
        { error: 'Invalid or expired Firebase session. Please sign in again.' },
        { status: 401 }
      );
    }
  }

  const rawMode = (request.nextUrl.searchParams.get('mode') || 'personal').toLowerCase();
  const mode: LinkedinAccountMode =
    rawMode === 'organization' || rawMode === 'page' || rawMode === 'linkedin-page'
      ? 'organization'
      : 'personal';
  const integrationId = request.nextUrl.searchParams.get('integrationId')?.trim() || undefined;

  const config = getLinkedinOAuthConfig(mode);
  if (!config.configured) {
    return NextResponse.json(
      {
        configured: false,
        err: true,
        error: `LinkedIn OAuth credentials are not configured (${config.missingEnvVars.join(', ')}). Add them in Settings > Secrets and register the callback URL in your LinkedIn Developer App.`,
        missingEnvVars: config.missingEnvVars,
        redirectUri: config.redirectUri,
        scopes: config.scopes,
        mode,
      },
      { status: 503 }
    );
  }

  const { state, nonce } = createLinkedinOAuthState({
    uid,
    email,
    displayName,
    idToken: token || undefined,
    integrationId,
    mode,
  });

  const url = buildLinkedinAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    scopes: config.scopes,
    state,
  });

  const response = NextResponse.json({
    configured: true,
    url,
    redirectUri: config.redirectUri,
    scopes: config.scopes,
    mode,
  });

  // Unpartitioned HttpOnly; Secure; SameSite=None cookie scoped to /auth/callback
  // so the popup can send it back when LinkedIn redirects to /auth/callback.
  response.cookies.set(LINKEDIN_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
