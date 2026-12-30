'use client';

import React, {
  DetailedHTMLProps,
  FC,
  InputHTMLAttributes,
} from 'react';
import clsx from 'clsx';
import { useFormContext, useFormState, UseFormReturn } from 'react-hook-form';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export interface InputProps
  extends DetailedHTMLProps<
    InputHTMLAttributes<HTMLInputElement>,
    HTMLInputElement
  > {
  label?: string;
  translationKey?: string;
  error?: any;
  disableForm?: boolean;
  removeErrorMargin?: boolean;
  removeError?: boolean;
  extraForm?: any;
  customUpdate?: () => void;
  icon?: React.ReactNode;
}

function resolveFieldError(errors: any, name?: string): string | undefined {
  if (!errors || !name) return undefined;
  const fieldError = name
    .split('.')
    .reduce((acc: any, key) => acc?.[key], errors);
  return fieldError?.message;
}

interface InnerInputProps extends InputProps {
  resolvedError?: string;
  registerProps: Record<string, any>;
}

const InnerInput: FC<InnerInputProps> = ({
  label,
  translationKey,
  className,
  error: _error,
  disableForm: _disableForm,
  removeErrorMargin,
  removeError,
  extraForm: _extraForm,
  customUpdate,
  icon,
  name,
  resolvedError,
  registerProps,
  ...props
}) => {
  const t = useT();

  const displayLabel = label
    ? translationKey
      ? t(translationKey, label)
      : label
    : undefined;

  return (
    <div
      className={clsx(
        'flex flex-col gap-[6px] w-full',
        !removeErrorMargin && 'mb-[4px]'
      )}
    >
      {displayLabel && (
        <label className="text-[14px] font-[500] text-newTextColor">
          {displayLabel}
        </label>
      )}
      <div className="relative flex items-center w-full">
        {icon && (
          <div className="absolute start-[12px] pointer-events-none">{icon}</div>
        )}
        <input
          name={name}
          {...registerProps}
          {...props}
          onChange={(e) => {
            if (registerProps.onChange) {
              registerProps.onChange(e);
            }
            props.onChange?.(e);
            customUpdate?.();
          }}
          className={clsx(
            'w-full h-[44px] bg-input border border-newTableBorder rounded-[8px] px-[14px] text-[14px] text-newTextColor placeholder:text-textItemBlur focus:border-btnPrimary transition-colors',
            icon && 'ps-[38px]',
            resolvedError && 'border-red-500',
            className
          )}
        />
      </div>
      {!removeError && resolvedError && (
        <div role="alert" className="text-[12px] text-red-400">
          {String(resolvedError)}
        </div>
      )}
    </div>
  );
};

const ConnectedInput: FC<
  InputProps & { formMethods: UseFormReturn<any>; name: string }
> = ({ formMethods, name, error, extraForm, ...props }) => {
  const { errors } = useFormState({ control: formMethods.control, name });
  const resolvedError = error
    ? typeof error === 'string'
      ? error
      : error?.message
    : resolveFieldError(errors, name);

  const registerProps = !props.onChange
    ? formMethods.register(name, extraForm)
    : {};

  return (
    <InnerInput
      {...props}
      name={name}
      error={error}
      extraForm={extraForm}
      resolvedError={resolvedError}
      registerProps={registerProps}
    />
  );
};

export const Input: FC<InputProps> = (props) => {
  const formMethods = useFormContext();

  if (!props.disableForm && formMethods?.control && props.name) {
    return (
      <ConnectedInput
        {...props}
        formMethods={formMethods}
        name={props.name}
      />
    );
  }

  const resolvedError = props.error
    ? typeof props.error === 'string'
      ? props.error
      : props.error?.message
    : undefined;

  return (
    <InnerInput
      {...props}
      resolvedError={resolvedError}
      registerProps={{}}
    />
  );
};
