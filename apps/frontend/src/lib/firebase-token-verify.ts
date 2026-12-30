import jwt, { JwtPayload } from 'jsonwebtoken';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  claims: JwtPayload;
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certsExpiresAt > now && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const response = await fetch(GOOGLE_CERTS_URL, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(
      `Failed to fetch Google Firebase public keys (HTTP ${response.status}).`
    );
  }

  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSeconds = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;

  const certs = (await response.json()) as Record<string, string>;
  cachedCerts = certs;
  certsExpiresAt = now + ttlSeconds * 1000;
  return certs;
}

/**
 * Verifies a Firebase Auth ID token using Google's public x509 signing certificates
 * and strict issuer/audience/expiration/subject checks. Does NOT use or require any
 * Firebase Admin private keys or service account secrets.
 */
export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseToken> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing Firebase ID token.');
  }

  const { projectId } = getFirebaseConfigStatus();
  if (!projectId) {
    throw new Error('Firebase project ID is not configured.');
  }

  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (
    !decodedComplete ||
    typeof decodedComplete === 'string' ||
    !decodedComplete.header?.kid
  ) {
    throw new Error('Malformed Firebase ID token.');
  }

  const certs = await fetchGooglePublicCerts();
  let publicKey = certs[decodedComplete.header.kid];
  if (!publicKey) {
    // Force refresh keys once in case Google rotated keys
    certsExpiresAt = 0;
    const refreshed = await fetchGooglePublicCerts();
    publicKey = refreshed[decodedComplete.header.kid];
  }

  if (!publicKey) {
    throw new Error('Firebase ID token signing key could not be verified.');
  }

  const verified = jwt.verify(idToken, publicKey, {
    algorithms: ['RS256'],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
  }) as JwtPayload;

  if (!verified.sub || typeof verified.sub !== 'string') {
    throw new Error('Firebase ID token missing valid user subject.');
  }

  const authTime =
    typeof verified.auth_time === 'number' ? verified.auth_time : 0;
  if (authTime > Math.floor(Date.now() / 1000) + 300) {
    throw new Error('Firebase ID token auth_time is invalid.');
  }

  return {
    uid: verified.sub,
    email: typeof verified.email === 'string' ? verified.email : null,
    emailVerified: verified.email_verified === true,
    claims: verified,
  };
}
