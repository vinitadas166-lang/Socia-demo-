'use client';

import React, { FC } from 'react';
import clsx from 'clsx';

export const Slider: FC<{
  value: 'on' | 'off';
  onChange: (value: 'on' | 'off') => void;
  fill?: boolean;
  disabled?: boolean;
  label?: string;
}> = ({ value, onChange, fill = false, disabled = false, label }) => {
  const isOn = value === 'on';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      disabled={disabled}
      onClick={() => {
        if (!disabled) {
          onChange(isOn ? 'off' : 'on');
        }
      }}
      className={clsx(
        'relative inline-flex h-[24px] w-[44px] shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50',
        isOn
          ? fill
            ? 'bg-btnPrimary'
            : 'bg-forth'
          : 'bg-btnSimple border border-newTableBorder'
      )}
    >
      <span
        className={clsx(
          'inline-block h-[18px] w-[18px] transform rounded-full bg-white transition-transform',
          isOn ? 'translate-x-[22px]' : 'translate-x-[3px]'
        )}
      />
    </button>
  );
};
