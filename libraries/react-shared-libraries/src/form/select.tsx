'use client';

import React, {
  DetailedHTMLProps,
  FC,
  SelectHTMLAttributes,
  useMemo,
} from 'react';
import clsx from 'clsx';
import { useFormContext } from 'react-hook-form';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export interface SelectProps
  extends DetailedHTMLProps<
    SelectHTMLAttributes<HTMLSelectElement>,
    HTMLSelectElement
  > {
  label?: string;
  translationKey?: string;
  error?: any;
  disableForm?: boolean;
  hideErrors?: boolean;
  extraForm?: any;
}

export const Select: FC<SelectProps> = ({
  label,
  translationKey,
  className,
  error,
  disableForm,
  hideErrors,
  extraForm,
  name,
  children,
  ...props
}) => {
  const form = useFormContext();
  const t = useT();

  const err = useMemo(() => {
    if (error) return typeof error === 'string' ? error : error?.message;
    if (!disableForm && form && name) {
      const fieldError = name
        .split('.')
        .reduce((acc: any, key) => acc?.[key], form.formState?.errors);
      return fieldError?.message;
    }
    return undefined;
  }, [error, disableForm, form, form?.formState?.errors, name]);

  const registerProps =
    !disableForm && form && name && !props.onChange
      ? form.register(name, extraForm)
      : {};

  const displayLabel = label
    ? translationKey
      ? t(translationKey, label)
      : label
    : undefined;

  return (
    <div className="flex flex-col gap-[6px] w-full">
      {displayLabel && (
        <label className="text-[14px] font-[500] text-newTextColor">
          {displayLabel}
        </label>
      )}
      <select
        name={name}
        {...registerProps}
        {...props}
        className={clsx(
          'w-full h-[44px] bg-input border border-newTableBorder rounded-[8px] px-[12px] text-[14px] text-newTextColor focus:border-btnPrimary transition-colors',
          err && 'border-red-500',
          className
        )}
      >
        {children}
      </select>
      {!hideErrors && err && (
        <div className="text-[12px] text-red-400">{String(err)}</div>
      )}
    </div>
  );
};
