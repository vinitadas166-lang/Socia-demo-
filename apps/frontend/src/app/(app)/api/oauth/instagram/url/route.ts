import { NextRequest, NextResponse } from 'next/server';
import { extractSessionToken } from '@gitroom/frontend/lib/auth-cookies';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';
import { verifyFirebaseIdToken } from '@gitroom/frontend/lib/firebase-token-verify';
import {
  buildInstagramAuthorizeUrl,
  createInstagramOAuthState,
  getInstagramOAuthConfig,
  INSTAGRAM_STATE_COOKIE_NAME,
  InstagramAccountMode,
} from '@gitroom/frontend/lib/instagram-oauth';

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
        { error: 'Authentication required to connect Instagram.' },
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

  const rawMode = (request.nextUrl.searchParams.get('mode') || 'instagram').toLowerCase();
  const mode: InstagramAccountMode =
    rawMode === 'standalone' || rawMode === 'instagram-standalone'
      ? 'instagram-standalone'
      : 'instagram';
  const integrationId = request.nextUrl.searchParams.get('integrationId')?.trim() || undefined;

  const config = getInstagramOAuthConfig(mode);
  if (!config.configured) {
    return NextResponse.json(
      {
        configured: false,
        err: true,
        error: `Instagram OAuth credentials are not configured (${config.missingEnvVars.join(', ')}). Add them in Settings > Secrets and register the callback URL in your Meta App Dashboard.`,
        missingEnvVars: config.missingEnvVars,
        redirectUri: config.redirectUri,
        configId: config.configId,
        mode,
      },
      { status: 503 }
    );
  }

  const { state, nonce } = createInstagramOAuthState({
    uid,
    email,
    displayName,
    idToken: token || undefined,
    integrationId,
    mode,
  });

  const url = buildInstagramAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: config.redirectUri,
    configId: config.configId,
    state,
  });

  const response = NextResponse.json({
    configured: true,
    url,
    redirectUri: config.redirectUri,
    configId: config.configId,
    mode,
  });

  response.cookies.set(INSTAGRAM_STATE_COOKIE_NAME, nonce, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/auth/callback',
    maxAge: 600,
  });

  return response;
}
