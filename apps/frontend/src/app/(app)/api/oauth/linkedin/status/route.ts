import { NextRequest, NextResponse } from 'next/server';
import { extractSessionToken } from '@gitroom/frontend/lib/auth-cookies';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';
import { verifyFirebaseIdToken } from '@gitroom/frontend/lib/firebase-token-verify';
import {
  loadWorkspace,
  sanitizeIntegrationForClient,
} from '@gitroom/frontend/lib/workspace-store';
import { getLinkedinOAuthConfig } from '@gitroom/frontend/lib/linkedin-oauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const token = extractSessionToken(request);
  const fbStatus = getFirebaseConfigStatus();

  let uid = 'user-local-1';
  let email = 'demo@socia.app';

  if (fbStatus.configured) {
    if (!token) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    try {
      const verified = await verifyFirebaseIdToken(token);
      uid = verified.uid;
      email = verified.email || 'user@socia.app';
    } catch {
      return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
    }
  }

  const ws = loadWorkspace({ uid, email });
  const config = getLinkedinOAuthConfig('personal');
  const linkedinChannels = ws.integrations
    .filter((i) => i.identifier === 'linkedin' || i.identifier === 'linkedin-page')
    .map((i) => sanitizeIntegrationForClient(i));

  const connected = linkedinChannels.some((c) => c.connectionStatus === 'connected');

  return NextResponse.json({
    configured: config.configured,
    missingEnvVars: config.missingEnvVars,
    redirectUri: config.redirectUri,
    connected,
    channels: linkedinChannels,
  });
}
