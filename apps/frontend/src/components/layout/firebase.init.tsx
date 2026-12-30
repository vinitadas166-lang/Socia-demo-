'use client';

import { useEffect } from 'react';
import { onIdTokenChanged, signOut } from 'firebase/auth';
import {
  getFirebaseApp,
  getFirebaseAuth,
  getFirestoreDb,
  isFirebaseConfigured,
  runAuthenticatedHealthCheck,
} from '@gitroom/frontend/lib/firebase';

const TOKEN_REFRESH_INTERVAL_MS = 45 * 60 * 1000;
const VISIBILITY_REFRESH_THRESHOLD_MS = 30 * 60 * 1000;

function isOnAuthRoute(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.location.pathname.startsWith('/auth');
}

export function FirebaseInitializer() {
  useEffect(() => {
    if (!isFirebaseConfigured) {
      return;
    }

    const app = getFirebaseApp();
    const auth = getFirebaseAuth();
    const db = getFirestoreDb();

    if (!app || !auth || !db) {
      return;
    }

    // If redirected here from /auth/logout, ensure client Firebase Auth state is also signed out
    if (typeof window !== 'undefined') {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.get('loggedOut') === '1') {
        void signOut(auth).catch(() => undefined);
        currentUrl.searchParams.delete('loggedOut');
        window.history.replaceState(
          {},
          '',
          `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
        );
      }
    }

    let lastHealthCheckedUid: string | null = null;
    let lastSyncedAt = 0;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;

    const clearRefreshTimer = () => {
      if (refreshTimer) {
        clearInterval(refreshTimer);
        refreshTimer = null;
      }
    };

    const syncFreshToken = async (forceRefresh: boolean) => {
      // Do not race with explicit /auth signup or login handlers on /auth* pages
      if (isOnAuthRoute()) {
        return;
      }
      const activeUser = auth.currentUser;
      if (!activeUser) {
        return;
      }
      try {
        const freshToken = await activeUser.getIdToken(forceRefresh);
        const resp = await fetch('/api/auth/refresh-token', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${freshToken}`,
          },
          credentials: 'include',
          cache: 'no-store',
        });
        if (resp.ok) {
          lastSyncedAt = Date.now();
        }
      } catch {
        // Silent background refresh failure; diagnostic button reports live status explicitly
      }
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        !isOnAuthRoute() &&
        auth.currentUser &&
        Date.now() - lastSyncedAt > VISIBILITY_REFRESH_THRESHOLD_MS
      ) {
        void syncFreshToken(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    const unsubscribe = onIdTokenChanged(auth, (user) => {
      clearRefreshTimer();

      if (!user) {
        lastHealthCheckedUid = null;
        lastSyncedAt = 0;
        return;
      }

      if (isOnAuthRoute()) {
        return;
      }

      void (async () => {
        await syncFreshToken(false);

        refreshTimer = setInterval(() => {
          void syncFreshToken(true);
        }, TOKEN_REFRESH_INTERVAL_MS);

        if (lastHealthCheckedUid !== user.uid) {
          lastHealthCheckedUid = user.uid;
          await runAuthenticatedHealthCheck().catch(() => {
            // Structured error logged in firebase.ts (never logs token)
          });
        }
      })();
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearRefreshTimer();
      unsubscribe();
    };
  }, []);

  return null;
}
