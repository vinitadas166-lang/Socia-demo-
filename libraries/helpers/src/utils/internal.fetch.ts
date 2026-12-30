import { cookies } from 'next/headers';
import { customFetch } from '@gitroom/helpers/utils/custom.fetch.func';

function resolveInternalBackendUrl(): string {
  const raw = (process.env.BACKEND_INTERNAL_URL || '').trim().replace(/\/+$/, '');
  if (
    !raw ||
    raw === 'http://localhost:3000' ||
    raw === 'http://127.0.0.1:3000'
  ) {
    return 'http://127.0.0.1:3000/api';
  }
  return raw;
}

export const internalFetch = async (url: string, options: RequestInit = {}) => {
  const cookieStore = await cookies();
  const sessionToken =
    cookieStore?.get('fb_id_token')?.value ||
    cookieStore?.get('auth')?.value ||
    undefined;
  const mergedHeaders: HeadersInit = {
    ...(options.headers || {}),
    ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
  };
  return customFetch(
    { baseUrl: resolveInternalBackendUrl() },
    sessionToken,
    cookieStore?.get('showorg')?.value!
  )(url, {
    ...options,
    headers: mergedHeaders,
  });
};
