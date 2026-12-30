'use client';

import { useCallback } from 'react';
import { TrackEnum } from '@gitroom/nestjs-libraries/user/track.enum';

export const useTrack = () => {
  return useCallback(
    async (_event: TrackEnum, _additional?: Record<string, any>) => {
      return;
    },
    []
  );
};
