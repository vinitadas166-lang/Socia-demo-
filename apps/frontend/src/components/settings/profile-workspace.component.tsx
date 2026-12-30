'use client';

import React, { useCallback, useEffect, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useUser } from '@gitroom/frontend/components/layout/user.context';

interface PersonalProfile {
  name?: string;
  bio?: string;
  workspaceName?: string;
  email?: string;
}

const ProfileWorkspaceComponent = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const user = useUser();
  const { mutate: globalMutate } = useSWRConfig();

  const loadPersonal = useCallback(async () => {
    const res = await fetch('/user/personal');
    if (!res.ok) {
      throw new Error(`Failed to load profile (${res.status})`);
    }
    return (await res.json()) as PersonalProfile;
  }, [fetch]);

  const { data, error, isLoading, mutate } = useSWR<PersonalProfile>(
    'user-personal-profile',
    loadPersonal,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    }
  );

  const [name, setName] = useState(user?.name || '');
  const [workspaceName, setWorkspaceName] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) {
      setName(data.name || '');
      setWorkspaceName(data.workspaceName || '');
      setBio(data.bio || '');
    }
  }, [data]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (saving) return;

      const trimmedName = name.trim();
      const trimmedWorkspace = workspaceName.trim();
      if (!trimmedName) {
        toaster.show(
          t('display_name_required', 'Display name cannot be empty'),
          'warning'
        );
        return;
      }

      setSaving(true);
      try {
        const res = await fetch('/user/personal', {
          method: 'POST',
          body: JSON.stringify({
            name: trimmedName,
            workspaceName: trimmedWorkspace || trimmedName,
            bio: bio.trim(),
          }),
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({} as any));
          toaster.show(
            payload?.error ||
              payload?.message ||
              t('could_not_save_profile', 'Could not save profile settings'),
            'warning'
          );
          return;
        }
        const saved = await res.json().catch(() => null);
        await mutate(
          saved
            ? {
                name: saved.name ?? trimmedName,
                workspaceName:
                  saved.workspaceName ?? (trimmedWorkspace || trimmedName),
                bio: saved.bio ?? bio.trim(),
                email: saved.email ?? data?.email,
              }
            : undefined,
          false
        );
        await globalMutate('/user/self');
        toaster.show(
          t('profile_settings_saved', 'Profile & workspace settings saved'),
          'success'
        );
      } catch {
        toaster.show(
          t('could_not_save_profile', 'Could not save profile settings'),
          'warning'
        );
      } finally {
        setSaving(false);
      }
    },
    [saving, name, workspaceName, bio, fetch, mutate, globalMutate, toaster, t, data?.email]
  );

  if (isLoading) {
    return (
      <div className="my-[16px] mt-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px]">
        <div className="animate-pulse">{t('loading', 'Loading...')}</div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="my-[16px] mt-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px] mobile:p-[16px] flex flex-col gap-[20px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div className="mt-[4px] font-[500]">
          {t('profile_and_workspace', 'Profile & Workspace')}
        </div>
        {error && (
          <button
            type="button"
            onClick={() => mutate()}
            className="cursor-pointer min-h-[36px] px-[12px] rounded-[6px] border border-fifth text-[13px] hover:bg-newBgColorInner touch-manipulation"
          >
            {t('retry', 'Retry')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-[16px]">
        <label className="flex flex-col gap-[6px]">
          <span className="text-[13px] text-textItemBlur">
            {t('display_name', 'Display Name')}
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder={t('enter_display_name', 'Your display name')}
            className="w-full min-h-[44px] px-[14px] rounded-[8px] bg-newBgColorInner border border-fifth text-[14px] text-textColor outline-none focus:border-[#2563eb]"
          />
        </label>

        <label className="flex flex-col gap-[6px]">
          <span className="text-[13px] text-textItemBlur">
            {t('workspace_name', 'Workspace Name')}
          </span>
          <input
            type="text"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
            maxLength={120}
            placeholder={t('enter_workspace_name', 'Your workspace name')}
            className="w-full min-h-[44px] px-[14px] rounded-[8px] bg-newBgColorInner border border-fifth text-[14px] text-textColor outline-none focus:border-[#2563eb]"
          />
        </label>
      </div>

      <label className="flex flex-col gap-[6px]">
        <span className="text-[13px] text-textItemBlur">
          {t('bio', 'Bio')}
        </span>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder={t(
            'enter_bio_placeholder',
            'Short description about you or your brand'
          )}
          className="w-full p-[12px] rounded-[8px] bg-newBgColorInner border border-fifth text-[14px] text-textColor outline-none focus:border-[#2563eb] resize-y"
        />
      </label>

      <div className="flex justify-end">
        <Button
          type="submit"
          loading={saving}
          disabled={saving}
          className="min-h-[44px] px-[20px] touch-manipulation"
        >
          {t('save_changes', 'Save Changes')}
        </Button>
      </div>
    </form>
  );
};

export default ProfileWorkspaceComponent;
