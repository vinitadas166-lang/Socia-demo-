'use client';

import React, { FC } from 'react';

const PolontoDisabled: FC<{
  setMedia: (params: { id: string; path: string }[]) => void;
  type?: 'image' | 'video';
  closeModal: () => void;
  width?: number;
  height?: number;
}> = ({ closeModal }) => {
  return (
    <div className="p-6 text-sm text-textColor bg-newBgColorInner rounded-[10px] border border-tableBorder max-w-md">
      <div className="font-semibold mb-2">Design editor not configured</div>
      <p className="text-xs text-textColor/70 mb-4">
        Set the <code>NEXT_PUBLIC_POLOTNO</code> environment variable to enable
        the Polotno visual design studio.
      </p>
      {closeModal && (
        <button
          type="button"
          onClick={closeModal}
          className="px-3 py-1.5 rounded bg-btnPrimary text-white text-xs font-medium cursor-pointer"
        >
          Close
        </button>
      )}
    </div>
  );
};

export default PolontoDisabled;
