// SPDX-License-Identifier: GPL-3.0-or-later
// Điểm giao của khách: địa chỉ giao, tuyến và thứ tự trên tuyến, doanh thu và công nợ theo điểm giao, in đối chiếu.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Plus } from 'lucide-react';
import { parseQty } from '@water/shared';
import { api, errMsg } from '../lib/api.ts';
import { money, monthStartIso, qty, todayIso } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Badge, Button, Field, Input, Modal, PageHeader, Select, Table, Textarea } from '../components/ui.tsx';

export interface SiteRow {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  name: string;
  address: string | null;
  contactName: string | null;
  contactPhone: string | null;
  distanceKmMilli: number | null;
  routeId: string | null;
  routeName: string | null;
  routeSeq: number;
  status: 'active' | 'closed';
  note: string | null;
  debtMinor: number;
  revenueMinor: number;
}

export default function Sites() {
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [route, setRoute] = useState('');
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<any[]>('/routes') });
  const [edit, setEdit] = useState<Partial<SiteRow> | null>(null);
  const [stmt, setStmt] = useState<SiteRow | null>(null);
  const list = useQuery({
    queryKey: ['sites', 'list', q, status, route],
    queryFn: () => api.get<SiteRow[]>(`/sites?q=${encodeURIComponent(q)}&status=${status}&routeId=${route}`),
  });
  return (
    <div>
      <PageHeader
        title={t('Điểm giao')}
        actions={
          can('sites.write') && (
            <Button data-tour="sites-add" onClick={() => setEdit({ status: 'active' })}>
              <Plus size={16} /> {t('Thêm điểm giao')}
            </Button>
          )
        }
      />
      <div data-tour="sites-filter" className="mb-3 flex flex-wrap gap-2">
        <Input className="w-72" placeholder={t('Tìm tên, mã, địa chỉ, khách…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="active">{t('Đang giao')}</option>
          <option value="closed">{t('Đã đóng')}</option>
          <option value="">{t('Tất cả')}</option>
        </Select>
        <Select className="w-56" value={route} onChange={(e) => setRoute(e.target.value)}>
          <option value="">{t('Mọi tuyến')}</option>
          <option value="none">{t('Chưa xếp tuyến')}</option>
          {(routes.data ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </div>
      <div data-tour="sites-list">
      <Table
        rows={list.data ?? []}
        rowKey={(r) => r.id}
        onRow={can('sites.write') ? (r) => setEdit(r) : undefined}
        columns={[
          { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          {
            key: 'n',
            header: t('Điểm giao'),
            primary: true,
            render: (r) => (
              <div>
                <div className="font-medium">
                  {r.name} {r.status === 'closed' && <Badge>{t('Đã đóng')}</Badge>}
                </div>
                <div className="text-xs text-slate-500">{r.address ?? ''}</div>
              </div>
            ),
          },
          { key: 'k', header: t('Khách hàng'), render: (r) => r.customerName },
          { key: 'rt', header: t('Tuyến'), render: (r) => (r.routeName ? `${r.routeName} · ${r.routeSeq}` : <span className="text-slate-400">{t('Chưa xếp tuyến')}</span>) },
          { key: 'km', header: t('Khoảng cách'), align: 'right', render: (r) => (r.distanceKmMilli !== null ? `${qty(r.distanceKmMilli)} km` : '') },
          { key: 'rv', header: t('Doanh thu'), align: 'right', render: (r) => money(r.revenueMinor) },
          { key: 'd', header: t('Còn nợ'), align: 'right', render: (r) => <span className={r.debtMinor > 0 ? 'font-semibold text-red-600' : ''}>{money(r.debtMinor)}</span> },
          {
            key: 'a',
            header: '',
            render: (r) => (
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  setStmt(r);
                }}
              >
                <FileText size={14} /> {t('Đối chiếu')}
              </Button>
            ),
          },
        ]}
      />
      </div>
      {edit && <SiteForm site={edit} onClose={() => setEdit(null)} />}
      {stmt && <StatementDialog customerId={stmt.customerId} siteId={stmt.id} title={stmt.name} onClose={() => setStmt(null)} />}
    </div>
  );
}

export function SiteForm({ site, onClose, fixedCustomer }: { site: Partial<SiteRow>; onClose: () => void; fixedCustomer?: { id: string; name: string } }) {
  const qc = useQueryClient();
  const [p, setP] = useState<Partial<SiteRow>>({ ...site, customerId: site.customerId ?? fixedCustomer?.id });
  const [km, setKm] = useState(site.distanceKmMilli !== null && site.distanceKmMilli !== undefined ? String(site.distanceKmMilli / 1000).replace('.', ',') : '');
  const [cq, setCq] = useState('');
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<any[]>('/routes') });
  const customers = useQuery({
    queryKey: ['customers-pick', 'site', cq],
    queryFn: () => api.get<{ items: { id: string; name: string; phone: string | null }[] }>(`/customers?limit=30&q=${encodeURIComponent(cq)}`),
    enabled: !fixedCustomer,
  });
  const save = async () => {
    try {
      const body = {
        customerId: p.customerId,
        name: p.name,
        address: p.address || null,
        contactName: p.contactName || null,
        contactPhone: p.contactPhone || null,
        distanceKmMilli: km.trim() ? parseQty(km) : null,
        routeId: p.routeId || null,
        routeSeq: Number(p.routeSeq ?? 0) || 0,
        status: p.status ?? 'active',
        note: p.note || null,
      };
      if (p.id) await api.put(`/sites/${p.id}`, body);
      else await api.post('/sites', body);
      toast(t('Đã lưu điểm giao'));
      void qc.invalidateQueries({ queryKey: ['sites'] });
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={p.id ? t('Sửa điểm giao') : t('Thêm điểm giao')}
      footer={
        <Button onClick={() => void save()} disabled={!p.name?.trim() || !p.customerId}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t('Khách hàng *')} className="md:col-span-2">
          {fixedCustomer ? (
            <Input value={fixedCustomer.name} disabled />
          ) : (
            <div className="flex gap-2">
              <Input className="w-48" placeholder={t('Tìm khách…')} value={cq} onChange={(e) => setCq(e.target.value)} />
              <Select value={p.customerId ?? ''} onChange={(e) => setP({ ...p, customerId: e.target.value })}>
                <option value="">{t('Chọn…')}</option>
                {p.customerId && !customers.data?.items.some((c) => c.id === p.customerId) && <option value={p.customerId}>{p.customerName ?? p.customerId}</option>}
                {customers.data?.items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `· ${c.phone}` : ''}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </Field>
        <Field label={t('Tên điểm giao *')} className="md:col-span-2">
          <Input autoFocus value={p.name ?? ''} onChange={(e) => setP({ ...p, name: e.target.value })} />
        </Field>
        <Field label={t('Địa chỉ giao hàng')} className="md:col-span-2">
          <Input value={p.address ?? ''} onChange={(e) => setP({ ...p, address: e.target.value })} />
        </Field>
        <Field label={t('Người nhận tại điểm giao')}>
          <Input value={p.contactName ?? ''} onChange={(e) => setP({ ...p, contactName: e.target.value })} />
        </Field>
        <Field label={t('SĐT người nhận')}>
          <Input value={p.contactPhone ?? ''} onChange={(e) => setP({ ...p, contactPhone: e.target.value })} />
        </Field>
        <Field label={t('Khoảng cách từ cửa hàng (km)')} hint={t('Dùng để tính phí vận chuyển theo km')}>
          <Input inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} />
        </Field>
        <Field label={t('Tuyến giao')}>
          <Select value={p.routeId ?? ''} onChange={(e) => setP({ ...p, routeId: e.target.value || null })}>
            <option value="">{t('Chưa xếp tuyến')}</option>
            {(routes.data ?? []).filter((r) => r.active || r.id === p.routeId).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Thứ tự trên tuyến')} hint={t('Tài xế giao theo thứ tự tăng dần')}>
          <Input inputMode="numeric" value={String(p.routeSeq ?? 0)} onChange={(e) => setP({ ...p, routeSeq: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
        </Field>
        <Field label={t('Trạng thái')}>
          <Select value={p.status ?? 'active'} onChange={(e) => setP({ ...p, status: e.target.value as any })}>
            <option value="active">{t('Đang giao')}</option>
            <option value="closed">{t('Đã đóng')}</option>
          </Select>
        </Field>
        <Field label={t('Ghi chú')} className="md:col-span-2">
          <Textarea rows={2} value={p.note ?? ''} onChange={(e) => setP({ ...p, note: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

/** Chọn kỳ rồi in biên bản đối chiếu công nợ (của khách hoặc một điểm giao). */
export function StatementDialog({ customerId, siteId, title, onClose }: { customerId: string; siteId?: string | null; title: string; onClose: () => void }) {
  const [from, setFrom] = useState(monthStartIso());
  const [to, setTo] = useState(todayIso());
  const qs = new URLSearchParams({ from, to });
  if (siteId) qs.set('siteId', siteId);
  const st = useQuery({ queryKey: ['statement', customerId, qs.toString()], queryFn: () => api.get<any>(`/customers/${customerId}/statement?${qs}`) });
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Đối chiếu công nợ: {name}', { name: title })}
      footer={
        <Button onClick={() => void printUrl(`/print/statement/${customerId}?${qs}`)}>
          <FileText size={16} /> {t('In biên bản')}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Từ ngày')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>
      {st.data && (
        <div className="mt-4 space-y-1 text-sm">
          <Row l={t('Nợ đầu kỳ')} r={money(st.data.openingMinor)} />
          <Row l={t('Phát sinh tăng')} r={money(st.data.increaseMinor)} />
          <Row l={t('Phát sinh giảm')} r={money(st.data.decreaseMinor)} />
          <Row l={t('Nợ cuối kỳ')} r={<b>{money(st.data.closingMinor)}</b>} />
          <div className="text-xs text-slate-500">{t('{n} chứng từ trong kỳ', { n: st.data.entries.length })}</div>
        </div>
      )}
    </Modal>
  );
}

const Row = ({ l, r }: { l: string; r: React.ReactNode }) => (
  <div className="flex justify-between">
    <span className="text-slate-500">{l}</span>
    <span className="tabular">{r}</span>
  </div>
);
