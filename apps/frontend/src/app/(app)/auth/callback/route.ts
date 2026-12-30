import { NextRequest, NextResponse } from 'next/server';
import {
  consumeLinkedinOAuthState,
  exchangeLinkedinAuthCode,
  fetchLinkedinOrganizations,
  fetchLinkedinProfile,
  LINKEDIN_STATE_COOKIE_NAME,
  renderLinkedinOAuthCallbackHtml,
} from '@gitroom/frontend/lib/linkedin-oauth';
import {
  consumeInstagramOAuthState,
  exchangeInstagramAuthCode,
  fetchInstagramAccounts,
  INSTAGRAM_STATE_COOKIE_NAME,
  renderInstagramOAuthCallbackHtml,
} from '@gitroom/frontend/lib/instagram-oauth';
import {
  loadWorkspace,
  saveWorkspace,
  WorkspaceIntegration,
} from '@gitroom/frontend/lib/workspace-store';
import { upsertSocialAccountInFirestore } from '@gitroom/frontend/lib/firestore-analytics';
import { syncLinkedinChannelAnalytics } from '@gitroom/frontend/lib/linkedin-analytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code') ?? undefined;
  const state = request.nextUrl.searchParams.get('state') ?? undefined;
  const oauthError = request.nextUrl.searchParams.get('error') ?? undefined;
  const oauthErrorDesc =
    request.nextUrl.searchParams.get('error_description') ?? undefined;

  const linkedinNonce = request.cookies.get(LINKEDIN_STATE_COOKIE_NAME)?.value;
  const instagramNonce = request.cookies.get(INSTAGRAM_STATE_COOKIE_NAME)?.value;

  const clearStateCookies = (resp: NextResponse) => {
    resp.cookies.set(LINKEDIN_STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 0,
    });
    resp.cookies.set(INSTAGRAM_STATE_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 0,
    });
    return resp;
  };

  if (oauthError) {
    return clearStateCookies(
      new NextResponse(
        renderLinkedinOAuthCallbackHtml(false, {
          error: oauthErrorDesc || oauthError,
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }
      )
    );
  }

  // 1. Try consuming as LinkedIn state
  const linkedinPending = consumeLinkedinOAuthState(state, linkedinNonce);
  if (linkedinPending) {
    try {
      if (!code) throw new Error('Missing authorization code');
      const tokenRes = await exchangeLinkedinAuthCode(code);
      const nowMs = Date.now();
      const expiresAtIso = new Date(nowMs + tokenRes.expiresIn * 1000).toISOString();
      const refreshExpiresAtIso = tokenRes.refreshTokenExpiresIn
        ? new Date(nowMs + tokenRes.refreshTokenExpiresIn * 1000).toISOString()
        : undefined;

      const profile = await fetchLinkedinProfile(tokenRes.accessToken);
      let primaryOrg = null as {
        id: string;
        organizationUrn: string;
        name: string;
        vanityName?: string;
        picture: string;
      } | null;

      const hasOrgScope =
        linkedinPending.mode === 'organization' ||
        tokenRes.scopes.some((s) => s.includes('organization'));

      if (hasOrgScope) {
        const orgsRes = await fetchLinkedinOrganizations(tokenRes.accessToken);
        if (orgsRes.organizations.length > 0) {
          primaryOrg = orgsRes.organizations[0];
        }
      }

      const ws = loadWorkspace({
        uid: linkedinPending.uid,
        email: linkedinPending.email,
        displayName: linkedinPending.displayName,
      });

      const isOrganization = Boolean(primaryOrg);
      const targetIdentifier = isOrganization ? 'linkedin-page' : 'linkedin';
      const targetInternalId = isOrganization ? primaryOrg!.id : profile.id;
      const targetName = isOrganization ? primaryOrg!.name : profile.name;
      const targetHandle = isOrganization
        ? primaryOrg!.vanityName || primaryOrg!.name
        : profile.vanityName || profile.email || profile.name;
      const targetPicture = isOrganization ? primaryOrg!.picture : profile.picture;

      let existing =
        (linkedinPending.integrationId
          ? ws.integrations.find((i) => i.id === linkedinPending.integrationId)
          : undefined) ||
        ws.integrations.find(
          (i) =>
            (i.identifier === 'linkedin' || i.identifier === 'linkedin-page') &&
            i.internalId === targetInternalId
        ) ||
        ws.integrations.find(
          (i) => i.id === 'int-linkedin-1' && !i.oauth?.accessToken
        );

      const oauthPayload = {
        provider: targetIdentifier as 'linkedin' | 'linkedin-page',
        accountType: (isOrganization ? 'organization' : 'personal') as 'personal' | 'organization',
        accessToken: tokenRes.accessToken,
        refreshToken: tokenRes.refreshToken,
        expiresAt: expiresAtIso,
        refreshTokenExpiresAt: refreshExpiresAtIso,
        scopes: tokenRes.scopes,
        memberId: profile.id,
        memberUrn: profile.memberUrn,
        organizationId: primaryOrg?.id,
        organizationUrn: primaryOrg?.organizationUrn,
        vanityName: targetHandle,
        email: profile.email,
        connectedAt: existing?.oauth?.connectedAt || new Date(nowMs).toISOString(),
        lastRefreshedAt: new Date(nowMs).toISOString(),
        status: 'connected' as const,
        lastError: undefined,
      };

      if (existing) {
        existing.name = targetName;
        existing.originalName = targetName;
        existing.identifier = targetIdentifier;
        existing.providerIdentifier = targetIdentifier;
        existing.internalId = targetInternalId;
        existing.picture = targetPicture;
        existing.profile = targetHandle;
        existing.display = targetName;
        existing.disabled = false;
        existing.inBetweenSteps = false;
        existing.refreshNeeded = false;
        existing.analyticsDays = [7, 30, 90];
        existing.oauth = oauthPayload as any;
      } else {
        const created: WorkspaceIntegration = {
          id: `int-li-${targetInternalId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
          internalId: targetInternalId,
          organizationId: ws.profile.orgId,
          name: targetName,
          originalName: targetName,
          picture: targetPicture,
          providerIdentifier: targetIdentifier,
          identifier: targetIdentifier,
          type: 'social',
          profile: targetHandle,
          display: targetName,
          disabled: false,
          inBetweenSteps: false,
          refreshNeeded: false,
          postingTimes: JSON.stringify([{ time: 600 }, { time: 900 }]),
          time: [{ time: 600 }, { time: 900 }],
          analyticsDays: [7, 30, 90],
          changeNickName: true,
          changeProfilePicture: false,
          additionalSettings: '[]',
          customer: null,
          oauth: oauthPayload as any,
        };
        ws.integrations.push(created);
        existing = created;
      }

      ws.posts = ws.posts.map((post) =>
        post.integrationId === existing!.id ? { ...post, integration: existing! } : post
      );
      saveWorkspace(ws);

      if (linkedinPending.idToken) {
        await upsertSocialAccountInFirestore(linkedinPending.idToken, linkedinPending.uid, {
          integrationId: existing.id,
          provider: targetIdentifier,
          handle: targetName,
          disabled: false,
        });

        await syncLinkedinChannelAnalytics({
          ws,
          integration: existing,
          idToken: linkedinPending.idToken,
          force: true,
          days: 90,
        }).catch(() => {});
      }

      return clearStateCookies(
        new NextResponse(
          renderLinkedinOAuthCallbackHtml(true, {
            integrationId: existing.id,
            accountName: existing.name,
            accountType: isOrganization ? 'organization' : 'personal',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        )
      );
    } catch (err: any) {
      console.error('[SOCIA LinkedIn OAuth Callback Error]', err);
      return clearStateCookies(
        new NextResponse(
          renderLinkedinOAuthCallbackHtml(false, {
            error: err instanceof Error ? err.message : 'LinkedIn token exchange failed.',
          }),
          {
            status: 500,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        )
      );
    }
  }

  // 2. Try consuming as Instagram state
  const instagramPending = consumeInstagramOAuthState(state, instagramNonce);
  if (instagramPending) {
    try {
      if (!code) throw new Error('Missing authorization code');
      const tokenRes = await exchangeInstagramAuthCode(code);
      const nowMs = Date.now();
      const expiresAtIso = new Date(nowMs + tokenRes.expiresIn * 1000).toISOString();

      const igAccounts = await fetchInstagramAccounts(tokenRes.accessToken);
      const primaryIg = igAccounts[0] || {
        id: 'ig-user-1',
        instagramBusinessId: 'ig-bus-1',
        name: instagramPending.displayName || 'Instagram Account',
        username: instagramPending.email || 'instagram_user',
        picture: '/icons/platforms/instagram.png',
      };

      const ws = loadWorkspace({
        uid: instagramPending.uid,
        email: instagramPending.email,
        displayName: instagramPending.displayName,
      });

      const targetIdentifier = instagramPending.mode;
      const targetInternalId = primaryIg.instagramBusinessId;
      const targetName = primaryIg.name;
      const targetHandle = primaryIg.username;
      const targetPicture = primaryIg.picture;

      let existing =
        (instagramPending.integrationId
          ? ws.integrations.find((i) => i.id === instagramPending.integrationId)
          : undefined) ||
        ws.integrations.find(
          (i) =>
            (i.identifier === 'instagram' || i.identifier === 'instagram-standalone') &&
            i.internalId === targetInternalId
        ) ||
        ws.integrations.find(
          (i) => (i.id === 'int-instagram-1' || i.id === 'instagram') && !i.oauth?.accessToken
        );

      const oauthPayload = {
        provider: targetIdentifier as any,
        accountType: 'business' as const,
        accessToken: tokenRes.accessToken,
        expiresAt: expiresAtIso,
        scopes: tokenRes.scopes,
        pageId: primaryIg.id,
        instagramBusinessId: primaryIg.instagramBusinessId,
        vanityName: targetHandle,
        email: instagramPending.email,
        connectedAt: existing?.oauth?.connectedAt || new Date(nowMs).toISOString(),
        lastRefreshedAt: new Date(nowMs).toISOString(),
        status: 'connected' as const,
        lastError: undefined,
      };

      if (existing) {
        existing.name = targetName;
        existing.originalName = targetName;
        existing.identifier = targetIdentifier;
        existing.providerIdentifier = targetIdentifier;
        existing.internalId = targetInternalId;
        existing.picture = targetPicture;
        existing.profile = targetHandle;
        existing.display = targetName;
        existing.disabled = false;
        existing.inBetweenSteps = false;
        existing.refreshNeeded = false;
        existing.analyticsDays = [7, 30, 90];
        existing.oauth = oauthPayload as any;
      } else {
        const created: WorkspaceIntegration = {
          id: `int-ig-${targetInternalId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)}`,
          internalId: targetInternalId,
          organizationId: ws.profile.orgId,
          name: targetName,
          originalName: targetName,
          picture: targetPicture,
          providerIdentifier: targetIdentifier,
          identifier: targetIdentifier,
          type: 'social',
          profile: targetHandle,
          display: targetName,
          disabled: false,
          inBetweenSteps: false,
          refreshNeeded: false,
          postingTimes: JSON.stringify([{ time: 600 }, { time: 900 }]),
          time: [{ time: 600 }, { time: 900 }],
          analyticsDays: [7, 30, 90],
          changeNickName: true,
          changeProfilePicture: false,
          additionalSettings: '[]',
          customer: null,
          oauth: oauthPayload as any,
        };
        ws.integrations.push(created);
        existing = created;
      }

      ws.posts = ws.posts.map((post) =>
        post.integrationId === existing!.id ? { ...post, integration: existing! } : post
      );
      saveWorkspace(ws);

      if (instagramPending.idToken) {
        await upsertSocialAccountInFirestore(instagramPending.idToken, instagramPending.uid, {
          integrationId: existing.id,
          provider: targetIdentifier,
          handle: targetName,
          disabled: false,
        });
      }

      return clearStateCookies(
        new NextResponse(
          renderInstagramOAuthCallbackHtml(true, {
            integrationId: existing.id,
            accountName: existing.name,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        )
      );
    } catch (err: any) {
      console.error('[SOCIA Instagram OAuth Callback Error]', err);
      return clearStateCookies(
        new NextResponse(
          renderInstagramOAuthCallbackHtml(false, {
            error: err instanceof Error ? err.message : 'Instagram token exchange failed.',
          }),
          {
            status: 500,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        )
      );
    }
  }

  // Fallback if neither matches
  return clearStateCookies(
    new NextResponse(
      renderLinkedinOAuthCallbackHtml(false, {
        error: 'Invalid or expired OAuth state. Please start the connection again.',
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }
    )
  );
}
