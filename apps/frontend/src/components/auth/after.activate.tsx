'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';

export const AfterActivate = () => {
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const mode = searchParams?.get('mode');
    const oobCode = searchParams?.get('oobCode');

    if (mode === 'resetPassword' && oobCode) {
      router.replace(
        `/auth/forgot/firebase?oobCode=${encodeURIComponent(oobCode)}`
      );
      return;
    }

    router.replace('/auth/login');
  }, [router, searchParams]);

  return <LoadingComponent />;
};
