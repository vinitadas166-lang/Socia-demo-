'use client';

import React, { DetailedHTMLProps, FC, InputHTMLAttributes } from 'react';
import clsx from 'clsx';
import { useFormContext } from 'react-hook-form';

export interface CheckboxProps
  extends Omit<
    DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement>,
    'onChange'
  > {
  label?: React.ReactNode;
  variant?: 'default' | 'hollow';
  disableForm?: boolean;
  onChange?: (event: any) => void;
}

export const Checkbox: FC<CheckboxProps> = ({
  label,
  variant = 'default',
  disableForm,
  className,
  name,
  onChange,
  checked,
  disabled,
  ...props
}) => {
  const form = useFormContext();
  const isFormControlled = !disableForm && !!form && !!name;
  const currentValue = isFormControlled ? !!form.watch(name) : !!checked;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.checked;
    if (isFormControlled && name) {
      form.setValue(name, next, { shouldValidate: true, shouldDirty: true });
    }
    onChange?.({
      target: {
        name,
        value: next,
        checked: next,
      },
    });
  };

  return (
    <label
      className={clsx(
        'inline-flex items-center gap-[10px] select-none text-[14px] text-newTextColor',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        className
      )}
    >
      <input
        type="checkbox"
        name={name}
        checked={currentValue}
        disabled={disabled}
        onChange={handleChange}
        {...props}
        className={clsx(
          'w-[18px] h-[18px] rounded-[4px] accent-btnPrimary cursor-pointer',
          variant === 'hollow' && 'bg-transparent border border-newTableBorder'
        )}
      />
      {label && <span>{label}</span>}
    </label>
  );
};
