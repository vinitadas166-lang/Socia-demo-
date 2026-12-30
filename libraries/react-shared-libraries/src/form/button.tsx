'use client';

import React, { ButtonHTMLAttributes, DetailedHTMLProps, FC } from 'react';
import clsx from 'clsx';

export interface ButtonProps
  extends DetailedHTMLProps<
    ButtonHTMLAttributes<HTMLButtonElement>,
    HTMLButtonElement
  > {
  secondary?: boolean;
  loading?: boolean;
  innerClassName?: string;
}

export const Button: FC<ButtonProps> = ({
  children,
  className,
  secondary = false,
  loading = false,
  disabled,
  innerClassName,
  ...props
}) => {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'h-[40px] mobile:min-h-[44px] px-[20px] rounded-[8px] text-[14px] font-[500] inline-flex items-center justify-center gap-[8px] transition-all cursor-pointer touch-manipulation select-none active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
        secondary
          ? 'bg-btnSimple text-btnText border border-tableBorder hover:opacity-90'
          : 'bg-btnPrimary text-white hover:opacity-90',
        className
      )}
    >
      {loading ? (
        <span className="inline-block w-[16px] h-[16px] border-2 border-current border-t-transparent rounded-full animate-spin" />
      ) : null}
      <span className={clsx('inline-flex items-center gap-[6px]', innerClassName)}>
        {children}
      </span>
    </button>
  );
};
