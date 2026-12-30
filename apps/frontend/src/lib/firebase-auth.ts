'use client';

import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  User,
  verifyPasswordResetCode,
} from 'firebase/auth';
import {
  firebaseConfig,
  getFirebaseAuth,
  isFirebaseConfigured,
} from '@gitroom/frontend/lib/firebase';

export function extractFirebaseErrorCode(error: unknown): string | null {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  const match = msg.match(/\b(auth\/[a-z0-9-]+)\b/i);
  return match ? match[1].toLowerCase() : null;
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = extractFirebaseErrorCode(error);

  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/invalid-email':
    case 'auth/missing-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected by Firebase. Please wait a couple of minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication service. Please check your internet connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in Firebase Authentication for project socia-12ce6.';
    case 'auth/expired-action-code':
      return 'This password reset link has expired. Please request a new password reset email.';
    case 'auth/invalid-action-code':
      return 'This password reset link is invalid or has already been used. Please request a new password reset email.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return 'The redirect domain is not allowlisted in Firebase Authentication settings.';
    case 'auth/requires-recent-login':
      return 'Please sign in again to complete this security action.';
    case 'auth/configuration-not-found':
      return 'Firebase Authentication configuration was not found for this project.';
    default: {
      if (error instanceof Error && error.message) {
        if (error.message.toLowerCase().includes('failed to fetch')) {
          return 'Network error while reaching the server. Please check your connection and try again.';
        }
        return error.message.replace(/^Firebase:\s*/i, '').trim();
      }
      return 'Authentication failed. Please try again.';
    }
  }
}

function getConfiguredAuthorizedDomains(): string[] {
  const domains = new Set<string>(['localhost']);
  const authDomain = (firebaseConfig?.authDomain || '').trim().toLowerCase();
  const projectId = (firebaseConfig?.projectId || '').trim().toLowerCase();
  if (authDomain) {
    domains.add(authDomain);
  }
  if (projectId) {
    domains.add(`${projectId}.firebaseapp.com`);
    domains.add(`${projectId}.web.app`);
  }
  const extraRaw = (
    process.env.NEXT_PUBLIC_FIREBASE_AUTHORIZED_DOMAINS || ''
  ).trim();
  if (extraRaw) {
    for (const entry of extraRaw.split(',')) {
      const host = entry.trim().toLowerCase();
      if (host) {
        domains.add(host);
      }
    }
  }
  return Array.from(domains);
}

function getSafeContinueUrl(path: string): string | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const hostname = window.location.hostname.toLowerCase();
  const authorizedDomains = getConfiguredAuthorizedDomains();
  if (!authorizedDomains.includes(hostname)) {
    return undefined;
  }
  return `${window.location.origin}${path}`;
}

function isContinueUriDomainError(error: unknown): boolean {
  const code = extractFirebaseErrorCode(error);
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'auth/unauthorized-continue-uri' ||
    code === 'auth/invalid-continue-uri' ||
    msg.includes('UNAUTHORIZED_DOMAIN')
  );
}

export async function firebaseSignUpWithEmail(
  email: string,
  password: string
): Promise<{
  user: User;
  idToken: string;
}> {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured.');
  }
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }

  const normalizedEmail = email.trim();
  const credential = await createUserWithEmailAndPassword(
    auth,
    normalizedEmail,
    password
  );
  const idToken = await credential.user.getIdToken();

  return {
    user: credential.user,
    idToken,
  };
}

export async function firebaseSignInWithEmail(
  email: string,
  password: string
): Promise<{
  user: User;
  idToken: string;
}> {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured.');
  }
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }

  const normalizedEmail = email.trim();
  const credential = await signInWithEmailAndPassword(
    auth,
    normalizedEmail,
    password
  );
  const idToken = await credential.user.getIdToken(true);

  return {
    user: credential.user,
    idToken,
  };
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured.');
  }
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }

  const normalizedEmail = email.trim();
  const continueUrl = getSafeContinueUrl('/auth/login?reset=1');
  if (!continueUrl) {
    await sendPasswordResetEmail(auth, normalizedEmail);
    return;
  }
  try {
    await sendPasswordResetEmail(auth, normalizedEmail, {
      url: continueUrl,
      handleCodeInApp: false,
    });
  } catch (err) {
    if (isContinueUriDomainError(err)) {
      await sendPasswordResetEmail(auth, normalizedEmail);
      return;
    }
    throw err;
  }
}

export async function firebaseVerifyResetCode(code: string): Promise<string> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }
  return verifyPasswordResetCode(auth, code);
}

export async function firebaseConfirmPasswordReset(
  code: string,
  newPassword: string
): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.');
  }
  await confirmPasswordReset(auth, code, newPassword);
}

export async function firebaseSignOut(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) {
    return;
  }
  await signOut(auth);
}

export async function getCurrentFirebaseIdToken(
  forceRefresh = false
): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (!auth?.currentUser) {
    return null;
  }
  return auth.currentUser.getIdToken(forceRefresh);
}
