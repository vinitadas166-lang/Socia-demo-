'use client';

import { createContext, FC, ReactNode, useContext } from 'react';

export interface VariableContextInterface {
  storageProvider: 'local' | 'cloudflare';
  environment?: string;
  backendUrl: string;
  plontoKey?: string;
  stripeClient?: string;
  isChatBase?: boolean;
  billingEnabled: boolean;
  discordUrl?: string;
  frontEndUrl: string;
  isGeneral: boolean;
  genericOauth?: boolean;
  oauthLogoUrl?: string;
  oauthDisplayName?: string;
  uploadDirectory?: string;
  cloudflareUrl?: string;
  mainUrl?: string;
  mcpUrl?: string;
  dub?: boolean;
  facebookPixel?: string;
  xPixel?: string;
  xPixelEvents?: string;
  telegramBotName?: string;
  neynarClientId?: string;
  appleClientId?: string;
  isSecured?: boolean;
  disableImageCompression?: boolean;
  disableXAnalytics?: boolean;
  sentryDsn?: string;
  extensionId?: string;
  googleAdsId?: string;
  googleAdsTrialTracking?: string;
  language?: string;
  recaptchaSiteKey?: string;
  automations?: boolean;
  mediaProcessing?: boolean;
  [key: string]: any;
}

const defaultVariables: VariableContextInterface = {
  storageProvider: 'local',
  backendUrl: '/api',
  billingEnabled: false,
  frontEndUrl: '',
  isGeneral: true,
  uploadDirectory: '/uploads',
  language: 'en',
  isSecured: false,
};

let cachedVars: VariableContextInterface = { ...defaultVariables };

export const loadVars = (): VariableContextInterface => cachedVars;

const VariableContext = createContext<VariableContextInterface>(defaultVariables);

function resolveBackendUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '/api';
  }
  if (
    trimmed === 'http://localhost:3000' ||
    trimmed === 'http://127.0.0.1:3000'
  ) {
    return '/api';
  }
  if (
    typeof window !== 'undefined' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed) &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return '/api';
  }
  return trimmed;
}

export const VariableContextComponent: FC<
  VariableContextInterface & { children: ReactNode }
> = ({ children, ...props }) => {
  const merged: VariableContextInterface = {
    ...defaultVariables,
    ...props,
    backendUrl: resolveBackendUrl(props.backendUrl),
    storageProvider: props.storageProvider || 'local',
  };
  cachedVars = merged;
  return (
    <VariableContext.Provider value={merged}>
      {children}
    </VariableContext.Provider>
  );
};

export const useVariables = () => useContext(VariableContext);
