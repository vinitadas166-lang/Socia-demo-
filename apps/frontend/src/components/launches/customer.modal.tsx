'use client';

import React, { FC, useCallback, useEffect, useState } from 'react';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { Integration } from '@prisma/client';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
export const CustomerModal: FC<{
  integration: Integration & {
    customer?: {
      id: string;
      name: string;
    };
  };
  onClose: () => void;
}> = (props) => {
  const t = useT();
  const toaster = useToaster();

  const fetch = useFetch();
  const { onClose, integration } = props;
  const [customer, setCustomer] = useState(
    integration.customer?.name || ''
  );
  const [saving, setSaving] = useState(false);
  const modal = useModals();
  const loadCustomers = useCallback(async () => {
    return (await fetch('/integrations/customers')).json();
  }, [fetch]);
  const saveCustomer = useCallback(
    async (removeCustomer?: boolean) => {
      if (saving) {
        return;
      }
      const trimmed = (customer ?? '').trim();
      if (!removeCustomer && !trimmed) {
        toaster.show(
          t('customer_name_required', 'Please enter a customer name'),
          'warning'
        );
        return;
      }
      setSaving(true);
      try {
        const res = await fetch(
          `/integrations/${integration.id}/customer-name`,
          {
            method: 'PUT',
            body: JSON.stringify({
              name: removeCustomer ? '' : trimmed,
            }),
          }
        );
        if (!res.ok) {
          toaster.show(
            t('customer_save_failed', 'Failed to update customer'),
            'warning'
          );
          return;
        }
        toaster.show(
          removeCustomer
            ? t('customer_removed', 'Removed from customer')
            : t('customer_saved', 'Customer updated'),
          'success'
        );
        modal.closeAll();
        onClose();
      } catch {
        toaster.show(
          t('customer_save_failed', 'Failed to update customer'),
          'warning'
        );
      } finally {
        setSaving(false);
      }
    },
    [customer, fetch, integration.id, modal, onClose, saving, t, toaster]
  );
  const removeFromCustomer = useCallback(async () => {
    await saveCustomer(true);
  }, [saveCustomer]);
  const { data } = useSWR('/customers', loadCustomers);
  return (
    <div className="relative w-full">
      <div className="mb-[80px] flex flex-col gap-[6px]">
        <label htmlFor="customer-name" className="text-[14px] text-white">
          {t('select_customer_label', 'Select Customer')}
        </label>
        <input
          id="customer-name"
          list="customer-name-options"
          value={customer ?? ''}
          onChange={(e) => setCustomer(e.target.value)}
          placeholder={t('start_typing', 'Start typing...')}
          autoComplete="off"
          className="bg-newBgColorInner h-[44px] border-newTableBorder border rounded-[8px] text-textColor placeholder-textColor px-[16px] text-[14px] outline-none"
        />
        <datalist id="customer-name-options">
          {(data?.map((p: any) => p.name) || []).map((name: string) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>

      <div className="my-[16px] flex flex-wrap gap-[10px]">
        <Button
          type="button"
          loading={saving}
          disabled={saving}
          className="min-h-[44px] touch-manipulation"
          onClick={() => saveCustomer()}
        >
          {t('save', 'Save')}
        </Button>
        {!!integration?.customer?.name && (
          <Button
            type="button"
            loading={saving}
            disabled={saving}
            className="bg-red-700 min-h-[44px] touch-manipulation"
            onClick={removeFromCustomer}
          >
            {t('remove_from_customer', 'Remove from customer')}
          </Button>
        )}
      </div>
    </div>
  );
};
