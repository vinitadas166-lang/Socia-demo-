'use client';

export const initializeSentryClient = (_environment?: string, _dsn?: string) => {
  // No-op in local AI Studio runtime
};

export const setSentryUser = (
  _user: { id?: string; email?: string; orgId?: string } | null
) => {
  // No-op in local AI Studio runtime
};
