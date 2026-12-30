import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { internalFetch } from '@gitroom/helpers/utils/internal.fetch';
import acceptLanguage from 'accept-language';
import {
  cookieName,
  headerName,
  languages,
} from '@gitroom/react/translation/i18n.config';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';
import { verifyFirebaseIdToken } from '@gitroom/frontend/lib/firebase-token-verify';
import {
  buildCookieOptions,
  clearSessionCookies,
} from '@gitroom/frontend/lib/auth-cookies';

acceptLanguage.languages(languages);

async function resolveSessionAuth(request: NextRequest): Promise<{
  authenticated: boolean;
  hasStaleCookie: boolean;
}> {
  const rawToken =
    request.cookies.get('fb_id_token')?.value?.trim() ||
    request.cookies.get('auth')?.value?.trim() ||
    '';

  if (!rawToken) {
    return { authenticated: false, hasStaleCookie: false };
  }

  const fbStatus = getFirebaseConfigStatus();
  if (!fbStatus.configured) {
    return { authenticated: true, hasStaleCookie: false };
  }

  try {
    await verifyFirebaseIdToken(rawToken);
    return { authenticated: true, hasStaleCookie: false };
  } catch (err) {
    console.warn('[SOCIA Auth Proxy]', {
      category: 'INVALID_OR_EXPIRED_SESSION_TOKEN',
      pathname: request.nextUrl.pathname,
      reason: err instanceof Error ? err.message : 'Token verification failed',
    });
    return { authenticated: false, hasStaleCookie: true };
  }
}

export async function proxy(request: NextRequest) {
  const nextUrl = request.nextUrl;
  const lng = request.cookies.has(cookieName)
    ? acceptLanguage.get(request.cookies.get(cookieName)?.value || '')
    : acceptLanguage.get(
        request.headers.get('Accept-Language') ||
          request.headers.get('accept-language')
      );

  const requestHeaders = new Headers(request.headers);
  if (lng) {
    requestHeaders.set(headerName, lng);
  }

  const topResponse = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  if (lng) {
    topResponse.headers.set(cookieName, lng);
  }

  // Public asset/share/OAuth consent & callback paths
  if (
    nextUrl.pathname.startsWith('/uploads/') ||
    nextUrl.pathname.startsWith('/p/') ||
    nextUrl.pathname.startsWith('/provider/') ||
    nextUrl.pathname.startsWith('/icons/') ||
    nextUrl.pathname.startsWith('/oauth/authorize') ||
    nextUrl.pathname === '/auth/callback' ||
    nextUrl.pathname === '/auth/callback/'
  ) {
    return topResponse;
  }

  if (
    nextUrl.pathname.startsWith('/integrations/social/') &&
    nextUrl.href.indexOf('state=login') === -1
  ) {
    return topResponse;
  }

  if (nextUrl.pathname.startsWith('/integrations/connect/')) {
    return topResponse;
  }

  // Logout route: clear all session cookies reliably and signal client Firebase sign-out
  if (nextUrl.pathname === '/auth/logout' || nextUrl.pathname.startsWith('/auth/logout/')) {
    const response = NextResponse.redirect(
      new URL('/auth/login?loggedOut=1', nextUrl.href)
    );
    clearSessionCookies(response, request);
    return response;
  }

  if (
    nextUrl.pathname.startsWith('/auth/register') &&
    process.env.DISABLE_REGISTRATION === 'true'
  ) {
    return NextResponse.redirect(new URL('/auth/login', nextUrl.href));
  }

  // Allow Firebase password reset action links to complete even if a session cookie exists
  const isPasswordResetAction =
    nextUrl.pathname.startsWith('/auth/action') &&
    nextUrl.searchParams.get('mode') === 'resetPassword' &&
    nextUrl.searchParams.has('oobCode');

  if (isPasswordResetAction) {
    return topResponse;
  }

  const { authenticated, hasStaleCookie } = await resolveSessionAuth(request);

  if (nextUrl.pathname.startsWith('/modal/') && !authenticated) {
    const res = NextResponse.redirect(
      new URL('/auth/login-required', nextUrl.href)
    );
    if (hasStaleCookie) {
      clearSessionCookies(res, request);
    }
    return res;
  }

  const org = nextUrl.searchParams.get('org');
  const url = new URL(nextUrl).search;
  const dashboardPath = process.env.IS_GENERAL ? '/launches' : '/analytics';

  // Unauthenticated access to protected routes -> redirect to /auth
  if (!nextUrl.pathname.startsWith('/auth') && !authenticated) {
    const providers = ['google', 'settings'];
    const findIndex = providers.find((p) => nextUrl.href.indexOf(p) > -1);
    const additional = !findIndex
      ? ''
      : (url.indexOf('?') > -1 ? '&' : '?') +
        `provider=${(findIndex === 'settings'
          ? process.env.POSTIZ_GENERIC_OAUTH
            ? 'generic'
            : 'github'
          : findIndex
        ).toUpperCase()}`;
    const res = NextResponse.redirect(
      new URL(`/auth${url}${additional}`, nextUrl.href)
    );
    if (hasStaleCookie) {
      clearSessionCookies(res, request);
    }
    return res;
  }

  // Authenticated user hitting /auth* -> redirect directly to dashboard
  if (nextUrl.pathname.startsWith('/auth') && authenticated) {
    return NextResponse.redirect(
      new URL(`${dashboardPath}${url}`, nextUrl.href)
    );
  }

  // Unauthenticated user on /auth*
  if (nextUrl.pathname.startsWith('/auth') && !authenticated) {
    if (org) {
      const redirect = NextResponse.redirect(new URL('/', nextUrl.href));
      redirect.cookies.set(
        'org',
        org,
        buildCookieOptions(request, {
          httpOnly: true,
          expires: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
        })
      );
      if (hasStaleCookie) {
        clearSessionCookies(redirect, request);
      }
      return redirect;
    }
    if (hasStaleCookie) {
      clearSessionCookies(topResponse, request);
    }
    return topResponse;
  }

  try {
    if (org) {
      const { id } = await (
        await internalFetch('/user/join-org', {
          body: JSON.stringify({
            org,
          }),
          method: 'POST',
          headers: { showorg: '' },
        })
      ).json();
      const redirect = NextResponse.redirect(
        new URL('/?added=true', nextUrl.href)
      );
      if (id) {
        redirect.cookies.set(
          'showorg',
          id,
          buildCookieOptions(request, {
            httpOnly: false,
            expires: new Date(Date.now() + 1000 * 60 * 60 * 24 * 365),
          })
        );
      }
      return redirect;
    }

    if (nextUrl.pathname === '/') {
      return NextResponse.redirect(new URL(dashboardPath, nextUrl.href));
    }

    return topResponse;
  } catch (err) {
    console.error('Auth proxy error:', err);
    return NextResponse.redirect(new URL('/auth/logout', nextUrl.href));
  }
}

export const config = {
  matcher: '/((?!api/|_next/|_static/|_vercel|[\\w-]+\\.\\w+).*)',
};