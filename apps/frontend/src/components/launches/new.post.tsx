import React, { useCallback, useState } from 'react';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import {
  fromUtc,
  newDayjs,
} from '@gitroom/frontend/components/layout/set.timezone';
import { useCalendar } from '@gitroom/frontend/components/launches/calendar.context';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import dynamic from 'next/dynamic';
import { SetSelectionModal } from '@gitroom/frontend/components/launches/calendar';

const AddEditModal = dynamic(
  () =>
    import('@gitroom/frontend/components/new-launch/add.edit.modal').then(
      (m) => m.AddEditModal
    ),
  { ssr: false }
);

export const NewPost = () => {
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const { integrations, reloadCalendarView, sets } = useCalendar();
  const t = useT();
  const [opening, setOpening] = useState(false);

  const createAPost = useCallback(async () => {
    if (opening) return;
    if (!integrations || integrations.length === 0) {
      toaster.show(
        t('add_channel_first', 'Please add a channel before creating a post.'),
        'warning'
      );
      return;
    }

    setOpening(true);
    try {
      let slotDate = newDayjs().add(1, 'hour').toISOString();
      try {
        const res = await fetch('/posts/find-slot');
        if (res.ok) {
          const data = await res.json();
          if (data?.date) slotDate = data.date;
        }
      } catch {
        // Use fallback date if find-slot fails transiently
      }

      const set: any = !sets.length
        ? undefined
        : await new Promise((resolve) => {
            modal.openModal({
              title: t('select_set', 'Select a Set'),
              closeOnClickOutside: true,
              closeOnEscape: true,
              withCloseButton: true,
              onClose: () => resolve('exit'),
              classNames: {
                modal: 'text-textColor',
              },
              children: (
                <SetSelectionModal
                  sets={sets}
                  onSelect={(selectedSet) => {
                    resolve(selectedSet);
                    modal.closeAll();
                  }}
                  onContinueWithoutSet={() => {
                    resolve(undefined);
                    modal.closeAll();
                  }}
                />
              ),
            });
          });

      if (set === 'exit') return;

      modal.openModal({
        id: 'add-edit-modal',
        closeOnClickOutside: false,
        removeLayout: true,
        closeOnEscape: false,
        withCloseButton: false,
        askClose: true,
        fullScreen: true,
        classNames: {
          modal: 'w-[100%] max-w-[1400px] text-textColor',
        },
        children: (
          <AddEditModal
            allIntegrations={integrations.map((p) => ({
              ...p,
            }))}
            {...(set?.content ? { set: JSON.parse(set.content) } : {})}
            reopenModal={createAPost}
            mutate={reloadCalendarView}
            integrations={integrations}
            date={fromUtc(slotDate)}
          />
        ),
        size: '80%',
        title: ``,
      });
    } finally {
      setOpening(false);
    }
  }, [fetch, integrations, modal, opening, reloadCalendarView, sets, t, toaster]);

  return (
    <button
      type="button"
      disabled={opening}
      aria-busy={opening || undefined}
      onClick={createAPost}
      className="text-white flex-1 pt-[12px] pb-[14px] ps-[16px] pe-[20px] group-[.sidebar]:p-0 min-h-[44px] max-h-[44px] rounded-md bg-btnPrimary hover:opacity-90 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer touch-manipulation transition-all flex justify-center items-center gap-[5px] outline-none"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="21"
        height="20"
        viewBox="0 0 21 20"
        fill="none"
        className="min-w-[21px] min-h-[20px]"
      >
        <path
          d="M10.5001 4.16699V15.8337M4.66675 10.0003H16.3334"
          stroke="white"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="flex-1 text-start text-[14px] group-[.sidebar]:hidden">
        {opening
          ? t('opening', 'Opening...')
          : t('create_new_post', 'Create Post')}
      </div>
    </button>
  );
};
