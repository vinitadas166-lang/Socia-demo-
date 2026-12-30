import crypto from 'crypto';
import fs from 'fs';
import nodePath from 'path';
import { NextRequest, NextResponse } from 'next/server';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  getFirebaseApp,
  getFirebaseAuth,
  getFirebaseConfigStatus,
  getFirestoreDb,
} from '@gitroom/frontend/lib/firebase';
import {
  verifyFirebaseIdToken,
  VerifiedFirebaseToken,
} from '@gitroom/frontend/lib/firebase-token-verify';
import {
  clearSessionCookies,
  extractSessionToken,
  setSessionCookies,
} from '@gitroom/frontend/lib/auth-cookies';
import {
  deleteWorkspace,
  generateApiKey,
  getUploadRootDir,
  invalidateVerifiedToken,
  isSafeWebhookUrl,
  loadWorkspace,
  sanitizeIntegrationForClient,
  sanitizeUidSegment,
  saveWorkspace,
  syncEmailSettingsToFirestore,
  syncUserProfileToFirestore,
  WorkspaceData,
  WorkspaceIntegration,
  WorkspaceMedia,
  WorkspacePost,
} from '@gitroom/frontend/lib/workspace-store';
import {
  buildLinkedinAuthorizeUrl,
  createLinkedinOAuthState,
  getLinkedinOAuthConfig,
  LINKEDIN_STATE_COOKIE_NAME,
  LinkedinAccountMode,
} from '@gitroom/frontend/lib/linkedin-oauth';
import {
  getChannelAnalyticsPayload,
  getChannelTopPosts,
  syncLinkedinChannelAnalytics,
} from '@gitroom/frontend/lib/linkedin-analytics';
import { PROVIDER_CONFIGS } from '@gitroom/frontend/lib/provider-configs';

dayjs.extend(utc);

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

const ALLOWED_UPLOAD_MIME_EXT: Record<string, { ext: string; type: 'image' | 'video' }> = {
  'image/jpeg': { ext: '.jpg', type: 'image' },
  'image/jpg': { ext: '.jpg', type: 'image' },
  'image/png': { ext: '.png', type: 'image' },
  'image/gif': { ext: '.gif', type: 'image' },
  'image/webp': { ext: '.webp', type: 'image' },
  'image/avif': { ext: '.avif', type: 'image' },
  'video/mp4': { ext: '.mp4', type: 'video' },
  'video/webm': { ext: '.webm', type: 'video' },
  'video/quicktime': { ext: '.mov', type: 'video' },
};

const EXT_FALLBACK_TYPE: Record<string, { mime: string; type: 'image' | 'video' }> = {
  '.jpg': { mime: 'image/jpeg', type: 'image' },
  '.jpeg': { mime: 'image/jpeg', type: 'image' },
  '.png': { mime: 'image/png', type: 'image' },
  '.gif': { mime: 'image/gif', type: 'image' },
  '.webp': { mime: 'image/webp', type: 'image' },
  '.avif': { mime: 'image/avif', type: 'image' },
  '.mp4': { mime: 'video/mp4', type: 'video' },
  '.webm': { mime: 'video/webm', type: 'video' },
  '.mov': { mime: 'video/quicktime', type: 'video' },
};

function ok(data: any, headers?: Record<string, string>) {
  return NextResponse.json(data, { status: 200, headers });
}

function safeParseJson<T>(value: string | undefined | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function stripHtml(html: string): string {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUtcDate(input?: string | null): string {
  if (!input || typeof input !== 'string') {
    return new Date().toISOString();
  }
  const trimmed = input.trim();
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed);
  const parsed = hasZone ? dayjs(trimmed) : dayjs.utc(trimmed);
  if (!parsed.isValid()) {
    return new Date().toISOString();
  }
  return parsed.utc().toISOString();
}

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function syncIntegrationRefs(ws: WorkspaceData, updated: WorkspaceIntegration) {
  ws.posts = ws.posts.map((post) =>
    post.integrationId === updated.id ? { ...post, integration: updated } : post
  );
}

function getWorkspaceForVerified(
  verified: VerifiedFirebaseToken,
  preferredName?: string
): WorkspaceData {
  const ws = loadWorkspace({
    uid: verified.uid,
    email: verified.email || 'user@socia.app',
    displayName: preferredName,
  });
  if (preferredName && preferredName.trim() && ws.profile.name !== preferredName.trim()) {
    ws.profile.name = preferredName.trim();
    saveWorkspace(ws);
  }
  return ws;
}

function getLocalFallbackWorkspace(): WorkspaceData {
  return loadWorkspace({
    uid: 'user-local-1',
    email: 'demo@socia.app',
    displayName: 'Demo User',
  });
}

function hydratePostForEditor(posts: WorkspacePost[], fallbackIntegrationId?: string) {
  const hydratedPosts = posts.map((p) => ({
    ...p,
    image: safeParseJson<any[]>(p.image, []),
    integrationPicture: p.integration?.picture || '',
  }));
  return {
    group: posts[0]?.group || '',
    posts: hydratedPosts,
    integration: posts[0]?.integration?.id || fallbackIntegrationId || '',
    integrationPicture: posts[0]?.integration?.picture || '',
    settings: safeParseJson<Record<string, any>>(posts[0]?.settings, {}),
    siblings: [],
  };
}

async function readBody(req: NextRequest): Promise<any> {
  try {
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return await req.json();
    }
    const text = await req.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  } catch {
    return {};
  }
}

async function runFirestoreRestHealthCheck(
  projectId: string,
  uid: string,
  idToken: string
): Promise<{
  connected: boolean;
  path: string;
  writeStatus: number;
  readStatus: number | null;
  isolationTest: {
    path: string;
    httpStatus: number;
    blocked: boolean;
    error?: string;
  };
  error?: string;
}> {
  const path = `healthChecks/${uid}`;
  const docName = `projects/${projectId}/databases/(default)/documents/healthChecks/${uid}`;
  const unauthorizedPath = 'healthChecks/unauthorized-test-uid';
  const unauthorizedUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${unauthorizedPath}`;

  const runIsolationRead = async () => {
    const isoResp = await fetch(unauthorizedUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });
    const isoBody = await isoResp.json().catch(() => ({}));
    return {
      path: unauthorizedPath,
      httpStatus: isoResp.status,
      blocked: isoResp.status === 403,
      ...(isoBody?.error?.message ? { error: isoBody.error.message } : {}),
    };
  };

  const commitUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:commit`;
  const writeResp = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              uid: { stringValue: uid },
              status: { stringValue: 'ok' },
            },
          },
          updateTransforms: [
            {
              fieldPath: 'checkedAt',
              setToServerValue: 'REQUEST_TIME',
            },
          ],
        },
      ],
    }),
    cache: 'no-store',
  });

  if (!writeResp.ok) {
    const errBody = await writeResp.json().catch(() => ({}));
    const msg =
      errBody?.error?.message ||
      `Firestore write failed with HTTP ${writeResp.status}.`;
    const isolationTest = await runIsolationRead();
    return {
      connected: false,
      path,
      writeStatus: writeResp.status,
      readStatus: null,
      isolationTest,
      error: msg,
    };
  }

  const readUrl = `https://firestore.googleapis.com/v1/${docName}`;
  const readResp = await fetch(readUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    cache: 'no-store',
  });

  const isolationTest = await runIsolationRead();

  if (!readResp.ok) {
    const errBody = await readResp.json().catch(() => ({}));
    const msg =
      errBody?.error?.message ||
      `Firestore read failed with HTTP ${readResp.status}.`;
    return {
      connected: false,
      path,
      writeStatus: writeResp.status,
      readStatus: readResp.status,
      isolationTest,
      error: msg,
    };
  }

  return {
    connected: true,
    path,
    writeStatus: writeResp.status,
    readStatus: readResp.status,
    isolationTest,
  };
}

async function handle(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const route = '/' + (path || []).join('/');
  const method = req.method.toUpperCase();

  if (route === '/auth/refresh-token' && method === 'POST') {
    const authHeader = req.headers.get('authorization') || '';
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (!bearerToken) {
      return NextResponse.json(
        { ok: false, error: 'Missing Authorization Bearer token.' },
        { status: 401 }
      );
    }

    try {
      const verified = await verifyFirebaseIdToken(bearerToken);
      const profile = getWorkspaceForVerified(verified).profile;

      const res = NextResponse.json(
        {
          ok: true,
          uid: verified.uid,
          email: profile.email,
          emailVerified: verified.emailVerified,
        },
        { status: 200 }
      );
      setSessionCookies(res, bearerToken, req);
      return res;
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error:
            err instanceof Error ? err.message : 'Invalid Firebase ID token.',
        },
        { status: 401 }
      );
    }
  }

  if (route === '/firebase/health') {
    const status = getFirebaseConfigStatus();
    const app = getFirebaseApp();
    const auth = getFirebaseAuth();
    const db = getFirestoreDb();

    const basePayload = {
      configured: status.configured,
      projectId: status.projectId,
      missingVars: status.missingVars,
      envPresence: {
        NEXT_PUBLIC_FIREBASE_API_KEY: !!process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
        NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: !!process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
        NEXT_PUBLIC_FIREBASE_PROJECT_ID: !!process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: !!process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
        NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: !!process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
        NEXT_PUBLIC_FIREBASE_APP_ID: !!process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      },
      firebaseInitialized: !!app,
      authInitialized: !!auth,
      firestoreInitialized: !!db,
    };

    if (!status.configured || !status.projectId || !app || !auth || !db) {
      return NextResponse.json(
        {
          ...basePayload,
          authenticated: false,
          emailVerified: false,
          firestoreTest: {
            connected: false,
            authenticated: false,
            emailVerified: false,
            missingVars: status.missingVars,
            error: `Firebase is not configured. Missing: ${status.missingVars.join(', ')}`,
          },
        },
        { status: 503 }
      );
    }

    const idToken = extractSessionToken(req);

    if (!idToken) {
      return NextResponse.json(
        {
          ...basePayload,
          authenticated: false,
          emailVerified: false,
          firestoreTest: {
            connected: false,
            authenticated: false,
            emailVerified: false,
            requiresAuth: true,
            missingVars: [],
            error:
              'Authentication required. Provide an authenticated Firebase ID token via Authorization: Bearer <token> or sign in first.',
          },
        },
        { status: 401 }
      );
    }

    let verified;
    try {
      verified = await verifyFirebaseIdToken(idToken);
    } catch (err) {
      return NextResponse.json(
        {
          ...basePayload,
          authenticated: false,
          emailVerified: false,
          firestoreTest: {
            connected: false,
            authenticated: false,
            emailVerified: false,
            requiresAuth: true,
            missingVars: [],
            error: err instanceof Error ? err.message : String(err),
          },
        },
        { status: 401 }
      );
    }

    const restTest = await runFirestoreRestHealthCheck(
      status.projectId,
      verified.uid,
      idToken
    );

    return NextResponse.json(
      {
        ...basePayload,
        authenticated: true,
        emailVerified: verified.emailVerified,
        uid: verified.uid,
        firestoreTest: {
          connected: restTest.connected,
          authenticated: true,
          emailVerified: verified.emailVerified,
          uid: verified.uid,
          path: restTest.path,
          writeStatus: restTest.writeStatus,
          readStatus: restTest.readStatus,
          isolationTest: restTest.isolationTest,
          missingVars: [],
          ...(restTest.error ? { error: restTest.error } : {}),
        },
      },
      { status: restTest.connected ? 200 : 503 }
    );
  }

  // Public Auth & Public Preview endpoints
  if (route === '/auth/can-register') {
    return ok({ register: true });
  }

  if (route === '/auth/register' && method === 'POST') {
    const body = await readBody(req);
    const fbStatus = getFirebaseConfigStatus();

    if (fbStatus.configured) {
      const authHeader = req.headers.get('authorization') || '';
      const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const idToken =
        bearerToken ||
        (typeof body?.firebaseIdToken === 'string'
          ? body.firebaseIdToken.trim()
          : '');

      if (!idToken) {
        return new NextResponse('Firebase authentication token is required.', {
          status: 401,
        });
      }

      try {
        const verified = await verifyFirebaseIdToken(idToken);
        if (body?.firebaseUid && body.firebaseUid !== verified.uid) {
          return new NextResponse('Firebase user mismatch.', { status: 403 });
        }

        const preferredName =
          typeof body?.company === 'string' && body.company.trim()
            ? body.company.trim()
            : undefined;
        const ws = getWorkspaceForVerified(verified, preferredName);
        if (preferredName) {
          ws.profile.workspaceName = preferredName;
          saveWorkspace(ws);
        }

        const res = NextResponse.json(
          {
            ok: true,
            id: ws.profile.id,
            email: ws.profile.email,
            emailVerified: verified.emailVerified,
          },
          { status: 200 }
        );
        setSessionCookies(res, idToken, req);
        return res;
      } catch (err) {
        return new NextResponse(
          err instanceof Error
            ? err.message
            : 'Invalid Firebase registration token.',
          { status: 401 }
        );
      }
    }

    const localWs = getLocalFallbackWorkspace();
    if (body?.email) {
      localWs.profile.email = body.email;
      localWs.profile.name = body.company || body.email.split('@')[0] || 'Demo User';
      saveWorkspace(localWs);
    }
    const token = 'local-demo-auth-token';
    const res = NextResponse.json(
      { ok: true, id: localWs.profile.id, email: localWs.profile.email },
      { status: 200 }
    );
    setSessionCookies(res, token, req);
    return res;
  }

  if (route === '/auth/login' && method === 'POST') {
    const body = await readBody(req);
    const fbStatus = getFirebaseConfigStatus();

    if (fbStatus.configured) {
      const authHeader = req.headers.get('authorization') || '';
      const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const idToken =
        bearerToken ||
        (typeof body?.firebaseIdToken === 'string'
          ? body.firebaseIdToken.trim()
          : '');

      if (!idToken) {
        return new NextResponse('Authentication token is required.', {
          status: 401,
        });
      }
      try {
        const verified = await verifyFirebaseIdToken(idToken);
        if (body?.firebaseUid && body.firebaseUid !== verified.uid) {
          return new NextResponse('Firebase user mismatch.', { status: 403 });
        }

        const ws = getWorkspaceForVerified(verified);

        const res = NextResponse.json(
          {
            ok: true,
            id: ws.profile.id,
            email: ws.profile.email,
            emailVerified: verified.emailVerified,
          },
          { status: 200 }
        );
        setSessionCookies(res, idToken, req);
        return res;
      } catch (err) {
        return new NextResponse(
          err instanceof Error ? err.message : 'Invalid Firebase session token.',
          { status: 401 }
        );
      }
    }

    const localWs = getLocalFallbackWorkspace();
    if (body?.email) {
      localWs.profile.email = body.email;
      localWs.profile.name = body.company || body.email.split('@')[0] || 'Demo User';
      saveWorkspace(localWs);
    }
    const token = 'local-demo-auth-token';
    const res = NextResponse.json(
      { ok: true, id: localWs.profile.id, email: localWs.profile.email },
      { status: 200 }
    );
    setSessionCookies(res, token, req);
    return res;
  }

  if (route === '/user/logout') {
    invalidateVerifiedToken(extractSessionToken(req));
    const res = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookies(res, req);
    return res;
  }

  if (
    route === '/auth/forgot' ||
    route === '/auth/forgot-return' ||
    route === '/auth/activate' ||
    route === '/auth/attribution'
  ) {
    return ok({ ok: true, params: [] });
  }

  // Public post preview (no private workspace leakage when unauthenticated)
  if (route.startsWith('/public/posts/')) {
    return ok([]);
  }

  // Enforce backend Firebase ID-token verification for all protected routes
  const fbStatus = getFirebaseConfigStatus();
  let sessionToken = '';
  let ws: WorkspaceData;

  if (fbStatus.configured) {
    sessionToken = extractSessionToken(req) || '';
    if (!sessionToken) {
      return NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      );
    }

    try {
      const verified = await verifyFirebaseIdToken(sessionToken);
      ws = getWorkspaceForVerified(verified);
    } catch (err) {
      const res = NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : 'Invalid or expired authentication session.',
        },
        { status: 401 }
      );
      clearSessionCookies(res, req);
      return res;
    }
  } else {
    ws = getLocalFallbackWorkspace();
  }

  const activeUser = ws.profile;

  // --- User & Settings endpoints ---
  if (route === '/user/self') {
    return ok({
      ...activeUser,
      totalChannels: ws.integrations.length,
    });
  }

  if (route === '/user/organizations') {
    return ok([
      {
        id: activeUser.orgId,
        name: activeUser.workspaceName || 'My Workspace',
        role: activeUser.role,
        users: [{ role: activeUser.role }],
      },
    ]);
  }

  if (route === '/user/email-notifications') {
    if (method === 'POST') {
      const body = await readBody(req);
      activeUser.sendSuccessEmails = !!body.sendSuccessEmails;
      activeUser.sendFailureEmails = !!body.sendFailureEmails;
      activeUser.sendStreakEmails = !!body.sendStreakEmails;
      saveWorkspace(ws);
      if (fbStatus.configured && sessionToken) {
        const fbRes = await syncEmailSettingsToFirestore(sessionToken, ws.uid, {
          sendSuccessEmails: activeUser.sendSuccessEmails,
          sendFailureEmails: activeUser.sendFailureEmails,
          sendStreakEmails: activeUser.sendStreakEmails,
        });
        if (!fbRes.ok) {
          console.warn('[SOCIA Settings] Firestore email settings sync warning:', fbRes.error);
        }
      }
    }
    return ok({
      sendSuccessEmails: activeUser.sendSuccessEmails,
      sendFailureEmails: activeUser.sendFailureEmails,
      sendStreakEmails: activeUser.sendStreakEmails,
    });
  }

  if (route === '/user/timezone' && method === 'POST') {
    const body = await readBody(req);
    const hasTzName = Object.prototype.hasOwnProperty.call(body || {}, 'timezoneName');
    const rawTz = hasTzName ? body.timezoneName : body?.timezone;

    if (rawTz === null || rawTz === '' || rawTz === undefined) {
      activeUser.timezoneName = null;
    } else if (typeof rawTz === 'string' && isValidIanaTimezone(rawTz.trim())) {
      activeUser.timezoneName = rawTz.trim();
    } else {
      return NextResponse.json(
        { error: 'Invalid IANA timezone selected.' },
        { status: 400 }
      );
    }

    saveWorkspace(ws);
    if (fbStatus.configured && sessionToken) {
      const fbRes = await syncUserProfileToFirestore(sessionToken, ws.uid, {
        displayName: activeUser.name,
        avatarUrl: activeUser.picture || '',
        email: activeUser.email,
        timezone: activeUser.timezoneName || 'UTC',
      });
      if (!fbRes.ok) {
        console.warn('[SOCIA Settings] Firestore timezone sync warning:', fbRes.error);
      }
    }
    return ok({ ok: true, timezoneName: activeUser.timezoneName });
  }

  if (route === '/user/personal') {
    if (method === 'GET') {
      return ok({
        id: activeUser.id,
        name: activeUser.name,
        fullname: activeUser.name,
        bio: activeUser.bio || '',
        email: activeUser.email,
        workspaceName: activeUser.workspaceName || 'My Workspace',
        picture: activeUser.picture,
        timezoneName: activeUser.timezoneName,
      });
    }
    if (method === 'POST' || method === 'PUT') {
      const body = await readBody(req);
      const nextName =
        typeof body?.fullname === 'string'
          ? body.fullname.trim()
          : typeof body?.name === 'string'
          ? body.name.trim()
          : undefined;
      if (nextName !== undefined) {
        if (!nextName || nextName.length > 100) {
          return NextResponse.json(
            { error: 'Display name must be between 1 and 100 characters.' },
            { status: 400 }
          );
        }
        activeUser.name = nextName;
      }
      if (typeof body?.bio === 'string') {
        activeUser.bio = body.bio.trim().slice(0, 500);
      }
      if (typeof body?.workspaceName === 'string') {
        const wsName = body.workspaceName.trim();
        if (!wsName || wsName.length > 100) {
          return NextResponse.json(
            { error: 'Workspace name must be between 1 and 100 characters.' },
            { status: 400 }
          );
        }
        activeUser.workspaceName = wsName;
      }
      if (typeof body?.picture === 'string') {
        activeUser.picture = body.picture.trim() || null;
      }
      saveWorkspace(ws);
      if (fbStatus.configured && sessionToken) {
        const fbRes = await syncUserProfileToFirestore(sessionToken, ws.uid, {
          displayName: activeUser.name,
          avatarUrl: activeUser.picture || '',
          email: activeUser.email,
          timezone: activeUser.timezoneName || 'UTC',
        });
        if (!fbRes.ok) {
          console.warn('[SOCIA Settings] Firestore profile sync warning:', fbRes.error);
        }
      }
      return ok({
        ...activeUser,
        totalChannels: ws.integrations.length,
      });
    }
  }

  if (route === '/user/api-key/rotate' && method === 'POST') {
    activeUser.publicApi = generateApiKey();
    saveWorkspace(ws);
    return ok({ ok: true, publicApi: activeUser.publicApi });
  }

  if (route === '/user/delete-account-info' && method === 'GET') {
    return ok({
      organizations: 1,
      posts: ws.posts.length,
      media: ws.media.length,
      integrations: ws.integrations.length,
      canDelete: true,
    });
  }

  if (route === '/user/delete-account' && method === 'POST') {
    invalidateVerifiedToken(sessionToken);
    deleteWorkspace(ws.uid);
    const res = NextResponse.json({ ok: true, deleted: true }, { status: 200 });
    clearSessionCookies(res, req);
    return res;
  }

  if (route === '/user/change-org' && method === 'POST') {
    const body = await readBody(req);
    if (body?.id && body.id !== activeUser.orgId) {
      return NextResponse.json(
        { error: 'Organization not found.' },
        { status: 404 }
      );
    }
    return ok({ ok: true, orgId: activeUser.orgId });
  }

  if (route.startsWith('/user/')) {
    return ok({ ok: true });
  }

  // Notifications & Announcements
  if (route === '/notifications') {
    return ok({
      lastReadNotifications: new Date().toISOString(),
      notifications: [],
      total: 0,
    });
  }
  if (route === '/notifications/list') {
    return ok({
      notifications: [],
      lastReadNotifications: new Date().toISOString(),
    });
  }
  if (route.startsWith('/announcements')) {
    return ok([]);
  }

  // --- Integrations / Channels ---
  if (route === '/integrations/list') {
    const integrations = ws.integrations.map((item) => {
      let parsedTime = Array.isArray(item.time) ? item.time : [];
      if (!parsedTime.length && item.postingTimes) {
        const parsed = safeParseJson<Array<{ time: number }>>(item.postingTimes, []);
        if (Array.isArray(parsed)) parsedTime = parsed;
      }
      const analyticsDays =
        Array.isArray(item.analyticsDays) && item.analyticsDays.length > 0
          ? item.analyticsDays
          : [7, 30, 90];
      return {
        ...sanitizeIntegrationForClient(item),
        time: parsedTime,
        analyticsDays,
      };
    });
    return ok({ integrations });
  }

  if (route === '/integrations') {
    if (method === 'DELETE') {
      const body = await readBody(req);
      if (!body?.id) {
        return NextResponse.json({ error: 'Missing channel id.' }, { status: 400 });
      }
      ws.integrations = ws.integrations.filter((i) => i.id !== body.id);
      saveWorkspace(ws);
      return ok({ ok: true });
    }
    const social = [
      { name: 'X', identifier: 'x', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'LinkedIn', identifier: 'linkedin', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'LinkedIn Page', identifier: 'linkedin-page', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Reddit', identifier: 'reddit', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Instagram', identifier: 'instagram', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Instagram Standalone', identifier: 'instagram-standalone', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Facebook', identifier: 'facebook', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Facebook Pages', identifier: 'facebook-page', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Facebook Groups', identifier: 'facebook-group', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Threads', identifier: 'threads', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'YouTube', identifier: 'youtube', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Google My Business', identifier: 'gmb', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'TikTok', identifier: 'tiktok', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'TikTok Business', identifier: 'tiktok-business', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Pinterest', identifier: 'pinterest', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Dribbble', identifier: 'dribbble', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Discord', identifier: 'discord', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Slack', identifier: 'slack', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Kick', identifier: 'kick', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Twitch', identifier: 'twitch', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Mastodon', identifier: 'mastodon', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Bluesky', identifier: 'bluesky', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Lemmy', identifier: 'lemmy', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Farcaster', identifier: 'farcaster', isExternal: false, isWeb3: true, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Telegram', identifier: 'telegram', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Nostr', identifier: 'nostr', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'VK', identifier: 'vk', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Medium', identifier: 'medium', isExternal: false, isWeb3: false, editor: 'markdown', analyticsDays: [7, 30, 90] },
      { name: 'Dev.to', identifier: 'devto', isExternal: false, isWeb3: false, editor: 'markdown', analyticsDays: [7, 30, 90] },
      { name: 'Hashnode', identifier: 'hashnode', isExternal: false, isWeb3: false, editor: 'markdown', analyticsDays: [7, 30, 90] },
      { name: 'WordPress', identifier: 'wordpress', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Listmonk', identifier: 'listmonk', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Moltbook', identifier: 'moltbook', isExternal: false, isWeb3: true, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Whop', identifier: 'whop', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Skool', identifier: 'skool', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'MeWe', identifier: 'mewe', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
      { name: 'Tumblr', identifier: 'tumblr', isExternal: false, isWeb3: false, editor: 'normal', analyticsDays: [7, 30, 90] },
    ];
    const article = [
      { name: 'Medium', identifier: 'medium', isExternal: false, editor: 'markdown' },
      { name: 'Dev.to', identifier: 'devto', isExternal: false, editor: 'markdown' },
      { name: 'Hashnode', identifier: 'hashnode', isExternal: false, editor: 'markdown' },
    ];
    return ok({ social, article });
  }

  if (route === '/integrations/customers' && method === 'GET') {
    const seen = new Map<string, { id: string; name: string }>();
    for (const item of ws.integrations) {
      if (item.customer?.name) {
        seen.set(item.customer.id || item.customer.name, {
          id: item.customer.id || item.customer.name,
          name: item.customer.name,
        });
      }
    }
    return ok(Array.from(seen.values()));
  }

  if (route.startsWith('/integrations/customers/') && method === 'PUT') {
    const customerId = decodeURIComponent(route.replace('/integrations/customers/', ''));
    const body = await readBody(req);
    const nextName = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!nextName) {
      return NextResponse.json({ error: 'Group name cannot be empty.' }, { status: 400 });
    }
    for (const item of ws.integrations) {
      if (item.customer && (item.customer.id === customerId || item.customer.name === customerId)) {
        item.customer = { id: item.customer.id, name: nextName };
        syncIntegrationRefs(ws, item);
      }
    }
    saveWorkspace(ws);
    return ok({ ok: true, id: customerId, name: nextName });
  }

  if (route.startsWith('/integrations/social/')) {
    const provider = decodeURIComponent(
      route.replace('/integrations/social/', '').split('/')[0] || ''
    ).toLowerCase();

    const providerConfig = PROVIDER_CONFIGS[provider] || {
      identifier: provider,
      name: provider,
      classification: 'B',
      envVars: [],
      registrationUrl: 'https://socia.app',
      callbackUrl: `https://socia.app/auth/callback/${provider}`,
      permissions: [],
      capabilities: { publishing: true, analytics: false, connection: true },
      setupInstructions: `Connecting ${provider} requires developer API credentials and OAuth client registration.`,
    };

    if (provider === 'linkedin' || provider === 'linkedin-page') {
      const mode: LinkedinAccountMode =
        provider === 'linkedin-page' ? 'organization' : 'personal';
      const refreshInternalId = req.nextUrl.searchParams.get('refresh')?.trim();
      const targetInteg = refreshInternalId
        ? ws.integrations.find(
            (i) => i.internalId === refreshInternalId || i.id === refreshInternalId
          )
        : undefined;
      const config = getLinkedinOAuthConfig(mode);
      if (!config.configured) {
        return ok({
          err: true,
          configured: false,
          missingEnvVars: config.missingEnvVars,
          registrationUrl: providerConfig.registrationUrl,
          callbackUrl: providerConfig.callbackUrl,
          permissions: providerConfig.permissions,
          message: `LinkedIn OAuth requires ${config.missingEnvVars.join(' and ')} to be set in Settings > Secrets, with callback URL ${config.redirectUri} registered in your LinkedIn Developer App. Setup: ${providerConfig.setupInstructions}`,
        });
      }
      const { state, nonce } = createLinkedinOAuthState({
        uid: ws.uid,
        email: activeUser.email,
        displayName: activeUser.name,
        idToken: sessionToken || undefined,
        integrationId: targetInteg?.id,
        mode,
      });
      const url = buildLinkedinAuthorizeUrl({
        clientId: config.clientId,
        redirectUri: config.redirectUri,
        scopes: config.scopes,
        state,
      });
      const resp = NextResponse.json({
        url,
        popup: true,
        configured: true,
        redirectUri: config.redirectUri,
        mode,
      });
      resp.cookies.set(LINKEDIN_STATE_COOKIE_NAME, nonce, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/auth/callback',
        maxAge: 600,
      });
      return resp;
    }

    const clientId = 
      provider === 'x' ? (process.env.X_CLIENT_ID || process.env.TWITTER_CLIENT_ID || process.env.X_API_KEY || process.env.TWITTER_API_KEY) :
      provider === 'instagram' || provider === 'facebook' || provider === 'instagram-standalone' || provider === 'facebook-page' || provider === 'facebook-group' ? process.env.FACEBOOK_APP_ID :
      provider === 'reddit' ? process.env.REDDIT_CLIENT_ID :
      provider === 'youtube' || provider === 'gmb' ? process.env.GOOGLE_CLIENT_ID :
      provider === 'tiktok' ? process.env.TIKTOK_CLIENT_KEY :
      provider === 'pinterest' ? process.env.PINTEREST_CLIENT_ID :
      provider === 'discord' ? process.env.DISCORD_CLIENT_ID :
      provider === 'slack' ? process.env.SLACK_CLIENT_ID :
      provider === 'twitch' ? process.env.TWITCH_CLIENT_ID :
      provider === 'tumblr' ? process.env.TUMBLR_CONSUMER_KEY :
      undefined;

    const hasXCreds = provider === 'x' ? !!(process.env.X_CLIENT_ID || process.env.TWITTER_CLIENT_ID || process.env.X_API_KEY || process.env.TWITTER_API_KEY) : true;
    const missingEnv = provider === 'x'
      ? (!hasXCreds ? ['X_CLIENT_ID', 'X_CLIENT_SECRET'] : [])
      : providerConfig.envVars.filter((ev) => !process.env[ev]);

    if (missingEnv.length > 0) {
      return ok({
        err: true,
        configured: false,
        missingEnvVars: missingEnv,
        registrationUrl: providerConfig.registrationUrl,
        callbackUrl: providerConfig.callbackUrl,
        permissions: providerConfig.permissions,
        message: `${providerConfig.name} connection requires environment variables: ${missingEnv.join(', ')}. Register your app at ${providerConfig.registrationUrl} and set callback to ${providerConfig.callbackUrl}. Setup Guide: ${providerConfig.setupInstructions}`,
      });
    }

    if (clientId) {
      const state = crypto.randomBytes(16).toString('hex');
      const redirectUri = encodeURIComponent(providerConfig.callbackUrl);
      let authUrl = '';

      if (provider === 'x') {
        authUrl = `https://twitter.com/i/oauth2/authorize?response_type=code&client_id=${clientId}&redirect_uri=${redirectUri}&scope=tweet.read%20tweet.write%20users.read%20offline.access&state=${state}&code_challenge=challenge&code_challenge_method=plain`;
      } else if (provider === 'instagram' || provider === 'facebook' || provider === 'instagram-standalone' || provider === 'facebook-page') {
        authUrl = `https://www.facebook.com/v18.0/dialog/oauth?client_id=${clientId}&redirect_uri=${redirectUri}&scope=pages_manage_posts,pages_read_engagement,instagram_basic&state=${state}`;
      } else if (provider === 'reddit') {
        authUrl = `https://www.reddit.com/api/v1/authorize?client_id=${clientId}&response_type=code&state=${state}&redirect_uri=${providerConfig.callbackUrl}&duration=permanent&scope=identity,submit,read`;
      } else if (provider === 'youtube' || provider === 'gmb') {
        authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${providerConfig.callbackUrl}&response_type=code&scope=https://www.googleapis.com/auth/youtube.upload&state=${state}`;
      } else if (provider === 'discord') {
        authUrl = `https://discord.com/api/oauth2/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=identify%20bot&state=${state}`;
      } else if (provider === 'slack') {
        authUrl = `https://slack.com/oauth/v2/authorize?client_id=${clientId}&scope=chat:write&redirect_uri=${providerConfig.callbackUrl}&state=${state}`;
      } else if (provider === 'twitch') {
        authUrl = `https://id.twitch.tv/oauth2/authorize?client_id=${clientId}&redirect_uri=${providerConfig.callbackUrl}&response_type=code&scope=channel:manage:broadcast&state=${state}`;
      } else {
        authUrl = `https://auth.socia.app/oauth/${provider}?client_id=${clientId}&redirect_uri=${providerConfig.callbackUrl}&state=${state}`;
      }

      return NextResponse.json({
        url: authUrl,
        popup: true,
        configured: true,
        redirectUri: providerConfig.callbackUrl,
      });
    }

    return ok({
      err: true,
      configured: false,
      registrationUrl: providerConfig.registrationUrl,
      callbackUrl: providerConfig.callbackUrl,
      permissions: providerConfig.permissions,
      message: `${providerConfig.name} is supported. Configure developer API credentials (${providerConfig.envVars.join(', ') || 'OAuth client keys'}) to activate live connection. Setup guide: ${providerConfig.setupInstructions}`,
    });
  }

  if (route === '/integrations/disable' && method === 'POST') {
    const body = await readBody(req);
    const target = ws.integrations.find((i) => i.id === body?.id);
    if (!target) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    target.disabled = true;
    syncIntegrationRefs(ws, target);
    saveWorkspace(ws);
    return ok({ ok: true });
  }

  if (route === '/integrations/enable' && method === 'POST') {
    const body = await readBody(req);
    const target = ws.integrations.find((i) => i.id === body?.id);
    if (!target) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    target.disabled = false;
    syncIntegrationRefs(ws, target);
    saveWorkspace(ws);
    return ok({ ok: true });
  }

  if (route.startsWith('/integrations/') && route.endsWith('/refresh')) {
    const id = route.split('/')[2];
    const target = ws.integrations.find((i) => i.id === id);
    if (target && (target.identifier === 'linkedin' || target.identifier === 'linkedin-page')) {
      const mode: LinkedinAccountMode =
        target.identifier === 'linkedin-page' || target.oauth?.accountType === 'organization'
          ? 'organization'
          : 'personal';
      const config = getLinkedinOAuthConfig(mode);
      if (!config.configured) {
        return ok({
          err: true,
          configured: false,
          missingEnvVars: config.missingEnvVars,
          redirectUri: config.redirectUri,
          message: `LinkedIn OAuth requires ${config.missingEnvVars.join(' and ')} to be configured in Settings > Secrets.`,
        });
      }
      const { state, nonce } = createLinkedinOAuthState({
        uid: ws.uid,
        email: activeUser.email,
        displayName: activeUser.name,
        idToken: sessionToken || undefined,
        integrationId: target.id,
        mode,
      });
      const url = buildLinkedinAuthorizeUrl({
        clientId: config.clientId,
        redirectUri: config.redirectUri,
        scopes: config.scopes,
        state,
      });
      const resp = NextResponse.json({
        url,
        popup: true,
        configured: true,
        redirectUri: config.redirectUri,
        mode,
      });
      resp.cookies.set(LINKEDIN_STATE_COOKIE_NAME, nonce, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/auth/callback',
        maxAge: 600,
      });
      return resp;
    }
    return ok({
      err: true,
      message:
        'Reconnecting external social channel tokens requires provider OAuth credentials.',
    });
  }

  if (route.startsWith('/integrations/') && route.endsWith('/custom-name') && method === 'PUT') {
    const id = route.split('/')[2];
    const body = await readBody(req);
    const target = ws.integrations.find((i) => i.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    if (!target.originalName) {
      target.originalName = target.name;
    }
    const nextName = typeof body?.name === 'string' ? body.name.trim() : '';
    target.name = nextName || target.originalName;
    syncIntegrationRefs(ws, target);
    saveWorkspace(ws);
    return ok(target);
  }

  if (route.startsWith('/integrations/') && route.endsWith('/time') && (method === 'POST' || method === 'PUT')) {
    const id = route.split('/')[2];
    const body = await readBody(req);
    const target = ws.integrations.find((i) => i.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const nextTime = Array.isArray(body?.time)
      ? body.time
          .map((t: any) => ({ time: Number(t?.time) }))
          .filter((t: { time: number }) => Number.isFinite(t.time))
      : [];
    target.time = nextTime;
    target.postingTimes = JSON.stringify(nextTime);
    syncIntegrationRefs(ws, target);
    saveWorkspace(ws);
    return ok(target);
  }

  if (
    route.startsWith('/integrations/') &&
    (route.endsWith('/customer-name') || route.endsWith('/group')) &&
    (method === 'PUT' || method === 'POST')
  ) {
    const id = route.split('/')[2];
    const body = await readBody(req);
    const target = ws.integrations.find((i) => i.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) {
      target.customer = null;
    } else {
      const existing = ws.integrations.find(
        (i) => i.customer?.name?.toLowerCase() === name.toLowerCase()
      )?.customer;
      target.customer = existing || {
        id:
          (typeof body?.id === 'string' && body.id.trim()) ||
          `cust-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
        name,
      };
    }
    syncIntegrationRefs(ws, target);
    saveWorkspace(ws);
    return ok(target);
  }

  if (route.startsWith('/integrations/') && route.endsWith('/settings') && (method === 'POST' || method === 'PUT')) {
    const id = route.split('/')[2];
    const body = await readBody(req);
    const target = ws.integrations.find((i) => i.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    target.additionalSettings =
      typeof body?.additionalSettings === 'string'
        ? body.additionalSettings
        : JSON.stringify(body?.additionalSettings ?? []);
    syncIntegrationRefs(ws, target);
    saveWorkspace(ws);
    return ok(target);
  }

  if (route.startsWith('/integrations/')) {
    return ok({ ok: true });
  }

  // --- Posts & Calendar ---
  if (route === '/posts/valid' && method === 'POST') {
    const body = await readBody(req);
    const incoming = Array.isArray(body?.posts) ? body.posts : [];
    const results = incoming.map((p: any) => {
      const integId = p?.integration?.id || '';
      const integ = ws.integrations.find((i) => i.id === integId);
      const values = Array.isArray(p?.value) ? p.value : [];
      const emptyContent =
        values.length === 0 ||
        values.every(
          (v: any) =>
            !stripHtml(v?.content || '') &&
            (!Array.isArray(v?.image) || v.image.length === 0)
        );
      return {
        id: integId,
        identifier: integ?.providerIdentifier || p?.integration?.identifier || '',
        name: integ?.name || '',
        emptyContent,
        valid: !emptyContent,
        errors: emptyContent ? ['Post content or media is required.'] : true,
        tooLong: false,
      };
    });
    return ok(results);
  }

  if (route === '/posts/should-shortlink' && method === 'POST') {
    return ok({ ask: false });
  }

  if (route === '/posts' && method === 'GET') {
    const startDate = req.nextUrl.searchParams.get('startDate');
    const endDate = req.nextUrl.searchParams.get('endDate');
    const customer = req.nextUrl.searchParams.get('customer');
    const integrationsParam = req.nextUrl.searchParams.get('integrations');
    let filtered = [...ws.posts];
    if (startDate) {
      const startMs = dayjs.utc(startDate).valueOf();
      if (Number.isFinite(startMs)) {
        filtered = filtered.filter((p) => dayjs.utc(p.publishDate).valueOf() >= startMs);
      }
    }
    if (endDate) {
      const endMs = dayjs.utc(endDate).valueOf();
      if (Number.isFinite(endMs)) {
        filtered = filtered.filter((p) => dayjs.utc(p.publishDate).valueOf() <= endMs);
      }
    }
    if (customer) {
      filtered = filtered.filter(
        (p) =>
          p.integration?.customer?.id === customer ||
          p.integration?.customer?.name === customer
      );
    }
    if (integrationsParam) {
      const ids = integrationsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length > 0) {
        filtered = filtered.filter((p) => ids.includes(p.integrationId));
      }
    }
    const safePosts = filtered.map((p) => ({
      ...p,
      integration: p.integration ? sanitizeIntegrationForClient(p.integration) : p.integration,
    }));
    return ok({ posts: safePosts, comments: [] });
  }
  if (route === '/posts' && method === 'POST') {
    const body = await readBody(req);
    const fallbackGroup = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const incoming = Array.isArray(body?.posts) ? body.posts : [];
    if (incoming.length === 0) {
      return NextResponse.json(
        { message: 'At least one channel post is required.' },
        { status: 400 }
      );
    }
    const created: WorkspacePost[] = [];
    const nowIso = new Date().toISOString();

    for (const p of incoming) {
      const integ =
        ws.integrations.find((i) => i.id === p?.integration?.id) ||
        ws.integrations[0];
      if (!integ) {
        return NextResponse.json(
          { message: 'No active channel found for this post.' },
          { status: 400 }
        );
      }

      const values = Array.isArray(p?.value) && p.value.length > 0 ? p.value : [p?.value || {}];
      const targetGroup =
        (typeof p?.group === 'string' && p.group.trim()) ||
        (typeof body?.group === 'string' && body.group.trim()) ||
        `${fallbackGroup}-${integ.id}`;

      const existingGroupPosts = ws.posts.filter((ep) => ep.group === targetGroup);
      const preservedState = existingGroupPosts[0]?.state;

      if (existingGroupPosts.length > 0) {
        ws.posts = ws.posts.filter((ep) => ep.group !== targetGroup);
      }

      const rawType = String(body?.type || 'schedule').toLowerCase();
      const resolvedState: WorkspacePost['state'] =
        rawType === 'draft'
          ? 'DRAFT'
          : rawType === 'now'
          ? 'PUBLISHED'
          : rawType === 'update' && preservedState
          ? preservedState
          : 'QUEUE';

      const parsedTags = (Array.isArray(body?.tags) ? body.tags : [])
        .map((tItem: any) => {
          const key =
            typeof tItem === 'string'
              ? tItem
              : tItem?.value || tItem?.id || tItem?.label || tItem?.name;
          if (!key) return null;
          let found = ws.tags.find(
            (x) =>
              x.id === key || x.name.toLowerCase() === String(key).toLowerCase()
          );
          if (!found) {
            found = {
              id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: String(tItem?.label || tItem?.name || tItem?.value || key),
              color: tItem?.color || '#2563eb',
            };
            ws.tags.push(found);
          }
          return { tag: { ...found } };
        })
        .filter(Boolean) as Array<{ tag: { id: string; name: string; color: string } }>;

      const intervalInDays =
        body?.inter !== undefined && body?.inter !== null && body?.inter !== ''
          ? Number(body.inter)
          : null;

      const normalizedPublishDate = normalizeUtcDate(
        rawType === 'now' ? nowIso : p?.date || body?.date || nowIso
      );

      values.forEach((val: any, idx: number) => {
        const post: WorkspacePost = {
          id:
            (typeof val?.id === 'string' && val.id.trim()) ||
            `post-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          group: targetGroup,
          state: resolvedState,
          publishDate: normalizedPublishDate,
          content: val?.content || '',
          organizationId: activeUser.orgId,
          integrationId: integ.id,
          integration: integ,
          image: JSON.stringify(Array.isArray(val?.image) ? val.image : []),
          settings: JSON.stringify(p?.settings || {}),
          intervalInDays: Number.isFinite(intervalInDays) ? intervalInDays : null,
          tags: parsedTags,
          createdAt: existingGroupPosts[idx]?.createdAt || nowIso,
          updatedAt: nowIso,
        };
        ws.posts.push(post);
        created.push(post);
      });
    }

    saveWorkspace(ws);

    // Post-publish automatic analytics sync for connected LinkedIn channels
    if (String(body?.type || '').toLowerCase() === 'now') {
      const publishedIntegIds = Array.from(
        new Set(created.filter((c) => c.state === 'PUBLISHED').map((c) => c.integrationId))
      );
      for (const integId of publishedIntegIds) {
        const linkedChannel = ws.integrations.find((i) => i.id === integId);
        if (
          linkedChannel &&
          (linkedChannel.identifier === 'linkedin' || linkedChannel.identifier === 'linkedin-page') &&
          linkedChannel.oauth?.accessToken &&
          linkedChannel.oauth.status === 'connected'
        ) {
          void syncLinkedinChannelAnalytics({
            ws,
            integration: linkedChannel,
            idToken: sessionToken || undefined,
            force: true,
            days: 30,
          }).catch(() => {
            // Non-blocking sync error recorded on integration.analyticsSync
          });
        }
      }
    }

    return ok(
      created.map((c) => ({
        id: c.id,
        postId: c.id,
        group: c.group,
        integration: c.integrationId,
      }))
    );
  }

  if (route === '/posts/list' && method === 'GET') {
    const state = (req.nextUrl.searchParams.get('state') || 'all').toLowerCase();
    const customer = req.nextUrl.searchParams.get('customer') || '';
    const integrationsParam = req.nextUrl.searchParams.get('integrations') || '';
    // Frontend listPage is 0-indexed (0, 1, 2, ...)
    const rawPage = Number(req.nextUrl.searchParams.get('page') ?? 0);
    const page = Number.isFinite(rawPage) && rawPage >= 0 ? Math.floor(rawPage) : 0;
    const limit = Math.max(
      1,
      Math.min(100, Number(req.nextUrl.searchParams.get('limit') || 20) || 20)
    );

    let filtered = [...ws.posts];
    if (state === 'scheduled' || state === 'queue') {
      filtered = filtered.filter((p) => p.state === 'QUEUE');
    } else if (state === 'draft' || state === 'drafts') {
      filtered = filtered.filter((p) => p.state === 'DRAFT');
    } else if (state === 'published') {
      filtered = filtered.filter((p) => p.state === 'PUBLISHED');
    } else if (state === 'error') {
      filtered = filtered.filter((p) => p.state === 'ERROR');
    }
    if (customer) {
      filtered = filtered.filter(
        (p) =>
          p.integration?.customer?.id === customer ||
          p.integration?.customer?.name === customer
      );
    }
    if (integrationsParam) {
      const ids = integrationsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length > 0) {
        filtered = filtered.filter((p) => ids.includes(p.integrationId));
      }
    }

    filtered.sort(
      (a, b) => dayjs.utc(b.publishDate).valueOf() - dayjs.utc(a.publishDate).valueOf()
    );
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = page * limit;
    const paged = filtered.slice(start, start + limit).map((p) => ({
      ...p,
      integration: p.integration ? sanitizeIntegrationForClient(p.integration) : p.integration,
    }));
    return ok({ posts: paged, total, totalPages, page, limit });
  }

  if (route === '/posts/find-slot' || route.startsWith('/posts/find-slot/')) {
    return ok({ date: dayjs.utc().add(2, 'hour').toISOString() });
  }

  if (route === '/posts/tags') {
    if (method === 'POST') {
      const body = await readBody(req);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      if (!name) {
        return NextResponse.json({ error: 'Tag name is required.' }, { status: 400 });
      }
      const tag = {
        id: `tag-${Date.now()}`,
        name,
        color: body?.color || '#2563eb',
      };
      ws.tags.push(tag);
      saveWorkspace(ws);
      return ok(tag);
    }
    return ok({ tags: ws.tags });
  }

  if (route.startsWith('/posts/tags/')) {
    const tagId = route.replace('/posts/tags/', '').split('/')[0];
    if (method === 'PUT') {
      const body = await readBody(req);
      const target = ws.tags.find((t) => t.id === tagId);
      if (!target) {
        return NextResponse.json({ error: 'Tag not found.' }, { status: 404 });
      }
      if (typeof body?.name === 'string' && body.name.trim()) {
        target.name = body.name.trim();
      }
      if (typeof body?.color === 'string' && body.color.trim()) {
        target.color = body.color.trim();
      }
      ws.posts = ws.posts.map((p) => ({
        ...p,
        tags: p.tags.map((entry) =>
          entry.tag.id === tagId ? { tag: { ...target } } : entry
        ),
      }));
      saveWorkspace(ws);
      return ok(target);
    }
    if (method === 'DELETE') {
      ws.tags = ws.tags.filter((t) => t.id !== tagId);
      ws.posts = ws.posts.map((p) => ({
        ...p,
        tags: p.tags.filter((entry) => entry.tag.id !== tagId),
      }));
      saveWorkspace(ws);
      return ok({ id: tagId });
    }
  }

  if (route.startsWith('/posts/group/')) {
    const groupId = decodeURIComponent(route.replace('/posts/group/', '').split('/')[0]);
    const posts = ws.posts.filter((p) => p.group === groupId);
    if (posts.length === 0) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    return ok(hydratePostForEditor(posts, ws.integrations[0]?.id));
  }

  if (route.startsWith('/posts/') && route.endsWith('/release-url')) {
    const id = route.split('/')[2];
    const target = ws.posts.find((p) => p.id === id);
    if (target?.releaseURL) {
      return ok({
        unavailable: false,
        releaseURL: target.releaseURL,
        pending: false,
        reconnect: false,
      });
    }
    return ok({
      unavailable: true,
      releaseURL: '',
      pending: false,
      reconnect: false,
    });
  }

  if (route.startsWith('/posts/') && method === 'DELETE') {
    const idOrGroup = decodeURIComponent(route.replace('/posts/', '').split('/')[0]);
    const beforeCount = ws.posts.length;
    ws.posts = ws.posts.filter((p) => p.id !== idOrGroup && p.group !== idOrGroup);
    if (ws.posts.length !== beforeCount) {
      saveWorkspace(ws);
    }
    return ok({ id: idOrGroup });
  }

  if (route.startsWith('/posts/') && route.endsWith('/date') && method === 'PUT') {
    const id = decodeURIComponent(route.split('/')[2]);
    const body = await readBody(req);
    const target = ws.posts.find((p) => p.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    if (body?.date) {
      target.publishDate = normalizeUtcDate(body.date);
      if (body?.action === 'schedule' && target.state !== 'DRAFT') {
        target.state = 'QUEUE';
      }
      target.updatedAt = new Date().toISOString();
      saveWorkspace(ws);
    }
    return ok({ ok: true, id: target.id, publishDate: target.publishDate, state: target.state });
  }

  if (route === '/posts/search' || route.startsWith('/posts/search')) {
    const keywords = (req.nextUrl.searchParams.get('keywords') || '').trim().toLowerCase();
    const customer = req.nextUrl.searchParams.get('customer') || '';
    const integrationsParam = req.nextUrl.searchParams.get('integrations') || '';
    const startDate = req.nextUrl.searchParams.get('startDate');
    const endDate = req.nextUrl.searchParams.get('endDate');
    const cursor = Math.max(0, Number(req.nextUrl.searchParams.get('cursor') || 0) || 0);
    const pageSize = 20;

    let filtered = [...ws.posts];
    if (keywords) {
      filtered = filtered.filter((p) => {
        const plain = stripHtml(p.content).toLowerCase();
        const tagMatch = p.tags.some((t) =>
          t.tag.name.toLowerCase().includes(keywords)
        );
        const channelMatch = (p.integration?.name || '')
          .toLowerCase()
          .includes(keywords);
        return plain.includes(keywords) || tagMatch || channelMatch;
      });
    }
    if (customer) {
      filtered = filtered.filter(
        (p) =>
          p.integration?.customer?.id === customer ||
          p.integration?.customer?.name === customer
      );
    }
    if (integrationsParam) {
      const ids = integrationsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length > 0) {
        filtered = filtered.filter((p) => ids.includes(p.integrationId));
      }
    }
    if (startDate) {
      const startMs = dayjs.utc(startDate).valueOf();
      if (Number.isFinite(startMs)) {
        filtered = filtered.filter((p) => dayjs.utc(p.publishDate).valueOf() >= startMs);
      }
    }
    if (endDate) {
      const endMs = dayjs.utc(endDate).valueOf();
      if (Number.isFinite(endMs)) {
        filtered = filtered.filter((p) => dayjs.utc(p.publishDate).valueOf() <= endMs);
      }
    }
    filtered.sort(
      (a, b) => dayjs.utc(b.publishDate).valueOf() - dayjs.utc(a.publishDate).valueOf()
    );
    const slice = filtered.slice(cursor, cursor + pageSize);
    const nextCursor = cursor + slice.length;
    const hasMore = nextCursor < filtered.length;
    return ok({ posts: slice, hasMore, cursor: hasMore ? nextCursor : null });
  }

  if (route.startsWith('/posts/') && method === 'GET') {
    const id = decodeURIComponent(route.replace('/posts/', '').split('/')[0]);
    const target = ws.posts.find((p) => p.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
    }
    const groupPosts = ws.posts.filter((p) => p.group === target.group);
    return ok(hydratePostForEditor(groupPosts, ws.integrations[0]?.id));
  }

  if (route.startsWith('/posts/')) {
    return ok({});
  }

  // --- Media Library & Storage ---
  if (route === '/media' || route.startsWith('/media?')) {
    const search = (req.nextUrl.searchParams.get('search') || '').trim().toLowerCase();
    const typeFilter = (req.nextUrl.searchParams.get('type') || '').trim().toLowerCase();
    const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1) || 1);
    const pageSize = 24;
    let filtered = [...ws.media];
    if (typeFilter === 'image' || typeFilter === 'video') {
      filtered = filtered.filter((m) => m.type === typeFilter);
    }
    if (search) {
      filtered = filtered.filter(
        (m) =>
          m.name.toLowerCase().includes(search) ||
          (m.alt || '').toLowerCase().includes(search)
      );
    }
    const total = filtered.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    return ok({ results: filtered.slice(start, start + pageSize), pages, total });
  }

  if (route === '/media/upload-simple' && method === 'POST') {
    const contentType = req.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return NextResponse.json(
        { error: 'Expected multipart/form-data file upload.' },
        { status: 400 }
      );
    }

    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return NextResponse.json(
        { error: 'Failed to read upload payload.' },
        { status: 400 }
      );
    }

    const fileEntry = formData.get('file');
    if (!fileEntry || typeof fileEntry === 'string') {
      return NextResponse.json(
        { error: 'No media file was provided in the upload request.' },
        { status: 400 }
      );
    }

    if (fileEntry.size <= 0) {
      return NextResponse.json(
        { error: 'Uploaded file is empty.' },
        { status: 400 }
      );
    }

    if (fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'File exceeds the 50 MB upload size limit.' },
        { status: 413 }
      );
    }

    const originalName = nodePath.basename(fileEntry.name || 'media').slice(0, 160);
    const rawExt = nodePath.extname(originalName).toLowerCase();
    const declaredMime = (fileEntry.type || '').toLowerCase().split(';')[0].trim();

    let resolvedExt: string;
    let resolvedType: 'image' | 'video';
    let resolvedMime: string;

    if (declaredMime && ALLOWED_UPLOAD_MIME_EXT[declaredMime]) {
      resolvedExt = ALLOWED_UPLOAD_MIME_EXT[declaredMime].ext;
      resolvedType = ALLOWED_UPLOAD_MIME_EXT[declaredMime].type;
      resolvedMime = declaredMime;
    } else if (rawExt && EXT_FALLBACK_TYPE[rawExt]) {
      resolvedExt = rawExt === '.jpeg' ? '.jpg' : rawExt;
      resolvedType = EXT_FALLBACK_TYPE[rawExt].type;
      resolvedMime = EXT_FALLBACK_TYPE[rawExt].mime;
    } else {
      return NextResponse.json(
        {
          error:
            'Unsupported file type. Allowed formats: PNG, JPG, GIF, WebP, AVIF, MP4, WebM, MOV.',
        },
        { status: 400 }
      );
    }

    const safeUid = sanitizeUidSegment(ws.uid);
    const uploadRoot = getUploadRootDir();
    const userUploadDir = nodePath.resolve(uploadRoot, safeUid);
    if (!userUploadDir.startsWith(uploadRoot + nodePath.sep)) {
      return NextResponse.json({ error: 'Invalid upload path.' }, { status: 400 });
    }
    if (!fs.existsSync(userUploadDir)) {
      fs.mkdirSync(userUploadDir, { recursive: true, mode: 0o750 });
    }

    const uniqueFileName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${resolvedExt}`;
    const destPath = nodePath.resolve(userUploadDir, uniqueFileName);
    if (!destPath.startsWith(uploadRoot + nodePath.sep)) {
      return NextResponse.json({ error: 'Invalid destination path.' }, { status: 400 });
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());
    fs.writeFileSync(destPath, buffer, { mode: 0o640 });

    const nowIso = new Date().toISOString();
    const publicPath = `/uploads/${safeUid}/${uniqueFileName}`;
    const item: WorkspaceMedia = {
      id: `media-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      name: originalName,
      path: publicPath,
      organizationId: activeUser.orgId,
      type: resolvedType,
      mimeType: resolvedMime,
      fileSize: buffer.length,
      alt: null,
      thumbnail: null,
      thumbnailTimestamp: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    ws.media.unshift(item);
    saveWorkspace(ws);
    return ok({ ...item, saved: item });
  }

  if (route === '/media/information' && method === 'POST') {
    const body = await readBody(req);
    const target = ws.media.find((m) => m.id === body?.id);
    if (!target) {
      return NextResponse.json({ error: 'Media item not found.' }, { status: 404 });
    }
    if (body?.alt !== undefined) {
      target.alt = typeof body.alt === 'string' ? body.alt.trim().slice(0, 1000) : null;
    }
    if (body?.thumbnail !== undefined) {
      target.thumbnail = typeof body.thumbnail === 'string' ? body.thumbnail : null;
    }
    if (body?.thumbnailTimestamp !== undefined) {
      target.thumbnailTimestamp =
        body.thumbnailTimestamp === null ? null : Number(body.thumbnailTimestamp) || 0;
    }
    target.updatedAt = new Date().toISOString();
    saveWorkspace(ws);
    return ok(target);
  }

  if (route === '/media/video-options') {
    return ok([]);
  }

  if (route.startsWith('/media/') && method === 'DELETE') {
    const id = decodeURIComponent(route.replace('/media/', '').split('/')[0]);
    const target = ws.media.find((m) => m.id === id);
    if (!target) {
      return NextResponse.json({ error: 'Media item not found.' }, { status: 404 });
    }

    if (target.path.startsWith('/uploads/')) {
      try {
        const relSegments = target.path.replace(/^\/uploads\//, '').split('/');
        const uploadRoot = getUploadRootDir();
        const safeUid = sanitizeUidSegment(ws.uid);
        if (relSegments[0] === safeUid) {
          const fullFile = nodePath.resolve(uploadRoot, ...relSegments);
          if (fullFile.startsWith(uploadRoot + nodePath.sep) && fs.existsSync(fullFile)) {
            fs.unlinkSync(fullFile);
          }
        }
      } catch {
        // Proceed with metadata cleanup even if file was already removed
      }
    }

    ws.media = ws.media.filter((m) => m.id !== id);
    saveWorkspace(ws);
    return ok({ id, ok: true });
  }

  if (route.startsWith('/media/')) {
    return ok({ ok: true });
  }

  // --- Analytics (Real LinkedIn API + Firestore persistence; zero fabricated numbers) ---
  if (route.startsWith('/analytics/post/')) {
    const postId = decodeURIComponent(route.replace('/analytics/post/', '').split('/')[0]);
    for (const integ of ws.integrations) {
      const synced = integ.analyticsSync?.syncedPosts?.find(
        (sp) => sp.id === postId || sp.externalId === postId
      );
      if (synced) {
        const dateStr = dayjs.utc(synced.publishDate).format('YYYY-MM-DD');
        const series: Array<{
          label: string;
          data: Array<{ date: string; total: string }>;
          percentageChange: number;
          average?: boolean;
          ratio?: boolean;
        }> = [];
        if (typeof synced.impressions === 'number') {
          series.push({
            label: 'Impressions',
            data: [{ date: dateStr, total: String(synced.impressions) }],
            percentageChange: 0,
          });
        }
        if (typeof synced.reach === 'number') {
          series.push({
            label: 'Reach',
            data: [{ date: dateStr, total: String(synced.reach) }],
            percentageChange: 0,
          });
        }
        if (typeof synced.likes === 'number') {
          series.push({
            label: 'Reactions',
            data: [{ date: dateStr, total: String(synced.likes) }],
            percentageChange: 0,
          });
        }
        if (typeof synced.comments === 'number') {
          series.push({
            label: 'Comments',
            data: [{ date: dateStr, total: String(synced.comments) }],
            percentageChange: 0,
          });
        }
        if (typeof synced.shares === 'number') {
          series.push({
            label: 'Shares',
            data: [{ date: dateStr, total: String(synced.shares) }],
            percentageChange: 0,
          });
        }
        if (typeof synced.clicks === 'number') {
          series.push({
            label: 'Clicks',
            data: [{ date: dateStr, total: String(synced.clicks) }],
            percentageChange: 0,
          });
        }
        if (typeof synced.engagementRate === 'number') {
          series.push({
            label: 'Engagement Rate',
            data: [{ date: dateStr, total: String(synced.engagementRate) }],
            percentageChange: 0,
            average: true,
            ratio: true,
          });
        }
        return ok(series);
      }
    }
    return ok([]);
  }

  if (route.startsWith('/analytics/') && route.endsWith('/sync') && method === 'POST') {
    const parts = route.split('/').filter(Boolean);
    const integrationId = decodeURIComponent(parts[1] || '');
    const channel = ws.integrations.find((i) => i.id === integrationId);
    if (!channel) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const body = await readBody(req);
    const days = Number(body?.date || req.nextUrl.searchParams.get('date') || 30) || 30;
    const rawTzOffset =
      body?.tzOffset ?? req.nextUrl.searchParams.get('tzOffset');
    const tzOffset =
      rawTzOffset !== null && rawTzOffset !== undefined && rawTzOffset !== ''
        ? Number(rawTzOffset)
        : ws.profile.timezone || 0;

    const syncResult = await syncLinkedinChannelAnalytics({
      ws,
      integration: channel,
      idToken: sessionToken || undefined,
      force: true,
      days: Math.min(90, Math.max(7, days)),
    });

    const oauthConfig = getLinkedinOAuthConfig(
      channel.identifier === 'linkedin-page' ? 'organization' : 'personal'
    );
    const analytics = await getChannelAnalyticsPayload({
      ws,
      integration: channel,
      days,
      idToken: sessionToken || undefined,
      timezoneOffsetMinutes: Number.isFinite(tzOffset) ? tzOffset : 0,
      oauthConfig: {
        configured: oauthConfig.configured,
        missingEnvVars: oauthConfig.missingEnvVars,
        redirectUri: oauthConfig.redirectUri,
      },
    });

    return ok({
      ...syncResult,
      analytics,
    });
  }

  if (route.startsWith('/analytics/') && route.endsWith('/posts')) {
    const parts = route.split('/').filter(Boolean);
    const integrationId = decodeURIComponent(parts[1] || '');
    const days = Number(req.nextUrl.searchParams.get('date') || 7) || 7;
    const rawTzOffset = req.nextUrl.searchParams.get('tzOffset');
    const tzOffset =
      rawTzOffset !== null && rawTzOffset !== ''
        ? Number(rawTzOffset)
        : ws.profile.timezone || 0;
    const channel = ws.integrations.find((i) => i.id === integrationId);
    if (!channel) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const channelPosts = getChannelTopPosts({
      ws,
      integration: channel,
      days,
      timezoneOffsetMinutes: Number.isFinite(tzOffset) ? tzOffset : 0,
    });
    return ok(channelPosts);
  }

  if (route.startsWith('/analytics/')) {
    const integrationId = decodeURIComponent(route.replace('/analytics/', '').split('/')[0]);
    const days = Number(req.nextUrl.searchParams.get('date') || 7) || 7;
    const rawTzOffset = req.nextUrl.searchParams.get('tzOffset');
    const tzOffset =
      rawTzOffset !== null && rawTzOffset !== ''
        ? Number(rawTzOffset)
        : ws.profile.timezone || 0;
    const channel = ws.integrations.find((i) => i.id === integrationId);
    if (!channel) {
      return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
    }
    const oauthConfig = getLinkedinOAuthConfig(
      channel.identifier === 'linkedin-page' ? 'organization' : 'personal'
    );
    const payload = await getChannelAnalyticsPayload({
      ws,
      integration: channel,
      days,
      idToken: sessionToken || undefined,
      timezoneOffsetMinutes: Number.isFinite(tzOffset) ? tzOffset : 0,
      oauthConfig: {
        configured: oauthConfig.configured,
        missingEnvVars: oauthConfig.missingEnvVars,
        redirectUri: oauthConfig.redirectUri,
      },
    });
    return ok(payload);
  }

  // --- Signatures, Sets, Webhooks, Autopost, Teams, Shortlink, OAuth Apps ---
  if (route === '/signatures/default') {
    const def = ws.signatures.find((s) => s.autoAdd) || ws.signatures[0] || null;
    return ok(def);
  }
  if (route === '/signatures') {
    if (method === 'POST') {
      const body = await readBody(req);
      const item = {
        id: `sig-${Date.now()}`,
        content: body?.content || '',
        autoAdd: !!body?.autoAdd,
      };
      if (item.autoAdd) {
        ws.signatures.forEach((s) => (s.autoAdd = false));
      }
      ws.signatures.push(item);
      saveWorkspace(ws);
      return ok(item);
    }
    return ok(ws.signatures);
  }
  if (route.startsWith('/signatures/')) {
    const id = route.replace('/signatures/', '').split('/')[0];
    if (method === 'PUT') {
      const body = await readBody(req);
      const target = ws.signatures.find((s) => s.id === id);
      if (target) {
        if (body?.content !== undefined) target.content = body.content;
        if (body?.autoAdd !== undefined) {
          if (body.autoAdd) ws.signatures.forEach((s) => (s.autoAdd = false));
          target.autoAdd = !!body.autoAdd;
        }
        saveWorkspace(ws);
        return ok(target);
      }
      return NextResponse.json({ error: 'Signature not found.' }, { status: 404 });
    }
    if (method === 'DELETE') {
      ws.signatures = ws.signatures.filter((s) => s.id !== id);
      saveWorkspace(ws);
      return ok({ id });
    }
    return ok(ws.signatures);
  }

  if (route === '/sets') {
    if (method === 'POST') {
      const body = await readBody(req);
      if (body?.id) {
        const idx = ws.sets.findIndex((s) => s.id === body.id);
        if (idx >= 0) {
          ws.sets[idx] = {
            ...ws.sets[idx],
            name: body.name || ws.sets[idx].name,
            content: body.content ?? ws.sets[idx].content,
          };
          saveWorkspace(ws);
          return ok(ws.sets[idx]);
        }
      }
      const item = {
        id: `set-${Date.now()}`,
        name: body?.name || 'Untitled Set',
        content: body?.content || '{}',
      };
      ws.sets.push(item);
      saveWorkspace(ws);
      return ok(item);
    }
    return ok(ws.sets);
  }
  if (route.startsWith('/sets/')) {
    const id = route.replace('/sets/', '').split('/')[0];
    if (method === 'PUT') {
      const body = await readBody(req);
      const idx = ws.sets.findIndex((s) => s.id === id);
      if (idx >= 0) {
        ws.sets[idx] = { ...ws.sets[idx], ...body, id };
        saveWorkspace(ws);
        return ok(ws.sets[idx]);
      }
      return NextResponse.json({ error: 'Set not found.' }, { status: 404 });
    }
    if (method === 'DELETE') {
      ws.sets = ws.sets.filter((s) => s.id !== id);
      saveWorkspace(ws);
      return ok({ id });
    }
    return ok(ws.sets);
  }

  if (route === '/webhooks') {
    if (method === 'POST') {
      const body = await readBody(req);
      if (!body?.name || !body?.url || !isSafeWebhookUrl(body.url)) {
        return NextResponse.json(
          { error: 'A valid public HTTP/HTTPS webhook URL and name are required.' },
          { status: 400 }
        );
      }
      const item = {
        id: `wh-${Date.now()}`,
        name: String(body.name).trim(),
        url: String(body.url).trim(),
        integrations: Array.isArray(body.integrations) ? body.integrations : [],
      };
      ws.webhooks.push(item);
      saveWorkspace(ws);
      return ok(item);
    }
    if (method === 'PUT') {
      const body = await readBody(req);
      if (!body?.id || !body?.url || !isSafeWebhookUrl(body.url)) {
        return NextResponse.json(
          { error: 'Valid webhook id and public HTTP/HTTPS URL are required.' },
          { status: 400 }
        );
      }
      const idx = ws.webhooks.findIndex((w) => w.id === body.id);
      if (idx < 0) {
        return NextResponse.json({ error: 'Webhook not found.' }, { status: 404 });
      }
      ws.webhooks[idx] = {
        ...ws.webhooks[idx],
        name: String(body.name || ws.webhooks[idx].name).trim(),
        url: String(body.url).trim(),
        integrations: Array.isArray(body.integrations) ? body.integrations : [],
      };
      saveWorkspace(ws);
      return ok(ws.webhooks[idx]);
    }
    return ok(ws.webhooks);
  }
  if (route === '/webhooks/send' && method === 'POST') {
    const targetUrl = req.nextUrl.searchParams.get('url') || '';
    if (!isSafeWebhookUrl(targetUrl)) {
      return NextResponse.json(
        { error: 'Webhook URL must be a valid public http(s) address.' },
        { status: 400 }
      );
    }
    return ok({ ok: true, validated: true });
  }
  if (route.startsWith('/webhooks/')) {
    const id = route.replace('/webhooks/', '').split('/')[0];
    if (method === 'DELETE') {
      ws.webhooks = ws.webhooks.filter((w) => w.id !== id);
      saveWorkspace(ws);
      return ok({ id });
    }
    return ok(ws.webhooks);
  }

  if (route.startsWith('/automations')) {
    return ok([]);
  }
  if (route === '/autopost') {
    if (method === 'POST') {
      const body = await readBody(req);
      const item = {
        id: `ap-${Date.now()}`,
        name: body?.name || 'RSS Feed',
        url: body?.url || '',
        active: body?.active ?? true,
        integrations: Array.isArray(body?.integrations) ? body.integrations : [],
      };
      ws.autoposts.push(item);
      saveWorkspace(ws);
      return ok(item);
    }
    return ok(ws.autoposts);
  }
  if (route.startsWith('/autopost/')) {
    const id = route.replace('/autopost/', '').split('/')[0];
    if (method === 'DELETE') {
      ws.autoposts = ws.autoposts.filter((a) => a.id !== id);
      saveWorkspace(ws);
      return ok({ id });
    }
    return ok(ws.autoposts);
  }
  if (route.startsWith('/plugs')) {
    return ok([]);
  }
  if (route.startsWith('/third-party')) {
    return ok({ integrations: [] });
  }

  // Settings: Shortlink preference
  if (route === '/settings/shortlink') {
    if (method === 'POST') {
      const body = await readBody(req);
      const raw = body?.shortlink;
      if (raw !== 'ASK' && raw !== 'YES' && raw !== 'NO') {
        return NextResponse.json(
          { error: 'Invalid shortlink preference. Must be ASK, YES, or NO.' },
          { status: 400 }
        );
      }
      activeUser.shortlink = raw;
      saveWorkspace(ws);
      return ok({ shortlink: activeUser.shortlink });
    }
    return ok({
      shortlink:
        activeUser.shortlink === 'YES' ||
        activeUser.shortlink === 'NO' ||
        activeUser.shortlink === 'ASK'
          ? activeUser.shortlink
          : 'ASK',
    });
  }

  // Settings: Team management
  if (route === '/settings/team') {
    if (method === 'POST') {
      const body = await readBody(req);
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const role =
        body?.role === 'ADMIN' || body?.role === 'SUPERADMIN' ? body.role : 'USER';
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { error: 'Please enter a valid email address.' },
          { status: 400 }
        );
      }
      if (
        email === activeUser.email.toLowerCase() ||
        ws.teamMembers.some((m) => m.email.toLowerCase() === email)
      ) {
        return NextResponse.json(
          { error: 'This member is already part of your workspace.' },
          { status: 409 }
        );
      }
      const memberId = `tm-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
      const inviteToken = crypto.randomBytes(16).toString('hex');
      const origin = req.nextUrl.origin;
      const inviteUrl = `${origin}/auth/login?invite=${inviteToken}`;
      const member = {
        id: memberId,
        email,
        name: email.split('@')[0],
        role: role as 'SUPERADMIN' | 'ADMIN' | 'USER',
        pending: true,
        inviteUrl,
        createdAt: new Date().toISOString(),
      };
      ws.teamMembers.push(member);
      saveWorkspace(ws);
      return ok({ ok: true, url: inviteUrl, member });
    }

    const ownerEntry = {
      id: activeUser.id,
      user: {
        id: activeUser.id,
        email: activeUser.email,
        name: activeUser.name,
      },
      role: activeUser.role,
    };
    const memberEntries = ws.teamMembers.map((m) => ({
      id: m.id,
      user: {
        id: m.id,
        email: m.email,
        name: m.name,
      },
      role: m.role,
      pending: m.pending,
    }));
    return ok({ users: [ownerEntry, ...memberEntries] });
  }

  if (route.startsWith('/settings/team/') && method === 'DELETE') {
    const memberId = decodeURIComponent(route.replace('/settings/team/', '').split('/')[0]);
    if (memberId === activeUser.id) {
      return NextResponse.json(
        { error: 'You cannot remove the workspace owner.' },
        { status: 400 }
      );
    }
    const before = ws.teamMembers.length;
    ws.teamMembers = ws.teamMembers.filter((m) => m.id !== memberId);
    if (ws.teamMembers.length === before) {
      return NextResponse.json({ error: 'Team member not found.' }, { status: 404 });
    }
    saveWorkspace(ws);
    return ok({ ok: true, id: memberId });
  }

  if (route.startsWith('/settings/')) {
    return ok({});
  }

  if (route === '/oauth-apps' || route.startsWith('/oauth-apps/')) {
    if (route === '/oauth-apps' && method === 'POST') {
      const body = await readBody(req);
      const name = typeof body?.name === 'string' ? body.name.trim() : '';
      const redirectUrl = typeof body?.redirectUrl === 'string' ? body.redirectUrl.trim() : '';
      if (!name) {
        return NextResponse.json({ error: 'App name is required.' }, { status: 400 });
      }
      const appItem = {
        id: `app-${Date.now()}`,
        name,
        description: typeof body?.description === 'string' ? body.description.trim() : '',
        clientId: `cli_${crypto.randomBytes(12).toString('hex')}`,
        redirectUrl,
        createdAt: new Date().toISOString(),
      };
      ws.oauthApps.push(appItem);
      saveWorkspace(ws);
      return ok(appItem);
    }
    if (route.startsWith('/oauth-apps/') && method === 'DELETE') {
      const id = decodeURIComponent(route.replace('/oauth-apps/', '').split('/')[0]);
      ws.oauthApps = ws.oauthApps.filter((a) => a.id !== id);
      saveWorkspace(ws);
      return ok({ id });
    }
    return ok(ws.oauthApps);
  }

  if (route.startsWith('/billing')) {
    return ok({
      subscription: null,
      portal: null,
      credits: { credits: 100 },
    });
  }
  if (route.startsWith('/copilot/credits')) {
    return ok({ credits: 100 });
  }
  if (route === '/copilot/list') {
    return ok({ threads: [] });
  }
  if (route.startsWith('/copilot')) {
    return ok({ messages: [], threads: [] });
  }
  if (route.startsWith('/comments')) {
    return ok([]);
  }

  return ok({});
}

async function safeHandle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> }
) {
  try {
    return await handle(req, ctx);
  } catch (err) {
    const resolved = await ctx.params.catch(() => ({ path: [] }));
    const route = '/' + (resolved.path || []).join('/');
    console.error('[SOCIA API Error]', {
      method: req.method,
      route,
      category: 'UNHANDLED_API_ERROR',
      message: err instanceof Error ? err.message : 'Unexpected API error',
    });
    return NextResponse.json(
      {
        error: 'An internal backend error occurred while processing your request.',
        category: 'UNHANDLED_API_ERROR',
      },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return safeHandle(req, ctx);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return safeHandle(req, ctx);
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return safeHandle(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return safeHandle(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return safeHandle(req, ctx);
}
