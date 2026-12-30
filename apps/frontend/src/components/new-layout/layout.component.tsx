'use client';

import React, { ReactNode, useCallback, useEffect, useState } from 'react';
import { Logo } from '@gitroom/frontend/components/new-layout/logo';
import { jakartaSans } from '@gitroom/frontend/fonts/plus-jakarta-sans/plus.jakarta.sans.font';
const ModeComponent = dynamic(
  () => import('@gitroom/frontend/components/layout/mode.component'),
  {
    ssr: false,
  }
);

import clsx from 'clsx';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { usePathname, useSearchParams } from 'next/navigation';
import useSWR from 'swr';
import { CheckPayment } from '@gitroom/frontend/components/layout/check.payment';
import { ToolTip } from '@gitroom/frontend/components/layout/top.tip';
import { Toaster } from '@gitroom/react/toaster/toaster';
import { ContextWrapper } from '@gitroom/frontend/components/layout/user.context';
import { CopilotKit } from '@copilotkit/react-core';
import { MantineWrapper } from '@gitroom/react/helpers/mantine.wrapper';
import { Impersonate } from '@gitroom/frontend/components/layout/impersonate';
import { AnnouncementBanner } from '@gitroom/frontend/components/layout/announcement.banner';
import { Title } from '@gitroom/frontend/components/layout/title';
import { TopMenu } from '@gitroom/frontend/components/layout/top.menu';
import { LanguageComponent } from '@gitroom/frontend/components/layout/language.component';
import { ChromeExtensionComponent } from '@gitroom/frontend/components/layout/chrome.extension.component';
import NotificationComponent from '@gitroom/frontend/components/notifications/notification.component';
import { OrganizationSelector } from '@gitroom/frontend/components/layout/organization.selector';
import { StreakComponent } from '@gitroom/frontend/components/layout/streak.component';
import { AttachToFeedbackIcon } from '@gitroom/frontend/components/new-layout/sentry.feedback.component';
import { TrialTracker } from '@gitroom/frontend/components/layout/gtm.component';
import { setSentryUser } from '@gitroom/react/sentry/initialize.sentry.client';
import { setUserTimezone } from '@gitroom/frontend/components/layout/set.timezone';
import { FirebaseDiagnosticButton } from '@gitroom/frontend/components/layout/firebase.diagnostic';

// Lazy-load heavy modal/billing/media listeners so initial dashboard route compilation stays fast and memory-safe
const ShowMediaBoxModal = dynamic(
  () =>
    import('@gitroom/frontend/components/media/media.component').then(
      (m) => m.ShowMediaBoxModal
    ),
  { ssr: false }
);
const ShowLinkedinCompany = dynamic(
  () =>
    import(
      '@gitroom/frontend/components/launches/helpers/linkedin.component'
    ).then((m) => m.ShowLinkedinCompany),
  { ssr: false }
);
const MediaSettingsLayout = dynamic(
  () =>
    import(
      '@gitroom/frontend/components/launches/helpers/media.settings.component'
    ).then((m) => m.MediaSettingsLayout),
  { ssr: false }
);
const ShowPostSelector = dynamic(
  () =>
    import(
      '@gitroom/frontend/components/post-url-selector/post.url.selector'
    ).then((m) => m.ShowPostSelector),
  { ssr: false }
);
const NewSubscription = dynamic(
  () =>
    import('@gitroom/frontend/components/layout/new.subscription').then(
      (m) => m.NewSubscription
    ),
  { ssr: false }
);
const Support = dynamic(
  () =>
    import('@gitroom/frontend/components/layout/support').then((m) => m.Support),
  { ssr: false }
);
const ContinueProvider = dynamic(
  () =>
    import('@gitroom/frontend/components/layout/continue.provider').then(
      (m) => m.ContinueProvider
    ),
  { ssr: false }
);
const PreConditionComponent = dynamic(
  () =>
    import('@gitroom/frontend/components/layout/pre-condition.component').then(
      (m) => m.PreConditionComponent
    ),
  { ssr: false }
);
const FirstBillingComponent = dynamic(
  () =>
    import('@gitroom/frontend/components/billing/first.billing.component').then(
      (m) => m.FirstBillingComponent
    ),
  { ssr: false }
);

class DashboardLoadError extends Error {
  status: number | null;
  category: string;
  constructor(message: string, status: number | null, category: string) {
    super(message);
    this.status = status;
    this.category = category;
  }
}

export const LayoutComponent = ({ children }: { children: ReactNode }) => {
  const fetch = useFetch();

  const { backendUrl, billingEnabled, isGeneral } = useVariables();

  // Feedback icon component attaches Sentry feedback to a top-bar icon when DSN is present
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);
  const load = useCallback(
    async (path: string) => {
      let res: Response;
      try {
        res = await fetch(path);
      } catch {
        throw new DashboardLoadError(
          'Unable to reach the SOCIA backend API. Please check your connection and try again.',
          null,
          'Network / Backend Unreachable'
        );
      }
      if (!res.ok) {
        const body = await res
          .clone()
          .json()
          .catch(() => ({}));
        const detail =
          typeof body?.error === 'string' && body.error.trim()
            ? body.error.trim()
            : `Backend returned HTTP ${res.status}.`;
        const category =
          res.status === 401
            ? 'Authentication Session Expired'
            : res.status === 403
              ? 'Access Denied'
              : res.status === 503
                ? 'Backend Service Temporarily Unavailable (HTTP 503)'
                : `Backend API Error (HTTP ${res.status})`;
        throw new DashboardLoadError(detail, res.status, category);
      }
      return await res.json();
    },
    [fetch]
  );
  const {
    data: user,
    error: loadError,
    isLoading,
    mutate,
  } = useSWR('/user/self', load, {
    // set before anything renders a date in the user's timezone
    onSuccess: (data) => setUserTimezone(data?.timezoneName),
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    refreshWhenOffline: false,
    refreshWhenHidden: false,
    shouldRetryOnError: false,
  });

  useEffect(() => {
    setSentryUser(
      user ? { id: user.id, email: user.email, orgId: user.orgId } : null
    );
  }, [user]);

  if (loadError) {
    const errObj =
      loadError instanceof DashboardLoadError
        ? loadError
        : new DashboardLoadError(
            loadError instanceof Error
              ? loadError.message
              : 'Unable to load your workspace.',
            null,
            'Workspace Load Failure'
          );

    return (
      <div
        className={clsx(
          'flex flex-col items-center justify-center min-h-screen w-screen bg-[#0B0F17] text-white p-6',
          jakartaSans.className
        )}
      >
        <div className="w-full max-w-[460px] rounded-[12px] bg-[#121826] border border-[#1E293B] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <div className="text-[12px] font-[700] uppercase tracking-[0.14em] text-red-400">
                {errObj.category}
              </div>
              <h1 className="text-[20px] font-[600] text-white">
                Could not load your SOCIA dashboard
              </h1>
            </div>
          </div>
          <p className="text-[14px] text-slate-300 leading-relaxed">
            {errObj.message}
          </p>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              disabled={retrying}
              onClick={async () => {
                if (retrying) return;
                setRetrying(true);
                try {
                  await mutate();
                } finally {
                  setRetrying(false);
                }
              }}
              className="flex-1 h-[44px] rounded-[8px] bg-btnPrimary text-white text-[14px] font-[600] hover:opacity-90 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer touch-manipulation transition-all"
            >
              {retrying ? 'Retrying...' : 'Retry'}
            </button>
            <a
              href="/auth/logout"
              className="flex-1 h-[44px] rounded-[8px] border border-[#334155] text-slate-200 text-[14px] font-[500] inline-flex items-center justify-center hover:bg-white/5 touch-manipulation transition-all"
            >
              Sign in again
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (isLoading || !user) {
    return (
      <div
        className={clsx(
          'flex flex-col items-center justify-center min-h-screen w-screen bg-[#0B0F17] text-white gap-3',
          jakartaSans.className
        )}
      >
        <Logo />
        <div className="text-[14px] text-slate-300">
          Loading your SOCIA workspace...
        </div>
      </div>
    );
  }

  return (
    <ContextWrapper user={user}>
      <CopilotKit
        credentials="include"
        runtimeUrl={backendUrl + '/copilot/chat'}
        useSingleEndpoint={true}
        showDevConsole={false}
      >
        <MantineWrapper>
          <ToolTip />
          <Toaster />
          <TrialTracker />
          <CheckPayment check={searchParams.get('check') || ''} mutate={mutate}>
            <ShowMediaBoxModal />
            <ShowLinkedinCompany />
            <MediaSettingsLayout />
            <ShowPostSelector />
            <PreConditionComponent />
            <NewSubscription />
            <ContinueProvider />
            <div
              className={clsx(
                'flex flex-col min-h-screen w-full max-w-full overflow-x-hidden text-newTextColor p-[12px] mobile:p-[8px] mobile:pb-[80px]',
                jakartaSans.className
              )}
            >
              <div>{user?.admin ? <Impersonate /> : <div />}</div>
              {user.tier === 'FREE' && isGeneral && billingEnabled ? (
                <FirstBillingComponent />
              ) : (
                <>
                  <AnnouncementBanner />
                  <div className="flex-1 flex gap-[8px] mobile:gap-0">
                    <Support />
                    {menuOpen && (
                      <div
                        className="hidden mobile:block fixed inset-0 bg-newBackdrop opacity-60 z-[490]"
                        onClick={() => setMenuOpen(false)}
                      />
                    )}
                    <div
                      className={clsx(
                        'flex flex-col bg-newBgColorInner w-[80px] rounded-[12px] mobile:fixed mobile:top-0 mobile:bottom-0 mobile:start-0 mobile:z-[491] mobile:rounded-none mobile:overflow-y-auto mobile:overflow-x-hidden',
                        !menuOpen && 'mobile:hidden'
                      )}
                      onClick={() => setMenuOpen(false)}
                    >
                      <div
                        id="left-menu"
                        className={clsx(
                          'fixed h-full w-[64px] start-[20px] flex flex-1 top-0 mobile:static mobile:h-auto mobile:min-h-full mobile:mx-auto',
                          user?.admin && 'pt-[52px] max-h-[1000px]:w-[500px]'
                        )}
                      >
                        <div className="flex flex-col h-full gap-[32px] mobile:gap-[16px] flex-1 min-w-0 pt-[12px] pb-[20px] mobile:pb-[12px]">
                          <Link
                            href="/launches"
                            title="SOCIA — All Your Socials. One Place."
                            className="flex flex-col items-center gap-[5px] group touch-manipulation"
                          >
                            <Logo />
                            <span className="text-[9px] font-[800] tracking-[0.18em] text-textItemBlur group-hover:text-newTextColor transition-colors">
                              SOCIA
                            </span>
                          </Link>
                          <TopMenu />
                        </div>
                      </div>
                    </div>
                    <div className="flex-1 min-w-0 bg-newBgLineColor rounded-[12px] overflow-hidden flex flex-col gap-[1px] blurMe">
                      {/* relative: the notifications popup spans this bar on phones */}
                      <div className="relative flex bg-newBgColorInner h-[80px] mobile:h-[64px] px-[20px] mobile:px-[12px] gap-[12px] items-center">
                        <button
                          type="button"
                          className="hidden mobile:flex items-center justify-center w-[44px] h-[44px] -ms-[8px] rounded-[8px] text-textItemBlur hover:text-newTextColor hover:bg-boxFocused active:scale-[0.95] cursor-pointer touch-manipulation transition-all"
                          onClick={() => setMenuOpen((open) => !open)}
                          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                          aria-expanded={menuOpen}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                          >
                            <path
                              d="M3 6H21M3 12H21M3 18H21"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                            />
                          </svg>
                        </button>
                        <div className="text-[24px] mobile:text-[20px] font-[600] flex flex-1 min-w-0">
                          <Title />
                        </div>
                        <div className="flex gap-[20px] mobile:gap-[14px] items-center text-textItemBlur">
                          <FirebaseDiagnosticButton />
                          <div className="w-[1px] h-[20px] bg-blockSeparator mobile:hidden" />
                          <StreakComponent />
                          <div className="w-[1px] h-[20px] bg-blockSeparator mobile:hidden" />
                          <OrganizationSelector />
                          <div className="hover:text-newTextColor">
                            <ModeComponent />
                          </div>
                          <div className="w-[1px] h-[20px] bg-blockSeparator mobile:hidden" />
                          <LanguageComponent />
                          <div className="contents mobile:hidden">
                            <ChromeExtensionComponent />
                          </div>
                          <div className="w-[1px] h-[20px] bg-blockSeparator mobile:hidden" />
                          <div className="contents mobile:hidden">
                            <AttachToFeedbackIcon />
                          </div>
                          <NotificationComponent />
                        </div>
                      </div>
                      <div className="flex flex-1 min-w-0 gap-[1px] mobile:flex-col">
                        {children}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </CheckPayment>
        </MantineWrapper>
      </CopilotKit>
    </ContextWrapper>
  );
};
