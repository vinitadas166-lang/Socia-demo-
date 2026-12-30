'use client';

import { useCallback } from 'react';
import { useVariables } from '@gitroom/react/helpers/variable.context';

export const useMediaDirectory = () => {
  const { uploadDirectory, cloudflareUrl } = useVariables();

  const set = useCallback(
    (path: string) => {
      if (!path) return '';
      if (
        path.startsWith('http://') ||
        path.startsWith('https://') ||
        path.startsWith('data:') ||
        path.startsWith('blob:') ||
        path.startsWith('/')
      ) {
        return path;
      }
      const base = cloudflareUrl || uploadDirectory || '/uploads';
      return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
    },
    [uploadDirectory, cloudflareUrl]
  );

  return { set };
};
