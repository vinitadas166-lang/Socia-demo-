import type { NextRequest, NextResponse } from 'next/server';

export const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60; // 1 hour (matches Firebase ID token TTL)

/**
 * Determines whether the incoming request arrived over HTTPS (directly or via reverse proxy).
 * Used to select iframe-compatible SameSite=None; Secure; Partitioned cookies on HTTPS
 * while keeping SameSite=Lax on plain local HTTP (http://127.0.0.1:3000).
 */
export function isSecureRequest(req: NextRequest): boolean {
  const forwardedProto = (req.headers.get('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === 'https';
  }
  return req.nextUrl.protocol === 'https:';
}

export function buildCookieOptions(
  req: NextRequest,
  overrides: {
    httpOnly?: boolean;
    maxAge?: number;
    expires?: Date;
  } = {}
) {
  const isHttps = isSecureRequest(req);
  return {
    path: '/',
    httpOnly: overrides.httpOnly ?? true,
    ...(typeof overrides.maxAge === 'number' ? { maxAge: overrides.maxAge } : {}),
    ...(overrides.expires ? { expires: overrides.expires } : {}),
    ...(isHttps
      ? {
          secure: true,
          sameSite: 'none' as const,
          partitioned: true,
        }
      : {
          secure: false,
          sameSite: 'lax' as const,
        }),
  };
}

/**
 * Sets both HTTP-only Firebase session cookies (`fb_id_token` and `auth`)
 * with cross-origin iframe support (SameSite=None; Secure; Partitioned on HTTPS).
 */
export function setSessionCookies(
  res: NextResponse,
  idToken: string,
  req: NextRequest
): void {
  const options = buildCookieOptions(req, {
    httpOnly: true,
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
  res.cookies.set('fb_id_token', idToken, options);
  res.cookies.set('auth', idToken, options);
}

/**
 * Clears all session-related cookies with matching attributes so browsers
 * remove them reliably in both cross-origin iframes and top-level windows.
 */
export function clearSessionCookies(
  res: NextResponse,
  req: NextRequest
): void {
  const httpOnlyExpired = buildCookieOptions(req, {
    httpOnly: true,
    maxAge: 0,
    expires: new Date(0),
  });
  const clientExpired = buildCookieOptions(req, {
    httpOnly: false,
    maxAge: 0,
    expires: new Date(0),
  });

  res.cookies.set('fb_id_token', '', httpOnlyExpired);
  res.cookies.set('auth', '', httpOnlyExpired);
  res.cookies.set('showorg', '', clientExpired);
  res.cookies.set('impersonate', '', clientExpired);
}

/**
 * Extracts a Firebase ID token from Authorization: Bearer header or HTTP-only session cookies.
 */
export function extractSessionToken(req: NextRequest): string {
  const authHeader = req.headers.get('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return bearer;
    }
  }

  const fbCookie = req.cookies.get('fb_id_token')?.value?.trim();
  if (fbCookie) {
    return fbCookie;
  }

  const authCookie = req.cookies.get('auth')?.value?.trim();
  if (authCookie) {
    return authCookie;
  }

  return '';
}
