'use client';

import React, { FC, ReactNode, useEffect, useState } from 'react';
import clsx from 'clsx';
import { useClickOutside } from '@mantine/hooks';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  ChevronLeftIcon,
  DropdownArrowIcon,
} from '@gitroom/frontend/components/ui/icons';

export interface MobileTopBarAction {
  label: string;
  variant: 'primary' | 'secondary' | 'tertiary';
  onClick: () => void;
}

const actionColors = {
  primary: 'bg-btnPrimary text-white',
  secondary: 'bg-[#0891b2] text-white',
  tertiary: 'bg-btnSimple text-btnText',
};

// the composer header on phones, a single action is triggered directly,
// more than one opens a menu
export const MobileTopBar: FC<{
  onBack: () => void;
  actions: MobileTopBarAction[];
  disabled: boolean;
  loading: boolean;
  children: ReactNode;
}> = ({ onBack, actions, disabled, loading, children }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside<HTMLDivElement>(() => setOpen(false));
  const single = actions.length === 1;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="hidden mobile:flex sticky top-0 z-[450] min-h-[60px] items-center gap-[8px] px-[12px] bg-newBgColorInner select-none border-b border-newBorder">
      <button
        type="button"
        onClick={onBack}
        aria-label={t('back', 'Back')}
        className="min-w-[44px] min-h-[44px] -ms-[6px] flex justify-center items-center cursor-pointer text-[#A3A3A3] rounded-[8px] active:bg-boxHover active:scale-95 transition-all touch-manipulation"
      >
        <ChevronLeftIcon strokeWidth={1.5} className="rtl:rotate-180" />
      </button>
      <div className="flex-1 min-w-0 flex">{children}</div>
      <div ref={ref} className="relative">
        <button
          type="button"
          disabled={disabled}
          aria-expanded={!single ? open : undefined}
          aria-busy={loading}
          onClick={() => (single ? actions[0].onClick() : setOpen(!open))}
          className={clsx(
            'relative min-w-[92px] h-[40px] rounded-[8px] flex justify-center items-center gap-[8px] text-[13px] font-[600] bg-btnPrimary text-white disabled:bg-btnSimple disabled:text-textItemBlur disabled:cursor-not-allowed active:scale-[0.98] transition-all touch-manipulation',
            single ? 'px-[16px]' : 'ps-[18px] pe-[12px]'
          )}
        >
          {loading && (
            <div className="absolute left-[50%] top-[50%] -translate-y-[50%] -translate-x-[50%]">
              <div className="animate-spin h-[20px] w-[20px] border-4 border-white border-t-transparent rounded-full" />
            </div>
          )}
          <div className={clsx(loading && 'invisible')}>
            {single ? actions[0].label : t('post', 'Post')}
          </div>
          {!single && (
            <DropdownArrowIcon
              size={16}
              rotated={open}
              className={clsx(loading && 'invisible')}
            />
          )}
        </button>
        {open && (
          <div className="absolute end-0 top-[100%] mt-[8px] w-[228px] p-[12px] flex flex-col gap-[10px] bg-newBgColorInner menu-shadow rounded-[10px] border border-newTableBorder z-[300]">
            {actions.map((action, index) => (
              <button
                type="button"
                key={index}
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  action.onClick();
                }}
                className={clsx(
                  'min-h-[44px] px-[12px] rounded-[8px] text-[14px] font-[600] active:scale-[0.98] transition-all disabled:opacity-50 touch-manipulation',
                  actionColors[action.variant]
                )}
              >
                {action.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
