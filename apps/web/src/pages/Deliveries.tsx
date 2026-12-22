// SPDX-License-Identifier: GPL-3.0-or-later
// Giao hàng: đơn chờ giao, lập phiếu giao (nhiều lần), xác nhận giao có ký nhận, thu tiền tại chỗ, thu vỏ, cọc vỏ, in phiếu giao.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Truck } from 'lucide-react';
import { formatQty, parseQty, shippingFee, type FeeMode } from '@water/shared';
import { api, errMsg } from '../lib/api.ts';
import { deliveryStatusLabel, dt, feeModeLabel, money, qty } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, QtyInput, Select, Table, Tabs, Textarea } from '../components/ui.tsx';

const STATUS: Record<string, { label: string; color: 'amber' | 'green' | 'slate' }> = {
  planned: { label: 'Chờ giao', color: 'amber' },
  delivered: { label: 'Đã giao', color: 'green' },
  cancelled: { label: 'Đã hủy', color: 'slate' },
};

export default function Deliveries() {
  const [tab, setTab] = useState<'orders' | 'planned' | 'delivered' | 'cancelled'>('orders');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const orders = useQuery({
    queryKey: ['sales', 'delivery-open', q],
    queryFn: () => api.get<any>(`/sales?delivery=open&from=2000-01-01&to=2100-01-01&limit=200&q=${encodeURIComponent(q)}`),
    enabled: tab === 'orders',
  });
  const list = useQuery({
    queryKey: ['deliveries', tab, q],
    queryFn: () => api.get<any[]>(`/deliveries?status=${tab}&q=${encodeURIComponent(q)}`),
    enabled: tab !== 'orders',
  });
  return (
    <div>
      <PageHeader title={t('Giao hàng')} />
      <div data-tour="deliveries-tabs">
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'orders', label: t('Đơn chờ giao') },
          { value: 'planned', label: t('Phiếu chờ giao') },
          { value: 'delivered', label: t('Đã giao') },
          { value: 'cancelled', label: t('Đã hủy') },
        ]}
      />
      </div>
      <Input data-tour="deliveries-search" className="mb-3 w-72" placeholder={t('Tìm số phiếu, đơn, khách, địa chỉ…')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div data-tour="deliveries-list">
      {tab === 'orders' ? (
        <Table
          rows={orders.data?.items ?? []}
          rowKey={(r: any) => r.id}
          onRow={(r: any) => setPlan(r.id)}
          empty={t('Không có đơn nào đang chờ giao')}
          columns={[
            { key: 'no', header: t('Đơn bán'), primary: true, render: (r: any) => <span className="font-mono">{r.invoiceNo}</span> },
            { key: 'at', header: t('Ngày bán'), render: (r: any) => dt(r.soldAt) },
            { key: 'c', header: t('Khách hàng'), render: (r: any) => r.customerName ?? '' },
            { key: 'p', header: t('Điểm giao'), render: (r: any) => r.siteName ?? '' },
            { key: 's', header: t('Trạng thái'), render: (r: any) => <Badge color={r.deliveryStatus === 'partial' ? 'blue' : 'amber'}>{deliveryStatusLabel(r.deliveryStatus)}</Badge> },
            { key: 't', header: t('Tổng tiền'), align: 'right', render: (r: any) => money(r.totalMinor) },
            {
              key: 'a',
              header: '',
              render: () => (
                <Button size="sm">
                  <Truck size={14} /> {t('Lập phiếu giao')}
                </Button>
              ),
            },
          ]}
        />
      ) : (
        <Table
          rows={list.data ?? []}
          rowKey={(r) => r.id}
          onRow={(r) => setOpen(r.id)}
          columns={[
            { key: 'no', header: t('Phiếu giao'), primary: true, render: (r) => <span className="font-mono">{r.docNo}</span> },
            { key: 'inv', header: t('Đơn bán'), render: (r) => r.invoiceNo },
            { key: 'c', header: t('Khách / điểm giao'), render: (r) => [r.customerName, r.siteName].filter(Boolean).join(' · ') },
            { key: 'addr', header: t('Địa chỉ'), render: (r) => r.address },
            { key: 'v', header: t('Chuyến / tài xế'), render: (r) => [r.tripDocNo, r.plate, r.driverName].filter(Boolean).join(' · ') },
            { key: 'at', header: t('Thời gian'), render: (r) => dt(r.deliveredAt ?? r.scheduledAt) },
            { key: 'fee', header: t('Phí'), align: 'right', render: (r) => money(r.shipFeeMinor + r.loadingFeeMinor) },
            ...(tab === 'delivered' ? [{ key: 'pf', header: t('Thu tại chỗ'), align: 'right' as const, render: (r: any) => (r.collectedMinor ? money(r.collectedMinor) : '') }] : []),
            { key: 'sg', header: '', render: (r) => (r.signed ? <Badge color="green">{t('Đã ký')}</Badge> : null) },
          ]}
        />
      )}
      </div>
      {plan && <CreateDeliveryDialog saleId={plan} onClose={() => setPlan(null)} onCreated={(id) => { setPlan(null); setOpen(id); }} />}
      {open && <DeliveryDialog id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function CreateDeliveryDialog({ saleId, onClose, onCreated }: { saleId: string; onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const plan = useQuery({ queryKey: ['delivery-plan', saleId], queryFn: () => api.get<any>(`/sales/${saleId}/delivery-plan`) });
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<any>('/settings') });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: () => api.get<any[]>('/vehicles') });
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: () => api.get<any[]>('/drivers') });
  const [qtys, setQtys] = useState<Record<string, number | null>>({});
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [address, setAddress] = useState<string | null>(null);
  const [km, setKm] = useState<string | null>(null);
  const [feeMode, setFeeMode] = useState<FeeMode | null>(null);
  const [rate, setRate] = useState<number | null>(null);
  const [loading, setLoading] = useState<number | null>(0);
  const [tripCost, setTripCost] = useState<number | null>(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const p = plan.data;
  const mode: FeeMode = feeMode ?? settings.data?.defaultFeeMode ?? 'per_km';
  const rateV = rate ?? settings.data?.defaultFeeRateMinor ?? 0;
  const kmStr = km ?? (p?.distanceKmMilli ? formatQty(p.distanceKmMilli) : '');
  const kmMilli = parseQty(kmStr) ?? 0;
  const fee = shippingFee(mode, kmMilli, rateV);
  const qOf = (it: any) => (it.saleItemId in qtys ? qtys[it.saleItemId] : it.availableQtyMilli);
  const save = async () => {
    const items = (p?.items ?? []).map((it: any) => ({ saleItemId: it.saleItemId, qtyMilli: qOf(it) ?? 0 })).filter((x: any) => x.qtyMilli > 0);
    if (!items.length) return toast(t('Chọn số lượng giao'), 'error');
    setBusy(true);
    try {
      const r = await api.post<{ id: string }>('/deliveries', {
        saleId,
        vehicleId: vehicleId || null,
        driverId: driverId || null,
        address: address ?? p?.address,
        distanceKmMilli: kmMilli,
        feeMode: mode,
        rateMinor: rateV,
        loadingFeeMinor: loading ?? 0,
        tripCostMinor: tripCost ?? 0,
        note: note || null,
        items,
      });
      toast(t('Đã lập phiếu giao'));
      void qc.invalidateQueries({ queryKey: ['deliveries'] });
      void qc.invalidateQueries({ queryKey: ['sales'] });
      onCreated(r.id);
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={p ? t('Lập phiếu giao cho đơn {no}', { no: p.invoiceNo }) : t('Lập phiếu giao')}
      footer={
        can('delivery.manage') && (
          <Button loading={busy} onClick={() => void save()}>
            {t('Lập phiếu giao')}
          </Button>
        )
      }
    >
      {p && (
        <div className="space-y-4">
          <div className="text-sm text-slate-600">{[p.customerName, p.siteName].filter(Boolean).join(' · ')}</div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">{t('Hàng hóa')}</th>
                <th className="text-right">{t('Đặt')}</th>
                <th className="text-right">{t('Đã giao')}</th>
                <th className="text-right">{t('Đã lên phiếu')}</th>
                <th className="w-36 text-right">{t('Giao chuyến này')}</th>
              </tr>
            </thead>
            <tbody>
              {p.items.map((it: any) => (
                <tr key={it.saleItemId} className="border-t border-slate-100">
                  <td className="py-2">
                    {it.name} <span className="text-xs text-slate-500">({it.unitName})</span>
                  </td>
                  <td className="text-right tabular">{qty(it.qtyMilli)}</td>
                  <td className="text-right tabular">{qty(it.deliveredQtyMilli)}</td>
                  <td className="text-right tabular">{qty(it.plannedQtyMilli)}</td>
                  <td className="py-1 pl-2">
                    <QtyInput value={qOf(it)} onChange={(v) => setQtys({ ...qtys, [it.saleItemId]: v })} />
                    <div className="text-right text-xs text-slate-400">{t('tối đa {n}', { n: qty(it.availableQtyMilli) })}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label={t('Địa chỉ giao')} className="md:col-span-3">
              <Input value={address ?? p.address ?? ''} onChange={(e) => setAddress(e.target.value)} />
            </Field>
            <Field label={t('Xe')}>
              <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                <option value="">{t('— Chưa chọn —')}</option>
                {vehicles.data
                  ?.filter((v) => v.active)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate} · {v.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label={t('Tài xế')}>
              <Select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                <option value="">{t('— Chưa chọn —')}</option>
                {drivers.data
                  ?.filter((d) => d.active)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label={t('Khoảng cách (km)')}>
              <Input inputMode="decimal" value={kmStr} onChange={(e) => setKm(e.target.value)} />
            </Field>
            <Field label={t('Tính phí vận chuyển')}>
              <Select value={mode} onChange={(e) => setFeeMode(e.target.value as FeeMode)}>
                {(['per_km', 'per_trip', 'free'] as const).map((m) => (
                  <option key={m} value={m}>
                    {feeModeLabel(m)}
                  </option>
                ))}
              </Select>
            </Field>
            {mode !== 'free' && (
              <Field label={mode === 'per_km' ? t('Đơn giá / km') : t('Đơn giá / chuyến')}>
                <MoneyInput value={rateV} onChange={setRate} />
              </Field>
            )}
            <Field label={t('Phí bốc xếp')}>
              <MoneyInput value={loading} onChange={setLoading} />
            </Field>
            <Field label={t('Chi phí giao (xăng, tài xế…)')} hint={t('Để tính lãi giao hàng, không thu của khách')}>
              <MoneyInput value={tripCost} onChange={setTripCost} />
            </Field>
            <Field label={t('Ghi chú')} className="md:col-span-2">
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <Alert kind="info">
            {t('Phí thu của khách: vận chuyển {fee} + bốc xếp {loading} = {total}. Ghi vào công nợ khách (theo điểm giao) khi xác nhận đã giao.', {
              fee: money(fee),
              loading: money(loading ?? 0),
              total: money(fee + (loading ?? 0)),
            })}
          </Alert>
        </div>
      )}
    </Modal>
  );
}

export function DeliveryDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['delivery', id], queryFn: () => api.get<any>(`/deliveries/${id}`) });
  const d = q.data;
  const [confirming, setConfirming] = useState(false);
  const [got, setGot] = useState<Record<string, number | null>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [receiver, setReceiver] = useState('');
  const [phone, setPhone] = useState('');
  const [signed, setSigned] = useState(true);
  const [tripCost, setTripCost] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [shellIn, setShellIn] = useState<Record<string, { empties: number | null; broken: number | null; deposit: number | null }>>({});
  const [collect, setCollect] = useState<number | null>(0);
  const [collectMethod, setCollectMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const refresh = () => {
    for (const k of ['delivery', 'deliveries', 'sales', 'sale', 'trip', 'trips', 'shells', 'customer']) void qc.invalidateQueries({ queryKey: [k] });
  };
  /** Số bình đầy đang nhập giao của một loại bình có vỏ (để gợi ý số vỏ rỗng thu về). */
  const fullOf = (variantId: string) =>
    (d?.items ?? [])
      .filter((i: any) => i.returnable && i.variantId === variantId)
      .reduce((s: number, i: any) => s + Math.round((((i.id in got ? got[i.id] : i.plannedQtyMilli) ?? 0) * i.factorMilli) / 1_000_000), 0);
  const shellOf = (sh: any) => {
    const cur = shellIn[sh.variantId];
    const full = fullOf(sh.variantId);
    return {
      empties: cur?.empties ?? Math.min(full, sh.heldQty),
      broken: cur?.broken ?? 0,
      deposit: cur?.deposit ?? 0,
    };
  };
  const confirm = async () => {
    setBusy(true);
    try {
      await api.post(`/deliveries/${id}/confirm`, {
        receiverName: receiver,
        receiverPhone: phone || null,
        signed,
        tripCostMinor: tripCost ?? undefined,
        items: d.items.map((i: any) => ({ deliveryItemId: i.id, deliveredQtyMilli: (i.id in got ? got[i.id] : i.plannedQtyMilli) ?? 0, note: notes[i.id] || null })),
        collect: collect ? { amountMinor: collect, method: collectMethod } : undefined,
        shells: (d.shells ?? []).map((sh: any) => {
          const v = shellOf(sh);
          return { variantId: sh.variantId, emptiesCollected: v.empties ?? 0, brokenExchanged: v.broken ?? 0, depositQty: v.deposit ?? 0 };
        }),
      });
      toast(t('Đã xác nhận giao hàng'));
      setConfirming(false);
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const cancel = async () => {
    const reason = cancelReason ?? '';
    if (reason.trim().length < 3) return toast(t('Nhập lý do hủy (ít nhất 3 ký tự)'), 'error');
    try {
      await api.post(`/deliveries/${id}/cancel`, { reason });
      setCancelReason(null);
      toast(t('Đã hủy phiếu giao'));
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={d ? `${t('Phiếu giao')} ${d.docNo}` : t('Phiếu giao')}
      footer={
        d && (
          <>
            <Button variant="outline" onClick={() => void printUrl(`/print/delivery/${id}`)}>
              <Printer size={16} /> {t('In phiếu giao')}
            </Button>
            {d.status === 'planned' && can('delivery.manage') && !confirming && (
              <>
                {cancelReason === null ? (
                  <Button variant="ghost" onClick={() => setCancelReason('')}>
                    {t('Hủy phiếu')}
                  </Button>
                ) : (
                  <>
                    <Input className="w-56" autoFocus placeholder={t('Lý do hủy phiếu giao')} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                    <Button variant="danger" onClick={() => void cancel()}>
                      {t('Xác nhận hủy')}
                    </Button>
                  </>
                )}
                <Button onClick={() => setConfirming(true)}>{t('Xác nhận đã giao')}</Button>
              </>
            )}
            {confirming && (
              <Button loading={busy} disabled={!receiver.trim()} onClick={() => void confirm()}>
                {t('Lưu xác nhận')}
              </Button>
            )}
          </>
        )
      }
    >
      {d && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            <Badge color={STATUS[d.status]?.color}>{t(STATUS[d.status]?.label ?? d.status)}</Badge>
            {d.signed && <Badge color="green">{t('Đã ký nhận')}</Badge>}
            {d.tripDocNo && <Badge color="blue">{t('Chuyến {no}', { no: d.tripDocNo })}</Badge>}
          </div>
          <div className="grid gap-1 md:grid-cols-2">
            <div>
              {t('Đơn bán')}: <b>{d.invoiceNo}</b> · {d.customerName}
            </div>
            <div>{d.siteName && `${t('Điểm giao')}: ${d.siteName}`}</div>
            <div className="md:col-span-2">
              {t('Địa chỉ')}: {d.address}
            </div>
            <div>
              {t('Xe')}: {d.vehicle ?? '—'} · {t('Tài xế')}: {d.driverName ?? '—'}
            </div>
            <div>
              {feeModeLabel(d.feeMode)} · {t('Phí vận chuyển')} {money(d.shipFeeMinor)} · {t('Bốc xếp')} {money(d.loadingFeeMinor)}
            </div>
            {d.status === 'delivered' && (
              <>
                <div>
                  {t('Giao lúc')} {dt(d.deliveredAt)} · {t('Người nhận')}: {d.receiverName} {d.receiverPhone ?? ''}
                </div>
                <div>
                  {d.collectedMinor > 0 ? (
                    <>
                      {t('Thu tại chỗ')} <b>{money(d.collectedMinor)}</b> ({t(d.collectMethod === 'bank_transfer' ? 'Chuyển khoản' : 'Tiền mặt')})
                    </>
                  ) : (
                    t('Ghi công nợ, không thu tại chỗ')
                  )}
                </div>
              </>
            )}
            {d.cancelReason && <div className="text-red-600">{t('Lý do hủy: {reason}', { reason: d.cancelReason })}</div>}
          </div>
          <table className="w-full">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">{t('Hàng hóa')}</th>
                <th className="text-right">{t('SL giao')}</th>
                <th className="text-right">{t('Quy về đơn vị gốc')}</th>
                <th className="pr-3 text-right">{t('Thực giao')}</th>
                <th className="pl-3">{t('Ghi chú')}</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i: any) => (
                <tr key={i.id} className="border-t border-slate-100">
                  <td className="py-2">
                    {i.name} <span className="text-xs text-slate-500">({i.unitName})</span>
                  </td>
                  <td className="text-right tabular">{qty(i.plannedQtyMilli)}</td>
                  <td className="text-right tabular text-slate-500">
                    {qty(i.baseQtyMilli)} {i.baseUnitName}
                  </td>
                  <td className="w-32 pl-2 pr-3 text-right">
                    {confirming ? <QtyInput value={i.id in got ? got[i.id]! : i.plannedQtyMilli} onChange={(v) => setGot({ ...got, [i.id]: v })} /> : i.deliveredQtyMilli !== null ? qty(i.deliveredQtyMilli) : ''}
                  </td>
                  <td className="pl-3">{confirming ? <Input placeholder={t('thiếu / bể…')} value={notes[i.id] ?? ''} onChange={(e) => setNotes({ ...notes, [i.id]: e.target.value })} /> : (i.note ?? '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(d.shells ?? []).length > 0 && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-3" data-tour="delivery-shells">
              <div className="mb-2 font-semibold">{t('Vỏ bình')}</div>
              <table className="w-full">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1">{t('Loại bình')}</th>
                    <th className="text-right">{t('Khách đang giữ')}</th>
                    <th className="text-right">{t('Đã cọc')}</th>
                    <th className="text-right">{t('Vỏ rỗng thu')}</th>
                    <th className="text-right">{t('Đổi bình hỏng')}</th>
                    <th className="text-right">{t('Cọc thêm')}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.shells.map((sh: any) => {
                    const v = shellOf(sh);
                    const set = (patch: Partial<typeof v>) => setShellIn({ ...shellIn, [sh.variantId]: { ...v, ...patch } });
                    return (
                      <tr key={sh.variantId} className="border-t border-sky-100">
                        <td className="py-2">{sh.productName}</td>
                        <td className="text-right tabular">{sh.heldQty}</td>
                        <td className="text-right tabular">{sh.depositQty}</td>
                        <td className="w-28 pl-2 text-right">{confirming ? <QtyInput allowDecimal={false} value={v.empties * 1000} onChange={(x) => set({ empties: x === null ? 0 : Math.round(x / 1000) })} /> : sh.emptiesCollected}</td>
                        <td className="w-28 pl-2 text-right">{confirming ? <QtyInput allowDecimal={false} value={v.broken * 1000} onChange={(x) => set({ broken: x === null ? 0 : Math.round(x / 1000) })} /> : sh.brokenExchanged}</td>
                        <td className="w-28 pl-2 text-right">
                          {confirming ? <QtyInput allowDecimal={false} value={v.deposit * 1000} onChange={(x) => set({ deposit: x === null ? 0 : Math.round(x / 1000) })} /> : sh.depositQtyRecorded ? `${sh.depositQtyRecorded} (${money(sh.depositMinorRecorded)})` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {confirming && <div className="mt-2 text-xs text-slate-600">{t('Vỏ khách giữ sau khi giao = đang giữ + bình đầy giao - vỏ rỗng thu. Đổi bình hỏng: khách trả bình hỏng, nhận bình mới không tính tiền.')}</div>}
            </div>
          )}
          {confirming && d.customerId && (
            <div className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 md:grid-cols-3" data-tour="delivery-collect">
              <Field label={t('Thu tiền tại chỗ')} hint={t('Khách đang nợ {amount}. Để 0 nếu ghi công nợ tháng.', { amount: money(d.customerDebtMinor) })}>
                <MoneyInput value={collect} onChange={setCollect} />
              </Field>
              <Field label={t('Hình thức')}>
                <Select value={collectMethod} onChange={(e) => setCollectMethod(e.target.value as any)}>
                  <option value="cash">{t('Tiền mặt')}</option>
                  <option value="bank_transfer">{t('Chuyển khoản')}</option>
                </Select>
              </Field>
              <div className="flex items-end">
                <Button size="sm" variant="outline" onClick={() => setCollect(d.customerDebtMinor)}>
                  {t('Thu hết nợ')}
                </Button>
              </div>
              {d.tripId && <div className="text-xs text-slate-600 md:col-span-3">{t('Phiếu thuộc chuyến: tiền tài xế giữ, nộp và ghi phiếu thu khi đối soát chuyến.')}</div>}
            </div>
          )}
          {confirming && (
            <div className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-3">
              <Field label={t('Người nhận hàng *')}>
                <Input autoFocus value={receiver} onChange={(e) => setReceiver(e.target.value)} />
              </Field>
              <Field label={t('SĐT người nhận')}>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <Field label={t('Chi phí giao thực tế')}>
                <MoneyInput value={tripCost ?? d.tripCostMinor} onChange={setTripCost} />
              </Field>
              <div className="md:col-span-3">
                <Checkbox checked={signed} onChange={setSigned} label={t('Khách đã ký nhận trên phiếu giao')} />
              </div>
              <div className="text-xs text-slate-500 md:col-span-3">{t('Giao thiếu: phần còn lại vẫn chờ giao chuyến sau hoặc hủy phần chưa giao ở đơn bán. Khách vắng: hủy phiếu giao.')}</div>
            </div>
          )}
          {d.note && <Textarea rows={1} value={d.note} readOnly />}
        </div>
      )}
    </Modal>
  );
}
