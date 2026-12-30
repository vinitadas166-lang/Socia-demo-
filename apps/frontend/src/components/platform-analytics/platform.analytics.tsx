'use client';

import useSWR from 'swr';
import { useCallback, useMemo, useState } from 'react';
import { orderBy, uniqBy } from 'lodash';
import clsx from 'clsx';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import {
  isBrandMark,
  PlatformIcon,
} from '@gitroom/frontend/components/ui/platform.icon.component';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { RenderAnalytics } from '@gitroom/frontend/components/platform-analytics/render.analytics';
import dayjs from 'dayjs';
import { Button } from '@gitroom/react/form/button';
import { useRouter } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import useCookie from 'react-use-cookie';
import { SVGLine } from '@gitroom/frontend/components/ui/svg.line';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';

// Every provider with channel analytics, for the empty state
const useAnalyticsProviders = (enabled: boolean) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    const res = await fetch('/integrations');
    if (!res.ok) return [];
    const json = await res.json();
    return (json?.social || []).filter((p: any) => p.analyticsDays?.length);
  }, [fetch]);
  return useSWR(enabled ? 'analytics-providers' : null, load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    fallbackData: [],
  });
};

export const PlatformAnalytics = () => {
  const fetch = useFetch();
  const t = useT();
  const router = useRouter();

  const [current, setCurrent] = useState(0);
  const [key, setKey] = useState(7);
  const [collapseMenu, setCollapseMenu] = useCookie('collapseMenu', '0');

  const load = useCallback(async () => {
    const res = await fetch('/integrations/list');
    if (!res.ok) {
      throw new Error('Failed to load analytics channels.');
    }
    const json = await res.json();
    return (json?.integrations || []).filter((f: any) => f.analyticsDays?.length);
  }, [fetch]);

  const { data, isLoading, error, mutate } = useSWR('analytics-list', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
  });

  const sortedIntegrations = useMemo(() => {
    return orderBy(
      Array.isArray(data) ? data : [],
      ['type', 'disabled', 'identifier'],
      ['desc', 'asc', 'asc']
    );
  }, [data]);

  const { data: analyticsProviders } = useAnalyticsProviders(
    !isLoading && !error && !sortedIntegrations.length
  );

  const currentIntegration = useMemo(() => {
    return sortedIntegrations[current] || sortedIntegrations[0];
  }, [current, sortedIntegrations]);

  const options = useMemo(() => {
    if (!currentIntegration) {
      return [];
    }
    const days: Record<number, string> = {
      7: t('7_days', '7 Days'),
      30: t('30_days', '30 Days'),
      90: t('90_days', '90 Days'),
    };
    return (currentIntegration.analyticsDays as number[])
      .filter((p) => days[p])
      .map((p) => ({
        key: p,
        value: days[p],
      }));
  }, [currentIntegration, t]);

  const keys = useMemo(() => {
    if (!currentIntegration) {
      return 7;
    }
    if (options.find((p) => p.key === key)) {
      return key;
    }
    return options[0]?.key || 7;
  }, [key, currentIntegration, options]);

  if (isLoading) {
    return (
      <div className="bg-newBgColorInner p-[20px] flex flex-1 flex-col gap-[15px] transition-all items-center justify-center">
        <LoadingComponent />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-newBgColorInner p-[20px] flex flex-col gap-[16px] flex-1 justify-center items-center text-center">
        <div className="text-[20px] font-[600]">
          {t('analytics_load_error', 'Could not load analytics channels')}
        </div>
        <div className="text-[14px] text-textItemBlur max-w-[420px]">
          {t(
            'analytics_load_error_hint',
            'Please check your connection and try again.'
          )}
        </div>
        <Button
          type="button"
          className="min-h-[44px] touch-manipulation"
          onClick={() => mutate()}
        >
          {t('retry', 'Retry')}
        </Button>
      </div>
    );
  }

  if (!sortedIntegrations.length && !isLoading) {
    return (
      <div className="bg-newBgColorInner p-[20px] flex flex-col gap-[15px] transition-all flex-1 justify-center items-center text-center">
        <div>
          <img src="/peoplemarketplace.svg" alt="" className="max-w-full h-auto" />
        </div>
        <div className="text-[28px] sm:text-[42px] leading-tight font-[600]">
          {t('can_t_show_analytics_yet', "Can't show analytics yet")}
          <br />
          {t(
            'you_have_to_add_social_media_channels',
            'You have to add Social Media channels'
          )}
        </div>
        {!!analyticsProviders?.length && (
          <div className="text-[15px] sm:text-[18px] text-textItemBlur">
            {t('supported', 'Supported:')}{' '}
            {uniqBy(
              analyticsProviders.map((p: any) => p.name),
              (p: string) => p.toLowerCase()
            ).join(', ')}
          </div>
        )}
        <Button
          type="button"
          className="min-h-[44px] touch-manipulation"
          onClick={() => router.push('/launches')}
        >
          {t(
            'go_to_the_calendar_to_add_channels',
            'Go to the calendar to add channels'
          )}
        </Button>
      </div>
    );
  }

  return (
    <>
      <div
        className={clsx(
          'bg-newBgColorInner p-[20px] mobile:p-[12px] flex flex-col gap-[15px] transition-all mobile:w-full',
          collapseMenu === '1' ? 'group sidebar w-[100px]' : 'w-[260px]'
        )}
      >
        <div className="flex gap-[12px] flex-col">
          <div className="flex items-center mobile:hidden">
            <h2 className="group-[.sidebar]:hidden flex-1 text-[20px] font-[500]">
              {t('channels')}
            </h2>
            <button
              type="button"
              aria-label={
                collapseMenu === '1'
                  ? t('expand_channels', 'Expand channels')
                  : t('collapse_channels', 'Collapse channels')
              }
              onClick={() => setCollapseMenu(collapseMenu === '1' ? '0' : '1')}
              className="group-[.sidebar]:rotate-[180deg] group-[.sidebar]:mx-auto text-btnText bg-btnSimple rounded-[6px] min-w-[32px] min-h-[32px] flex items-center justify-center cursor-pointer select-none touch-manipulation hover:opacity-90 transition-all"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="7"
                height="13"
                viewBox="0 0 7 13"
                fill="none"
              >
                <path
                  d="M6 11.5L1 6.5L6 1.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
          <div className="flex gap-[10px] mobile:gap-[12px] flex-col mobile:flex-row mobile:overflow-x-auto mobile:ps-[12px] mobile:pt-[6px] mobile:pb-[6px] scrollbar scrollbar-thumb-fifth scrollbar-track-newBgColor">
            {sortedIntegrations.map((integration, index) => {
              const isSelected = currentIntegration?.id === integration.id;
              const connStatus = integration.connectionStatus as
                | 'connected'
                | 'expired'
                | 'not_connected'
                | 'error'
                | undefined;
              return (
                <button
                  type="button"
                  key={integration.id}
                  aria-pressed={isSelected}
                  onClick={() => setCurrent(index)}
                  className={clsx(
                    'w-full min-h-[48px] px-[6px] text-start flex gap-[12px] items-center group/profile justify-center hover:bg-boxHover active:bg-boxHover/80 rounded-[8px] mobile:w-auto mobile:min-w-[48px] mobile:shrink-0 touch-manipulation transition-colors cursor-pointer',
                    isSelected && 'bg-boxHover',
                    !isSelected &&
                      !isBrandMark(integration.identifier) &&
                      'opacity-65 hover:opacity-100'
                  )}
                >
                  <div
                    className={clsx(
                      'relative rounded-full flex justify-center items-center gap-[6px]',
                      isBrandMark(integration.identifier)
                        ? 'isolate'
                        : integration.disabled && 'opacity-50'
                    )}
                  >
                    {(integration.inBetweenSteps ||
                      integration.refreshNeeded ||
                      connStatus === 'expired') && (
                      <div
                        className="bg-amber-500 text-black font-bold w-[16px] h-[16px] rounded-full -start-[5px] -top-[3px] absolute z-[200] text-[10px] flex justify-center items-center"
                        title={t('reconnect_required', 'Reconnect required')}
                      >
                        !
                      </div>
                    )}
                    <div
                      className={clsx(
                        'h-full w-[4px] -ms-[6px] rounded-s-[3px] transition-opacity',
                        isSelected
                          ? 'opacity-100'
                          : 'opacity-0 group-hover/profile:opacity-100'
                      )}
                    >
                      <SVGLine />
                    </div>
                    <ImageWithFallback
                      fallbackSrc={`/icons/platforms/${integration.identifier}.png`}
                      src={integration.picture}
                      className={clsx(
                        'rounded-[8px]',
                        isBrandMark(integration.identifier) &&
                          (!isSelected
                            ? 'opacity-65 group-hover/profile:opacity-100'
                            : integration.disabled && 'opacity-50')
                      )}
                      alt={integration.identifier}
                      width={36}
                      height={36}
                    />
                    <PlatformIcon
                      identifier={integration.identifier}
                      size={18.41}
                      inactive={integration.disabled}
                      className="absolute bottom-[2px] -end-[4px]"
                      iconClassName="z-10 rounded-[8px] border border-fifth"
                      markClassName={clsx(
                        'z-[201] -mb-[5px] -me-[3px] bg-newBgColorInner group-hover/profile:bg-boxHover'
                      )}
                    />
                  </div>
                  <div
                    className={clsx(
                      'flex-1 min-w-0 group-[.sidebar]:hidden mobile:hidden',
                      !isSelected && isBrandMark(integration.identifier)
                        ? 'opacity-70 group-hover/profile:opacity-100'
                        : integration.disabled && 'opacity-50'
                    )}
                  >
                    <div className="whitespace-nowrap text-ellipsis overflow-hidden text-[14px] font-[500]">
                      {integration.name}
                    </div>
                    <div className="flex items-center gap-[5px] text-[11px] text-textItemBlur">
                      <span
                        className={clsx(
                          'inline-block w-[6px] h-[6px] rounded-full shrink-0',
                          connStatus === 'connected'
                            ? 'bg-emerald-500'
                            : connStatus === 'expired' || connStatus === 'error'
                            ? 'bg-amber-500'
                            : 'bg-zinc-500'
                        )}
                      />
                      <span className="truncate">
                        {connStatus === 'connected'
                          ? t('connected', 'Connected')
                          : connStatus === 'expired'
                          ? t('token_expired', 'Reconnect required')
                          : t('not_connected', 'Not connected')}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="bg-newBgColorInner flex-1 min-w-0 flex-col flex p-[20px] mobile:p-[12px] gap-[12px]">
        {!!options.length && (
          <div className="flex-1 flex flex-col gap-[14px]">
            <div className="flex items-center justify-between gap-[12px] mobile:flex-col mobile:items-stretch">
              <div className="flex flex-col min-w-0">
                <div className="text-[18px] font-[600] truncate">
                  {currentIntegration?.name}
                </div>
                <div className="text-[13px] text-textItemBlur">
                  {dayjs().subtract(keys - 1, 'day').format('MMM D')} -{' '}
                  {dayjs().format('MMM D, YYYY')}
                </div>
              </div>
              <div className="flex p-[4px] border border-newTableBorder rounded-[8px] text-[14px] font-[500]">
                {options.map((option) => (
                  <button
                    type="button"
                    key={option.key}
                    aria-pressed={keys === option.key}
                    onClick={() => setKey(option.key)}
                    className={clsx(
                      'min-h-[40px] mobile:min-h-[44px] px-[12px] min-w-[80px] text-center rounded-[6px] mobile:flex-1 mobile:min-w-0 cursor-pointer touch-manipulation transition-colors',
                      keys === option.key
                        ? 'text-textItemFocused bg-boxFocused'
                        : 'text-textItemBlur hover:text-textColor'
                    )}
                  >
                    {option.value}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex-1">
              {!!keys && !!currentIntegration && (
                <RenderAnalytics
                  integration={currentIntegration}
                  date={keys}
                  onChannelsChanged={() => mutate()}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
};
