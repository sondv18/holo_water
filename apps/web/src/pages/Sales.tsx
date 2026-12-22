// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Truck, Undo2 } from 'lucide-react';
import { formatQty, netAmountFor, parseQty, remainingQty, returnableQty } from '@water/shared';
import { api, errMsg, newIdemKey } from '../lib/api.ts';
import { deliveryStatusLabel, dt, money, qty, METHOD_LABEL } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { printSale } from '../lib/print.ts';
import { toast, useApp } from '../lib/store.ts';
import { CreateDeliveryDialog, DeliveryDialog } from './Deliveries.tsx';
import { DateRange, rangeQs, todayRange, type Range } from '../components/DateRange.tsx';
import { Alert, Badge, Button, Field, Input, Modal, PageHeader, Pager, Select, Table, Textarea } from '../components/ui.tsx';

export default function Sales() {
  const [range, setRange] = useState<Range>(todayRange());
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['sales', range, q, status, offset],
    queryFn: () => api.get<{ items: any[]; total: number }>(`/sales?${rangeQs(range)}&q=${encodeURIComponent(q)}&status=${status}&limit=50&offset=${offset}`),
  });
  return (
    <div>
      <PageHeader title={t('Đơn đã bán')} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <DateRange
          value={range}
          onChange={(r) => {
            setRange(r);
            setOffset(0);
          }}
        />
        <Input className="w-56" placeholder={t('Số phiếu, tên/SĐT khách…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('Tất cả')}</option>
          <option value="completed">{t('Hoàn thành')}</option>
          <option value="voided">{t('Đã hủy')}</option>
        </Select>
      </div>
      <div data-tour="sales-list">
      <Table
        rows={list.data?.items ?? []}
        rowKey={(r) => r.id}
        onRow={(r) => setOpenId(r.id)}
        columns={[
          { key: 'no', header: t('Số phiếu'), render: (r) => <span className="font-mono">{r.invoiceNo}</span> },
          { key: 't', header: t('Thời gian'), render: (r) => dt(r.soldAt) },
          { key: 'c', header: t('Khách hàng'), render: (r) => (
              <div>
                {r.customerName ?? t('Khách lẻ')}
                {r.siteName && <div className="text-xs text-slate-500">{r.siteName}</div>}
              </div>
            ) },
          { key: 'g', header: t('Giao hàng'), render: (r) => (r.fulfillment === 'delivery' ? <Badge color={r.deliveryStatus === 'done' ? 'green' : 'amber'}>{deliveryStatusLabel(r.deliveryStatus)}</Badge> : '') },
          { key: 'u', header: t('Thu ngân'), render: (r) => r.cashierName },
          { key: 'd', header: t('Ghi nợ'), align: 'right', render: (r) => (r.debtMinor ? money(r.debtMinor) : '') },
          { key: 's', header: t('Tổng tiền'), align: 'right', render: (r) => <b>{money(r.totalMinor)}</b> },
          { key: 'st', header: '', render: (r) => (r.status === 'voided' ? <Badge color="red">{t('Đã hủy')}</Badge> : <Badge color="green">{t('Hoàn thành')}</Badge>) },
        ]}
      />
      </div>
      <Pager total={list.data?.total ?? 0} limit={50} offset={offset} onChange={setOffset} />
      {openId && <SaleDetail id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export function SaleDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const s = useQuery({ queryKey: ['sale', id], queryFn: () => api.get(`/sales/${id}`) });
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deliveryId, setDeliveryId] = useState<string | null>(null);
  const [returning, setReturning] = useState<'return' | 'cancel' | null>(null);
  const can = useApp((x) => x.can);
  const isDelivery = s.data?.fulfillment === 'delivery';
  const deliveries = useQuery({ queryKey: ['deliveries', 'sale', id], queryFn: () => api.get<any[]>(`/deliveries?saleId=${id}`), enabled: isDelivery });
  const returns = useQuery({ queryKey: ['returns', id], queryFn: () => api.get<any[]>(`/sales/${id}/returns`), enabled: !!s.data });
  const d = s.data;
  const lines = (d?.items ?? []) as any[];
  const anyRemaining = isDelivery && lines.some((i) => remainingQty(i) > 0);
  const anyReturnable = lines.some((i) => returnableQty(i, d?.fulfillment ?? 'pickup') > 0);
  const doVoid = async () => {
    setBusy(true);
    try {
      await api.post(`/sales/${id}/void`, { reason });
      toast(t('Đã hủy đơn, hàng đã được hoàn về kho'));
      setVoiding(false);
      void qc.invalidateQueries({ queryKey: ['sale', id] });
      void qc.invalidateQueries({ queryKey: ['sales'] });
      void qc.invalidateQueries({ queryKey: ['shift-current'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={d ? `${t('Đơn')} ${d.invoiceNo}` : t('Đơn hàng')}
      footer={
        d && (
          <>
            {d.status === 'completed' && isDelivery && anyRemaining && can('delivery.manage') && (
              <Button onClick={() => setCreating(true)}>
                <Truck size={16} /> {t('Lập phiếu giao')}
              </Button>
            )}
            {d.status === 'completed' && isDelivery && anyRemaining && (
              <Button variant="outline" onClick={() => setReturning('cancel')}>
                {t('Hủy phần chưa giao')}
              </Button>
            )}
            {d.status === 'completed' && anyReturnable && (
              <Button variant="outline" onClick={() => setReturning('return')}>
                <Undo2 size={16} /> {t('Trả hàng')}
              </Button>
            )}
            {d.status === 'completed' && !lines.some((i) => i.deliveredQtyMilli > 0) && !(returns.data?.length ?? 0) && (
              <Button variant="danger" onClick={() => setVoiding(true)}>
                {t('Hủy đơn')}
              </Button>
            )}
            <Button variant="outline" onClick={() => void printSale(id, true)}>
              <Printer size={16} /> {t('In lại')}
            </Button>
          </>
        )
      }
    >
      {d && (
        <div className="space-y-3 text-sm">
          {d.status === 'voided' && (
            <Alert kind="error">
              {t('Đã hủy lúc {time} bởi {user}. Lý do: {reason}', { time: dt(d.voidedAt), user: d.voidedBy ?? '', reason: d.voidReason ?? '' })}
            </Alert>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              {t('Thời gian')}: {dt(d.soldAt)}
            </div>
            <div>
              {t('Thu ngân')}: {d.cashierName}
            </div>
            <div>
              {t('Khách')}: {d.customerName ?? t('Khách lẻ')}
            </div>
            <div>
              {t('Mã CK')}: {d.transferRef}
            </div>
            {d.siteName && (
              <div>
                {t('Điểm giao')}: {d.siteName}
              </div>
            )}
            {isDelivery && (
              <div>
                {t('Giao hàng')}: {deliveryStatusLabel(d.deliveryStatus)} — {d.deliveryAddress}
              </div>
            )}
            {d.dueAt && (
              <div>
                {t('Hạn thanh toán')}: {dt(d.dueAt)}
              </div>
            )}
          </div>
          <table className="w-full">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th>{t('Hàng')}</th>
                <th className="text-right">{t('SL')}</th>
                {isDelivery && <th className="text-right">{t('Đã giao')}</th>}
                <th className="text-right">{t('Đã trả/hủy')}</th>
                <th className="text-right">{t('Đơn giá')}</th>
                <th className="text-right">{t('Giảm')}</th>
                <th className="text-right">{t('Thành tiền')}</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i: any) => (
                <tr key={i.id} className="border-t border-slate-100">
                  <td className="py-1">
                    {i.name} <span className="text-slate-400">({i.unitName})</span>
                  </td>
                  <td className="text-right tabular">{qty(i.qtyMilli)}</td>
                  {isDelivery && <td className="text-right tabular">{qty(i.deliveredQtyMilli)}</td>}
                  <td className="text-right tabular">{i.returnedQtyMilli + i.cancelledQtyMilli ? qty(i.returnedQtyMilli + i.cancelledQtyMilli) : ''}</td>
                  <td className="text-right tabular">{money(i.unitPriceMinor)}</td>
                  <td className="text-right tabular">{i.discountMinor ? money(i.discountMinor) : ''}</td>
                  <td className="text-right tabular">{money(i.lineTotalMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto w-72 space-y-1">
            <div className="flex justify-between">
              <span>{t('Tiền hàng')}</span>
              <span className="tabular">{money(d.grossMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span>{t('Giảm giá')}</span>
              <span className="tabular">{money(d.discountMinor)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>{t('Tổng')}</span>
              <span className="tabular">{money(d.totalMinor)}</span>
            </div>
            {d.payments.map((p: any, i: number) => (
              <div key={i} className="flex justify-between text-slate-600">
                <span>
                  {p.kind === 'void_refund' ? t('Hoàn') + ' ' : ''}
                  {t(METHOD_LABEL[p.method] ?? p.method)}
                </span>
                <span className="tabular">{money(p.amountMinor)}</span>
              </div>
            ))}
            {d.debtMinor > 0 && (
              <div className="flex justify-between text-red-600">
                <span>{t('Ghi nợ')}</span>
                <span className="tabular">{money(d.debtMinor)}</span>
              </div>
            )}
            {d.returnedMinor > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>{t('Đã trả/hủy')}</span>
                <span className="tabular">-{money(d.returnedMinor)}</span>
              </div>
            )}
          </div>
          {isDelivery && (deliveries.data?.length ?? 0) > 0 && (
            <div>
              <div className="mb-1 font-semibold">{t('Phiếu giao')}</div>
              {deliveries.data!.map((x: any) => (
                <button key={x.id} className="flex w-full justify-between border-t border-slate-100 py-1 text-left hover:bg-slate-50" onClick={() => setDeliveryId(x.id)}>
                  <span className="font-mono">{x.docNo}</span>
                  <span>{x.plate ?? ''} {x.driverName ?? ''}</span>
                  <Badge color={x.status === 'delivered' ? 'green' : x.status === 'cancelled' ? 'red' : 'amber'}>
                    {x.status === 'delivered' ? t('Đã giao') : x.status === 'cancelled' ? t('Đã hủy') : t('Chờ giao')}
                  </Badge>
                </button>
              ))}
            </div>
          )}
          {(returns.data?.length ?? 0) > 0 && (
            <div>
              <div className="mb-1 font-semibold">{t('Trả hàng / hủy phần chưa giao')}</div>
              {returns.data!.map((x: any) => (
                <div key={x.id} className="flex justify-between border-t border-slate-100 py-1">
                  <span className="font-mono">{x.docNo}</span>
                  <span>{x.kind === 'return' ? t('Trả hàng') : t('Hủy phần chưa giao')} · {t(METHOD_LABEL[x.refundMethod] ?? x.refundMethod)}</span>
                  <span className="tabular">{money(x.amountMinor)}</span>
                  <span className="text-slate-500">{dt(x.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {creating && (
        <CreateDeliveryDialog
          saleId={id}
          onClose={() => setCreating(false)}
          onCreated={(nid) => {
            setCreating(false);
            setDeliveryId(nid);
            void qc.invalidateQueries({ queryKey: ['deliveries'] });
            void qc.invalidateQueries({ queryKey: ['sale', id] });
          }}
        />
      )}
      {deliveryId && (
        <DeliveryDialog
          id={deliveryId}
          onClose={() => {
            setDeliveryId(null);
            void qc.invalidateQueries({ queryKey: ['sale', id] });
            void qc.invalidateQueries({ queryKey: ['deliveries'] });
          }}
        />
      )}
      {returning && d && <ReturnDialog sale={d} kind={returning} onClose={() => setReturning(null)} />}
      {voiding && (
        <Modal
          open
          size="sm"
          onClose={() => setVoiding(false)}
          title={t('Hủy đơn hàng')}
          footer={
            <Button variant="danger" onClick={() => void doVoid()} loading={busy} disabled={reason.trim().length < 3}>
              {t('Xác nhận hủy')}
            </Button>
          }
        >
          <div className="space-y-3">
            <Alert kind="warn">{t('Chỉ hủy được đơn trong ngày và khi ca bán đơn đó còn mở. Hàng sẽ được hoàn kho, tiền mặt ghi nhận hoàn trả, công nợ được đảo.')}</Alert>
            <Field label={t('Lý do hủy *')}>
              <Textarea autoFocus rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function ReturnDialog({ sale, kind, onClose }: { sale: any; kind: 'return' | 'cancel'; onClose: () => void }) {
  const qc = useQueryClient();
  const lines = (sale.items as any[]).map((i) => ({ ...i, max: kind === 'return' ? returnableQty(i, sale.fulfillment) : remainingQty(i) })).filter((i) => i.max > 0);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [method, setMethod] = useState<'debt' | 'cash' | 'bank_transfer'>(sale.customerId ? 'debt' : 'cash');
  const [busy, setBusy] = useState(false);
  const [key] = useState(newIdemKey);
  const picked = lines
    .map((i) => ({ i, q: parseQty(qtys[i.id] ?? '') ?? 0 }))
    .filter((x) => x.q > 0);
  const over = picked.find((x) => x.q > x.i.max);
  const amount = picked.reduce((s, x) => s + netAmountFor(x.q, x.i), 0);
  const submit = async () => {
    setBusy(true);
    try {
      await api.post(
        `/sales/${sale.id}/returns`,
        { kind, refundMethod: method, reason, items: picked.map((x) => ({ saleItemId: x.i.id, qtyMilli: x.q })) },
        { headers: { 'Idempotency-Key': key } },
      );
      toast(kind === 'return' ? t('Đã lập phiếu trả hàng') : t('Đã hủy phần chưa giao'));
      for (const k of [['sale', sale.id], ['sales'], ['returns', sale.id], ['shift-current'], ['customers']]) void qc.invalidateQueries({ queryKey: k });
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={kind === 'return' ? t('Trả hàng') : t('Hủy phần chưa giao')}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!picked.length || !!over || reason.trim().length < 3}>
          {t('Xác nhận')} ({money(amount)})
        </Button>
      }
    >
      <div className="space-y-3 text-sm">
        <Alert kind="info">
          {kind === 'return'
            ? t('Hàng trả được nhập lại kho. Tiền hàng trả được trừ công nợ hoặc hoàn tiền cho khách.')
            : t('Phần chưa giao được hủy khỏi đơn, không ảnh hưởng tồn kho. Tiền hàng được trừ công nợ hoặc hoàn tiền.')}
        </Alert>
        <table className="w-full">
          <thead className="text-left text-xs text-slate-500">
            <tr>
              <th>{t('Hàng')}</th>
              <th className="text-right">{kind === 'return' ? t('Còn trả được') : t('Còn chưa giao')}</th>
              <th className="w-32 text-right">{t('Số lượng')}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((i) => (
              <tr key={i.id} className="border-t border-slate-100">
                <td className="py-1">
                  {i.name} <span className="text-slate-400">({i.unitName})</span>
                </td>
                <td className="text-right tabular">{formatQty(i.max)}</td>
                <td className="py-1">
                  <Input className="text-right" inputMode="decimal" value={qtys[i.id] ?? ''} onChange={(e) => setQtys({ ...qtys, [i.id]: e.target.value })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {over && <Alert kind="error">{t('Số lượng vượt quá phần còn lại của {name}', { name: over.i.name })}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Hoàn tiền bằng')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
              {sale.customerId && <option value="debt">{t('Trừ công nợ')}</option>}
              <option value="cash">{t('Tiền mặt')}</option>
              <option value="bank_transfer">{t('Chuyển khoản')}</option>
            </Select>
          </Field>
          <Field label={t('Lý do *')}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
