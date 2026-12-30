'use client';

import React, { useEffect, useState } from 'react';
import clsx from 'clsx';

export type ToastType = 'success' | 'warning' | 'error' | 'info';

interface ToastMessage {
  id: number;
  message: string;
  type: ToastType;
}

type Listener = (toast: ToastMessage) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export const showToast = (message: string, type: ToastType = 'success') => {
  const item: ToastMessage = { id: nextId++, message, type };
  listeners.forEach((l) => l(item));
};

export const useToaster = () => {
  return {
    show: (message: string, type: ToastType = 'success') => {
      showToast(message, type);
    },
  };
};

export const Toaster = () => {
  const [items, setItems] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const handler: Listener = (item) => {
      setItems((prev) => [...prev, item]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
      }, 4000);
    };
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);

  if (!items.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 max-w-[380px]">
      {items.map((item) => (
        <div
          key={item.id}
          className={clsx(
            'px-4 py-3 rounded-[8px] text-[14px] font-[500] text-white shadow-lg border transition-all',
            item.type === 'success' && 'bg-[#1a2e22] border-[#2e7d32] shadow-greenToast',
            item.type === 'warning' && 'bg-[#332710] border-[#b78103] shadow-yellowToast',
            item.type === 'error' && 'bg-[#351515] border-[#b91c1c]',
            item.type === 'info' && 'bg-[#1a1919] border-[#454444]'
          )}
        >
          {item.message}
        </div>
      ))}
    </div>
  );
};
