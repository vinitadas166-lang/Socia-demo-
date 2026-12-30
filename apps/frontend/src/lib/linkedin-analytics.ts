import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  saveWorkspace,
  SyncedPostAnalytics,
  UnavailableMetricNote,
  WorkspaceData,
  WorkspaceIntegration,
} from '@gitroom/frontend/lib/workspace-store';
import {
  FirestoreMetricInput,
  readAnalyticsMetricsFromFirestore,
  saveAnalyticsMetricsToFirestore,
} from '@gitroom/frontend/lib/firestore-analytics';
import { refreshLinkedinAccessToken } from '@gitroom/frontend/lib/linkedin-oauth';

dayjs.extend(utc);

const LINKEDIN_API_VERSION = '202502';
const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5m before expiry
const MAX_RETRY_ATTEMPTS = 2;

export interface AnalyticsSeriesItem {
  label: string;
  metricKey: string;
  data: Array<{ date: string; total: string }>;
  total: string;
  percentageChange: number;
  average?: boolean;
  ratio?: boolean;
  aggregation?: 'sum' | 'average' | 'latest';
  previous?: { total: string; from: string; to: string };
}

export interface ChannelAnalyticsResponse {
  metrics: AnalyticsSeriesItem[];
  summary: {
    totalImpressions: number | null;
    totalReach: number | null;
    totalEngagement: number | null;
    totalLikes: number | null;
    totalComments: number | null;
    totalShares: number | null;
    totalClicks: number | null;
    engagementRate: number | null;
    followers: number | null;
    followerGain: number | null;
  };
  meta: {
    channelId: string;
    provider: string;
    accountType: 'personal' | 'organization' | 'business' | null;
    connectionStatus: 'connected' | 'expired' | 'not_connected' | 'error';
    oauthConfigured: boolean;
    missingEnvVars: string[];
    redirectUri: string;
    grantedScopes: string[];
    lastSyncedAt: string | null;
    nextSyncAllowedAt: string | null;
    syncStatus: string;
    syncError: string | null;
    unavailableMetrics: UnavailableMetricNote[];
    permissionWarnings: string[];
    source: 'firestore' | 'linkedin_api' | 'none';
    firestoreDocCount: number;
    dateRange: { days: number; startDate: string; endDate: string; timezone: string };
    hasPublishedPosts: boolean;
  };
}

export interface SyncExecutionResult {
  ok: boolean;
  status:
    | 'ok'
    | 'partial'
    | 'not_connected'
    | 'auth_expired'
    | 'rate_limited'
    | 'error'
    | 'skipped_cooldown';
  lastSyncedAt: string | null;
  firestoreWritten: number;
  unavailableMetrics: UnavailableMetricNote[];
  permissionWarnings: string[];
  error?: string;
}

const globalSyncStore = globalThis as typeof globalThis & {
  __sociaAnalyticsSyncLocks?: Map<string, Promise<SyncExecutionResult>>;
};

const inFlightSyncLocks = (globalSyncStore.__sociaAnalyticsSyncLocks ??= new Map());

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripHtml(html: string): string {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toLocalDateKey(isoOrMs: string | number, timezoneOffsetMinutes: number): string {
  const base = typeof isoOrMs === 'number' ? dayjs.utc(isoOrMs) : dayjs.utc(isoOrMs);
  if (!base.isValid()) return dayjs.utc().format('YYYY-MM-DD');
  // timezoneOffsetMinutes follows standard UTC offset (e.g. +120 for UTC+2, -300 for UTC-5)
  const clamped = Number.isFinite(timezoneOffsetMinutes)
    ? Math.max(-840, Math.min(840, timezoneOffsetMinutes))
    : 0;
  return base.add(clamped, 'minute').format('YYYY-MM-DD');
}

function buildDateRangeKeys(days: number, timezoneOffsetMinutes: number): {
  dates: string[];
  prevDates: string[];
  startDate: string;
  endDate: string;
  prevStart: string;
  prevEnd: string;
} {
  const validDays = Number.isFinite(days) && days > 0 ? Math.min(365, Math.floor(days)) : 7;
  const clamped = Number.isFinite(timezoneOffsetMinutes)
    ? Math.max(-840, Math.min(840, timezoneOffsetMinutes))
    : 0;
  const endDay = dayjs.utc().add(clamped, 'minute').startOf('day');
  const startDay = endDay.subtract(validDays - 1, 'day');
  const prevEnd = startDay.subtract(1, 'day');
  const prevStart = prevEnd.subtract(validDays - 1, 'day');

  const dates: string[] = [];
  for (let i = 0; i < validDays; i++) {
    dates.push(startDay.add(i, 'day').format('YYYY-MM-DD'));
  }
  const prevDates: string[] = [];
  for (let i = 0; i < validDays; i++) {
    prevDates.push(prevStart.add(i, 'day').format('YYYY-MM-DD'));
  }

  return {
    dates,
    prevDates,
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    prevStart: prevDates[0],
    prevEnd: prevDates[prevDates.length - 1],
  };
}

interface LinkedinFetchOutcome {
  ok: boolean;
  status: number;
  data?: any;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  authExpired?: boolean;
  permissionDenied?: boolean;
  errorMessage?: string;
}

async function linkedinApiGet(
  url: string,
  accessToken: string,
  useRestVersion = true
): Promise<LinkedinFetchOutcome> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'X-Restli-Protocol-Version': '2.0.0',
  };
  if (useRestVersion) {
    headers['LinkedIn-Version'] = LINKEDIN_API_VERSION;
  }

  let lastError = 'LinkedIn API request failed.';
  for (let attempt = 0; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers,
        cache: 'no-store',
      });

      if (res.status === 401) {
        return {
          ok: false,
          status: 401,
          authExpired: true,
          errorMessage: 'LinkedIn access token has expired or was revoked. Please reconnect LinkedIn.',
        };
      }

      if (res.status === 429) {
        const retryAfterRaw = res.headers.get('retry-after');
        const retryAfterSeconds = Math.max(60, Number(retryAfterRaw) || 300);
        return {
          ok: false,
          status: 429,
          rateLimited: true,
          retryAfterSeconds,
          errorMessage: `LinkedIn API rate limit reached. Next sync allowed in ${retryAfterSeconds}s.`,
        };
      }

      if (res.status === 403) {
        const body = await res.json().catch(() => ({} as any));
        return {
          ok: false,
          status: 403,
          permissionDenied: true,
          errorMessage:
            body?.message ||
            'LinkedIn API denied access for this metric under the currently granted permissions.',
        };
      }

      if (res.status >= 500 && attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(500 * Math.pow(3, attempt));
        continue;
      }

      const body = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          data: body,
          errorMessage:
            body?.message || `LinkedIn API responded with HTTP ${res.status}.`,
        };
      }

      return { ok: true, status: res.status, data: body };
    } catch (err: any) {
      lastError = err?.message || 'Network error contacting LinkedIn API.';
      if (attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(500 * Math.pow(3, attempt));
        continue;
      }
    }
  }

  return { ok: false, status: 0, errorMessage: lastError };
}

/**
 * Ensures the LinkedIn integration has a valid access token.
 * Automatically refreshes via refresh_token when supported and expiring/expired.
 * Marks integration `refreshNeeded = true` and `oauth.status = 'expired'` if refresh is unavailable or fails.
 */
export async function ensureFreshLinkedinToken(
  ws: WorkspaceData,
  integration: WorkspaceIntegration
): Promise<{
  ok: boolean;
  accessToken?: string;
  status: 'ok' | 'not_connected' | 'auth_expired';
  error?: string;
}> {
  const oauth = integration.oauth;
  if (!oauth || !oauth.accessToken || oauth.status === 'disconnected') {
    return {
      ok: false,
      status: 'not_connected',
      error: 'LinkedIn account is not connected yet.',
    };
  }

  const expiresMs = Date.parse(oauth.expiresAt);
  const needsRefresh =
    oauth.status === 'expired' ||
    integration.refreshNeeded ||
    (Number.isFinite(expiresMs) && expiresMs - Date.now() <= TOKEN_REFRESH_BUFFER_MS);

  if (!needsRefresh) {
    return { ok: true, accessToken: oauth.accessToken, status: 'ok' };
  }

  if (!oauth.refreshToken) {
    oauth.status = 'expired';
    oauth.lastError =
      'LinkedIn access token expired and no refresh token was issued by LinkedIn. Please reconnect your account.';
    integration.refreshNeeded = true;
    integration.analyticsSync = {
      ...(integration.analyticsSync || { status: 'auth_expired' }),
      status: 'auth_expired',
      lastError: oauth.lastError,
    };
    saveWorkspace(ws);
    return { ok: false, status: 'auth_expired', error: oauth.lastError };
  }

  const refreshExpiresMs = oauth.refreshTokenExpiresAt
    ? Date.parse(oauth.refreshTokenExpiresAt)
    : NaN;
  if (Number.isFinite(refreshExpiresMs) && refreshExpiresMs <= Date.now()) {
    oauth.status = 'expired';
    oauth.lastError =
      'LinkedIn refresh token has expired. Please reconnect your LinkedIn account.';
    integration.refreshNeeded = true;
    integration.analyticsSync = {
      ...(integration.analyticsSync || { status: 'auth_expired' }),
      status: 'auth_expired',
      lastError: oauth.lastError,
    };
    saveWorkspace(ws);
    return { ok: false, status: 'auth_expired', error: oauth.lastError };
  }

  try {
    const refreshed = await refreshLinkedinAccessToken(oauth.refreshToken);
    const now = Date.now();
    oauth.accessToken = refreshed.accessToken;
    oauth.refreshToken = refreshed.refreshToken || oauth.refreshToken;
    oauth.expiresAt = new Date(now + refreshed.expiresIn * 1000).toISOString();
    if (refreshed.refreshTokenExpiresIn) {
      oauth.refreshTokenExpiresAt = new Date(
        now + refreshed.refreshTokenExpiresIn * 1000
      ).toISOString();
    }
    if (refreshed.scopes.length > 0) {
      oauth.scopes = refreshed.scopes;
    }
    oauth.lastRefreshedAt = new Date(now).toISOString();
    oauth.status = 'connected';
    oauth.lastError = undefined;
    integration.refreshNeeded = false;
    saveWorkspace(ws);
    return { ok: true, accessToken: oauth.accessToken, status: 'ok' };
  } catch (err: any) {
    oauth.status = 'expired';
    oauth.lastError =
      err?.message || 'Failed to refresh LinkedIn token. Please reconnect your account.';
    integration.refreshNeeded = true;
    integration.analyticsSync = {
      ...(integration.analyticsSync || { status: 'auth_expired' }),
      status: 'auth_expired',
      lastError: oauth.lastError,
    };
    saveWorkspace(ws);
    return { ok: false, status: 'auth_expired', error: oauth.lastError };
  }
}

/**
 * Synchronizes real analytics data from LinkedIn API for a connected integration
 * and persists retrieved daily metrics to Firestore `analytics/{metricId}`.
 * Deduplicated per (uid, integrationId) so concurrent triggers never create duplicate jobs.
 */
export async function syncLinkedinChannelAnalytics(params: {
  ws: WorkspaceData;
  integration: WorkspaceIntegration;
  idToken?: string;
  force?: boolean;
  days?: number;
}): Promise<SyncExecutionResult> {
  const { ws, integration, idToken, force = false } = params;
  const lockKey = `${ws.uid}:${integration.id}`;
  const existingLock = inFlightSyncLocks.get(lockKey);
  if (existingLock) {
    return existingLock;
  }

  const run = (async (): Promise<SyncExecutionResult> => {
    const nowMs = Date.now();
    const existingSync = integration.analyticsSync;

    // Respect rate-limit backoff window even on manual triggers
    if (existingSync?.nextSyncAllowedAt) {
      const nextAllowedMs = Date.parse(existingSync.nextSyncAllowedAt);
      if (Number.isFinite(nextAllowedMs) && nextAllowedMs > nowMs) {
        return {
          ok: false,
          status: 'rate_limited',
          lastSyncedAt: existingSync.lastSyncedAt || null,
          firestoreWritten: 0,
          unavailableMetrics: existingSync.unavailableMetrics || [],
          permissionWarnings: existingSync.permissionWarnings || [],
          error:
            existingSync.lastError ||
            'LinkedIn API rate limit active. Please wait before refreshing again.',
        };
      }
    }

    // Cooldown skip for automatic background syncs
    if (!force && existingSync?.lastSyncedAt) {
      const lastMs = Date.parse(existingSync.lastSyncedAt);
      if (Number.isFinite(lastMs) && nowMs - lastMs < AUTO_SYNC_INTERVAL_MS) {
        return {
          ok: true,
          status: 'skipped_cooldown',
          lastSyncedAt: existingSync.lastSyncedAt,
          firestoreWritten: 0,
          unavailableMetrics: existingSync.unavailableMetrics || [],
          permissionWarnings: existingSync.permissionWarnings || [],
        };
      }
    }

    const tokenCheck = await ensureFreshLinkedinToken(ws, integration);
    if (!tokenCheck.ok || !tokenCheck.accessToken) {
      return {
        ok: false,
        status: tokenCheck.status === 'auth_expired' ? 'auth_expired' : 'not_connected',
        lastSyncedAt: integration.analyticsSync?.lastSyncedAt || null,
        firestoreWritten: 0,
        unavailableMetrics: [],
        permissionWarnings: [],
        error: tokenCheck.error,
      };
    }

    const accessToken = tokenCheck.accessToken;
    const oauth = integration.oauth!;
    const syncDays = Math.min(90, Math.max(7, params.days || 90));
    const endMs = nowMs;
    const startMs = dayjs.utc().subtract(syncDays, 'day').startOf('day').valueOf();

    const dailyMetrics: Record<string, Record<string, number>> = {
      ...(integration.analyticsSync?.dailyMetrics || {}),
    };
    const unavailableMetrics: UnavailableMetricNote[] = [];
    const permissionWarnings: string[] = [];
    const syncedPosts: SyncedPostAnalytics[] = [];
    let followerStats = integration.analyticsSync?.followerStats || {};
    let hadRateLimit = false;
    let retryAfterSeconds = 0;
    let hadAuthExpired = false;
    let hadAnySuccess = false;

    const recordDaily = (dateKey: string, metricKey: string, val: number) => {
      if (!Number.isFinite(val)) return;
      if (!dailyMetrics[dateKey]) dailyMetrics[dateKey] = {};
      dailyMetrics[dateKey][metricKey] = val;
    };

    const addUnavailable = (metric: string, reason: string) => {
      if (!unavailableMetrics.some((u) => u.metric === metric)) {
        unavailableMetrics.push({ metric, reason });
      }
    };

    if (oauth.accountType === 'organization' && oauth.organizationUrn) {
      const orgUrnEncoded = encodeURIComponent(oauth.organizationUrn);
      const timeIntervals = `(timeRange:(start:${startMs},end:${endMs}),timeGranularityType:DAY)`;

      // 1. Organization Share Statistics (impressions, reach/uniqueImpressions, likes, comments, shares, clicks, engagement)
      const shareStatsRes = await linkedinApiGet(
        `https://api.linkedin.com/v2/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${orgUrnEncoded}&timeIntervals=${timeIntervals}`,
        accessToken
      );

      if (shareStatsRes.authExpired) {
        hadAuthExpired = true;
      } else if (shareStatsRes.rateLimited) {
        hadRateLimit = true;
        retryAfterSeconds = Math.max(retryAfterSeconds, shareStatsRes.retryAfterSeconds || 300);
      } else if (shareStatsRes.permissionDenied) {
        permissionWarnings.push(
          'Organization share analytics requires the LinkedIn Community Management API (r_organization_social) permission.'
        );
        addUnavailable('Impressions & Reach', 'Requires r_organization_social permission.');
        addUnavailable('Reactions, Comments, Shares & Clicks', 'Requires r_organization_social permission.');
      } else if (shareStatsRes.ok && Array.isArray(shareStatsRes.data?.elements)) {
        hadAnySuccess = true;
        for (const el of shareStatsRes.data.elements) {
          const stats = el?.totalShareStatistics;
          if (!stats) continue;
          const dateKey = dayjs.utc(el?.timeRange?.start || nowMs).format('YYYY-MM-DD');
          if (typeof stats.impressionCount === 'number') {
            recordDaily(dateKey, 'impressions', stats.impressionCount);
          }
          if (typeof stats.uniqueImpressionsCount === 'number') {
            recordDaily(dateKey, 'reach', stats.uniqueImpressionsCount);
          }
          if (typeof stats.likeCount === 'number') {
            recordDaily(dateKey, 'likes', stats.likeCount);
          }
          if (typeof stats.commentCount === 'number') {
            recordDaily(dateKey, 'comments', stats.commentCount);
          }
          if (typeof stats.shareCount === 'number') {
            recordDaily(dateKey, 'shares', stats.shareCount);
          }
          if (typeof stats.clickCount === 'number') {
            recordDaily(dateKey, 'clicks', stats.clickCount);
          }
          if (typeof stats.engagement === 'number') {
            recordDaily(dateKey, 'engagement_rate', Number(stats.engagement.toFixed(6)));
          }
        }
      }

      // 2. Organization Follower Statistics (daily organic & paid follower gains)
      if (!hadAuthExpired && !hadRateLimit) {
        const followerRes = await linkedinApiGet(
          `https://api.linkedin.com/v2/organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity=${orgUrnEncoded}&timeIntervals=${timeIntervals}`,
          accessToken
        );

        if (followerRes.authExpired) {
          hadAuthExpired = true;
        } else if (followerRes.rateLimited) {
          hadRateLimit = true;
          retryAfterSeconds = Math.max(retryAfterSeconds, followerRes.retryAfterSeconds || 300);
        } else if (followerRes.permissionDenied) {
          addUnavailable('Follower Statistics', 'Requires rw_organization_admin or r_organization_followers permission.');
        } else if (followerRes.ok && Array.isArray(followerRes.data?.elements)) {
          hadAnySuccess = true;
          let totalOrganic = 0;
          let totalPaid = 0;
          for (const el of followerRes.data.elements) {
            const gains = el?.followerGains;
            if (!gains) continue;
            const dateKey = dayjs.utc(el?.timeRange?.start || nowMs).format('YYYY-MM-DD');
            const organic = Number(gains.organicFollowerGain) || 0;
            const paid = Number(gains.paidFollowerGain) || 0;
            totalOrganic += organic;
            totalPaid += paid;
            recordDaily(dateKey, 'follower_gain', organic + paid);
          }
          followerStats = {
            ...followerStats,
            organicFollowerGain: totalOrganic,
            paidFollowerGain: totalPaid,
          };
        }
      }

      // 3. Total Follower Count via Network Sizes API
      if (!hadAuthExpired && !hadRateLimit) {
        const networkSizeRes = await linkedinApiGet(
          `https://api.linkedin.com/v2/networkSizes/${orgUrnEncoded}?edgeType=CompanyFollowedByMember`,
          accessToken
        );
        if (networkSizeRes.ok && typeof networkSizeRes.data?.firstDegreeSize === 'number') {
          hadAnySuccess = true;
          followerStats = {
            ...followerStats,
            totalFollowers: networkSizeRes.data.firstDegreeSize,
          };
          recordDaily(
            dayjs.utc().format('YYYY-MM-DD'),
            'followers',
            networkSizeRes.data.firstDegreeSize
          );
        }
      }

      // 4. Organization Posts + Per-Post Share Statistics
      if (!hadAuthExpired && !hadRateLimit) {
        const postsRes = await linkedinApiGet(
          `https://api.linkedin.com/rest/posts?q=author&author=${orgUrnEncoded}&count=25&sortBy=LAST_MODIFIED`,
          accessToken
        );
        if (postsRes.authExpired) {
          hadAuthExpired = true;
        } else if (postsRes.rateLimited) {
          hadRateLimit = true;
          retryAfterSeconds = Math.max(retryAfterSeconds, postsRes.retryAfterSeconds || 300);
        } else if (postsRes.permissionDenied) {
          addUnavailable('Published Posts Feed', 'Requires r_organization_social permission.');
        } else if (postsRes.ok && Array.isArray(postsRes.data?.elements)) {
          hadAnySuccess = true;
          const rawPosts = postsRes.data.elements as any[];
          const postUrns = rawPosts.map((p) => String(p.id || '')).filter(Boolean);

          // Batch-fetch per-post lifetime share statistics
          const statsByPost = new Map<string, any>();
          if (postUrns.length > 0) {
            const shareParam = postUrns.map((u) => encodeURIComponent(u)).join(',');
            const batchStats = await linkedinApiGet(
              `https://api.linkedin.com/v2/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${orgUrnEncoded}&shares=List(${shareParam})`,
              accessToken
            );
            if (batchStats.ok && Array.isArray(batchStats.data?.elements)) {
              for (const el of batchStats.data.elements) {
                const key = el.share || el.ugcPost;
                if (key && el.totalShareStatistics) {
                  statsByPost.set(key, el.totalShareStatistics);
                }
              }
            }
          }

          for (const rawPost of rawPosts) {
            const urn = String(rawPost.id || '');
            if (!urn) continue;
            const publishedMs = Number(rawPost.publishedAt || rawPost.createdAt || nowMs);
            const stats = statsByPost.get(urn);
            syncedPosts.push({
              id: `li_${urn.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
              externalId: urn,
              content: String(rawPost.commentary || '').trim() || '(LinkedIn post)',
              publishDate: new Date(publishedMs).toISOString(),
              releaseURL: `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}`,
              impressions: typeof stats?.impressionCount === 'number' ? stats.impressionCount : null,
              reach:
                typeof stats?.uniqueImpressionsCount === 'number'
                  ? stats.uniqueImpressionsCount
                  : null,
              likes: typeof stats?.likeCount === 'number' ? stats.likeCount : null,
              comments: typeof stats?.commentCount === 'number' ? stats.commentCount : null,
              shares: typeof stats?.shareCount === 'number' ? stats.shareCount : null,
              clicks: typeof stats?.clickCount === 'number' ? stats.clickCount : null,
              engagementRate:
                typeof stats?.engagement === 'number' ? stats.engagement : null,
            });
          }
        }
      }
    } else if (oauth.memberUrn) {
      // Personal LinkedIn Member Profile
      // LinkedIn exposes member post analytics ONLY to apps approved for Member Post Analytics
      // (`r_member_postAnalytics`) or Community Management API (`r_member_social`).
      const startObj = dayjs.utc(startMs);
      const endObj = dayjs.utc(endMs);
      const dateRangeParam = `(start:(year:${startObj.year()},month:${startObj.month() + 1},day:${startObj.date()}),end:(year:${endObj.year()},month:${endObj.month() + 1},day:${endObj.date()}))`;

      const memberQueryTypes: Array<{ queryType: string; metricKey: string; label: string }> = [
        { queryType: 'IMPRESSION', metricKey: 'impressions', label: 'Impressions' },
        { queryType: 'MEMBERS_REACHED', metricKey: 'reach', label: 'Reach' },
        { queryType: 'REACTION', metricKey: 'likes', label: 'Reactions' },
        { queryType: 'COMMENT', metricKey: 'comments', label: 'Comments' },
        { queryType: 'RESHARE', metricKey: 'shares', label: 'Shares' },
      ];

      let memberAnalyticsDenied = false;
      for (const qt of memberQueryTypes) {
        if (hadAuthExpired || hadRateLimit || memberAnalyticsDenied) break;
        const res = await linkedinApiGet(
          `https://api.linkedin.com/rest/memberCreatorPostAnalytics?q=me&queryType=${qt.queryType}&aggregation=DAILY&dateRange=${dateRangeParam}`,
          accessToken
        );
        if (res.authExpired) {
          hadAuthExpired = true;
        } else if (res.rateLimited) {
          hadRateLimit = true;
          retryAfterSeconds = Math.max(retryAfterSeconds, res.retryAfterSeconds || 300);
        } else if (res.permissionDenied || res.status === 404) {
          memberAnalyticsDenied = true;
          permissionWarnings.push(
            'LinkedIn personal profile analytics requires the restricted r_member_postAnalytics scope (LinkedIn Creator/Community Management API approval). Connect a LinkedIn Company Page with r_organization_social for full page and post analytics.'
          );
          addUnavailable(
            'Personal Profile Impressions, Reach & Engagement',
            'LinkedIn restricts personal profile post analytics to apps approved for r_member_postAnalytics.'
          );
          addUnavailable(
            'Clicks & Follower History',
            'Not provided by LinkedIn for personal profiles via standard OpenID / Share on LinkedIn scopes.'
          );
        } else if (res.ok && Array.isArray(res.data?.elements)) {
          hadAnySuccess = true;
          for (const el of res.data.elements) {
            const dr = el?.dateRange?.start;
            if (!dr?.year || !dr?.month || !dr?.day) continue;
            const dateKey = `${dr.year}-${String(dr.month).padStart(2, '0')}-${String(
              dr.day
            ).padStart(2, '0')}`;
            if (typeof el.count === 'number') {
              recordDaily(dateKey, qt.metricKey, el.count);
            }
          }
        }
      }

      // Clicks are not exposed on memberCreatorPostAnalytics even when approved
      if (!memberAnalyticsDenied) {
        addUnavailable('Clicks', 'LinkedIn memberCreatorPostAnalytics API does not expose click counts.');
        addUnavailable('Follower Statistics', 'LinkedIn only exposes daily follower statistics for Company Pages.');
      }

      // Try fetching personal member posts (requires r_member_social)
      if (!hadAuthExpired && !hadRateLimit) {
        const memberUrnEncoded = encodeURIComponent(oauth.memberUrn);
        const postsRes = await linkedinApiGet(
          `https://api.linkedin.com/rest/posts?q=author&author=${memberUrnEncoded}&count=25`,
          accessToken
        );
        if (postsRes.authExpired) {
          hadAuthExpired = true;
        } else if (postsRes.rateLimited) {
          hadRateLimit = true;
          retryAfterSeconds = Math.max(retryAfterSeconds, postsRes.retryAfterSeconds || 300);
        } else if (postsRes.ok && Array.isArray(postsRes.data?.elements)) {
          hadAnySuccess = true;
          for (const rawPost of postsRes.data.elements) {
            const urn = String(rawPost.id || '');
            if (!urn) continue;
            const publishedMs = Number(rawPost.publishedAt || rawPost.createdAt || nowMs);
            syncedPosts.push({
              id: `li_${urn.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
              externalId: urn,
              content: String(rawPost.commentary || '').trim() || '(LinkedIn post)',
              publishDate: new Date(publishedMs).toISOString(),
              releaseURL: `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}`,
            });
          }
        } else if (postsRes.permissionDenied) {
          addUnavailable(
            'Personal Post History',
            'Reading personal LinkedIn posts requires LinkedIn r_member_social permission.'
          );
        }
      }
    }

    // Handle auth expiry discovered mid-sync
    if (hadAuthExpired) {
      oauth.status = 'expired';
      oauth.lastError =
        'LinkedIn rejected the access token (HTTP 401). Please reconnect your LinkedIn account.';
      integration.refreshNeeded = true;
      integration.analyticsSync = {
        ...(integration.analyticsSync || { status: 'auth_expired' }),
        status: 'auth_expired',
        lastError: oauth.lastError,
        unavailableMetrics,
        permissionWarnings,
      };
      saveWorkspace(ws);
      return {
        ok: false,
        status: 'auth_expired',
        lastSyncedAt: integration.analyticsSync.lastSyncedAt || null,
        firestoreWritten: 0,
        unavailableMetrics,
        permissionWarnings,
        error: oauth.lastError,
      };
    }

    // Handle rate limit
    if (hadRateLimit) {
      const nextAllowed = new Date(nowMs + retryAfterSeconds * 1000).toISOString();
      const rateMsg = `LinkedIn API rate limit reached (HTTP 429). Retry after ${retryAfterSeconds}s.`;
      integration.analyticsSync = {
        ...(integration.analyticsSync || { status: 'rate_limited' }),
        status: 'rate_limited',
        nextSyncAllowedAt: nextAllowed,
        lastError: rateMsg,
        dailyMetrics,
        followerStats,
        syncedPosts: syncedPosts.length > 0 ? syncedPosts : integration.analyticsSync?.syncedPosts,
        unavailableMetrics,
        permissionWarnings,
      };
      saveWorkspace(ws);
      return {
        ok: false,
        status: 'rate_limited',
        lastSyncedAt: integration.analyticsSync.lastSyncedAt || null,
        firestoreWritten: 0,
        unavailableMetrics,
        permissionWarnings,
        error: rateMsg,
      };
    }

    // Persist retrieved metrics to Firestore `analytics/{metricId}`
    const recordsToPersist: FirestoreMetricInput[] = [];
    for (const [dateKey, metricMap] of Object.entries(dailyMetrics)) {
      for (const [metricKey, val] of Object.entries(metricMap)) {
        if (Number.isFinite(val)) {
          recordsToPersist.push({ metricKey, date: dateKey, value: val });
        }
      }
    }

    let firestoreWritten = 0;
    let firestoreError: string | undefined;
    if (idToken) {
      const fsRes = await saveAnalyticsMetricsToFirestore(
        idToken,
        ws.uid,
        {
          integrationId: integration.id,
          provider: integration.providerIdentifier || integration.identifier || 'linkedin',
          handle: integration.display || integration.name || integration.profile || 'LinkedIn',
          disabled: integration.disabled,
        },
        recordsToPersist
      );
      firestoreWritten = fsRes.writtenCount;
      if (!fsRes.ok) {
        firestoreError = fsRes.error;
      }
    }

    const syncedAtIso = new Date().toISOString();
    const finalStatus: WorkspaceIntegration['analyticsSync'] extends infer T
      ? T extends { status: infer S }
        ? S
        : never
      : never =
      hadAnySuccess && unavailableMetrics.length === 0
        ? 'ok'
        : hadAnySuccess || permissionWarnings.length > 0
        ? 'partial'
        : 'ok';

    integration.analyticsSync = {
      lastSyncedAt: syncedAtIso,
      nextSyncAllowedAt: undefined,
      status: finalStatus,
      lastError: firestoreError,
      unavailableMetrics,
      permissionWarnings,
      dailyMetrics,
      followerStats,
      syncedPosts: syncedPosts.length > 0 ? syncedPosts : integration.analyticsSync?.syncedPosts || [],
      firestoreSyncedAt: idToken && !firestoreError ? syncedAtIso : integration.analyticsSync?.firestoreSyncedAt,
      firestoreDocCount: firestoreWritten,
    };
    saveWorkspace(ws);

    return {
      ok: true,
      status: finalStatus === 'partial' ? 'partial' : 'ok',
      lastSyncedAt: syncedAtIso,
      firestoreWritten,
      unavailableMetrics,
      permissionWarnings,
      error: firestoreError,
    };
  })();

  inFlightSyncLocks.set(lockKey, run);
  try {
    return await run;
  } finally {
    inFlightSyncLocks.delete(lockKey);
  }
}

/**
 * Fires a non-blocking background analytics sync when the integration is connected
 * and stale (>15 min since lastSyncedAt).
 */
export function maybeTriggerBackgroundSync(params: {
  ws: WorkspaceData;
  integration: WorkspaceIntegration;
  idToken?: string;
}): void {
  const { ws, integration, idToken } = params;
  if (!integration.oauth?.accessToken || integration.oauth.status !== 'connected') {
    return;
  }
  const lastMs = integration.analyticsSync?.lastSyncedAt
    ? Date.parse(integration.analyticsSync.lastSyncedAt)
    : 0;
  if (Number.isFinite(lastMs) && Date.now() - lastMs < AUTO_SYNC_INTERVAL_MS) {
    return;
  }
  const nextAllowedMs = integration.analyticsSync?.nextSyncAllowedAt
    ? Date.parse(integration.analyticsSync.nextSyncAllowedAt)
    : 0;
  if (Number.isFinite(nextAllowedMs) && nextAllowedMs > Date.now()) {
    return;
  }
  // Fire and forget (errors are captured on integration.analyticsSync)
  void syncLinkedinChannelAnalytics({
    ws,
    integration,
    idToken,
    force: false,
  }).catch(() => {
    // Non-blocking background sync error already persisted
  });
}

/**
 * Builds the complete real analytics payload for a channel and date range (7, 30, or 90 days).
 * Reads directly from Firestore `analytics` collection first, merges with synced server cache,
 * and NEVER fabricates numbers.
 */
export async function getChannelAnalyticsPayload(params: {
  ws: WorkspaceData;
  integration: WorkspaceIntegration;
  days: number;
  idToken?: string;
  timezoneOffsetMinutes?: number;
  oauthConfig: {
    configured: boolean;
    missingEnvVars: string[];
    redirectUri: string;
  };
}): Promise<ChannelAnalyticsResponse> {
  const {
    ws,
    integration,
    days,
    idToken,
    timezoneOffsetMinutes = ws.profile.timezone || 0,
    oauthConfig,
  } = params;

  const validDays = Number.isFinite(days) && days > 0 ? Math.min(365, Math.floor(days)) : 7;
  const range = buildDateRangeKeys(validDays, timezoneOffsetMinutes);

  // Determine honest connection status
  let connectionStatus: 'connected' | 'expired' | 'not_connected' | 'error' = 'not_connected';
  if (integration.oauth?.accessToken) {
    if (integration.oauth.status === 'expired' || integration.refreshNeeded) {
      connectionStatus = 'expired';
    } else if (integration.oauth.status === 'error') {
      connectionStatus = 'error';
    } else if (integration.oauth.status === 'disconnected') {
      connectionStatus = 'not_connected';
    } else {
      const expMs = Date.parse(integration.oauth.expiresAt);
      if (Number.isFinite(expMs) && expMs <= Date.now() && !integration.oauth.refreshToken) {
        connectionStatus = 'expired';
      } else {
        connectionStatus = 'connected';
      }
    }
  } else if (integration.oauth?.status === 'expired') {
    connectionStatus = 'expired';
  }

  // Trigger stale-while-revalidate background sync if connected
  if (connectionStatus === 'connected') {
    maybeTriggerBackgroundSync({ ws, integration, idToken });
  }

  // Read real persisted metrics from Firestore for [prevStart .. endDate] so we compute true period-over-period change
  let source: 'firestore' | 'linkedin_api' | 'none' = 'none';
  let firestoreDocCount = 0;
  const combinedDaily: Record<string, Record<string, number>> = {};

  if (idToken) {
    const fsRead = await readAnalyticsMetricsFromFirestore(
      idToken,
      ws.uid,
      integration.id,
      range.prevStart,
      range.endDate
    );
    if (fsRead.ok && fsRead.rawCount > 0) {
      source = 'firestore';
      firestoreDocCount = fsRead.rawCount;
      for (const [d, mMap] of Object.entries(fsRead.dailyMetrics)) {
        combinedDaily[d] = { ...(combinedDaily[d] || {}), ...mMap };
      }
    }
  }

  // Overlay any synced in-memory dailyMetrics not yet written to Firestore (e.g. if token was absent during callback)
  if (integration.analyticsSync?.dailyMetrics) {
    for (const [d, mMap] of Object.entries(integration.analyticsSync.dailyMetrics)) {
      if (d < range.prevStart || d > range.endDate) continue;
      if (!combinedDaily[d]) {
        combinedDaily[d] = { ...mMap };
        if (source === 'none') source = 'linkedin_api';
      } else {
        for (const [k, v] of Object.entries(mMap)) {
          if (combinedDaily[d][k] === undefined) {
            combinedDaily[d][k] = v;
          }
        }
      }
    }
  }

  // Determine which metrics actually exist in the current range
  const presentKeys = new Set<string>();
  for (const d of range.dates) {
    const dayMap = combinedDaily[d];
    if (!dayMap) continue;
    for (const key of Object.keys(dayMap)) {
      presentKeys.add(key);
    }
  }

  const buildSumSeries = (
    metricKey: string,
    label: string,
    options?: { aggregation?: 'sum' | 'average' | 'latest'; ratio?: boolean; average?: boolean }
  ): AnalyticsSeriesItem | null => {
    if (!presentKeys.has(metricKey)) return null;

    const currentPoints = range.dates.map((date) => ({
      date,
      total: String(combinedDaily[date]?.[metricKey] ?? 0),
    }));

    const currentVals = range.dates
      .map((d) => combinedDaily[d]?.[metricKey])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    const prevVals = range.prevDates
      .map((d) => combinedDaily[d]?.[metricKey])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    const aggregate = (vals: number[]): number => {
      if (vals.length === 0) return 0;
      if (options?.aggregation === 'latest') return vals[vals.length - 1];
      const sum = vals.reduce((a, b) => a + b, 0);
      if (options?.aggregation === 'average' || options?.average) {
        return sum / vals.length;
      }
      return sum;
    };

    const currentTotal = aggregate(currentVals);
    const prevTotal = aggregate(prevVals);
    const percentageChange =
      prevVals.length > 0 && prevTotal > 0
        ? Math.round(((currentTotal - prevTotal) / prevTotal) * 100)
        : 0;

    return {
      label,
      metricKey,
      data: currentPoints,
      total: String(currentTotal),
      percentageChange,
      ...(options?.average ? { average: true } : {}),
      ...(options?.ratio ? { ratio: true } : {}),
      aggregation: options?.aggregation || 'sum',
      ...(prevVals.length > 0
        ? {
            previous: {
              total: String(prevTotal),
              from: range.prevStart,
              to: range.prevEnd,
            },
          }
        : {}),
    };
  };

  // Compute derived Total Engagement series if any of likes/comments/shares/clicks exist
  if (
    presentKeys.has('likes') ||
    presentKeys.has('comments') ||
    presentKeys.has('shares') ||
    presentKeys.has('clicks')
  ) {
    for (const d of [...range.prevDates, ...range.dates]) {
      const m = combinedDaily[d];
      if (!m) continue;
      const eng =
        (m.likes || 0) + (m.comments || 0) + (m.shares || 0) + (m.clicks || 0);
      m.total_engagement = eng;
      if (m.engagement_rate === undefined && m.impressions && m.impressions > 0) {
        m.engagement_rate = Number((eng / m.impressions).toFixed(6));
      }
    }
    presentKeys.add('total_engagement');
    if (presentKeys.has('impressions')) {
      presentKeys.add('engagement_rate');
    }
  }

  const orderedSpecs: Array<{
    key: string;
    label: string;
    opts?: { aggregation?: 'sum' | 'average' | 'latest'; ratio?: boolean; average?: boolean };
  }> = [
    { key: 'impressions', label: 'Impressions', opts: { aggregation: 'sum' } },
    { key: 'total_engagement', label: 'Total Engagement', opts: { aggregation: 'sum' } },
    {
      key: 'engagement_rate',
      label: 'Engagement Rate',
      opts: { aggregation: 'average', average: true, ratio: true },
    },
    { key: 'likes', label: 'Reactions', opts: { aggregation: 'sum' } },
    { key: 'comments', label: 'Comments', opts: { aggregation: 'sum' } },
    { key: 'shares', label: 'Shares', opts: { aggregation: 'sum' } },
    { key: 'clicks', label: 'Clicks', opts: { aggregation: 'sum' } },
    { key: 'reach', label: 'Reach', opts: { aggregation: 'sum' } },
    { key: 'followers', label: 'Followers', opts: { aggregation: 'latest' } },
    { key: 'follower_gain', label: 'Follower Gain', opts: { aggregation: 'sum' } },
  ];

  const metrics: AnalyticsSeriesItem[] = [];
  for (const spec of orderedSpecs) {
    const built = buildSumSeries(spec.key, spec.label, spec.opts);
    if (built) metrics.push(built);
  }

  const totalOf = (key: string): number | null => {
    const found = metrics.find((m) => m.metricKey === key);
    if (!found) return null;
    const n = Number(found.total);
    return Number.isFinite(n) ? n : null;
  };

  // Compute accurate period engagement rate (totalEngagement / totalImpressions) when both exist
  const totalImpressions = totalOf('impressions');
  const totalEngagement = totalOf('total_engagement');
  let engagementRate = totalOf('engagement_rate');
  if (
    totalImpressions !== null &&
    totalImpressions > 0 &&
    totalEngagement !== null
  ) {
    engagementRate = Number((totalEngagement / totalImpressions).toFixed(6));
    const rateSeries = metrics.find((m) => m.metricKey === 'engagement_rate');
    if (rateSeries) {
      rateSeries.total = String(engagementRate);
    }
  }

  const syncedPosts = integration.analyticsSync?.syncedPosts || [];
  const localPublishedPosts = ws.posts.filter(
    (p) => p.integrationId === integration.id && p.state === 'PUBLISHED'
  );
  const hasPublishedPosts = syncedPosts.length > 0 || localPublishedPosts.length > 0;

  return {
    metrics,
    summary: {
      totalImpressions,
      totalReach: totalOf('reach'),
      totalEngagement,
      totalLikes: totalOf('likes'),
      totalComments: totalOf('comments'),
      totalShares: totalOf('shares'),
      totalClicks: totalOf('clicks'),
      engagementRate,
      followers:
        totalOf('followers') ??
        integration.analyticsSync?.followerStats?.totalFollowers ??
        null,
      followerGain: totalOf('follower_gain'),
    },
    meta: {
      channelId: integration.id,
      provider: integration.providerIdentifier || integration.identifier,
      accountType: integration.oauth?.accountType || null,
      connectionStatus,
      oauthConfigured: oauthConfig.configured,
      missingEnvVars: oauthConfig.missingEnvVars,
      redirectUri: oauthConfig.redirectUri,
      grantedScopes: integration.oauth?.scopes || [],
      lastSyncedAt: integration.analyticsSync?.lastSyncedAt || null,
      nextSyncAllowedAt: integration.analyticsSync?.nextSyncAllowedAt || null,
      syncStatus: integration.analyticsSync?.status || 'idle',
      syncError:
        integration.analyticsSync?.lastError ||
        integration.oauth?.lastError ||
        null,
      unavailableMetrics: integration.analyticsSync?.unavailableMetrics || [],
      permissionWarnings: integration.analyticsSync?.permissionWarnings || [],
      source,
      firestoreDocCount,
      dateRange: {
        days: validDays,
        startDate: range.startDate,
        endDate: range.endDate,
        timezone: ws.profile.timezoneName || `UTC${timezoneOffsetMinutes >= 0 ? '+' : ''}${Math.round(timezoneOffsetMinutes / 60)}`,
      },
      hasPublishedPosts,
    },
  };
}

/**
 * Returns best-performing posts for the selected channel and date range (7, 30, or 90 days).
 * Combines real synced LinkedIn post analytics (with stable post URNs) and published workspace posts
 * without inventing engagement numbers.
 */
export function getChannelTopPosts(params: {
  ws: WorkspaceData;
  integration: WorkspaceIntegration;
  days: number;
  timezoneOffsetMinutes?: number;
}) {
  const { ws, integration, days, timezoneOffsetMinutes = ws.profile.timezone || 0 } = params;
  const validDays = Number.isFinite(days) && days > 0 ? Math.min(365, Math.floor(days)) : 7;
  const range = buildDateRangeKeys(validDays, timezoneOffsetMinutes);

  const synced = integration.analyticsSync?.syncedPosts || [];
  if (synced.length > 0) {
    return synced
      .filter((p) => {
        const dKey = toLocalDateKey(p.publishDate, timezoneOffsetMinutes);
        return dKey >= range.startDate && dKey <= range.endDate;
      })
      .map((p) => {
        const analytics: Array<{
          label: string;
          total: string;
          average?: boolean;
          ratio?: boolean;
        }> = [];
        if (typeof p.impressions === 'number') {
          analytics.push({ label: 'Impressions', total: String(p.impressions) });
        }
        if (typeof p.likes === 'number') {
          analytics.push({ label: 'Reactions', total: String(p.likes) });
        }
        if (typeof p.comments === 'number') {
          analytics.push({ label: 'Comments', total: String(p.comments) });
        }
        if (typeof p.shares === 'number') {
          analytics.push({ label: 'Shares', total: String(p.shares) });
        }
        if (typeof p.clicks === 'number') {
          analytics.push({ label: 'Clicks', total: String(p.clicks) });
        }
        if (typeof p.engagementRate === 'number') {
          analytics.push({
            label: 'Engagement Rate',
            total: String(p.engagementRate),
            average: true,
            ratio: true,
          });
        }
        return {
          id: p.id,
          externalId: p.externalId,
          content: p.content,
          image: p.image || '',
          publishDate: p.publishDate,
          releaseURL: p.releaseURL || '',
          analytics,
        };
      })
      .sort(
        (a, b) =>
          (Number(b.analytics[0]?.total) || 0) - (Number(a.analytics[0]?.total) || 0) ||
          dayjs.utc(b.publishDate).valueOf() - dayjs.utc(a.publishDate).valueOf()
      );
  }

  // If no LinkedIn post analytics have been synced yet, return published posts from calendar
  // with transparent status (never fake engagement metrics)
  return ws.posts
    .filter((p) => p.integrationId === integration.id && p.state === 'PUBLISHED')
    .filter((p) => {
      const dKey = toLocalDateKey(p.publishDate, timezoneOffsetMinutes);
      return dKey >= range.startDate && dKey <= range.endDate;
    })
    .sort((a, b) => dayjs.utc(b.publishDate).valueOf() - dayjs.utc(a.publishDate).valueOf())
    .map((p) => {
      const plain = stripHtml(p.content);
      let firstImage = '';
      try {
        const parsed = JSON.parse(p.image || '[]');
        if (Array.isArray(parsed) && parsed[0]) {
          firstImage = typeof parsed[0]?.path === 'string' ? parsed[0].path : String(parsed[0] || '');
        }
      } catch {
        // ignore invalid json
      }
      return {
        id: p.id,
        content: plain || '(Media post)',
        image: firstImage,
        publishDate: p.publishDate,
        releaseURL: p.releaseURL || '',
        analytics: [],
      };
    });
}
