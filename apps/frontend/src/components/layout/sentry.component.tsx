'use client';

import { FC, ReactNode, useEffect } from 'react';
import { useVariables } from '@gitroom/react/helpers/variable.context';

export const SentryComponent: FC<{ children: ReactNode }> = ({ children }) => {
  const { sentryDsn: dsn, environment } = useVariables();

  useEffect(() => {
    if (!dsn) {
      return;
    }

    import('@gitroom/react/sentry/initialize.sentry.client')
      .then(({ initializeSentryClient }) => {
        initializeSentryClient(environment, dsn);
      })
      .catch(() => {});
  }, [dsn, environment]);

  // Always render children - don't block the app
  return <>{children}</>;
};
