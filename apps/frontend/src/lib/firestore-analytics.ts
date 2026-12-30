import crypto from 'node:crypto';

/**
 * Firestore REST integration for SOCIA socialAccounts & analytics collections.
 *
 * Strictly conforms to the existing deployed /firestore.rules schemas:
 * - socialAccounts/{accountId}:
 *     keys: ['userId', 'provider', 'handle', 'disabled', 'createdAt', 'updatedAt']
 *     on update: affectedKeys().hasOnly(['handle', 'disabled', 'updatedAt'])
 * - analytics/{metricId}:
 *     keys: ['userId', 'accountId', 'metric', 'value', 'recordedAt']
 *     prereq: socialAccounts/{accountId} exists and belongs to request.auth.uid
 *     immutable: allow update: if false; allow delete: if isOwnerUid(existing().userId);
 *       -> updates for an existing stable metricId are performed by deleting then creating.
 */

export interface FirestoreMetricInput {
  metricKey: string; // e.g. 'impressions', 'reactions', 'comments', 'shares', 'clicks', 'engagement_rate', 'reach', 'followers'
  date: string; // 'YYYY-MM-DD'
  value: number;
}

export interface FirestoreAnalyticsReadResult {
  ok: boolean;
  dailyMetrics: Record<string, Record<string, number>>;
  rawCount: number;
  error?: string;
}

function getFirebaseProjectId(): string {
  return (
    process.env['NEXT_PUBLIC_FIREBASE_PROJECT_ID'] ||
    process.env['FIREBASE_PROJECT_ID'] ||
    'socia-12ce6'
  ).trim();
}

export function toFirestoreSafeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) {
    return `${fallbackPrefix}_${crypto.randomBytes(4).toString('hex')}`;
  }
  if (cleaned.length <= 120) {
    return cleaned;
  }
  const hash = crypto.createHash('sha256').update(cleaned).digest('hex').slice(0, 16);
  return `${cleaned.slice(0, 100)}_${hash}`;
}

export function buildFirestoreAccountId(uid: string, integrationId: string): string {
  // Include a short uid hash prefix so different users' default channel IDs (e.g. int-linkedin-1)
  // NEVER collide in the shared top-level `socialAccounts/{accountId}` collection!
  const uidHash = crypto.createHash('sha256').update(uid).digest('hex').slice(0, 12);
  return toFirestoreSafeId(`${uidHash}_${integrationId}`, 'acct');
}

export function buildFirestoreMetricId(
  firestoreAccountId: string,
  metricKey: string,
  dateKey: string
): string {
  const cleanMetric = metricKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  const cleanDate = dateKey.replace(/[^0-9-]/g, '').slice(0, 10);
  return toFirestoreSafeId(`${firestoreAccountId}_${cleanMetric}_${cleanDate}`, 'metric');
}

function buildMetricField(metricKey: string, dateKey: string): string {
  const cleanMetric = metricKey.replace(/[^a-zA-Z0-9_:-]/g, '_').slice(0, 48);
  const cleanDate = dateKey.replace(/[^0-9-]/g, '').slice(0, 10);
  return `${cleanMetric}:${cleanDate}`.slice(0, 64);
}

function parseMetricField(metricField: string): { metricKey: string; date: string } | null {
  const match = String(metricField || '').match(/^([a-zA-Z0-9_:-]+):(\d{4}-\d{2}-\d{2})$/);
  if (!match) return null;
  return { metricKey: match[1], date: match[2] };
}

async function firestoreGetDoc(
  idToken: string,
  docPath: string
): Promise<{ exists: boolean; status: number; data?: any }> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken) return { exists: false, status: 0 };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/${docPath}`;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      return { exists: false, status: res.status };
    }
    const data = await res.json();
    return { exists: true, status: res.status, data };
  } catch {
    return { exists: false, status: 0 };
  }
}

async function firestoreCommit(
  idToken: string,
  writes: any[]
): Promise<{ ok: boolean; status: number; error?: string }> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken) {
    return { ok: false, status: 0, error: 'Missing Firebase project ID or ID token.' };
  }
  if (writes.length === 0) {
    return { ok: true, status: 200 };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents:commit`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ writes }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        error: text || `Firestore commit failed (${res.status})`,
      };
    }
    return { ok: true, status: res.status };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Firestore network error',
    };
  }
}

export async function upsertSocialAccountInFirestore(
  idToken: string,
  uid: string,
  account: {
    integrationId: string;
    provider: string;
    handle: string;
    disabled?: boolean;
  }
): Promise<{ ok: boolean; firestoreAccountId: string; error?: string }> {
  const projectId = getFirebaseProjectId();
  const firestoreAccountId = buildFirestoreAccountId(uid, account.integrationId);
  if (!projectId || !idToken) {
    return {
      ok: false,
      firestoreAccountId,
      error: 'Firebase authentication token is required for Firestore sync.',
    };
  }

  const safeProvider = (account.provider || 'linkedin').trim().slice(0, 64) || 'linkedin';
  const safeHandle = (account.handle || 'LinkedIn Account').trim().slice(0, 128) || 'LinkedIn Account';
  const docPath = `socialAccounts/${firestoreAccountId}`;
  const docName = `projects/${projectId}/databases/(default)/documents/${docPath}`;

  const existing = await firestoreGetDoc(idToken, docPath);

  if (existing.exists) {
    const commitRes = await firestoreCommit(idToken, [
      {
        update: {
          name: docName,
          fields: {
            handle: { stringValue: safeHandle },
            disabled: { booleanValue: Boolean(account.disabled) },
          },
        },
        updateMask: { fieldPaths: ['handle', 'disabled'] },
        updateTransforms: [
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ]);
    return {
      ok: commitRes.ok,
      firestoreAccountId,
      error: commitRes.error,
    };
  }

  const commitRes = await firestoreCommit(idToken, [
    {
      update: {
        name: docName,
        fields: {
          userId: { stringValue: uid },
          provider: { stringValue: safeProvider },
          handle: { stringValue: safeHandle },
          disabled: { booleanValue: Boolean(account.disabled) },
        },
      },
      currentDocument: { exists: false },
      updateTransforms: [
        { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    },
  ]);

  return {
    ok: commitRes.ok,
    firestoreAccountId,
    error: commitRes.error,
  };
}

export async function saveAnalyticsMetricsToFirestore(
  idToken: string,
  uid: string,
  account: {
    integrationId: string;
    provider: string;
    handle: string;
    disabled?: boolean;
  },
  records: FirestoreMetricInput[]
): Promise<{
  ok: boolean;
  firestoreAccountId: string;
  writtenCount: number;
  error?: string;
}> {
  const projectId = getFirebaseProjectId();
  const upsertRes = await upsertSocialAccountInFirestore(idToken, uid, account);
  if (!upsertRes.ok) {
    return {
      ok: false,
      firestoreAccountId: upsertRes.firestoreAccountId,
      writtenCount: 0,
      error: upsertRes.error,
    };
  }

  if (records.length === 0) {
    return {
      ok: true,
      firestoreAccountId: upsertRes.firestoreAccountId,
      writtenCount: 0,
    };
  }

  // Deduplicate incoming records by deterministic metricId (last value wins)
  const deduped = new Map<
    string,
    { metricId: string; metricField: string; value: number }
  >();
  for (const rec of records) {
    if (!Number.isFinite(rec.value)) continue;
    const metricId = buildFirestoreMetricId(
      upsertRes.firestoreAccountId,
      rec.metricKey,
      rec.date
    );
    deduped.set(metricId, {
      metricId,
      metricField: buildMetricField(rec.metricKey, rec.date),
      value: rec.value,
    });
  }

  const entries = Array.from(deduped.values());
  const existingDocs = await listAnalyticsDocIdsForAccount(
    idToken,
    uid,
    upsertRes.firestoreAccountId
  );

  // Because /firestore.rules enforces `allow update: if false; allow delete: if isOwnerUid`,
  // we delete any pre-existing doc IDs we are replacing, then create fresh docs with REQUEST_TIME.
  const toDelete = entries.filter((e) => existingDocs.has(e.metricId));
  const chunkSize = 40;

  for (let i = 0; i < toDelete.length; i += chunkSize) {
    const chunk = toDelete.slice(i, i + chunkSize);
    const delWrites = chunk.map((e) => ({
      delete: `projects/${projectId}/databases/(default)/documents/analytics/${e.metricId}`,
    }));
    const delRes = await firestoreCommit(idToken, delWrites);
    if (!delRes.ok) {
      return {
        ok: false,
        firestoreAccountId: upsertRes.firestoreAccountId,
        writtenCount: 0,
        error: delRes.error,
      };
    }
  }

  let writtenCount = 0;
  for (let i = 0; i < entries.length; i += chunkSize) {
    const chunk = entries.slice(i, i + chunkSize);
    const createWrites = chunk.map((e) => ({
      update: {
        name: `projects/${projectId}/databases/(default)/documents/analytics/${e.metricId}`,
        fields: {
          userId: { stringValue: uid },
          accountId: { stringValue: upsertRes.firestoreAccountId },
          metric: { stringValue: e.metricField },
          value: Number.isInteger(e.value)
            ? { integerValue: String(e.value) }
            : { doubleValue: e.value },
        },
      },
      currentDocument: { exists: false },
      updateTransforms: [
        { fieldPath: 'recordedAt', setToServerValue: 'REQUEST_TIME' },
      ],
    }));

    const commitRes = await firestoreCommit(idToken, createWrites);
    if (!commitRes.ok) {
      return {
        ok: false,
        firestoreAccountId: upsertRes.firestoreAccountId,
        writtenCount,
        error: commitRes.error,
      };
    }
    writtenCount += chunk.length;
  }

  return {
    ok: true,
    firestoreAccountId: upsertRes.firestoreAccountId,
    writtenCount,
  };
}

async function runUserAnalyticsQuery(
  idToken: string,
  uid: string
): Promise<{ ok: boolean; docs: Array<{ id: string; fields: any }>; error?: string }> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken) {
    return { ok: false, docs: [], error: 'Missing Firebase token or project ID.' };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents:runQuery`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'analytics' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
          limit: 2000,
        },
      }),
      cache: 'no-store',
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return {
        ok: false,
        docs: [],
        error: text || `Firestore query failed (${res.status})`,
      };
    }

    const rows = (await res.json()) as Array<{ document?: { name?: string; fields?: any } }>;
    const docs: Array<{ id: string; fields: any }> = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row?.document?.name || !row.document.fields) continue;
      const parts = row.document.name.split('/');
      const id = parts[parts.length - 1];
      docs.push({ id, fields: row.document.fields });
    }
    return { ok: true, docs };
  } catch (err: any) {
    return { ok: false, docs: [], error: err?.message || 'Firestore query error' };
  }
}

async function listAnalyticsDocIdsForAccount(
  idToken: string,
  uid: string,
  firestoreAccountId: string
): Promise<Set<string>> {
  const res = await runUserAnalyticsQuery(idToken, uid);
  const ids = new Set<string>();
  if (!res.ok) return ids;
  for (const doc of res.docs) {
    if (doc.fields?.accountId?.stringValue === firestoreAccountId) {
      ids.add(doc.id);
    }
  }
  return ids;
}

export async function readAnalyticsMetricsFromFirestore(
  idToken: string,
  uid: string,
  integrationId: string,
  startDateKey: string,
  endDateKey: string
): Promise<FirestoreAnalyticsReadResult> {
  const firestoreAccountId = buildFirestoreAccountId(uid, integrationId);
  const queryRes = await runUserAnalyticsQuery(idToken, uid);
  if (!queryRes.ok) {
    return {
      ok: false,
      dailyMetrics: {},
      rawCount: 0,
      error: queryRes.error,
    };
  }

  const dailyMetrics: Record<string, Record<string, number>> = {};
  let rawCount = 0;

  for (const doc of queryRes.docs) {
    const docAccountId = doc.fields?.accountId?.stringValue;
    if (docAccountId !== firestoreAccountId) continue;

    const metricStr = doc.fields?.metric?.stringValue || '';
    const parsed = parseMetricField(metricStr);
    if (!parsed) continue;

    if (parsed.date < startDateKey || parsed.date > endDateKey) continue;

    const rawVal =
      doc.fields?.value?.integerValue !== undefined
        ? Number(doc.fields.value.integerValue)
        : doc.fields?.value?.doubleValue !== undefined
        ? Number(doc.fields.value.doubleValue)
        : NaN;

    if (!Number.isFinite(rawVal)) continue;

    if (!dailyMetrics[parsed.date]) {
      dailyMetrics[parsed.date] = {};
    }
    dailyMetrics[parsed.date][parsed.metricKey] = rawVal;
    rawCount += 1;
  }

  return {
    ok: true,
    dailyMetrics,
    rawCount,
  };
}
