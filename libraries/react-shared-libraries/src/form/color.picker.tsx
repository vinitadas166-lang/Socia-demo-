'use client';

import React, { FC, useState } from 'react';
import { useFormContext } from 'react-hook-form';

export const ColorPicker: FC<{
  label?: string;
  name: string;
  enabled?: boolean;
  canBeCancelled?: boolean;
  value?: string;
  onChange?: (value: any) => void;
}> = ({ label, name, enabled = true, canBeCancelled = false, value, onChange }) => {
  const form = useFormContext();
  const initial = (form && name ? form.watch(name) : value) || '';
  const [active, setActive] = useState<boolean>(enabled || !!initial);
  const [color, setColor] = useState<string>(initial || '#612bd3');

  const handleColorChange = (next: string) => {
    setColor(next);
    if (form && name) {
      form.setValue(name, next, { shouldDirty: true });
    }
    onChange?.(next);
  };

  return (
    <div className="flex flex-col gap-[8px]">
      {label && (
        <div className="flex items-center justify-between text-[14px] font-[500]">
          <span>{label}</span>
          {canBeCancelled && (
            <button
              type="button"
              onClick={() => {
                const nextActive = !active;
                setActive(nextActive);
                if (!nextActive && form && name) {
                  form.setValue(name, '', { shouldDirty: true });
                }
              }}
              className="text-[12px] text-textItemBlur hover:text-newTextColor underline"
            >
              {active ? 'Clear' : 'Enable'}
            </button>
          )}
        </div>
      )}
      {active && (
        <div className="flex items-center gap-[10px]">
          <input
            type="color"
            value={color}
            onChange={(e) => handleColorChange(e.target.value)}
            className="w-[40px] h-[36px] rounded-[6px] border border-newTableBorder bg-transparent cursor-pointer"
          />
          <span className="text-[13px] text-textItemBlur font-mono">{color}</span>
        </div>
      )}
    </div>
  );
};
