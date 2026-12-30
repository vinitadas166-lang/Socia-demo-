'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export function useStateCallback<T>(
  initialState: T
): [T, (state: T | ((prev: T) => T), cb?: (state: T) => void) => void] {
  const [state, setState] = useState<T>(initialState);
  const cbRef = useRef<((state: T) => void) | undefined>(undefined);

  const setStateCallback = useCallback(
    (nextState: T | ((prev: T) => T), cb?: (state: T) => void) => {
      cbRef.current = cb;
      setState(nextState);
    },
    []
  );

  useEffect(() => {
    if (cbRef.current) {
      cbRef.current(state);
      cbRef.current = undefined;
    }
  }, [state]);

  return [state, setStateCallback];
}
