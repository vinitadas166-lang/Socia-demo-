'use client';

import { useCallback } from 'react';
import i18next from 'i18next';
import { fallbackLng } from './i18n.config';

if (!i18next.isInitialized) {
  i18next.init({
    lng: fallbackLng,
    fallbackLng,
    resources: {},
    interpolation: { escapeValue: false },
  });
}

function interpolate(str: string, params?: Record<string, any>): string {
  if (!params || typeof str !== 'string') return str;
  return str.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) =>
    params[k] !== undefined ? String(params[k]) : ''
  );
}

export function translateFallback(
  key: string,
  defaultValueOrOptions?: string | Record<string, any>,
  options?: Record<string, any>
): string {
  if (typeof defaultValueOrOptions === 'string') {
    return interpolate(defaultValueOrOptions, options);
  }
  if (defaultValueOrOptions && typeof defaultValueOrOptions === 'object') {
    if (typeof defaultValueOrOptions.defaultValue === 'string') {
      return interpolate(defaultValueOrOptions.defaultValue, defaultValueOrOptions);
    }
    return interpolate(key.replace(/_/g, ' '), defaultValueOrOptions);
  }
  return key.replace(/_/g, ' ');
}

export const useT = () => {
  return useCallback(
    (...args: any[]): string => {
      const [key, defaultValueOrOptions, options] = args;
      return translateFallback(key, defaultValueOrOptions, options);
    },
    []
  );
};

export const useTranslationSettings = () => i18next;
