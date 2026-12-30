'use client';

import React, { FC, ReactNode } from 'react';
import { MantineProvider } from '@mantine/core';

export const MantineWrapper: FC<{ children: ReactNode }> = ({ children }) => {
  return (
    <MantineProvider defaultColorScheme="dark">{children}</MantineProvider>
  );
};
