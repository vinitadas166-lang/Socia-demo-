import { NextRequest, NextResponse } from 'next/server';
import { extractSessionToken } from '@gitroom/frontend/lib/auth-cookies';
import { getFirebaseConfigStatus } from '@gitroom/frontend/lib/firebase';
import { verifyFirebaseIdToken } from '@gitroom/frontend/lib/firebase-token-verify';
import { isAllowedRequestOrigin } from '@gitroom/frontend/lib/instagram-oauth';
import { loadWorkspace, saveWorkspace } from '@gitroom/frontend/lib/workspace-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAllowedRequestOrigin(request.headers.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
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
      return NextResponse.json({ error: 'Invalid session.' }, { status: 401 });
    }
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { integrationId?: string };
    const integrationId = body.integrationId;

    const ws = loadWorkspace({ uid, email });
    ws.integrations = ws.integrations.map((i) => {
      if (
        (integrationId && i.id === integrationId) ||
        (!integrationId && (i.identifier === 'instagram' || i.identifier === 'instagram-standalone'))
      ) {
        return {
          ...i,
          disabled: true,
          refreshNeeded: true,
          oauth: i.oauth
            ? {
                ...i.oauth,
                status: 'disconnected',
                accessToken: '',
                refreshToken: undefined,
              }
            : undefined,
        };
      }
      return i;
    });

    saveWorkspace(ws);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to disconnect Instagram' },
      { status: 500 }
    );
  }
}
