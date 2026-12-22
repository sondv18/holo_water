// SPDX-License-Identifier: GPL-3.0-or-later
// Chuyến giao: phân tài xế, gom đơn theo tuyến, xuất bình đầy lên xe, xác nhận từng điểm giao,
// đối soát cuối chuyến (bình đầy mang về, vỏ rỗng, vỏ hỏng, tiền tài xế nộp) (BR-41 .. BR-45).
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Printer, Truck } from 'lucide-react';
import { tripLineDiff } from '@water/shared';
import { api, errMsg } from '../lib/api.ts';
import { dt, money, qty, todayIso, dIso } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Select, Table, Tabs, Textarea } from '../components/ui.tsx';
import { DeliveryDialog } from './Deliveries.tsx';

const STATUS: Record<string, { label: string; color: 'amber' | 'green' | 'slate' }> = {
  open: { label: 'Đang chạy', color: 'amber' },
  settled: { label: 'Đã đối soát', color: 'green' },
  cancelled: { label: 'Đã hủy', color: 'slate' },
};

/** Ô nhập số nguyên (số bình). */
function IntInput({ value, onChange, className }: { value: number; onChange: (v: number) => void; className?: string }) {
  return <Input className={className ?? 'w-20 text-right'} inputMode="numeric" value={String(value)} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)} />;
}

export default function Trips() {
  const can = useApp((s) => s.can);
  const [tab, setTab] = useState<'open' | 'settled' | 'cancelled'>('open');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ['trips', tab, q], queryFn: () => api.get<any[]>(`/trips?status=${tab}&q=${encodeURIComponent(q)}`) });
  return (
    <div>
      <PageHeader
        title={t('Chuyến giao')}
        actions={
          can('trips.manage') && (
            <Button data-tour="trips-add" onClick={() => setCreating(true)}>
              <Plus size={16} /> {t('Lập chuyến giao')}
            </Button>
          )
        }
      >
        {t('Mỗi chuyến: một tài xế chở bình đầy đi giao theo tuyến, về đối soát bình, vỏ và tiền.')}
      </PageHeader>
      <div data-tour="trips-tabs">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'open', label: t('Đang chạy') },
            { value: 'settled', label: t('Đã đối soát') },
            { value: 'cancelled', label: t('Đã hủy') },
          ]}
        />
      </div>
      <Input className="mb-3 w-72" placeholder={t('Tìm số chuyến, tài xế, tuyến…')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div data-tour="trips-list">
        <Table
          rows={list.data ?? []}
          rowKey={(r) => r.id}
          onRow={(r) => setOpen(r.id)}
          empty={tab === 'open' ? t('Chưa có chuyến đang chạy. Bấm Lập chuyến giao để xếp đơn cho tài xế.') : t('Chưa có dữ liệu')}
          columns={[
            { key: 'no', header: t('Chuyến'), primary: true, render: (r) => <span className="font-mono">{r.docNo}</span> },
            { key: 'd', header: t('Ngày'), render: (r) => dIso(r.date) },
            { key: 'rt', header: t('Tuyến'), render: (r) => r.routeName ?? '' },
            { key: 'dr', header: t('Tài xế / xe'), render: (r) => [r.driverName, r.plate].filter(Boolean).join(' · ') },
            { key: 'n', header: t('Điểm giao'), align: 'right', render: (r) => `${r.delivered}/${r.deliveries}` },
            { key: 'l', header: t('Bình xuất'), align: 'right', render: (r) => r.loadedQty },
            { key: 'c', header: t('Tiền nộp'), align: 'right', render: (r) => (r.cashSubmittedMinor !== null ? money(r.cashSubmittedMinor) : '') },
            {
              key: 'diff',
              header: t('Lệch'),
              align: 'right',
              render: (r) => (r.cashDiffMinor ? <span className={r.cashDiffMinor < 0 ? 'font-semibold text-red-600' : 'text-emerald-700'}>{money(r.cashDiffMinor)}</span> : ''),
            },
            { key: 's', header: t('Trạng thái'), render: (r) => <Badge color={STATUS[r.status]?.color}>{t(STATUS[r.status]?.label ?? r.status)}</Badge> },
          ]}
        />
      </div>
      {creating && (
        <CreateTripDialog
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setOpen(id);
          }}
        />
      )}
      {open && <TripDialog id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CreateTripDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(todayIso());
  const [routeId, setRouteId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<any[]>('/routes') });
  const drivers = useQuery({ queryKey: ['drivers'], queryFn: () => api.get<any[]>('/drivers') });
  const vehicles = useQuery({ queryKey: ['vehicles'], queryFn: () => api.get<any[]>('/vehicles') });
  const cands = useQuery({ queryKey: ['trips', 'candidates', routeId, date], queryFn: () => api.get<any[]>(`/trips/candidates?routeId=${routeId}&date=${date}`) });
  const rows = cands.data ?? [];
  const sel = picked ?? new Set(rows.map((r) => r.id));
  const pickRoute = (id: string) => {
    setRouteId(id);
    setPicked(null);
    const r = routes.data?.find((x) => x.id === id);
    if (r?.driverId) setDriverId(r.driverId);
    if (r?.vehicleId) setVehicleId(r.vehicleId);
  };
  const total = rows.filter((r) => sel.has(r.id)).reduce((s, r) => s + r.totalMinor, 0);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ id: string }>('/trips', {
        date,
        routeId: routeId && routeId !== 'none' ? routeId : null,
        driverId,
        vehicleId: vehicleId || null,
        note: note || null,
        saleIds: [...sel],
      });
      toast(t('Đã lập chuyến giao'));
      for (const k of ['trips', 'deliveries', 'sales']) void qc.invalidateQueries({ queryKey: [k] });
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
      title={t('Lập chuyến giao')}
      footer={
        <Button loading={busy} disabled={!driverId} onClick={() => void save()}>
          <Truck size={16} /> {t('Lập chuyến ({n} đơn)', { n: sel.size })}
        </Button>
      }
    >
      <div className="space-y-3 text-sm">
        <div className="grid gap-3 md:grid-cols-4">
          <Field label={t('Ngày giao')}>
            <Input type="date" value={date} onChange={(e) => (setDate(e.target.value), setPicked(null))} />
          </Field>
          <Field label={t('Tuyến')}>
            <Select value={routeId} onChange={(e) => pickRoute(e.target.value)}>
              <option value="">{t('Mọi tuyến')}</option>
              <option value="none">{t('Chưa xếp tuyến')}</option>
              {(routes.data ?? []).filter((r) => r.active).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Tài xế *')}>
            <Select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">{t('Chọn…')}</option>
              {(drivers.data ?? []).filter((d) => d.active).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Xe')}>
            <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">{t('— Chưa chọn —')}</option>
              {(vehicles.data ?? []).filter((v) => v.active).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} - {v.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('Ghi chú')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="flex items-center justify-between">
          <div className="font-semibold">{t('Đơn chờ giao')}</div>
          <div className="text-slate-500">
            {t('Đã chọn {n} đơn', { n: sel.size })} · {money(total)}
          </div>
        </div>
        <div className="max-h-[50vh] overflow-auto">
          <Table
            rows={rows}
            rowKey={(r) => r.id}
            empty={t('Không có đơn chờ giao. Tạo đơn theo lịch ở Lịch giao định kỳ hoặc bán hàng chọn giao hàng.')}
            columns={[
              {
                key: 'x',
                header: '',
                render: (r) => (
                  <Checkbox
                    checked={sel.has(r.id)}
                    onChange={(v) => {
                      const n = new Set(sel);
                      if (v) n.add(r.id);
                      else n.delete(r.id);
                      setPicked(n);
                    }}
                    label=""
                  />
                ),
              },
              {
                key: 'c',
                header: t('Khách / điểm giao'),
                primary: true,
                render: (r) => (
                  <div>
                    <div className="font-medium">{[r.customerName, r.siteName].filter(Boolean).join(' · ')}</div>
                    <div className="text-xs text-slate-500">{r.address ?? ''}</div>
                  </div>
                ),
              },
              { key: 'rt', header: t('Tuyến'), render: (r) => (r.routeName ? `${r.routeName} · ${r.routeSeq ?? ''}` : '') },
              { key: 'i', header: t('Hàng'), render: (r) => r.items.map((i: any) => `${qty(i.qtyMilli)} ${i.unit} ${i.name}`).join('; ') },
              { key: 'n', header: t('Đơn bán'), render: (r) => <span className="font-mono text-xs">{r.invoiceNo}</span> },
              { key: 't', header: t('Tổng tiền'), align: 'right', render: (r) => money(r.totalMinor) },
            ]}
          />
        </div>
        <div className="text-xs text-slate-500">{t('Số bình đầy xuất lên xe tự tính theo các đơn đã chọn; sửa được trong chuyến trước khi xe chạy.')}</div>
      </div>
    </Modal>
  );
}

function TripDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['trip', id], queryFn: () => api.get<any>(`/trips/${id}`) });
  const tr = q.data;
  const [tab, setTab] = useState<'deliveries' | 'loads' | 'settle'>('deliveries');
  const [openDelivery, setOpenDelivery] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string | null>(null);
  const refresh = () => {
    for (const k of ['trip', 'trips', 'deliveries', 'sales', 'shells', 'shift']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const detach = async (deliveryId: string) => {
    try {
      await api.post(`/trips/${id}/detach/${deliveryId}`, {});
      toast(t('Đã rút phiếu khỏi chuyến'));
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const cancel = async () => {
    if ((cancelReason ?? '').trim().length < 3) return toast(t('Nhập lý do hủy (ít nhất 3 ký tự)'), 'error');
    try {
      await api.post(`/trips/${id}/cancel`, { reason: cancelReason });
      toast(t('Đã hủy chuyến'));
      setCancelReason(null);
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
      title={tr ? `${t('Chuyến giao')} ${tr.docNo}` : t('Chuyến giao')}
      footer={
        tr && (
          <>
            <Button variant="outline" onClick={() => void printUrl(`/print/trip/${id}`)}>
              <Printer size={16} /> {t('In phiếu chuyến')}
            </Button>
            {tr.status === 'open' && can('trips.manage') && (
              cancelReason === null ? (
                <Button variant="ghost" onClick={() => setCancelReason('')}>
                  {t('Hủy chuyến')}
                </Button>
              ) : (
                <>
                  <Input className="w-56" autoFocus placeholder={t('Lý do hủy chuyến')} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                  <Button variant="danger" onClick={() => void cancel()}>
                    {t('Xác nhận hủy')}
                  </Button>
                </>
              )
            )}
          </>
        )
      }
    >
      {tr && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge color={STATUS[tr.status]?.color}>{t(STATUS[tr.status]?.label ?? tr.status)}</Badge>
            <span>
              {dIso(tr.date)} · {tr.routeName ?? t('Không theo tuyến')} · {tr.driverName} {tr.driverPhone ?? ''} {tr.plate ? `· ${tr.plate}` : ''}
            </span>
          </div>
          <div className="grid gap-2 md:grid-cols-4">
            <MiniStat label={t('Thu tiền mặt')} value={money(tr.collectedCashMinor)} />
            <MiniStat label={t('Cọc vỏ tiền mặt')} value={money(tr.depositCashMinor)} />
            <MiniStat label={t('Tài xế phải nộp')} value={money(tr.expectedCashMinor)} strong />
            <MiniStat label={t('Chuyển khoản (không nộp)')} value={money(tr.collectedTransferMinor)} />
          </div>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'deliveries', label: t('Điểm giao ({n})', { n: tr.deliveries.length }) },
              { value: 'loads', label: t('Bình và vỏ') },
              { value: 'settle', label: tr.status === 'settled' ? t('Kết quả đối soát') : t('Đối soát cuối chuyến') },
            ]}
          />
          {tab === 'deliveries' && (
            <Table
              rows={tr.deliveries}
              rowKey={(r: any) => r.id}
              onRow={(r: any) => setOpenDelivery(r.id)}
              columns={[
                { key: 'no', header: t('Phiếu giao'), primary: true, render: (r: any) => <span className="font-mono">{r.docNo}</span> },
                {
                  key: 'c',
                  header: t('Khách / điểm giao'),
                  render: (r: any) => (
                    <div>
                      <div>{[r.customerName, r.siteName].filter(Boolean).join(' · ')}</div>
                      <div className="text-xs text-slate-500">{r.address}</div>
                    </div>
                  ),
                },
                { key: 't', header: t('Tiền đơn'), align: 'right', render: (r: any) => money(r.orderTotalMinor) },
                { key: 'sh', header: t('Vỏ thu'), align: 'right', render: (r: any) => (r.status === 'delivered' ? `${r.emptiesCollected}${r.brokenExchanged ? ` (+${r.brokenExchanged} ${t('hỏng')})` : ''}` : '') },
                { key: 'col', header: t('Thu tại chỗ'), align: 'right', render: (r: any) => (r.collectedMinor ? `${money(r.collectedMinor)}${r.collectMethod === 'bank_transfer' ? ' (CK)' : ''}` : '') },
                {
                  key: 's',
                  header: t('Trạng thái'),
                  render: (r: any) => (
                    <div className="flex items-center gap-1">
                      <Badge color={r.status === 'delivered' ? 'green' : r.status === 'planned' ? 'amber' : 'slate'}>{t(r.status === 'delivered' ? 'Đã giao' : r.status === 'planned' ? 'Chờ giao' : 'Đã hủy')}</Badge>
                      {r.status === 'planned' && tr.status === 'open' && can('trips.manage') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            void detach(r.id);
                          }}
                        >
                          {t('Rút khỏi chuyến')}
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          )}
          {tab === 'loads' && <LoadsTab trip={tr} onSaved={refresh} />}
          {tab === 'settle' && <SettleTab trip={tr} onSaved={refresh} />}
        </div>
      )}
      {openDelivery && (
        <DeliveryDialog
          id={openDelivery}
          onClose={() => {
            setOpenDelivery(null);
            refresh();
          }}
        />
      )}
    </Modal>
  );
}

function MiniStat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={strong ? 'text-lg font-bold' : 'font-semibold'}>{value}</div>
    </div>
  );
}

function LoadsTab({ trip, onSaved }: { trip: any; onSaved: () => void }) {
  const can = useApp((s) => s.can);
  const [edit, setEdit] = useState<Record<string, number> | null>(null);
  const editable = trip.status === 'open' && can('trips.manage');
  const save = async () => {
    try {
      await api.put(`/trips/${trip.id}/loads`, { loads: trip.lines.map((l: any) => ({ variantId: l.variantId, qty: edit![l.variantId] ?? l.loadedQty })) });
      toast(t('Đã lưu số bình xuất'));
      setEdit(null);
      onSaved();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <div className="space-y-2">
      <table className="w-full">
        <thead className="text-left text-xs text-slate-500">
          <tr>
            <th className="py-1">{t('Hàng')}</th>
            <th className="text-right">{t('Xuất lên xe')}</th>
            <th className="text-right">{t('Đã giao')}</th>
            <th className="text-right">{t('Vỏ rỗng đã thu')}</th>
            <th className="text-right">{t('Vỏ hỏng đổi')}</th>
          </tr>
        </thead>
        <tbody>
          {trip.lines.map((l: any) => (
            <tr key={l.variantId} className="border-t border-slate-100">
              <td className="py-2">
                {l.productName} <span className="text-xs text-slate-500">({l.unitName})</span> {l.returnable && <Badge color="blue">{t('Có vỏ')}</Badge>}
              </td>
              <td className="text-right tabular">{edit ? <IntInput value={edit[l.variantId] ?? l.loadedQty} onChange={(v) => setEdit({ ...edit, [l.variantId]: v })} /> : l.loadedQty}</td>
              <td className="text-right tabular">{l.deliveredQty}</td>
              <td className="text-right tabular">{l.returnable ? l.emptiesRecorded : ''}</td>
              <td className="text-right tabular">{l.returnable ? l.brokenRecorded : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="flex justify-end gap-2">
          {edit ? (
            <>
              <Button variant="outline" onClick={() => setEdit(null)}>
                {t('Bỏ qua')}
              </Button>
              <Button onClick={() => void save()}>{t('Lưu số bình xuất')}</Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => setEdit({})}>
              {t('Sửa số bình xuất')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Một ô đếm khi đối soát: số dự kiến / ghi nhận, số đếm thực tế, lệch. */
function CountBox(p: { label: string; refLabel: string; refValue: number; value: number; settled: boolean; diff: ReactNode; onChange: (v: number) => void }) {
  return (
    <div className="rounded-md bg-slate-50 p-2">
      <div className="mb-1 text-xs font-semibold text-slate-500">{p.label}</div>
      <div className="flex items-center gap-2 text-sm">
        <span className="whitespace-nowrap text-slate-500">
          {p.refLabel} <b className="tabular text-slate-800">{p.refValue}</b>
        </span>
        <span className="ml-auto whitespace-nowrap text-slate-500">{t('Đếm')}</span>
        {p.settled ? <b className="tabular">{p.value}</b> : <div className="w-20"><IntInput className="text-right" value={p.value} onChange={p.onChange} /></div>}
        <span className="w-10 whitespace-nowrap text-right" title={t('Lệch')}>
          {p.diff}
        </span>
      </div>
    </div>
  );
}

function SettleTab({ trip, onSaved }: { trip: any; onSaved: () => void }) {
  const can = useApp((s) => s.can);
  const [counts, setCounts] = useState<Record<string, { returnedFull: number; returnedEmpties: number; returnedBroken: number }>>({});
  const [cash, setCash] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const settled = trip.status === 'settled';
  const planned = trip.deliveries.filter((d: any) => d.status === 'planned').length;
  const countOf = (l: any) =>
    settled
      ? { returnedFull: l.returnedFull ?? 0, returnedEmpties: l.returnedEmpties ?? 0, returnedBroken: l.returnedBroken ?? 0 }
      : (counts[l.variantId] ?? { returnedFull: Math.max(0, l.loadedQty - l.deliveredQty), returnedEmpties: l.emptiesRecorded, returnedBroken: l.brokenRecorded });
  const rows = trip.lines.map((l: any) => {
    const c = countOf(l);
    const diff = tripLineDiff({
      variantId: l.variantId,
      loadedFull: l.loadedQty,
      deliveredFull: l.deliveredQty,
      emptiesRecorded: l.emptiesRecorded,
      brokenRecorded: l.brokenRecorded,
      ...c,
    });
    return { l, c, diff };
  });
  const cashV = settled ? trip.cashSubmittedMinor : (cash ?? trip.expectedCashMinor);
  const cashDiff = (cashV ?? 0) - trip.expectedCashMinor;
  const anyDiff = cashDiff !== 0 || rows.some((r: any) => r.diff.fullDiff !== 0 || (r.l.returnable && (r.diff.emptiesDiff !== 0 || r.diff.brokenDiff !== 0)));
  const set = (v: string, patch: any, l: any) => setCounts({ ...counts, [v]: { ...countOf(l), ...patch } });
  const save = async () => {
    setBusy(true);
    try {
      await api.post(`/trips/${trip.id}/settle`, {
        cashSubmittedMinor: cashV ?? 0,
        note: note || null,
        counts: rows.map((r: any) => ({ variantId: r.l.variantId, ...r.c })),
      });
      toast(t('Đã đối soát chuyến'));
      onSaved();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const diffCell = (n: number) => (n === 0 ? <span className="text-slate-400">0</span> : <span className={n < 0 ? 'font-semibold text-red-600' : 'font-semibold text-amber-700'}>{n > 0 ? `+${n}` : n}</span>);
  return (
    <div className="space-y-3" data-tour="trip-settle">
      {!settled && planned > 0 && <Alert kind="warn">{t('Còn {n} phiếu giao chưa xác nhận: xác nhận số thực giao, hủy phiếu (khách vắng) hoặc rút khỏi chuyến trước khi đối soát.', { n: planned })}</Alert>}
      <div className="space-y-2">
        {rows.map(({ l, c, diff }: any) => (
          <div key={l.variantId} className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 font-medium">{l.productName}</div>
            <div className="grid gap-2 sm:grid-cols-3">
              <CountBox
                label={t('Bình đầy mang về')}
                refLabel={t('Dự kiến')}
                refValue={diff.expectedFullBack}
                value={c.returnedFull}
                settled={settled}
                diff={diffCell(diff.fullDiff)}
                onChange={(v) => set(l.variantId, { returnedFull: v }, l)}
              />
              {l.returnable && (
                <CountBox
                  label={t('Vỏ rỗng')}
                  refLabel={t('Ghi nhận')}
                  refValue={l.emptiesRecorded}
                  value={c.returnedEmpties}
                  settled={settled}
                  diff={diffCell(diff.emptiesDiff)}
                  onChange={(v) => set(l.variantId, { returnedEmpties: v }, l)}
                />
              )}
              {l.returnable && (
                <CountBox
                  label={t('Vỏ hỏng')}
                  refLabel={t('Ghi nhận')}
                  refValue={l.brokenRecorded}
                  value={c.returnedBroken}
                  settled={settled}
                  diff={diffCell(diff.brokenDiff)}
                  onChange={(v) => set(l.variantId, { returnedBroken: v }, l)}
                />
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={t('Tài xế phải nộp')}>
          <Input value={money(trip.expectedCashMinor)} disabled />
        </Field>
        <Field label={t('Tiền mặt thực nộp')}>{settled ? <Input value={money(trip.cashSubmittedMinor)} disabled /> : <MoneyInput value={cashV} onChange={setCash} />}</Field>
        <Field label={t('Lệch tiền')}>
          <div className={`py-2 font-semibold ${cashDiff < 0 ? 'text-red-600' : cashDiff > 0 ? 'text-amber-700' : ''}`}>{money(cashDiff)}</div>
        </Field>
      </div>
      {settled ? (
        <div className="text-slate-600">
          {t('Đối soát lúc {at} bởi {by}', { at: dt(trip.settledAt), by: trip.settledBy ?? '' })}
          {trip.settleNote ? ` · ${trip.settleNote}` : ''}
        </div>
      ) : (
        trip.status === 'open' &&
        can('trips.settle') && (
          <>
            <Field label={anyDiff ? t('Lý do chênh lệch *') : t('Ghi chú')}>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={anyDiff ? t('VD: bể 1 bình khi bốc dỡ, khách trả thiếu 2 vỏ hẹn lần sau') : ''} />
            </Field>
            <div className="text-xs text-slate-500">{t('Khi lưu: vỏ rỗng, vỏ hỏng vào kho theo số đếm; bình đầy thiếu trừ tồn kho; tiền thu tại chỗ ghi phiếu thu nợ vào ca đang mở.')}</div>
            <div className="flex justify-end">
              <Button loading={busy} disabled={planned > 0 || (anyDiff && note.trim().length < 3)} onClick={() => void save()}>
                {t('Lưu đối soát')}
              </Button>
            </div>
          </>
        )
      )}
    </div>
  );
}
