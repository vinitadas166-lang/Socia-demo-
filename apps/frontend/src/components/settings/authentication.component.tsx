'use client';

import React, { useCallback, useState } from 'react';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import {
  firebaseSendPasswordReset,
  formatFirebaseAuthError,
} from '@gitroom/frontend/lib/firebase-auth';
import { isFirebaseConfigured } from '@gitroom/frontend/lib/firebase';

const AuthenticationComponent = () => {
  const t = useT();
  const user = useUser();
  const toaster = useToaster();
  const [sendingReset, setSendingReset] = useState(false);

  const methods: Record<
    string,
    { label: string; showEmail: boolean; showId?: boolean }
  > = {
    LOCAL: {
      label: t('auth_method_local', 'Email and password'),
      showEmail: true,
    },
    GITHUB: { label: t('auth_method_github', 'GitHub'), showEmail: true },
    GOOGLE: { label: t('auth_method_google', 'Google'), showEmail: true },
    APPLE: { label: t('auth_method_apple', 'Apple'), showEmail: true },
    FARCASTER: {
      label: t('auth_method_farcaster', 'Farcaster'),
      showEmail: false,
      showId: true,
    },
    WALLET: {
      label: t('auth_method_wallet', 'Wallet'),
      showEmail: false,
      showId: true,
    },
    GENERIC: {
      label: t('auth_method_generic', 'Single sign-on'),
      showEmail: false,
      showId: true,
    },
  };

  const method =
    (user?.providerName && methods[user.providerName]) || methods.LOCAL;

  const handlePasswordReset = useCallback(async () => {
    if (!user?.email || sendingReset) return;
    setSendingReset(true);
    try {
      await firebaseSendPasswordReset(user.email);
      toaster.show(
        t(
          'password_reset_email_sent',
          'Password reset email sent. Please check your inbox.'
        ),
        'success'
      );
    } catch (err) {
      toaster.show(formatFirebaseAuthError(err), 'warning');
    } finally {
      setSendingReset(false);
    }
  }, [user?.email, sendingReset, toaster, t]);

  if (!user) {
    return null;
  }

  return (
    <div className="my-[16px] mt-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px] mobile:p-[16px] flex flex-col gap-[20px]">
      <div className="mt-[4px] font-[500]">
        {t('authentication', 'Authentication')}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-[16px]">
        <div className="flex flex-col gap-[4px]">
          <div className="text-[14px]">{method.label}</div>
          {method.showEmail && user.email && (
            <div className="text-[13px] text-textItemBlur break-all">
              {user.email}
            </div>
          )}
          {method.showId && (
            <div className="text-[13px] text-textItemBlur">
              {t('user_id', 'User ID')}: {user.id}
            </div>
          )}
        </div>
        {isFirebaseConfigured && user.email && (
          <Button
            type="button"
            secondary={true}
            loading={sendingReset}
            disabled={sendingReset}
            onClick={handlePasswordReset}
            className="min-h-[44px] px-[16px] touch-manipulation"
          >
            {t('send_password_reset', 'Send Password Reset Email')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default AuthenticationComponent;
