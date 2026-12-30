'use client';

import React, {
  DetailedHTMLProps,
  FC,
  TextareaHTMLAttributes,
  useMemo,
} from 'react';
import clsx from 'clsx';
import { useFormContext } from 'react-hook-form';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export interface TextareaProps
  extends DetailedHTMLProps<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    HTMLTextAreaElement
  > {
  label?: string;
  translationKey?: string;
  error?: any;
  disableForm?: boolean;
  extraForm?: any;
}

export const Textarea: FC<TextareaProps> = ({
  label,
  translationKey,
  className,
  error,
  disableForm,
  extraForm,
  name,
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
    <div className="flex flex-col gap-[6px] w-full mb-[4px]">
      {displayLabel && (
        <label className="text-[14px] font-[500] text-newTextColor">
          {displayLabel}
        </label>
      )}
      <textarea
        name={name}
        {...registerProps}
        {...props}
        className={clsx(
          'w-full min-h-[100px] bg-input border border-newTableBorder rounded-[8px] p-[12px] text-[14px] text-newTextColor placeholder:text-textItemBlur focus:border-btnPrimary transition-colors',
          err && 'border-red-500',
          className
        )}
      />
      {err && <div className="text-[12px] text-red-400">{String(err)}</div>}
    </div>
  );
};
