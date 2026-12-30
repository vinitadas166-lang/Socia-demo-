import { NextRequest, NextResponse } from 'next/server';
import { extractSessionToken } from '@gitroom/frontend/lib/auth-cookies';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';
import { verifyFirebaseIdToken } from '@gitroom/frontend/lib/firebase-token-verify';
import {
  loadWorkspace,
  saveWorkspace,
} from '@gitroom/frontend/lib/workspace-store';
import { isAllowedRequestOrigin } from '@gitroom/frontend/lib/linkedin-oauth';
import { upsertSocialAccountInFirestore } from '@gitroom/frontend/lib/firestore-analytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  // Enforce exact Origin check on cookie-authenticated mutations
  const origin = request.headers.get('origin');
  if (origin && !isAllowedRequestOrigin(origin)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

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

  const body = (await request.json().catch(() => ({}))) as { integrationId?: string };
  const integrationId = String(body?.integrationId || '').trim();
  if (!integrationId) {
    return NextResponse.json({ error: 'Missing integrationId.' }, { status: 400 });
  }

  const ws = loadWorkspace({ uid, email });
  const target = ws.integrations.find((i) => i.id === integrationId);
  if (!target) {
    return NextResponse.json({ error: 'Channel not found.' }, { status: 404 });
  }

  target.oauth = undefined;
  target.refreshNeeded = false;
  target.analyticsSync = {
    status: 'idle',
    lastError: undefined,
    unavailableMetrics: [],
    permissionWarnings: [],
  };
  saveWorkspace(ws);

  if (token) {
    await upsertSocialAccountInFirestore(token, uid, {
      integrationId: target.id,
      provider: target.providerIdentifier || target.identifier || 'linkedin',
      handle: target.display || target.name || 'LinkedIn',
      disabled: true,
    });
  }

  return NextResponse.json({ ok: true, integrationId });
}
