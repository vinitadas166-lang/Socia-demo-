'use client';

import React, { FC } from 'react';
import { Input, InputProps } from './input';

export interface CanonicalProps extends InputProps {
  date?: any;
}

export const Canonical: FC<CanonicalProps> = ({ date: _date, ...props }) => {
  return <Input type="url" placeholder="https://..." {...props} />;
};
