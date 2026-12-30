'use client';

import { useForm, SubmitHandler, FormProvider } from 'react-hook-form';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import Link from 'next/link';
import { Button } from '@gitroom/react/form/button';
import { Input } from '@gitroom/react/form/input';
import { useRef, useState } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useRouter, useSearchParams } from 'next/navigation';
import { isFirebaseConfigured } from '@gitroom/frontend/lib/firebase';
import {
  firebaseSignInWithEmail,
  formatFirebaseAuthError,
} from '@gitroom/frontend/lib/firebase-auth';

type Inputs = {
  email: string;
  password: string;
  providerToken: '';
  provider: 'LOCAL';
};

export function Login() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const resetParam = searchParams?.get('reset') === '1';

  const form = useForm<Inputs>({
    defaultValues: {
      email: '',
      password: '',
      providerToken: '',
      provider: 'LOCAL',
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
        message: 'Please enter your password.',
      });
      hasValidationError = true;
    }
    if (hasValidationError) {
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    let navigatingAway = false;

    let firebaseIdToken: string | undefined;
    let firebaseUid: string | undefined;

    try {
      if (isFirebaseConfigured) {
        try {
          const fbSignIn = await firebaseSignInWithEmail(
            trimmedEmail,
            rawPassword
          );
          firebaseIdToken = fbSignIn.idToken;
          firebaseUid = fbSignIn.user.uid;
        } catch (err) {
          setFormError(formatFirebaseAuthError(err));
          submittingRef.current = false;
          setLoading(false);
          return;
        }
      }

      const login = await fetchData('/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: firebaseIdToken
          ? { Authorization: `Bearer ${firebaseIdToken}` }
          : undefined,
        body: JSON.stringify({
          email: trimmedEmail,
          password: rawPassword,
          providerToken: '',
          provider: 'LOCAL',
          firebaseIdToken,
          firebaseUid,
        }),
      });

      if (!login.ok) {
        const errorMessage = await login.text().catch(() => '');
        setFormError(errorMessage || 'Unable to sign in. Please try again.');
        submittingRef.current = false;
        setLoading(false);
        return;
      }

      setFormSuccess('Signed in! Redirecting to your dashboard...');
      navigatingAway = true;
      window.location.assign('/');
    } catch (err) {
      setFormError(formatFirebaseAuthError(err));
      submittingRef.current = false;
      setLoading(false);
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
              {t('sign_in', 'Sign In')}
            </h1>
          </div>
          {resetParam && (
            <div
              role="status"
              className="bg-emerald-500/10 border border-emerald-500/30 rounded-[10px] p-3 mt-4"
            >
              <p className="text-emerald-400 text-sm">
                {t(
                  'password_reset_sign_in',
                  'Your password has been updated. Please sign in with your new password.'
                )}
              </p>
            </div>
          )}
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
                  autoComplete="current-password"
                  type="password"
                  placeholder={t('label_password', 'Password')}
                />
              </div>
              <div className="text-center mt-6">
                <div className="w-full flex">
                  <Button
                    type="submit"
                    className="flex-1 rounded-[10px] !h-[48px] sm:!h-[52px] touch-manipulation cursor-pointer select-none"
                    loading={loading}
                    disabled={loading}
                  >
                    {loading
                      ? t('signing_in', 'Signing in...')
                      : t('sign_in_1', 'Sign in')}
                  </Button>
                </div>
                <p className="mt-4 text-sm">
                  {t('don_t_have_an_account', "Don't Have An Account?")}&nbsp;
                  <Link href="/auth" className="underline cursor-pointer">
                    {t('sign_up', 'Sign Up')}
                  </Link>
                </p>
                <p className="mt-4 text-sm">
                  <Link
                    href="/auth/forgot"
                    className="underline hover:font-bold cursor-pointer"
                  >
                    {t('forgot_password', 'Forgot password')}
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
