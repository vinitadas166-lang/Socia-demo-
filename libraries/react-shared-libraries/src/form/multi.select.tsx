'use client';

import React, { FC } from 'react';
import clsx from 'clsx';

export interface MultiSelectOption {
  label: string;
  value: string | number;
}

export const MultiSelect: FC<{
  name?: string;
  label?: string;
  value?: Array<string | number>;
  onChange?: (values: Array<string | number>) => void;
  options: MultiSelectOption[];
}> = ({ label, value = [], onChange, options }) => {
  const toggle = (val: string | number) => {
    const exists = value.includes(val);
    const next = exists ? value.filter((v) => v !== val) : [...value, val];
    onChange?.(next);
  };

  return (
    <div className="flex flex-col gap-[8px] w-full">
      {label && (
        <label className="text-[14px] font-[500] text-newTextColor">
          {label}
        </label>
      )}
      <div className="flex flex-wrap gap-[6px] p-[10px] rounded-[8px] bg-input border border-newTableBorder min-h-[44px]">
        {options.map((opt) => {
          const selected = value.includes(opt.value);
          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => toggle(opt.value)}
              className={clsx(
                'px-[10px] py-[4px] rounded-[6px] text-[13px] border transition-colors',
                selected
                  ? 'bg-btnPrimary text-white border-btnPrimary'
                  : 'bg-newBgColorInner text-newTextColor border-newTableBorder hover:border-btnPrimary'
              )}
            >
              {opt.label}
            </button>
          );
        })}
        {!options.length && (
          <span className="text-[13px] text-textItemBlur">No options available</span>
        )}
      </div>
    </div>
  );
};
