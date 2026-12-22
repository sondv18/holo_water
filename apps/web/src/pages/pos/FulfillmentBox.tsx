// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ "Điểm giao & giao hàng" ở màn bán hàng: chọn điểm giao của khách, lấy tại quầy / giao tận điểm giao.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MapPin, Truck } from 'lucide-react';
import type { DraftDto } from '@water/shared';
import { api } from '../../lib/api.ts';
import { money } from '../../lib/format.ts';
import { t } from '../../lib/i18n.ts';
import { Alert, Input, Select, cx } from '../../components/ui.tsx';

interface SiteLite {
  id: string;
  name: string;
  address: string | null;
  status: string;
  debtMinor: number;
}

export function FulfillmentBox({
  draft,
  disabled,
  onChange,
}: {
  draft: DraftDto;
  disabled?: boolean;
  onChange: (patch: { siteId?: string | null; fulfillment?: 'pickup' | 'delivery'; deliveryAddress?: string | null }) => void;
}) {
  const customerId = draft.customer?.id ?? null;
  const sites = useQuery({
    queryKey: ['sites', customerId],
    queryFn: () => api.get<SiteLite[]>(`/sites?status=active&customerId=${customerId}`),
    enabled: !!customerId,
  });
  const [addr, setAddr] = useState(draft.deliveryAddress ?? '');
  useEffect(() => setAddr(draft.deliveryAddress ?? ''), [draft.id, draft.deliveryAddress]);
  const delivery = draft.fulfillment === 'delivery';
  const c = draft.customer;
  const overLimit = c && c.creditLimitMinor !== null && c.debtBalanceMinor >= c.creditLimitMinor;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        {(['pickup', 'delivery'] as const).map((f) => (
          <button
            key={f}
            disabled={disabled}
            className={cx('flex items-center justify-center gap-1 rounded-md py-1.5', draft.fulfillment === f ? 'bg-white font-semibold text-brand-700 shadow-sm' : 'text-slate-600')}
            onClick={() => onChange({ fulfillment: f })}
          >
            {f === 'delivery' ? <Truck size={14} /> : <MapPin size={14} />}
            {f === 'delivery' ? t('Giao tận nơi') : t('Lấy tại cửa hàng')}
          </button>
        ))}
      </div>
      {customerId ? (
        <Select value={draft.site?.id ?? ''} disabled={disabled} onChange={(e) => onChange({ siteId: e.target.value || null })}>
          <option value="">{t('— Không gắn điểm giao —')}</option>
          {sites.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.debtMinor ? ` · ${t('nợ')} ${money(p.debtMinor)}` : ''}
            </option>
          ))}
        </Select>
      ) : (
        <div className="text-xs text-slate-500">{t('Chọn khách để gắn điểm giao và ghi công nợ theo điểm giao')}</div>
      )}
      {delivery && (
        <div className="mt-2">
          <Input
            placeholder={draft.site?.address ?? t('Địa chỉ giao hàng')}
            value={addr}
            disabled={disabled}
            onChange={(e) => setAddr(e.target.value)}
            onBlur={() => addr !== (draft.deliveryAddress ?? '') && onChange({ deliveryAddress: addr.trim() || null })}
          />
          <div className="mt-1 text-xs text-slate-500">
            {draft.site?.address && !addr ? t('Giao tới địa chỉ điểm giao') : t('Hàng giữ trong kho, trừ tồn khi xác nhận phiếu giao')}
          </div>
        </div>
      )}
      {c && c.overdueMinor > 0 && (
        <div className="mt-2">
          <Alert kind="warn">{t('Khách đang có nợ quá hạn {amount}', { amount: money(c.overdueMinor) })}</Alert>
        </div>
      )}
      {overLimit && (
        <div className="mt-2">
          <Alert kind="warn">{t('Khách đã chạm hạn mức nợ')}</Alert>
        </div>
      )}
    </div>
  );
}
