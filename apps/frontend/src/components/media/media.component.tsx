'use client';

import React, {
  ChangeEvent,
  ClipboardEvent,
  FC,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Button } from '@gitroom/react/form/button';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import { Media } from '@prisma/client';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useSettings } from '@gitroom/frontend/components/launches/helpers/use.values';
import EventEmitter from 'events';
import { useToaster } from '@gitroom/react/toaster/toaster';
import clsx from 'clsx';
import { VideoFrame } from '@gitroom/react/helpers/video.frame';
import { useUppyUploader } from '@gitroom/frontend/components/media/new.uploader';
import dynamic from 'next/dynamic';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { AiImage } from '@gitroom/frontend/components/launches/ai.image';
import { DropFiles } from '@gitroom/frontend/components/layout/drop.files';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { ThirdPartyMedia } from '@gitroom/frontend/components/third-parties/third-party.media';
import { ReactSortable } from 'react-sortablejs';
import { MediaComponentInner } from '@gitroom/frontend/components/launches/helpers/media.settings.component';
import { AiVideo } from '@gitroom/frontend/components/launches/ai.video';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { ThirdPartyMediaLibrary } from '@gitroom/frontend/components/third-parties/third-party.media-library';
import { Dashboard } from '@uppy/react';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  DeleteCircleIcon,
  CloseCircleIcon,
  DragHandleIcon,
  MediaSettingsIcon,
  InsertMediaIcon,
  DesignMediaIcon,
  VerticalDividerIcon,
  NoMediaIcon,
  TrashIcon,
} from '@gitroom/frontend/components/ui/icons';
import { useLaunchStore } from '@gitroom/frontend/components/new-launch/store';
import { useShallow } from 'zustand/react/shallow';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { useDebounce } from 'use-debounce';
const Polonto = dynamic(
  () =>
    process.env.NEXT_PUBLIC_POLOTNO
      ? import('@gitroom/frontend/components/launches/polonto')
      : import('@gitroom/frontend/lib/polonto-disabled'),
  { ssr: false }
);
const showModalEmitter = new EventEmitter();
// on phones the media library takes the whole screen
export const mediaLibrarySize = () =>
  window.matchMedia('(max-width: 1025px)').matches
    ? '100%'
    : 'calc(100% - 80px)';
export const Pagination: FC<{
  current: number;
  totalPages: number;
  setPage: (num: number) => void;
}> = (props) => {
  const t = useT();

  const { current, totalPages, setPage } = props;

  const paginationItems = useMemo(() => {
    // Convert to 1-based for algorithm (current is 0-based)
    const c = current + 1;
    const m = totalPages;

    // If total pages <= 10, show all pages
    if (m <= 10) {
      return Array.from({ length: m }, (_, i) => i + 1);
    }

    const delta = 3;
    const left = c - delta;
    const right = c + delta + 1;
    const range: number[] = [];
    const rangeWithDots: (number | '...')[] = [];
    let l: number | undefined;

    // Build the range of pages to show
    for (let i = 1; i <= m; i++) {
      if (i === 1 || i === m || (i >= left && i < right)) {
        range.push(i);
      }
    }

    // Add dots where there are gaps
    for (const i of range) {
      if (l !== undefined) {
        if (i - l === 2) {
          rangeWithDots.push(l + 1);
        } else if (i - l !== 1) {
          rangeWithDots.push('...');
        }
      }
      rangeWithDots.push(i);
      l = i;
    }

    // Limit to maximum 10 items by trimming pages near edges if needed
    while (rangeWithDots.length > 10) {
      const currentIndex = rangeWithDots.findIndex((item) => item === c);
      if (currentIndex !== -1 && currentIndex > rangeWithDots.length / 2) {
        // Current is in second half, remove one item from start side
        rangeWithDots.splice(2, 1);
      } else {
        // Current is in first half, remove one item from end side
        rangeWithDots.splice(-3, 1);
      }
    }

    return rangeWithDots;
  }, [current, totalPages]);

  return (
    <ul className="flex flex-row flex-wrap items-center gap-1 justify-center mt-[15px]">
      <li>
        <button
          type="button"
          disabled={current === 0}
          className="cursor-pointer inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-20 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 min-h-[44px] min-w-[44px] px-4 py-2 gap-1 ps-2.5 text-gray-400 hover:text-white border-[#1F1F1F] hover:bg-forth touch-manipulation"
          aria-label="Go to previous page"
          onClick={() => setPage(Math.max(0, current - 1))}
        >
          <ChevronLeftIcon className="lucide lucide-chevron-left h-4 w-4" />
          <span className="mobile:hidden">{t('previous', 'Previous')}</span>
        </button>
      </li>
      {paginationItems.map((item, index) => (
        // phones show "2 / 6" instead of the page numbers
        <li key={index} className="mobile:hidden">
          {item === '...' ? (
            <span className="inline-flex items-center justify-center h-10 w-10 text-textColor select-none">
              ...
            </span>
          ) : (
            <button
              type="button"
              aria-current={current === item - 1 ? 'page' : undefined}
              onClick={() => setPage(item - 1)}
              className={clsx(
                'cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 border hover:bg-forth min-h-[40px] min-w-[40px] hover:text-white border-newBorder touch-manipulation',
                current === item - 1
                  ? 'bg-forth !text-white'
                  : 'text-textColor hover:text-white'
              )}
            >
              {item}
            </button>
          )}
        </li>
      ))}
      <li className="hidden mobile:flex min-h-[44px] items-center px-[8px] text-[14px] text-textColor">
        {current + 1} / {totalPages}
      </li>
      <li>
        <button
          type="button"
          disabled={current + 1 >= totalPages}
          className="text-textColor hover:text-white group cursor-pointer inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-20 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 min-h-[44px] min-w-[44px] px-4 py-2 gap-1 pe-2.5 text-gray-400 border-[#1F1F1F] hover:bg-forth touch-manipulation"
          aria-label="Go to next page"
          onClick={() => setPage(Math.min(totalPages - 1, current + 1))}
        >
          <span className="mobile:hidden">{t('next', 'Next')}</span>
          <ChevronRightIcon className="lucide lucide-chevron-right h-4 w-4" />
        </button>
      </li>
    </ul>
  );
};
export const ShowMediaBoxModal: FC = () => {
  const modals = useModals();
  const t = useT();
  useEffect(() => {
    showModalEmitter.on('show-modal', (cCallback) => {
      modals.openModal({
        title: t('media_library', 'Media Library'),
        askClose: false,
        closeOnEscape: true,
        fullScreen: true,
        size: mediaLibrarySize(),
        height: mediaLibrarySize(),
        children: (close) => (
          <MediaBox
            setMedia={(media) => cCallback(media[0])}
            closeModal={close}
          />
        ),
      });
    });
    return () => {
      showModalEmitter.removeAllListeners('show-modal');
    };
  }, []);
  return null;
};
export const showMediaBox = (
  callback: (params: { id: string; path: string }) => void
) => {
  showModalEmitter.emit('show-modal', callback);
};
const isVideoMedia = (media?: { path?: string; type?: string } | null) =>
  media?.type === 'video' ||
  /\.(mp4|mov|webm|m4v)(\?|$)/i.test(media?.path || '');

const CHUNK_SIZE = 1024 * 1024;
const MAX_UPLOAD_SIZE = 50 * 1024 * 1024; // 50 MB
export const MediaBox: FC<{
  setMedia: (params: { id: string; path: string }[]) => void;
  standalone?: boolean;
  type?: 'image' | 'image-static' | 'video';
  closeModal: () => void;
}> = ({ type, standalone, setMedia }) => {
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [mediaTypeFilter, setMediaTypeFilter] = useState<
    'all' | 'image' | 'video'
  >(type === 'video' ? 'video' : type === 'image' || type === 'image-static' ? 'image' : 'all');
  const [debouncedSearch] = useDebounce(search, 300);
  const fetch = useFetch();
  const modals = useModals();
  const toaster = useToaster();
  useEffect(() => {
    setPage(0);
  }, [debouncedSearch, mediaTypeFilter]);
  const loadMedia = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page + 1) });
    if (debouncedSearch.trim()) {
      params.set('search', debouncedSearch.trim());
    }
    const effectiveType =
      type === 'video'
        ? 'video'
        : type === 'image' || type === 'image-static'
        ? 'image'
        : mediaTypeFilter !== 'all'
        ? mediaTypeFilter
        : '';
    if (effectiveType) {
      params.set('type', effectiveType);
    }
    const res = await fetch(`/media?${params.toString()}`);
    if (!res.ok) {
      throw new Error(`Failed to load media library (${res.status})`);
    }
    return res.json();
  }, [page, debouncedSearch, mediaTypeFilter, type, fetch]);
  const { data, error, mutate, isLoading } = useSWR(
    `get-media-${page}-${debouncedSearch}-${mediaTypeFilter}-${type || 'any'}`,
    loadMedia
  );
  const [selected, setSelected] = useState([]);
  const t = useT();
  const uploaderRef = useRef<any>(null);
  const mediaDirectory = useMediaDirectory();
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const uppy = useUppyUploader({
    allowedFileTypes:
      type == 'image'
        ? 'image/*'
        : type == 'image-static'
        ? 'image/jpeg,image/png'
        : type == 'video'
        ? 'video/mp4'
        : 'image/*,video/mp4',
    onUploadSuccess: async (arr) => {
      await mutate();
      if (standalone) {
        return;
      }
      setSelected((prevSelected) => {
        return [...prevSelected, ...arr];
      });
    },
    onStart: () => setLoading(true),
    onEnd: () => setLoading(false),
  });

  // uploader messages (errors, processing warnings) stay after the upload ends
  const [uploadInfo, setUploadInfo] = useState(false);
  useEffect(() => {
    const show = () => setUploadInfo(true);
    const hide = () => setUploadInfo(false);
    uppy.on('info-visible', show);
    uppy.on('info-hidden', hide);
    return () => {
      uppy.off('info-visible', show);
      uppy.off('info-hidden', hide);
    };
  }, [uppy]);

  const addRemoveSelected = useCallback(
    (media: any) => () => {
      if (standalone) {
        return;
      }
      const exists = selected.find((p: any) => p.id === media.id);
      if (exists) {
        setSelected(selected.filter((f: any) => f.id !== media.id));
        return;
      }
      setSelected([...selected, media]);
    },
    [selected]
  );

  const addMedia = useCallback(async () => {
    if (standalone) {
      return;
    }
    // @ts-ignore
    setMedia(selected);
    modals.closeCurrent();
  }, [selected]);

  const addToUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) {
        return;
      }
      const totalSize = files.reduce((acc, file) => acc + file.size, 0);

      if (totalSize > MAX_UPLOAD_SIZE) {
        toaster.show(
          t(
            'upload_size_limit_exceeded',
            'Upload size limit exceeded. Maximum 50 MB per upload session.'
          ),
          'warning'
        );
        return;
      }

      setLoading(true);

      // @ts-ignore
      uppy.addFiles(files);
    },
    [toaster, t, uppy]
  );

  const dragAndDrop = useCallback(
    async (event: ClipboardEvent<HTMLDivElement> | File[]) => {
      // @ts-ignore
      const clipboardItems = event.map((p) => ({
        kind: 'file',
        getAsFile: () => p,
      }));
      if (!clipboardItems) {
        return;
      }

      const files: File[] = [];
      // @ts-ignore
      for (const item of clipboardItems) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            files.push(file);
          }
        }
      }

      if (!files.length) {
        return;
      }

      const totalSize = files.reduce((acc, file) => acc + file.size, 0);

      if (totalSize > MAX_UPLOAD_SIZE) {
        toaster.show(
          t(
            'upload_size_limit_exceeded',
            'Upload size limit exceeded. Maximum 50 MB per upload session.'
          ),
          'warning'
        );
        return;
      }

      setLoading(true);

      for (const file of files) {
        uppy.addFile(file);
      }
    },
    [toaster, t, uppy]
  );

  const maximize = useCallback(
    (media: Media) => async (e: any) => {
      e.stopPropagation();
      const resolvedUrl = mediaDirectory.set(media.path);
      modals.openModal({
        title: (media as any).originalName || t('media_preview', 'Media Preview'),
        top: 10,
        size: '900px',
        children: (
          <div className="w-full p-[12px] sm:p-[24px] flex flex-col items-center justify-center gap-[12px]">
            {isVideoMedia(media as any) ? (
              <video
                src={resolvedUrl}
                controls
                autoPlay
                playsInline
                preload="metadata"
                className="w-full max-h-[70vh] rounded-[8px] bg-black object-contain"
              />
            ) : (
              <img
                className="max-w-full max-h-[70vh] w-auto h-auto rounded-[8px] object-contain"
                src={resolvedUrl}
                alt={(media as any).alt || (media as any).originalName || 'media'}
              />
            )}
          </div>
        ),
      });
    },
    [mediaDirectory, modals, t]
  );

  const deleteImage = useCallback(
    (media: Media) => async (e: any) => {
      e.stopPropagation();
      if (deleting) return;
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_you_want_to_delete_the_image',
            'Are you sure you want to delete the image?'
          )
        ))
      ) {
        return;
      }
      setDeleting(true);
      try {
        const res = await fetch(`/media/${media.id}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          toaster.show(
            t('failed_to_delete_media', 'Failed to delete media'),
            'warning'
          );
          return;
        }
        toaster.show(t('media_deleted', 'Media deleted'), 'success');
        await mutate();
      } catch {
        toaster.show(
          t('failed_to_delete_media', 'Failed to delete media'),
          'warning'
        );
      } finally {
        setDeleting(false);
      }
    },
    [deleting, fetch, mutate, t, toaster]
  );

  // phones have no hover, so the selected media are deleted together
  const deleteSelected = useCallback(async () => {
    if (deleting || !selected.length) return;
    if (
      !(await deleteDialog(
        t(
          'are_you_sure_you_want_to_delete_selected_media',
          'Are you sure you want to delete the selected media?'
        )
      ))
    ) {
      return;
    }
    const toDelete = selected;
    setSelected([]);
    setDeleting(true);
    try {
      const results = await Promise.all(
        toDelete.map((media: any) =>
          fetch(`/media/${media.id}`, {
            method: 'DELETE',
          })
        )
      );
      if (results.some((r) => !r.ok)) {
        toaster.show(
          t('failed_to_delete_media', 'Failed to delete some media items'),
          'warning'
        );
      } else {
        toaster.show(t('media_deleted', 'Media deleted'), 'success');
      }
    } catch {
      toaster.show(
        t('failed_to_delete_media', 'Failed to delete media'),
        'warning'
      );
    } finally {
      setDeleting(false);
      const result = await mutate();
      // deleting a whole last page leaves nothing to show there
      if (page >= (result?.pages || 1)) {
        setPage(Math.max(0, (result?.pages || 1) - 1));
      }
    }
  }, [deleting, fetch, selected, mutate, page, t, toaster]);

  const btn = useMemo(() => {
    return (
      <button
        type="button"
        disabled={loading}
        onClick={() => uploaderRef?.current?.click()}
        className="relative cursor-pointer bg-btnSimple changeColor flex gap-[8px] min-h-[44px] h-[44px] px-[18px] justify-center items-center rounded-[8px] touch-manipulation active:scale-[0.98] disabled:opacity-60 transition-transform"
      >
        {loading ? (
          <div className="absolute left-[50%] top-[50%] -translate-y-[50%] -translate-x-[50%]">
            <div className="animate-spin h-[20px] w-[20px] border-4 border-white border-t-transparent rounded-full" />
          </div>
        ) : (
          <PlusIcon size={14} />
        )}
        <div className={loading ? 'invisible' : undefined}>{t('upload', 'Upload')}</div>
      </button>
    );
  }, [t, loading]);

  return (
    <DropFiles disabled={loading} className="flex flex-col flex-1" onDrop={dragAndDrop}>
      <div className="flex flex-col flex-1">
        <div
          className={clsx(
            'flex items-center flex-wrap gap-[12px]',
            !isLoading &&
              !error &&
              !data?.results?.length &&
              !debouncedSearch &&
              mediaTypeFilter === 'all' &&
              'hidden'
          )}
        >
          <div className="flex-1 min-w-[200px] mobile:basis-full">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search_media_by_name', 'Search by file name')}
              className="w-full h-[44px] px-[14px] rounded-[8px] bg-newBgColorInner border border-newColColor text-[14px] outline-none focus:border-[#2563eb]"
            />
          </div>
          {!type && (
            <div
              className="flex items-center gap-[4px] p-[4px] rounded-[8px] bg-newBgColorInner border border-newColColor"
              role="group"
              aria-label={t('filter_by_type', 'Filter by media type')}
            >
              {(
                [
                  { id: 'all', label: t('all', 'All') },
                  { id: 'image', label: t('images', 'Images') },
                  { id: 'video', label: t('videos', 'Videos') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMediaTypeFilter(opt.id)}
                  className={clsx(
                    'min-h-[36px] px-[12px] rounded-[6px] text-[13px] font-[500] cursor-pointer transition-colors touch-manipulation',
                    mediaTypeFilter === opt.id
                      ? 'bg-[#2563eb] text-white'
                      : 'text-newTextColor/75 hover:text-newTextColor hover:bg-newColColor'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
          <input
            type="file"
            ref={uploaderRef}
            onChange={addToUpload}
            className="hidden"
            accept={
              type === 'video'
                ? 'video/mp4,video/webm,video/quicktime'
                : type === 'image' || type === 'image-static'
                ? 'image/jpeg,image/png,image/gif,image/webp,image/avif'
                : 'image/jpeg,image/png,image/gif,image/webp,image/avif,video/mp4,video/webm,video/quicktime'
            }
            multiple={true}
          />
          <div className={clsx('flex gap-[8px]', !standalone && 'mobile:hidden')}>
            {btn}
            <ThirdPartyMediaLibrary onImported={() => mutate()} />
          </div>
          {!standalone && !!data?.results?.length && (
            <div className="hidden mobile:block basis-full text-[14px] font-[600]">
              {t(
                'select_or_upload_pictures_max_50mb',
                'Select or upload images or videos (maximum 50 MB per upload).'
              )}
            </div>
          )}
          {!!selected.length && (
            <button
              type="button"
              disabled={deleting}
              onClick={deleteSelected}
              className="hidden mobile:flex basis-full justify-center items-center gap-[8px] min-h-[44px] rounded-[8px] text-[15px] font-[600] text-[#FF3F3F] cursor-pointer select-none touch-manipulation active:bg-[#FF3F3F]/10 disabled:opacity-50"
            >
              <TrashIcon size={18} />
              {t('delete_selected', 'Delete Selected')} ({selected.length})
            </button>
          )}
        </div>
        <div
          className={clsx(
            'w-full pointer-events-none relative mt-[5px] mb-[5px]',
            // phones only keep the upload progress while there is something to show
            !loading && !uploadInfo && 'mobile:hidden'
          )}
        >
          <div className="w-full h-[46px] overflow-hidden absolute left-0 bg-newBgColorInner uppyChange">
            <Dashboard
              height={46}
              uppy={uppy}
              id={`uploader`}
              showProgressDetails={true}
              hideUploadButton={true}
              hideRetryButton={true}
              hidePauseResumeButton={true}
              hideCancelButton={true}
              hideProgressAfterFinish={true}
            />
          </div>
          <div className="w-full h-[46px] uppyChange" />
        </div>
        <div
          className={clsx(
            'flex-1 relative',
            !isLoading &&
              (error || !data?.results?.length) &&
              'bg-newTextColor/[0.02] rounded-[12px]'
          )}
        >
          <div
            className={clsx(
              'absolute -left-[3px] -top-[3px] withp3 h-full overflow-x-hidden overflow-y-auto scrollbar scrollbar-thumb-newColColor scrollbar-track-newBgColorInner mobile:-left-[6px] mobile:-top-[6px] mobile:!w-[calc(100%+12px)] mobile:!h-[calc(100%+12px)]',
              !isLoading &&
                (error || !data?.results?.length) &&
                'flex justify-center items-center gap-[20px] flex-col p-[20px]'
            )}
          >
            {!isLoading && error && (
              <>
                <NoMediaIcon />
                <div className="text-[20px] font-[600] text-center">
                  {t('failed_to_load_media', 'Could not load your media library')}
                </div>
                <div className="text-newTextColor/[0.6] text-center max-w-[420px]">
                  {t(
                    'failed_to_load_media_desc',
                    'Please check your connection and try again.'
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => mutate()}
                  className="cursor-pointer min-h-[44px] px-[20px] rounded-[8px] bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-[600] touch-manipulation"
                >
                  {t('retry', 'Retry')}
                </button>
              </>
            )}
            {!isLoading && !error && !data?.results?.length && (
              <>
                <NoMediaIcon />
                <div className="text-[20px] font-[600] text-center">
                  {debouncedSearch || mediaTypeFilter !== 'all'
                    ? t(
                        'no_media_match_search',
                        'No media matches your current filters'
                      )
                    : t(
                        'you_dont_have_any_media_yet',
                        "You don't have any media yet"
                      )}
                </div>
                <div className="whitespace-pre-line text-newTextColor/[0.6] text-center">
                  {t(
                    'select_or_upload_pictures_max_50mb',
                    'Select or upload images or videos (maximum 50 MB per upload).'
                  )}{' '}
                  {'\n'}
                  {t(
                    'you_can_drag_drop_pictures',
                    'You can also drag & drop files here.'
                  )}
                </div>
                <div className="forceChange flex flex-wrap justify-center gap-[8px] mobile:w-full mobile:max-w-[320px]">
                  {(debouncedSearch || mediaTypeFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        if (!type) setMediaTypeFilter('all');
                      }}
                      className="cursor-pointer min-h-[44px] px-[18px] rounded-[8px] border border-newColColor bg-newBgColorInner text-newTextColor font-[500] touch-manipulation"
                    >
                      {t('clear_filters', 'Clear filters')}
                    </button>
                  )}
                  {btn}
                  <ThirdPartyMediaLibrary onImported={() => mutate()} />
                </div>
              </>
            )}
            {isLoading && (
              <>
                {[...new Array(16)].map((_, i) => (
                  <div
                    className={clsx(
                      'px-[3px] py-[3px] mobile:p-[6px] float-left rounded-[6px] cursor-pointer w8-max mobile:!w-1/2 mobile:!max-w-[50%] aspect-square'
                    )}
                    key={i}
                  >
                    <div className="w-full h-full bg-newSep rounded-[6px] animate-pulse" />
                  </div>
                ))}
              </>
            )}
            {!error &&
              data?.results
                ?.filter((f: any) => {
                  if (type === 'video') {
                    return isVideoMedia(f);
                  } else if (type === 'image') {
                    return !isVideoMedia(f);
                  } else if (type === 'image-static') {
                    return ['jpg', 'jpeg', 'png'].some((ext) =>
                      hasExtension(f.path, ext)
                    );
                  }
                  return true;
                })
                .map((media: any) => (
                  <div
                    className={clsx(
                      'group px-[3px] py-[3px] mobile:p-[6px] float-left rounded-[6px] w8-max mobile:!w-1/2 mobile:!max-w-[50%] aspect-square cursor-pointer'
                    )}
                    key={media.id}
                  >
                    <div
                      className={clsx(
                        'w-full h-full rounded-[6px] border-[4px] relative',
                        !!selected.find((p) => p.id === media.id)
                          ? 'border-[#2563eb]'
                          : 'border-transparent'
                      )}
                      onClick={
                        standalone ? maximize(media) : addRemoveSelected(media)
                      }
                    >
                      {!!selected.find((p: any) => p.id === media.id) ? (
                        <div className="text-white flex z-[101] justify-center items-center text-[14px] font-[500] w-[24px] h-[24px] rounded-full bg-[#2563eb] absolute -bottom-[10px] -end-[10px]">
                          {selected.findIndex((z: any) => z.id === media.id) + 1}
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={t('delete_media', 'Delete media')}
                          disabled={deleting}
                          className={clsx(
                            'cursor-pointer hidden z-[100] group-hover:flex focus-visible:flex items-center justify-center absolute -top-[8px] -end-[8px] min-w-[36px] min-h-[36px] touch-manipulation',
                            standalone ? 'mobile:flex' : 'mobile:!hidden'
                          )}
                          onClick={deleteImage(media)}
                        >
                          <DeleteCircleIcon />
                        </button>
                      )}
                      <div
                        className={clsx(
                          'absolute bottom-[10px] start-[10px] end-[10px] z-[100] truncate text-end mobile:text-[12px] rounded-[4px] px-[6px] bg-black/60 text-white pointer-events-none',
                          !standalone && 'mobile:hidden'
                        )}
                      >
                        {media.originalName}
                      </div>
                      <div className="w-full h-full rounded-[6px] overflow-hidden relative">
                        <div className="absolute z-[20] left-[50%] top-[50%] -translate-x-[50%] -translate-y-[50%]">
                          <button
                            type="button"
                            aria-label={t('preview_media', 'Preview media')}
                            onClick={maximize(media)}
                            className={clsx(
                              'cursor-pointer p-[8px] rounded-[6px] bg-black/50 hidden group-hover:flex focus-visible:flex hover:scale-110 transition-all touch-manipulation',
                              standalone ? 'mobile:flex' : 'mobile:!hidden'
                            )}
                          >
                            <svg
                              width="24"
                              height="24"
                              viewBox="0 0 14 14"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <path
                                d="M2 9H0V14H5V12H2V9ZM0 5H2V2H5V0H0V5ZM12 12H9V14H14V9H12V12ZM9 0V2H12V5H14V0H9Z"
                                fill="#F1F5F9"
                              />
                            </svg>
                          </button>
                        </div>
                        {isVideoMedia(media) ? (
                          <VideoFrame url={mediaDirectory.set(media.path)} />
                        ) : (
                          <img
                            width="100%"
                            height="100%"
                            className="w-full h-full object-cover"
                            src={mediaDirectory.set(media.path)}
                            alt={media.alt || media.originalName || 'media'}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                ))}
          </div>
        </div>
        {(data?.pages || 0) > 1 && (
          <Pagination
            current={page}
            totalPages={data?.pages}
            setPage={setPage}
          />
        )}
        {!standalone && (
          <div className="flex justify-end mt-[32px] gap-[8px] mobile:flex-col mobile:mt-[16px] mobile:gap-[12px]">
            {!isLoading && !!data?.results?.length && (
              <div className="hidden mobile:flex gap-[8px] mobile:child:flex-1">
                {btn}
                <ThirdPartyMediaLibrary onImported={() => mutate()} />
              </div>
            )}
            <button
              type="button"
              onClick={() => modals.closeCurrent()}
              className="cursor-pointer h-[52px] px-[20px] items-center justify-center border border-newTextColor/10 flex rounded-[10px] mobile:hidden touch-manipulation hover:bg-newBgColorInner transition-colors"
            >
              {t('cancel', 'Cancel')}
            </button>
            {!isLoading && !!data?.results?.length && (
              <button
                type="button"
                onClick={standalone ? () => {} : addMedia}
                disabled={selected.length === 0}
                className="cursor-pointer text-white disabled:opacity-80 disabled:cursor-not-allowed h-[52px] px-[20px] items-center justify-center bg-[#2563eb] hover:bg-[#1d4ed8] active:scale-[0.99] transition-all flex rounded-[10px] mobile:h-[44px] mobile:rounded-[8px] mobile:font-[600] mobile:disabled:opacity-100 mobile:disabled:bg-btnSimple mobile:disabled:text-textItemBlur touch-manipulation"
              >
                {t('add_selected_media', 'Add selected media')}
              </button>
            )}
          </div>
        )}
      </div>
    </DropFiles>
  );
};
export const MultiMediaComponent: FC<{
  label: string;
  description: string;
  mediaNotAvailable?: boolean;
  dummy: boolean;
  allData: {
    content: string;
    id?: string;
    image?: Array<{
      id: string;
      path: string;
    }>;
  }[];
  value?: Array<{
    path: string;
    id: string;
  }>;
  text: string;
  name: string;
  error?: any;
  onOpen?: () => void;
  onClose?: () => void;
  toolBar?: React.ReactNode;
  // after the tools, outside of their scroll
  toolBarEnd?: React.ReactNode;
  toolsClassName?: string;
  toolsStyle?: React.CSSProperties;
  information?: React.ReactNode;
  insertInContent?: (media: Array<{ id: string; path: string }>) => void;
  onChange: (event: {
    target: {
      name: string;
      value?: Array<{
        id: string;
        path: string;
        alt?: string;
        thumbnail?: string;
        thumbnailTimestamp?: number;
      }>;
    };
  }) => void;
}> = (props) => {
  const {
    name,
    error,
    text,
    onChange,
    value,
    allData,
    dummy,
    toolBar,
    toolBarEnd,
    toolsClassName,
    toolsStyle,
    information,
    mediaNotAvailable,
    insertInContent,
  } = props;
  const user = useUser();
  const modals = useModals();
  const t = useT();
  useEffect(() => {
    if (value) {
      setCurrentMedia(value);
    }
  }, [value]);

  const [currentMedia, setCurrentMedia] = useState(value);
  const mediaDirectory = useMediaDirectory();
  const changeMedia = useCallback(
    (
      m:
        | {
            path: string;
            id: string;
          }
        | {
            path: string;
            id: string;
          }[]
    ) => {
      const mediaArray = Array.isArray(m) ? m : [m];
      if (insertInContent) {
        insertInContent(mediaArray);
        return;
      }

      const newMedia = [...(currentMedia || []), ...mediaArray];
      setCurrentMedia(newMedia);
      onChange({
        target: {
          name,
          value: newMedia,
        },
      });
    },
    [currentMedia, insertInContent]
  );
  const showModal = useCallback(() => {
    modals.openModal({
      title: t('media_library', 'Media Library'),
      askClose: false,
      closeOnEscape: true,
      fullScreen: true,
      size: mediaLibrarySize(),
      height: mediaLibrarySize(),
      children: (close) => (
        <MediaBox
          setMedia={changeMedia}
          closeModal={close}
          type={insertInContent ? 'image' : undefined}
        />
      ),
    });
  }, [changeMedia, insertInContent, t]);

  const clearMedia = useCallback(
    (topIndex: number) => () => {
      const newMedia = currentMedia?.filter((f, index) => index !== topIndex);
      setCurrentMedia(newMedia);
      onChange({
        target: {
          name,
          value: newMedia,
        },
      });
    },
    [currentMedia]
  );

  const designMedia = useCallback(() => {
    if (!!user?.tier?.ai && !dummy) {
      modals.openModal({
        askClose: false,
        title: t('design_media', 'Design Media'),
        size: '80%',
        children: (close) => (
          <Polonto setMedia={changeMedia} closeModal={close} />
        ),
      });
    }
  }, [changeMedia, t]);

  return (
    <>
      <div className="b1 flex flex-col gap-[8px] mobile:gap-[16px] rounded-bl-[8px] select-none w-full">
        <div className="flex gap-[10px] px-[12px] mobile:px-0 mobile:empty:hidden">
          {!!currentMedia?.length && (
            <ReactSortable
              list={currentMedia}
              setList={(value) =>
                onChange({ target: { name: 'upload', value } })
              }
              className="flex gap-[10px] sortable-container"
              animation={200}
              swap={true}
              handle=".dragging"
            >
              {currentMedia.map((media, index) => (
                  <div key={media.id} className="cursor-pointer rounded-[5px] w-[40px] h-[40px] mobile:w-[60px] mobile:h-[60px] mobile:rounded-[8px] border-2 mobile:border-0 border-tableBorder relative flex transition-all">
                    <DragHandleIcon className="z-[20] dragging absolute pe-[1px] pb-[3px] -start-[4px] -top-[4px] cursor-move" />

                    <div className="w-full h-full relative group">
                      <button
                        type="button"
                        aria-label={t('media_settings', 'Media Settings')}
                        onClick={async () => {
                          modals.openModal({
                            title: t('media_settings', 'Media Settings'),
                            size: '720px',
                            children: (close) => (
                              <MediaComponentInner
                                media={media as any}
                                onClose={close}
                                onSelect={(value: any) => {
                                  onChange({
                                    target: {
                                      name: 'upload',
                                      value: currentMedia.map((p) => {
                                        if (p.id === media.id) {
                                          return {
                                            ...p,
                                            ...value,
                                          };
                                        }
                                        return p;
                                      }),
                                    },
                                  });
                                }}
                              />
                            ),
                          });
                        }}
                        className="absolute top-[50%] left-[50%] -translate-x-[50%] -translate-y-[50%] bg-black/80 rounded-[10px] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity z-[9] cursor-pointer touch-manipulation"
                      >
                        <MediaSettingsIcon className="cursor-pointer relative z-[200]" />
                      </button>
                      {isVideoMedia(media as any) ? (
                        <VideoFrame url={mediaDirectory.set(media?.path)} />
                      ) : (
                        <img
                          className="w-full h-full object-cover rounded-[4px] mobile:rounded-[8px]"
                          src={mediaDirectory.set(media?.path)}
                          alt=""
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      aria-label={t('remove_media', 'Remove media')}
                      onClick={clearMedia(index)}
                      className="absolute -end-[6px] -top-[6px] mobile:-end-[10px] mobile:-top-[10px] min-w-[24px] min-h-[24px] mobile:min-w-[28px] mobile:min-h-[28px] flex items-center justify-center z-[20] rounded-full bg-white cursor-pointer touch-manipulation"
                    >
                      <CloseCircleIcon className="w-full h-full" />
                    </button>
                  </div>
              ))}
            </ReactSortable>
          )}
        </div>
        {/* on phones the info stays with the post, the tools can move to the bottom */}
        {information && (
          <div className="hidden mobile:flex justify-end">{information}</div>
        )}
        <div
          className={clsx(
            'flex gap-[8px] px-[12px] mobile:px-0 border-t border-newColColor mobile:border-t-0 w-full b1 text-textColor',
            toolsClassName
          )}
          style={toolsStyle}
        >
          <div className="flex gap-[8px] mobile:gap-[4px] mobile:flex-1 mobile:min-w-0 mobile:overflow-x-auto mobile:scrollbar-none b1">
            {!mediaNotAvailable && (
              <div className="flex py-[10px] mobile:py-0 mobile:shrink-0 b2 items-center gap-[4px]">
                <button
                  type="button"
                  onClick={showModal}
                  className="cursor-pointer h-[30px] mobile:h-[44px] mobile:min-w-[44px] rounded-[6px] mobile:rounded-[8px] justify-center items-center flex bg-newColColor mobile:bg-newSettings px-[8px] hover:opacity-90 active:scale-[0.97] transition-all touch-manipulation"
                >
                  <span className="flex gap-[8px] items-center">
                    <InsertMediaIcon className="mobile:w-[20px] mobile:h-[20px]" />
                    <span className="text-[10px] font-[600] maxMedia:hidden block">
                      {t('insert_media', 'Insert Media')}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={designMedia}
                  className="cursor-pointer h-[30px] rounded-[6px] justify-center items-center flex bg-newColColor px-[8px] mobile:hidden hover:opacity-90 active:scale-[0.97] transition-all touch-manipulation"
                >
                  <span className="flex gap-[5px] items-center">
                    <DesignMediaIcon />
                    <span className="text-[10px] font-[600] iconBreak:hidden block">
                      {t('design_media', 'Design Media')}
                    </span>
                  </span>
                </button>

                {!insertInContent && (
                  <ThirdPartyMedia allData={allData} onChange={changeMedia} />
                )}

                {!!user?.tier?.ai && (
                  <>
                    <AiImage value={text} onChange={changeMedia} />
                    {!insertInContent && (
                      <AiVideo value={text} onChange={changeMedia} />
                    )}
                  </>
                )}
              </div>
            )}
            {!mediaNotAvailable && (
              <div
                className={clsx(
                  'text-newColColor h-full flex items-center mobile:shrink-0 mobile:px-[4px]',
                  !toolBar && 'mobile:hidden'
                )}
              >
                <VerticalDividerIcon />
              </div>
            )}
            {!!toolBar && (
              <div className="flex py-[10px] mobile:py-0 mobile:shrink-0 b2 items-center gap-[4px]">
                {toolBar}
              </div>
            )}
            {!!toolBar && (
              <div className="hidden mobile:block sticky end-0 shrink-0 w-[40px] pointer-events-none bg-gradient-to-l rtl:bg-gradient-to-r from-newBgColorInner" />
            )}
          </div>
          {toolBarEnd}
          {information && (
            <div className="flex-1 justify-end flex py-[10px] mobile:hidden b2 items-center gap-[4px]">
              {information}
            </div>
          )}
        </div>
      </div>
      <div className="text-[12px] text-red-400">{error}</div>
    </>
  );
};
export const MediaComponent: FC<{
  label: string;
  description: string;
  value?: {
    path: string;
    id: string;
  };
  name: string;
  onChange: (event: {
    target: {
      name: string;
      value?: {
        id: string;
        path: string;
      };
    };
  }) => void;
  type?: 'image' | 'video';
  width?: number;
  height?: number;
}> = (props) => {
  const t = useT();

  const { name, type, label, description, onChange, value, width, height } =
    props;
  const { getValues } = useSettings();
  const user = useUser();
  useEffect(() => {
    const settings = getValues()[props.name];
    if (settings) {
      setCurrentMedia(settings);
    }
  }, []);
  const [currentMedia, setCurrentMedia] = useState(value);
  const modals = useModals();
  const mediaDirectory = useMediaDirectory();

  const showDesignModal = useCallback(() => {
    modals.openModal({
      title: t('media_editor', 'Media Editor'),
      askClose: false,
      closeOnEscape: true,
      fullScreen: true,
      size: 'calc(100% - 80px)',
      height: 'calc(100% - 80px)',
      children: (close) => (
        <Polonto
          width={width}
          height={height}
          setMedia={changeMedia}
          closeModal={close}
        />
      ),
    });
  }, [t]);
  const changeMedia = useCallback((m: { path: string; id: string }[]) => {
    setCurrentMedia(m[0]);
    onChange({
      target: {
        name,
        value: m[0],
      },
    });
  }, []);
  const showModal = useCallback(() => {
    modals.openModal({
      title: t('media_library', 'Media Library'),
      askClose: false,
      closeOnEscape: true,
      fullScreen: true,
      size: mediaLibrarySize(),
      height: mediaLibrarySize(),
      children: (close) => (
        <MediaBox setMedia={changeMedia} closeModal={close} type={type} />
      ),
    });
  }, [t]);
  const clearMedia = useCallback(() => {
    setCurrentMedia(undefined);
    onChange({
      target: {
        name,
        value: undefined,
      },
    });
  }, [value]);
  return (
    <div className="flex flex-col gap-[8px]">
      <div className="text-[14px]">{label}</div>
      <div className="text-[12px]">{description}</div>
      {!!currentMedia && (
        <button
          type="button"
          onClick={() =>
            modals.openModal({
              title: t('media_preview', 'Media Preview'),
              top: 10,
              size: '900px',
              children: (
                <div className="w-full p-[16px] sm:p-[24px] flex items-center justify-center">
                  {isVideoMedia(currentMedia as any) ? (
                    <video
                      src={mediaDirectory.set(currentMedia.path)}
                      controls
                      autoPlay
                      playsInline
                      className="w-full max-h-[75vh] rounded-[8px] bg-black object-contain"
                    />
                  ) : (
                    <img
                      className="max-w-full max-h-[75vh] w-auto h-auto rounded-[8px] object-contain"
                      src={mediaDirectory.set(currentMedia.path)}
                      alt="media preview"
                    />
                  )}
                </div>
              ),
            })
          }
          className="my-[20px] cursor-pointer w-[200px] h-[200px] border-2 border-tableBorder p-0 overflow-hidden touch-manipulation"
        >
          {isVideoMedia(currentMedia as any) ? (
            <VideoFrame url={mediaDirectory.set(currentMedia.path)} />
          ) : (
            <img
              className="w-full h-full object-cover"
              src={mediaDirectory.set(currentMedia.path)}
              alt="selected media"
            />
          )}
        </button>
      )}
      <div className="flex flex-wrap gap-[8px]">
        <Button type="button" className="min-h-[44px] touch-manipulation" onClick={showModal}>
          {t('select', 'Select')}
        </Button>
        <Button
          type="button"
          onClick={showDesignModal}
          className="!bg-customColor45 mobile:hidden min-h-[44px] touch-manipulation"
        >
          {t('editor', 'Editor')}
        </Button>
        <Button type="button" secondary={true} className="min-h-[44px] touch-manipulation" onClick={clearMedia}>
          {t('clear', 'Clear')}
        </Button>
      </div>
    </div>
  );
};
