import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface WorkspaceUserProfile {
  id: string;
  email: string;
  name: string;
  bio: string;
  workspaceName: string;
  picture: string | null;
  providerName: 'LOCAL' | 'GOOGLE' | 'GITHUB' | 'GENERIC' | 'AUTHENTIK' | 'FARCASTER' | 'WALLET';
  activated: boolean;
  role: 'USER' | 'ADMIN' | 'SUPERADMIN';
  isSuperAdmin: boolean;
  orgId: string;
  publicApi: string;
  tier: 'FREE' | 'STANDARD' | 'PRO' | 'ULTIMATE' | 'TEAM';
  isLifetime: boolean;
  impersonate: boolean;
  allowTrial: boolean;
  isTrailing: boolean;
  streakSince: string | null;
  timezone: number;
  timezoneName: string | null;
  sendSuccessEmails: boolean;
  sendFailureEmails: boolean;
  sendStreakEmails: boolean;
  shortlink: 'ASK' | 'YES' | 'NO';
  createdAt: string;
}

export interface WorkspaceIntegrationOAuth {
  provider: 'linkedin' | 'linkedin-page' | 'instagram' | 'instagram-standalone';
  accountType: 'personal' | 'organization' | 'business';
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  refreshTokenExpiresAt?: string;
  scopes: string[];
  memberId?: string;
  memberUrn?: string;
  organizationId?: string;
  organizationUrn?: string;
  pageId?: string;
  instagramBusinessId?: string;
  vanityName?: string;
  email?: string;
  connectedAt: string;
  lastRefreshedAt?: string;
  status: 'connected' | 'expired' | 'disconnected' | 'error';
  lastError?: string;
}

export interface SyncedPostAnalytics {
  id: string;
  externalId: string;
  content: string;
  image?: string;
  publishDate: string;
  releaseURL?: string;
  impressions?: number | null;
  reach?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  clicks?: number | null;
  engagementRate?: number | null;
  unavailableMetrics?: string[];
}

export interface UnavailableMetricNote {
  metric: string;
  reason: string;
}

export interface WorkspaceAnalyticsSync {
  lastSyncedAt?: string;
  nextSyncAllowedAt?: string;
  status: 'idle' | 'syncing' | 'ok' | 'partial' | 'error' | 'rate_limited' | 'auth_expired';
  lastError?: string;
  unavailableMetrics?: UnavailableMetricNote[];
  permissionWarnings?: string[];
  dailyMetrics?: Record<string, Record<string, number>>;
  followerStats?: {
    totalFollowers?: number | null;
    organicFollowerGain?: number | null;
    paidFollowerGain?: number | null;
  };
  syncedPosts?: SyncedPostAnalytics[];
  firestoreSyncedAt?: string;
  firestoreDocCount?: number;
}

export interface WorkspaceIntegration {
  id: string;
  name: string;
  originalName?: string;
  identifier: string;
  providerIdentifier: string;
  internalId: string;
  organizationId: string;
  picture: string;
  disabled: boolean;
  profile: string;
  display?: string;
  customer?: { id: string; name: string } | null;
  inBetweenSteps: boolean;
  refreshNeeded: boolean;
  type: 'social' | 'article';
  postingTimes: string;
  time: Array<{ time: number }>;
  analyticsDays: number[];
  changeNickName: boolean;
  changeProfilePicture: boolean;
  additionalSettings?: string;
  /** Server-only OAuth credentials; NEVER serialize to API responses. */
  oauth?: WorkspaceIntegrationOAuth;
  /** Server-side cached analytics sync metadata & post snapshots. */
  analyticsSync?: WorkspaceAnalyticsSync;
}

export function sanitizeIntegrationForClient(
  integration: WorkspaceIntegration
): Omit<WorkspaceIntegration, 'oauth' | 'analyticsSync'> & {
  connectionStatus: 'connected' | 'expired' | 'not_connected' | 'error';
  accountType?: 'personal' | 'organization' | 'business';
  connectedAt?: string | null;
  tokenExpiresAt?: string | null;
  grantedScopes?: string[];
  lastSyncedAt?: string | null;
  syncStatus?: WorkspaceAnalyticsSync['status'];
  syncError?: string | null;
} {
  const { oauth, analyticsSync, ...safe } = integration;
  let connectionStatus: 'connected' | 'expired' | 'not_connected' | 'error' = 'not_connected';
  if (oauth?.accessToken) {
    if (oauth.status === 'expired' || integration.refreshNeeded) {
      connectionStatus = 'expired';
    } else if (oauth.status === 'error') {
      connectionStatus = 'error';
    } else if (oauth.status === 'disconnected') {
      connectionStatus = 'not_connected';
    } else {
      const expiresMs = Date.parse(oauth.expiresAt);
      if (Number.isFinite(expiresMs) && expiresMs <= Date.now() && !oauth.refreshToken) {
        connectionStatus = 'expired';
      } else {
        connectionStatus = 'connected';
      }
    }
  } else if (oauth?.status === 'expired') {
    connectionStatus = 'expired';
  }

  return {
    ...safe,
    refreshNeeded: safe.refreshNeeded || connectionStatus === 'expired',
    connectionStatus,
    accountType: oauth?.accountType,
    connectedAt: oauth?.connectedAt || null,
    tokenExpiresAt: oauth?.expiresAt || null,
    grantedScopes: oauth?.scopes || [],
    lastSyncedAt: analyticsSync?.lastSyncedAt || null,
    syncStatus: analyticsSync?.status || 'idle',
    syncError: analyticsSync?.lastError || oauth?.lastError || null,
  };
}

export interface WorkspacePost {
  id: string;
  group: string;
  state: 'QUEUE' | 'PUBLISHED' | 'ERROR' | 'DRAFT';
  publishDate: string;
  content: string;
  organizationId: string;
  integrationId: string;
  integration: WorkspaceIntegration;
  image: string;
  settings: string;
  releaseURL?: string;
  intervalInDays?: number | null;
  tags: Array<{ tag: { id: string; name: string; color: string } }>;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMedia {
  id: string;
  name: string;
  path: string;
  organizationId: string;
  type: 'image' | 'video';
  mimeType?: string;
  fileSize: number;
  alt?: string | null;
  thumbnail?: string | null;
  thumbnailTimestamp?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceTeamMember {
  id: string;
  email: string;
  name: string;
  role: 'SUPERADMIN' | 'ADMIN' | 'USER';
  pending?: boolean;
  inviteUrl?: string;
  createdAt: string;
}

export interface WorkspaceData {
  uid: string;
  profile: WorkspaceUserProfile;
  integrations: WorkspaceIntegration[];
  posts: WorkspacePost[];
  tags: Array<{ id: string; name: string; color: string }>;
  media: WorkspaceMedia[];
  signatures: Array<{ id: string; content: string; autoAdd: boolean }>;
  sets: Array<{ id: string; name: string; content: string }>;
  webhooks: Array<{ id: string; name: string; url: string; integrations: any[] }>;
  autoposts: Array<{ id: string; name: string; url: string; active: boolean; integrations: any[] }>;
  teamMembers: WorkspaceTeamMember[];
  oauthApps: Array<{
    id: string;
    name: string;
    description: string;
    clientId: string;
    redirectUrl: string;
    createdAt: string;
  }>;
  updatedAt: string;
}

const DATA_ROOT = path.resolve(
  process.env.SOCIA_DATA_DIRECTORY || path.join(process.cwd(), '.socia-data')
);

export function getUploadRootDir(): string {
  const configured = process.env.UPLOAD_DIRECTORY?.trim();
  const resolved = configured
    ? path.resolve(configured)
    : path.resolve(process.cwd(), '.socia-uploads');
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true, mode: 0o750 });
  }
  return resolved;
}

export function sanitizeUidSegment(uid: string): string {
  const cleaned = uid.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 128) {
    throw new Error('Invalid user identifier');
  }
  return cleaned;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_ROOT)) {
    fs.mkdirSync(DATA_ROOT, { recursive: true, mode: 0o700 });
  }
}

function workspaceFilePath(uid: string): string {
  const safeUid = sanitizeUidSegment(uid);
  const target = path.resolve(DATA_ROOT, `${safeUid}.json`);
  if (!target.startsWith(DATA_ROOT + path.sep)) {
    throw new Error('Invalid workspace path');
  }
  return target;
}

export function generateApiKey(): string {
  return `soc_${crypto.randomBytes(24).toString('hex')}`;
}

export function createDefaultProfile(identity: {
  uid: string;
  email: string;
  displayName?: string;
  picture?: string | null;
}): WorkspaceUserProfile {
  const fallbackName =
    identity.displayName?.trim() ||
    (identity.email.includes('@') ? identity.email.split('@')[0] : 'SOCIA User');

  return {
    id: identity.uid,
    email: identity.email,
    name: fallbackName,
    bio: '',
    workspaceName: `${fallbackName}'s Workspace`,
    picture: identity.picture || null,
    providerName: 'LOCAL',
    activated: true,
    role: 'SUPERADMIN',
    isSuperAdmin: true,
    orgId: `org-${sanitizeUidSegment(identity.uid).slice(0, 12)}`,
    publicApi: generateApiKey(),
    tier: 'PRO',
    isLifetime: false,
    impersonate: false,
    allowTrial: false,
    isTrailing: false,
    streakSince: null,
    timezone: 0,
    timezoneName: null,
    sendSuccessEmails: true,
    sendFailureEmails: true,
    sendStreakEmails: false,
    shortlink: 'ASK',
    createdAt: new Date().toISOString(),
  };
}

const memoryCache = new Map<string, WorkspaceData>();

function createDefaultIntegrations(orgId: string): WorkspaceIntegration[] {
  return [
    {
      id: 'int-x-1',
      internalId: 'x-workspace-1',
      organizationId: orgId,
      name: 'Socia Studio',
      picture: '/icons/platforms/x.png',
      providerIdentifier: 'x',
      identifier: 'x',
      type: 'social',
      profile: 'socia_studio',
      disabled: false,
      inBetweenSteps: false,
      refreshNeeded: false,
      display: '@socia_studio',
      postingTimes: JSON.stringify([{ time: 540 }, { time: 780 }, { time: 1020 }]),
      time: [{ time: 540 }, { time: 780 }, { time: 1020 }],
      analyticsDays: [7, 30, 90],
      changeNickName: true,
      changeProfilePicture: false,
      additionalSettings: '[]',
      customer: null,
    },
    {
      id: 'int-linkedin-1',
      internalId: 'li-workspace-1',
      organizationId: orgId,
      name: 'SOCIA Official',
      picture: '/icons/platforms/linkedin.png',
      providerIdentifier: 'linkedin',
      identifier: 'linkedin',
      type: 'social',
      profile: 'socia-official',
      disabled: false,
      inBetweenSteps: false,
      refreshNeeded: false,
      display: 'SOCIA Official',
      postingTimes: JSON.stringify([{ time: 600 }, { time: 900 }]),
      time: [{ time: 600 }, { time: 900 }],
      analyticsDays: [7, 30, 90],
      changeNickName: true,
      changeProfilePicture: false,
      additionalSettings: '[]',
      customer: null,
    },
  ];
}

function createDefaultTags() {
  return [
    { id: 'tag-1', name: 'Launch', color: '#2563eb' },
    { id: 'tag-2', name: 'Product Update', color: '#0891b2' },
  ];
}

export function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspace(identity: {
  uid: string;
  email: string;
  displayName?: string;
  picture?: string | null;
}): WorkspaceData {
  const cached = memoryCache.get(identity.uid);
  if (cached) {
    if (identity.email && cached.profile.email !== identity.email) {
      cached.profile.email = identity.email;
    }
    return cached;
  }

  ensureDataDir();
  const filePath = workspaceFilePath(identity.uid);
  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
      const defaults = createDefaultProfile(identity);
      const rawShortlink = (parsed.profile as any)?.shortlink;
      const normalizedShortlink: 'ASK' | 'YES' | 'NO' =
        rawShortlink === 'YES' || rawShortlink === 'NO' || rawShortlink === 'ASK'
          ? rawShortlink
          : rawShortlink === true
          ? 'YES'
          : rawShortlink === false
          ? 'NO'
          : 'ASK';
      const profile: WorkspaceUserProfile = {
        ...defaults,
        ...(parsed.profile || {}),
        id: identity.uid,
        email: identity.email || parsed.profile?.email || defaults.email,
        providerName: parsed.profile?.providerName || 'LOCAL',
        shortlink: normalizedShortlink,
      };
      const workspace: WorkspaceData = {
        uid: identity.uid,
        profile,
        integrations: Array.isArray(parsed.integrations)
          ? parsed.integrations.map((i) => ({
              ...i,
              organizationId: i.organizationId || profile.orgId,
              postingTimes:
                i.postingTimes ||
                JSON.stringify(
                  Array.isArray(i.time) && i.time.length > 0
                    ? i.time
                    : [{ time: 540 }, { time: 780 }, { time: 1080 }]
                ),
              analyticsDays:
                Array.isArray(i.analyticsDays) && i.analyticsDays.length > 0
                  ? i.analyticsDays
                  : [7, 30, 90],
              time:
                Array.isArray(i.time) && i.time.length > 0
                  ? i.time
                  : [{ time: 540 }, { time: 780 }, { time: 1080 }],
            }))
          : createDefaultIntegrations(profile.orgId),
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : createDefaultTags(),
        media: Array.isArray(parsed.media) ? parsed.media : [],
        signatures: Array.isArray(parsed.signatures) ? parsed.signatures : [],
        sets: Array.isArray(parsed.sets) ? parsed.sets : [],
        webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
        autoposts: Array.isArray(parsed.autoposts) ? parsed.autoposts : [],
        teamMembers: Array.isArray(parsed.teamMembers) ? parsed.teamMembers : [],
        oauthApps: Array.isArray(parsed.oauthApps) ? parsed.oauthApps : [],
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
      memoryCache.set(identity.uid, workspace);
      return workspace;
    } catch {
      // Fall through to initialize a clean workspace if the file is unreadable
    }
  }

  const profile = createDefaultProfile(identity);
  const fresh: WorkspaceData = {
    uid: identity.uid,
    profile,
    integrations: createDefaultIntegrations(profile.orgId),
    posts: [],
    tags: createDefaultTags(),
    media: [],
    signatures: [],
    sets: [],
    webhooks: [],
    autoposts: [],
    teamMembers: [],
    oauthApps: [],
    updatedAt: new Date().toISOString(),
  };
  memoryCache.set(identity.uid, fresh);
  saveWorkspace(fresh);
  return fresh;
}

export function saveWorkspace(workspace: WorkspaceData): void {
  ensureDataDir();
  workspace.updatedAt = new Date().toISOString();
  memoryCache.set(workspace.uid, workspace);
  const filePath = workspaceFilePath(workspace.uid);
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(workspace, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

export function deleteWorkspace(uid: string): void {
  memoryCache.delete(uid);
  try {
    const filePath = workspaceFilePath(uid);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup errors
  }
  try {
    const uploadRoot = getUploadRootDir();
    const userUploadDir = path.resolve(uploadRoot, sanitizeUidSegment(uid));
    if (
      userUploadDir.startsWith(uploadRoot + path.sep) &&
      fs.existsSync(userUploadDir)
    ) {
      fs.rmSync(userUploadDir, { recursive: true, force: true });
    }
  } catch {
    // ignore upload cleanup errors
  }
}

// --- Firestore REST synchronization matching /firestore.rules ---

function getFirebaseProjectId(): string {
  return (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    ''
  ).trim();
}

async function firestoreCommit(
  idToken: string,
  writes: any[]
): Promise<{ ok: boolean; error?: string }> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken) {
    return { ok: false, error: 'Firebase project configuration missing.' };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents:commit`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ writes }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, error: text || `Firestore commit failed (${res.status})` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Firestore network error' };
  }
}

async function firestoreGetDoc(
  idToken: string,
  docPath: string
): Promise<{ exists: boolean; data?: any }> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken) return { exists: false };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/${docPath}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!res.ok) return { exists: false };
    const data = await res.json();
    return { exists: true, data };
  } catch {
    return { exists: false };
  }
}

export async function syncEmailSettingsToFirestore(
  idToken: string,
  uid: string,
  settings: {
    sendSuccessEmails: boolean;
    sendFailureEmails: boolean;
    sendStreakEmails: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return { ok: true };
  const docName = `projects/${projectId}/databases/(default)/documents/settings/${uid}`;
  return firestoreCommit(idToken, [
    {
      update: {
        name: docName,
        fields: {
          userId: { stringValue: uid },
          sendSuccessEmails: { booleanValue: Boolean(settings.sendSuccessEmails) },
          sendFailureEmails: { booleanValue: Boolean(settings.sendFailureEmails) },
          sendStreakEmails: { booleanValue: Boolean(settings.sendStreakEmails) },
        },
      },
      updateTransforms: [
        {
          fieldPath: 'updatedAt',
          setToServerValue: 'REQUEST_TIME',
        },
      ],
    },
  ]);
}

export async function syncUserProfileToFirestore(
  idToken: string,
  uid: string,
  profile: {
    displayName: string;
    avatarUrl?: string;
    email: string;
    timezone?: string | null;
  }
): Promise<{ ok: boolean; error?: string }> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return { ok: true };

  const safeDisplay = (profile.displayName || 'SOCIA User').trim().slice(0, 100) || 'SOCIA User';
  const safeAvatar =
    profile.avatarUrl && /^https?:\/\//i.test(profile.avatarUrl)
      ? profile.avatarUrl.slice(0, 500)
      : '';
  const safeTimezone = (profile.timezone || 'UTC').slice(0, 64);

  const userDocPath = `users/${uid}`;
  const privateDocPath = `users/${uid}/private/account`;
  const [existingUser, existingPrivate] = await Promise.all([
    firestoreGetDoc(idToken, userDocPath),
    firestoreGetDoc(idToken, privateDocPath),
  ]);

  const userDocName = `projects/${projectId}/databases/(default)/documents/${userDocPath}`;
  const privateDocName = `projects/${projectId}/databases/(default)/documents/${privateDocPath}`;

  const writes: any[] = [];

  if (existingUser.exists) {
    writes.push({
      update: {
        name: userDocName,
        fields: {
          displayName: { stringValue: safeDisplay },
          avatarUrl: { stringValue: safeAvatar },
        },
      },
      updateMask: { fieldPaths: ['displayName', 'avatarUrl'] },
      updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    });
  } else {
    writes.push({
      update: {
        name: userDocName,
        fields: {
          userId: { stringValue: uid },
          displayName: { stringValue: safeDisplay },
          avatarUrl: { stringValue: safeAvatar },
          role: { stringValue: 'member' },
        },
      },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    });
  }

  if (profile.email && profile.email.includes('@')) {
    if (existingPrivate.exists) {
      writes.push({
        update: {
          name: privateDocName,
          fields: {
            email: { stringValue: profile.email.slice(0, 254) },
            timezone: { stringValue: safeTimezone },
          },
        },
        updateMask: { fieldPaths: ['email', 'timezone'] },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });
    } else {
      writes.push({
        update: {
          name: privateDocName,
          fields: {
            userId: { stringValue: uid },
            email: { stringValue: profile.email.slice(0, 254) },
            timezone: { stringValue: safeTimezone },
          },
        },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
    }
  }

  return firestoreCommit(idToken, writes);
}

// --- Short-TTL verified Firebase ID token cache (used by /api/[...path] & /api/uploads) ---

export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  displayName?: string;
  picture?: string;
}

const TOKEN_CACHE_TTL_MS = 60_000;
const tokenVerifyCache = new Map<
  string,
  { identity: VerifiedFirebaseIdentity; expiresAt: number }
>();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function verifyFirebaseIdTokenCached(
  idToken: string
): Promise<VerifiedFirebaseIdentity | null> {
  if (!idToken || idToken.length < 20) return null;
  const key = hashToken(idToken);
  const now = Date.now();
  const cached = tokenVerifyCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.identity;
  }

  const apiKey =
    process.env.FIREBASE_WEB_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      tokenVerifyCache.delete(key);
      return null;
    }
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId || !user?.email) return null;
    const identity: VerifiedFirebaseIdentity = {
      uid: user.localId,
      email: user.email,
      displayName: user.displayName || undefined,
      picture: user.photoUrl || undefined,
    };
    if (tokenVerifyCache.size > 500) {
      tokenVerifyCache.clear();
    }
    tokenVerifyCache.set(key, {
      identity,
      expiresAt: now + TOKEN_CACHE_TTL_MS,
    });
    return identity;
  } catch {
    return null;
  }
}

export function invalidateVerifiedToken(idToken?: string): void {
  if (!idToken) return;
  tokenVerifyCache.delete(hashToken(idToken));
}
