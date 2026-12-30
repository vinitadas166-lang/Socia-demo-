'use client';

import React, { FC } from 'react';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

export const UtcToLocalDateRender: FC<{
  date: string | Date;
  format?: string;
}> = ({ date, format = 'YYYY-MM-DD HH:mm' }) => {
  if (!date) return null;
  return <>{dayjs.utc(date).local().format(format)}</>;
};
