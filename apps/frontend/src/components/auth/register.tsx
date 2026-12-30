'use client';

import { FormProvider, SubmitHandler, useForm } from 'react-hook-form';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import Link from 'next/link';
import { Button } from '@gitroom/react/form/button';
import { Input } from '@gitroom/react/form/input';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import clsx from 'clsx';
import { useFireEvents } from '@gitroom/helpers/utils/use.fire.events';
import { useTrack } from '@gitroom/react/helpers/use.track';
import { TrackEnum } from '@gitroom/nestjs-libraries/user/track.enum';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import useCookie from 'react-use-cookie';
import { useAttribution } from '@gitroom/frontend/components/auth/attribution.component';
import { isFirebaseConfigured } from '@gitroom/frontend/lib/firebase';
import {
  extractFirebaseErrorCode,
  firebaseSignUpWithEmail,
  formatFirebaseAuthError,
} from '@gitroom/frontend/lib/firebase-auth';

type Inputs = {
  email: string;
  password: string;
  company?: string;
  providerToken: string;
  provider: string;
};
export function Register() {
  const getQuery = useSearchParams();
  const fetch = useFetch();
  const [provider] = useState(getQuery?.get('provider')?.toUpperCase());
  const [code, setCode] = useState(getQuery?.get('code') || '');
  const [state] = useState(getQuery?.get('state') || '');
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (provider && code) {
      load();
    }
  }, []);
  const load = useCallback(async () => {
    const { token } = await (
      await fetch(`/auth/oauth/${provider?.toUpperCase() || 'LOCAL'}/exists`, {
        method: 'POST',
        body: JSON.stringify({
          code,
          state,
        }),
      })
    ).json();
    if (token) {
      setCode(token);
      setShow(true);
    }
  }, [provider, code]);
  if (!code && !provider) {
    return <RegisterAfter token="" provider="LOCAL" />;
  }
  if (!show) {
    return <LoadingComponent />;
  }
  return (
    <RegisterAfter token={code} provider={provider?.toUpperCase() || 'LOCAL'} />
  );
}
export function RegisterAfter({
  token,
  provider,
}: {
  token: string;
  provider: string;
}) {
  const t = useT();
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const router = useRouter();
  const fireEvents = useFireEvents();
  const track = useTrack();
  const [datafast_visitor_id] = useCookie('datafast_visitor_id');
  const getAttribution = useAttribution();
  const form = useForm<Inputs>({
    defaultValues: {
      email: '',
      password: '',
      providerToken: token,
      provider: provider,
    },
  });
  const fetchData = useFetch();
  const onSubmit: SubmitHandler<Inputs> = async (data) => {
    if (submittingRef.current) {
      return;
    }

    setFormError(null);
    setFormSuccess(null);
    form.clearErrors();

    const trimmedEmail = (data.email || '').trim();
    const rawPassword = data.password || '';

    if (provider === 'LOCAL') {
      let hasValidationError = false;
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        form.setError('email', {
          type: 'manual',
          message: 'Please enter a valid email address.',
        });
        hasValidationError = true;
      }
      if (!rawPassword) {
        form.setError('password', {
          type: 'manual',
          message: 'Please enter a password.',
        });
        hasValidationError = true;
      } else if (rawPassword.length < 6) {
        form.setError('password', {
          type: 'manual',
          message: 'Password must be at least 6 characters long.',
        });
        hasValidationError = true;
      } else if (rawPassword.length > 64) {
        form.setError('password', {
          type: 'manual',
          message: 'Password must be 64 characters or fewer.',
        });
        hasValidationError = true;
      }
      if (hasValidationError) {
        return;
      }
    }

    submittingRef.current = true;
    setLoading(true);
    let navigatingAway = false;

    try {
      const emailPrefix = trimmedEmail.split('@')[0]?.trim() || '';
      const defaultWorkspace =
        emailPrefix.length >= 3
          ? emailPrefix
          : emailPrefix
            ? `${emailPrefix} Workspace`
            : 'My Workspace';

      let firebaseUid: string | undefined;
      let firebaseIdToken: string | undefined;

      if (provider === 'LOCAL' && isFirebaseConfigured) {
        try {
          const fbResult = await firebaseSignUpWithEmail(
            trimmedEmail,
            rawPassword
          );
          firebaseUid = fbResult.user.uid;
          firebaseIdToken = fbResult.idToken;
        } catch (err) {
          const code = extractFirebaseErrorCode(err);
          const message = formatFirebaseAuthError(err);
          if (
            code === 'auth/weak-password' ||
            code === 'auth/missing-password'
          ) {
            form.setError('password', { type: 'manual', message });
          } else if (
            code === 'auth/email-already-in-use' ||
            code === 'auth/invalid-email' ||
            code === 'auth/missing-email'
          ) {
            form.setError('email', { type: 'manual', message });
          } else {
            setFormError(message);
          }
          return;
        }
      }

      if (firebaseUid) {
        setFormSuccess('Account created! Redirecting to your dashboard...');
      }

      const response = await fetchData('/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: firebaseIdToken
          ? { Authorization: `Bearer ${firebaseIdToken}` }
          : undefined,
        body: JSON.stringify({
          ...data,
          email: trimmedEmail,
          password: rawPassword,
          company: data.company?.trim() || defaultWorkspace,
          firebaseUid,
          firebaseIdToken,
          datafast_visitor_id,
          attribution: getAttribution(),
        }),
      });

      if (response.ok) {
        fireEvents('register');
        void track(TrackEnum.CompleteRegistration).catch(() => undefined);
        setFormSuccess('Account created! Redirecting to your dashboard...');
        navigatingAway = true;
        window.location.assign('/');
        return;
      }

      const errText = await response.text().catch(() => '');
      setFormSuccess(null);
      setFormError(
        errText ||
          (firebaseUid
            ? 'Your account was created, but we could not start your session. Please sign in.'
            : 'Unable to create account. Please try again.')
      );
    } catch (e) {
      setFormSuccess(null);
      setFormError(formatFirebaseAuthError(e));
    } finally {
      if (!navigatingAway) {
        submittingRef.current = false;
        setLoading(false);
      }
    }
  };
  return (
    <FormProvider {...form}>
      <form
        className="flex-1 flex"
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <div className="flex flex-col flex-1">
          <div>
            <h1 className="text-[40px] font-[500] -tracking-[0.8px] text-start cursor-pointer">
              {t('sign_up', 'Sign Up')}
            </h1>
          </div>
          <div className="flex flex-col text-[14px] mt-[24px]">
            <div className="flex flex-col gap-[12px]">
              {formError && (
                <div
                  role="alert"
                  className="bg-red-500/10 border border-red-500/30 rounded-[10px] p-3 text-red-400 text-sm"
                >
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div
                  role="status"
                  className="bg-emerald-500/10 border border-emerald-500/30 rounded-[10px] p-3 text-emerald-400 text-sm"
                >
                  {formSuccess}
                </div>
              )}
              <div className="text-textColor">
                <Input
                  label="Email"
                  translationKey="label_email"
                  {...form.register('email')}
                  type="email"
                  autoComplete="email"
                  placeholder={t('email_address', 'Email Address')}
                />
                <Input
                  label="Password"
                  translationKey="label_password"
                  {...form.register('password')}
                  autoComplete="new-password"
                  type="password"
                  placeholder={t('label_password', 'Password')}
                />
              </div>
              <div className={clsx('text-[12px]')}>
                {t(
                  'by_registering_you_agree_to_our',
                  'By registering you agree to our'
                )}
                &nbsp;
                <a
                  href={`https://socia.app/terms`}
                  className="underline hover:font-bold"
                  rel="nofollow"
                >
                  {t('terms_of_service', 'Terms of Service')}
                </a>
                &nbsp;
                {t('and', 'and')}&nbsp;
                <a
                  href={`https://socia.app/privacy`}
                  rel="nofollow"
                  className="underline hover:font-bold"
                >
                  {t('privacy_policy', 'Privacy Policy')}
                </a>
                &nbsp;
              </div>
              <div className="text-center mt-6">
                <div className="w-full flex">
                  <Button
                    type="submit"
                    className="flex-1 rounded-[10px] !h-[52px]"
                    loading={loading}
                    disabled={loading}
                  >
                    {loading
                      ? t('creating_account', 'Creating Account...')
                      : t('create_account', 'Create Account')}
                  </Button>
                </div>
                <p className="mt-4 text-sm">
                  {t('already_have_an_account', 'Already Have An Account?')}
                  &nbsp;
                  <Link
                    href="/auth/login"
                    className="underline  cursor-pointer"
                  >
                    {t('sign_in', 'Sign In')}
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </div>
      </form>
    </FormProvider>
  );
}
