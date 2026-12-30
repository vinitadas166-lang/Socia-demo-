'use client';

import { FC, useCallback, useMemo, useState } from 'react';
import { Integration } from '@prisma/client';
import useSWR from 'swr';
import clsx from 'clsx';
import dayjs from 'dayjs';
import { useRouter } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import {
  AnalyticsMetric,
  MetricTile,
  formatMetric,
  isSeries,
  metricTotal,
} from '@gitroom/frontend/components/platform-analytics/analytics.metric';
import { AnalyticsChart } from '@gitroom/frontend/components/platform-analytics/analytics.chart';
import { BreakdownPanels } from '@gitroom/frontend/components/platform-analytics/analytics.breakdowns';
import { TopPosts } from '@gitroom/frontend/components/platform-analytics/analytics.top.posts';
import { useLinkedinOAuthPopup } from '@gitroom/frontend/components/platform-analytics/use.linkedin.oauth';

interface UnavailableMetricNote {
  metric: string;
  reason: string;
}

interface ChannelAnalyticsApiPayload {
  metrics: AnalyticsMetric[];
  summary?: {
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
  meta?: {
    channelId: string;
    provider: string;
    accountType: 'personal' | 'organization' | null;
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

const MAX_TILES = 6;
const MAX_MOBILE_TILES = 4;

function formatLastSynced(iso?: string | null): string {
  if (!iso) return 'Not synced yet';
  const parsed = dayjs(iso);
  if (!parsed.isValid()) return 'Not synced yet';
  const diffMin = dayjs().diff(parsed, 'minute');
  if (diffMin < 1) return 'Synced just now';
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  const diffHr = dayjs().diff(parsed, 'hour');
  if (diffHr < 24) return `Synced ${diffHr}h ago`;
  return `Synced ${parsed.format('MMM D, HH:mm')}`;
}

const Skeleton: FC = () => (
  <div className="flex flex-col gap-[16px]">
    <div className="h-[56px] rounded-[12px] border border-newTableBorder bg-newTableHeader p-[12px]">
      <div className="h-full rounded-[6px] bg-newBgLineColor animate-pulse" />
    </div>
    <div className="grid grid-cols-4 mobile:grid-cols-2 gap-[1px] rounded-[12px] overflow-hidden border border-newTableBorder bg-newTableBorder">
      {[0, 1, 2, 3].map((tile) => (
        <div key={tile} className="h-[104px] bg-newTableHeader">
          <div className="m-[16px] h-[60px] rounded-[8px] bg-newBgLineColor animate-pulse" />
        </div>
      ))}
    </div>
    <div className="h-[340px] mobile:h-[240px] rounded-[12px] border border-newTableBorder bg-newTableHeader p-[16px]">
      <div className="h-full rounded-[8px] bg-newBgLineColor animate-pulse" />
    </div>
  </div>
);

export const RenderAnalytics: FC<{
  integration: Integration & {
    identifier?: string;
    providerIdentifier?: string;
    connectionStatus?: 'connected' | 'expired' | 'not_connected' | 'error';
  };
  date: number;
  onChannelsChanged?: () => void;
}> = ({ integration, date, onChannelsChanged }) => {
  const fetch = useFetch();
  const t = useT();
  const router = useRouter();
  const toaster = useToaster();
  const [syncing, setSyncing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const tzOffset = useMemo(
    () => (typeof window !== 'undefined' ? -new Date().getTimezoneOffset() : 0),
    []
  );

  const isLinkedin =
    integration.identifier === 'linkedin' ||
    integration.identifier === 'linkedin-page' ||
    integration.providerIdentifier === 'linkedin' ||
    integration.providerIdentifier === 'linkedin-page';

  const load = useCallback(async (): Promise<ChannelAnalyticsApiPayload> => {
    const res = await fetch(
      `/analytics/${encodeURIComponent(integration.id)}?date=${date}&tzOffset=${tzOffset}`
    );
    if (!res.ok) {
      throw new Error('Failed to load analytics data.');
    }
    const raw = await res.json();
    if (Array.isArray(raw)) {
      return { metrics: raw };
    }
    return raw as ChannelAnalyticsApiPayload;
  }, [fetch, integration.id, date, tzOffset]);

  const { data, isLoading, error, mutate } = useSWR<ChannelAnalyticsApiPayload>(
    `/analytics-${integration?.id}-${date}-${tzOffset}`,
    load,
    {
      refreshInterval: 0,
      refreshWhenHidden: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      refreshWhenOffline: false,
      revalidateOnMount: true,
    }
  );

  const oauthPopup = useLinkedinOAuthPopup({
    onSuccess: async (details) => {
      toaster.show(
        details?.accountName
          ? `Connected LinkedIn account: ${details.accountName}`
          : 'LinkedIn account connected successfully.',
        'success'
      );
      onChannelsChanged?.();
      setRefreshTick((n) => n + 1);
      await mutate();
    },
    onError: (msg) => {
      toaster.show(msg, 'warning');
    },
  });

  const handleManualSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await fetch(
        `/analytics/${encodeURIComponent(integration.id)}/sync`,
        {
          method: 'POST',
          body: JSON.stringify({ date, tzOffset }),
        }
      );
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: string;
        error?: string;
        firestoreWritten?: number;
        analytics?: ChannelAnalyticsApiPayload;
      };

      if (!res.ok) {
        toaster.show(payload.error || 'Could not refresh analytics right now.', 'warning');
        return;
      }

      if (payload.analytics) {
        await mutate(payload.analytics, false);
      } else {
        await mutate();
      }
      setRefreshTick((n) => n + 1);
      onChannelsChanged?.();

      if (payload.status === 'auth_expired') {
        toaster.show(
          payload.error || 'LinkedIn token expired. Please reconnect your account.',
          'warning'
        );
      } else if (payload.status === 'rate_limited') {
        toaster.show(
          payload.error || 'LinkedIn API rate limit reached. Please try again later.',
          'warning'
        );
      } else if (payload.status === 'not_connected') {
        toaster.show(
          'Connect a LinkedIn account first to synchronize analytics.',
          'warning'
        );
      } else if (payload.ok) {
        toaster.show(
          payload.firestoreWritten
            ? `Analytics synchronized (${payload.firestoreWritten} metrics saved to Firestore).`
            : 'Analytics sync completed.',
          'success'
        );
      }
    } catch {
      toaster.show('Network error while refreshing analytics.', 'warning');
    } finally {
      setSyncing(false);
    }
  }, [syncing, fetch, integration.id, date, tzOffset, mutate, onChannelsChanged, toaster]);

  const metrics: AnalyticsMetric[] = useMemo(
    () => (Array.isArray(data?.metrics) ? data.metrics : []),
    [data]
  );
  const meta = data?.meta;

  const ordered = useMemo(
    () => [
      ...metrics.filter((metric) => isSeries(metric)),
      ...metrics.filter((metric) => !isSeries(metric)),
    ],
    [metrics]
  );

  const tiles = ordered.slice(0, MAX_TILES);
  const rest = ordered.slice(MAX_MOBILE_TILES);

  const [selected, setSelected] = useState<string>();
  const chartMetric =
    ordered.find((metric) => metric.label === selected && isSeries(metric)) ||
    ordered.find((metric) => isSeries(metric));

  if (isLoading) {
    return <Skeleton />;
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-[40px] px-[24px] bg-newTableHeader border border-newTableBorder rounded-[12px] gap-[12px] text-center">
        <div className="text-[16px] font-[600]">
          {t('analytics_fetch_error', 'Failed to load analytics for this channel')}
        </div>
        <div className="text-[14px] text-textItemBlur max-w-[440px]">
          {t('try_again_later', 'Check your connection or Firebase session and try again.')}
        </div>
        <button
          type="button"
          onClick={() => mutate()}
          className="px-[16px] min-h-[44px] rounded-[8px] bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[14px] font-[500] cursor-pointer touch-manipulation transition-colors"
        >
          {t('retry', 'Retry')}
        </button>
      </div>
    );
  }

  const connectionStatus =
    meta?.connectionStatus || integration.connectionStatus || 'not_connected';
  const unavailableMetrics = meta?.unavailableMetrics || [];
  const permissionWarnings = meta?.permissionWarnings || [];
  const showSetupCard = isLinkedin && meta && !meta.oauthConfigured;

  return (
    <div className="flex flex-col gap-[16px] min-w-0">
      {/* Status & Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-[12px] px-[16px] py-[12px] bg-newTableHeader border border-newTableBorder rounded-[12px]">
        <div className="flex flex-wrap items-center gap-[10px] min-w-0">
          <span
            className={clsx(
              'inline-flex items-center gap-[6px] px-[10px] py-[4px] rounded-[6px] text-[12px] font-[600]',
              connectionStatus === 'connected'
                ? 'bg-emerald-500/15 text-emerald-400'
                : connectionStatus === 'expired' || connectionStatus === 'error'
                ? 'bg-amber-500/15 text-amber-400'
                : 'bg-zinc-500/15 text-textItemBlur'
            )}
          >
            <span
              className={clsx(
                'w-[7px] h-[7px] rounded-full',
                connectionStatus === 'connected'
                  ? 'bg-emerald-400'
                  : connectionStatus === 'expired' || connectionStatus === 'error'
                  ? 'bg-amber-400'
                  : 'bg-zinc-400'
              )}
            />
            {connectionStatus === 'connected'
              ? meta?.accountType === 'organization'
                ? 'LinkedIn Page Connected'
                : 'LinkedIn Connected'
              : connectionStatus === 'expired'
              ? 'LinkedIn Token Expired'
              : connectionStatus === 'error'
              ? 'Connection Error'
              : 'Account Not Connected'}
          </span>
          <span className="text-[12px] text-textItemBlur">
            {formatLastSynced(meta?.lastSyncedAt)}
          </span>
          {meta?.source === 'firestore' && (
            <span className="text-[12px] text-textItemBlur">
              · Persisted in Firestore
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-[8px]">
          {isLinkedin && (
            <>
              <button
                type="button"
                disabled={oauthPopup.connecting}
                onClick={() =>
                  oauthPopup.connect({
                    mode:
                      integration.identifier === 'linkedin-page'
                        ? 'organization'
                        : 'personal',
                    integrationId: integration.id,
                  })
                }
                className={clsx(
                  'inline-flex items-center justify-center gap-[6px] px-[14px] min-h-[40px] mobile:min-h-[44px] text-[13px] font-[500] rounded-[8px] transition-colors cursor-pointer touch-manipulation disabled:opacity-50',
                  connectionStatus === 'connected'
                    ? 'bg-newBgColorInner border border-newTableBorder text-textColor hover:bg-boxHover'
                    : 'bg-[#2563eb] hover:bg-[#1d4ed8] text-white'
                )}
              >
                {oauthPopup.connecting
                  ? 'Waiting for LinkedIn...'
                  : connectionStatus === 'connected'
                  ? 'Reconnect LinkedIn'
                  : connectionStatus === 'expired'
                  ? 'Reconnect LinkedIn'
                  : 'Connect LinkedIn'}
              </button>
              {connectionStatus !== 'connected' && (
                <button
                  type="button"
                  disabled={oauthPopup.connecting}
                  onClick={() =>
                    oauthPopup.connect({
                      mode: 'organization',
                      integrationId: integration.id,
                    })
                  }
                  className="inline-flex items-center justify-center gap-[6px] px-[14px] min-h-[40px] mobile:min-h-[44px] text-[13px] font-[500] rounded-[8px] bg-newBgColorInner border border-newTableBorder text-textColor hover:bg-boxHover transition-colors cursor-pointer touch-manipulation disabled:opacity-50"
                >
                  Connect Company Page
                </button>
              )}
            </>
          )}
          <button
            type="button"
            disabled={syncing || connectionStatus !== 'connected'}
            onClick={handleManualSync}
            title={
              connectionStatus !== 'connected'
                ? 'Connect LinkedIn to synchronize analytics'
                : 'Fetch latest analytics from LinkedIn and save to Firestore'
            }
            className="inline-flex items-center justify-center gap-[6px] px-[14px] min-h-[40px] mobile:min-h-[44px] text-[13px] font-[500] text-textColor bg-newBgColorInner border border-newTableBorder hover:bg-boxHover rounded-[8px] transition-colors cursor-pointer touch-manipulation disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={clsx(syncing && 'animate-spin')}
            >
              <path d="M23 4v6h-6M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
            </svg>
            {syncing ? 'Refreshing...' : 'Refresh Analytics'}
          </button>
        </div>
      </div>

      {/* Expired Token / Sync Error Banner */}
      {(connectionStatus === 'expired' ||
        meta?.syncStatus === 'rate_limited' ||
        meta?.syncError) && (
        <div
          role="alert"
          className="flex flex-col gap-[6px] px-[16px] py-[12px] rounded-[12px] border border-amber-500/40 bg-amber-500/10 text-[13px]"
        >
          <div className="font-[600] text-amber-300">
            {connectionStatus === 'expired'
              ? 'LinkedIn authorization has expired'
              : meta?.syncStatus === 'rate_limited'
              ? 'LinkedIn API rate limit reached'
              : 'Analytics synchronization notice'}
          </div>
          <div className="text-textColor/90">
            {meta?.syncError ||
              'Please reconnect your LinkedIn account to resume real-time analytics syncing.'}
          </div>
        </div>
      )}

      {/* OAuth App Configuration Notice when LINKEDIN_CLIENT_ID / SECRET are unset */}
      {showSetupCard && (
        <div className="flex flex-col gap-[8px] px-[16px] py-[14px] rounded-[12px] border border-[#2563eb]/40 bg-[#2563eb]/10 text-[13px]">
          <div className="font-[600] text-textColor">
            LinkedIn OAuth credentials required
          </div>
          <p className="text-textItemBlur leading-relaxed">
            This channel does not have LinkedIn OAuth credentials configured in the runtime
            environment yet. Add{' '}
            <code className="px-[5px] py-[1px] rounded bg-newBgColorInner text-textColor">
              {meta.missingEnvVars.join(', ')}
            </code>{' '}
            in <strong>Settings &gt; Secrets</strong> and register this exact redirect URL in
            your LinkedIn Developer App:
          </p>
          <code className="block px-[10px] py-[8px] rounded-[6px] bg-newBgColorInner border border-newTableBorder text-[12px] break-all select-all">
            {meta.redirectUri}
          </code>
        </div>
      )}

      {/* Main Content: Metrics OR Honest Empty/Disconnected State */}
      {metrics.length > 0 ? (
        <>
          <div
            className={clsx(
              'grid gap-[1px] rounded-[12px] overflow-hidden border border-newTableBorder bg-newTableBorder mobile:grid-cols-2',
              tiles.length <= 1
                ? 'grid-cols-1'
                : tiles.length === 2
                ? 'grid-cols-2'
                : tiles.length === 3
                ? 'grid-cols-3'
                : tiles.length === 4
                ? 'grid-cols-4'
                : tiles.length === 5
                ? 'grid-cols-5'
                : 'grid-cols-6'
            )}
          >
            {tiles.map((metric, index) => (
              <MetricTile
                key={metric.label}
                className={clsx(
                  index >= MAX_MOBILE_TILES && 'mobile:hidden',
                  index === Math.min(tiles.length, MAX_MOBILE_TILES) - 1 &&
                    index % 2 === 0 &&
                    'mobile:col-span-2'
                )}
                metric={metric}
                selected={chartMetric?.label === metric.label}
                onClick={
                  isSeries(metric) ? () => setSelected(metric.label) : undefined
                }
              />
            ))}
          </div>

          {chartMetric && (
            <div className="p-[16px] bg-newTableHeader border border-newTableBorder rounded-[12px]">
              <AnalyticsChart metric={chartMetric} />
            </div>
          )}

          <BreakdownPanels metrics={metrics} />

          {!!rest.length && (
            <div
              className={clsx(
                'flex flex-col gap-[12px] p-[16px] bg-newTableHeader border border-newTableBorder rounded-[12px]',
                ordered.length <= MAX_TILES && 'hidden mobile:flex'
              )}
            >
              <div className="text-[15px] font-[600]">
                {t('analytics_more_metrics', 'More metrics')}
              </div>
              <div className="grid grid-cols-3 mobile:grid-cols-2 gap-x-[24px] gap-y-[4px]">
                {rest.map((metric, index) => {
                  const value = metricTotal(metric);
                  const tileOnDesktop = index < MAX_TILES - MAX_MOBILE_TILES;
                  const content = (
                    <>
                      <span className="truncate text-textItemBlur">
                        {metric.label}
                      </span>
                      <span
                        className="tabular-nums font-[500]"
                        title={formatMetric(value, metric, false)}
                      >
                        {formatMetric(value, metric)}
                      </span>
                    </>
                  );
                  const className = clsx(
                    'flex items-center justify-between gap-[12px] py-[8px] px-[8px] border-b border-newTableBorder text-[14px] text-start',
                    tileOnDesktop && 'hidden mobile:flex'
                  );

                  return isSeries(metric) ? (
                    <button
                      type="button"
                      key={metric.label}
                      onClick={() => setSelected(metric.label)}
                      className={clsx(
                        className,
                        'rounded-[6px] hover:bg-boxHover cursor-pointer',
                        chartMetric?.label === metric.label && 'bg-boxHover'
                      )}
                    >
                      {content}
                    </button>
                  ) : (
                    <div key={metric.label} className={className}>
                      {content}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center py-[44px] px-[24px] bg-newTableHeader border border-newTableBorder rounded-[12px] text-center">
          <div className="w-[48px] h-[48px] mb-[14px] rounded-full bg-[#2563eb]/10 flex items-center justify-center">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="text-[#2563eb]"
            >
              <path d="M3 3v18h18" />
              <path d="M18 17V9M13 17V5M8 17v-3" />
            </svg>
          </div>
          <div className="text-[16px] font-[600] mb-[6px]">
            {connectionStatus === 'not_connected'
              ? isLinkedin
                ? 'Connect your LinkedIn account to load real analytics'
                : 'External account not connected'
              : connectionStatus === 'expired'
              ? 'LinkedIn connection expired'
              : 'No analytics recorded in this date range yet'}
          </div>
          <p className="text-[14px] text-textItemBlur mb-[18px] max-w-[520px] leading-relaxed">
            {connectionStatus === 'not_connected'
              ? isLinkedin
                ? 'This workspace channel is not yet authorized with LinkedIn OAuth. Authorize a LinkedIn Profile or Company Page to pull real impressions, engagement, clicks, reactions, comments, shares, and post metrics into Firestore.'
                : 'Connect this external social account to collect real platform performance metrics.'
              : connectionStatus === 'expired'
              ? 'Your LinkedIn OAuth token is expired or revoked. Reconnect your LinkedIn account to continue synchronizing analytics.'
              : meta?.hasPublishedPosts === false
              ? `No published posts or platform metrics were returned by LinkedIn for the last ${date} days. Publish a post on LinkedIn or click Refresh Analytics to re-check.`
              : `LinkedIn returned no metric data points for the last ${date} days under the currently granted API permissions.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-[10px]">
            {isLinkedin && connectionStatus !== 'connected' && (
              <button
                type="button"
                disabled={oauthPopup.connecting}
                onClick={() =>
                  oauthPopup.connect({
                    mode:
                      integration.identifier === 'linkedin-page'
                        ? 'organization'
                        : 'personal',
                    integrationId: integration.id,
                  })
                }
                className="inline-flex items-center justify-center gap-[6px] px-[16px] min-h-[44px] text-[14px] font-[500] text-white bg-[#2563eb] hover:bg-[#1d4ed8] rounded-[8px] transition-colors cursor-pointer touch-manipulation disabled:opacity-50"
              >
                {oauthPopup.connecting
                  ? 'Connecting LinkedIn...'
                  : connectionStatus === 'expired'
                  ? 'Reconnect LinkedIn'
                  : 'Connect LinkedIn'}
              </button>
            )}
            {connectionStatus === 'connected' && (
              <button
                type="button"
                disabled={syncing}
                onClick={handleManualSync}
                className="inline-flex items-center justify-center gap-[6px] px-[16px] min-h-[44px] text-[14px] font-[500] text-white bg-[#2563eb] hover:bg-[#1d4ed8] rounded-[8px] transition-colors cursor-pointer touch-manipulation disabled:opacity-50"
              >
                {syncing ? 'Refreshing...' : 'Refresh Analytics'}
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push('/launches')}
              className="inline-flex items-center justify-center gap-[6px] px-[16px] min-h-[44px] text-[14px] font-[500] text-textColor bg-newBgColorInner border border-newTableBorder hover:bg-boxHover rounded-[8px] transition-colors cursor-pointer touch-manipulation"
            >
              {t('schedule_a_post', 'Schedule a post')}
            </button>
          </div>
        </div>
      )}

      {/* Honest Platform API Metric Availability Panel */}
      {(unavailableMetrics.length > 0 || permissionWarnings.length > 0) && (
        <div className="flex flex-col gap-[8px] p-[16px] bg-newTableHeader border border-newTableBorder rounded-[12px]">
          <div className="text-[14px] font-[600]">
            Platform API Metric Availability
          </div>
          {permissionWarnings.map((warning, idx) => (
            <p key={idx} className="text-[13px] text-textItemBlur leading-relaxed">
              {warning}
            </p>
          ))}
          {unavailableMetrics.length > 0 && (
            <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[8px] pt-[4px]">
              {unavailableMetrics.map((item) => (
                <div
                  key={item.metric}
                  className="flex flex-col gap-[2px] p-[10px] rounded-[8px] bg-newBgColorInner border border-newTableBorder"
                >
                  <div className="text-[13px] font-[500]">{item.metric}</div>
                  <div className="text-[12px] text-textItemBlur">{item.reason}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Best-Performing Posts */}
      <TopPosts
        integrationId={integration.id}
        date={date}
        tzOffset={tzOffset}
        refreshKey={refreshTick}
      />
    </div>
  );
};
