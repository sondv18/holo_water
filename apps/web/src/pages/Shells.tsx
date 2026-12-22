// SPDX-License-Identifier: GPL-3.0-or-later
// Vỏ bình: tổng vỏ theo loại bình (đầy trong kho, vỏ rỗng, vỏ hỏng, khách đang giữ, đã cọc),
// khách đang nợ vỏ, nhập/trả/hủy/kiểm vỏ ở kho, sổ vỏ (BR-34 .. BR-40, BR-46).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errMsg, newIdemKey } from '../lib/api.ts';
import { dt, money, monthStartIso, todayIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Modal, PageHeader, Select, Table, Tabs } from '../components/ui.tsx';

export const SHELL_KIND_LABEL: Record<string, string> = {
  deliver: 'Giao bình đầy',
  collect: 'Thu vỏ rỗng',
  exchange: 'Đổi bình hỏng',
  deposit: 'Thu cọc vỏ',
  refund: 'Trả cọc vỏ',
  lost: 'Khách mất vỏ',
  adjust: 'Điều chỉnh vỏ khách',
  trip_return: 'Vỏ về kho sau chuyến',
  purchase: 'Nhập vỏ mới',
  supplier_return: 'Trả vỏ nhà cung cấp',
  dispose: 'Hủy vỏ hỏng',
  count_adjust: 'Kiểm kê vỏ',
};

function IntInput({ value, onChange, allowNegative }: { value: number; onChange: (v: number) => void; allowNegative?: boolean }) {
  const [s, setS] = useState(String(value));
  return (
    <Input
      inputMode="numeric"
      value={s}
      onChange={(e) => {
        const raw = allowNegative ? e.target.value.replace(/[^\d-]/g, '') : e.target.value.replace(/\D/g, '');
        setS(raw);
        const n = Number(raw);
        onChange(Number.isFinite(n) ? n : 0);
      }}
    />
  );
}

export default function Shells() {
  const [tab, setTab] = useState<'owing' | 'ledger'>('owing');
  const [stock, setStock] = useState<any | null>(null);
  const can = useApp((s) => s.can);
  const overview = useQuery({ queryKey: ['shells', 'overview'], queryFn: () => api.get<any[]>('/shells') });
  return (
    <div>
      <PageHeader title={t('Vỏ bình')}>{t('Theo dõi vỏ từng loại bình: trong kho, khách đang giữ, đã cọc và khách đang nợ vỏ.')}</PageHeader>
      {(overview.data ?? []).length === 0 && !overview.isLoading && <Alert kind="info">{t('Chưa có sản phẩm nào đánh dấu bình có vỏ. Vào Sản phẩm, bật ô Bình có vỏ phải thu hồi và nhập tiền cọc, giá vỏ.')}</Alert>}
      <div data-tour="shells-overview" className="mb-4 grid gap-3 lg:grid-cols-2">
        {(overview.data ?? []).map((v) => (
          <Card
            key={v.variantId}
            title={v.productName}
            actions={
              can('shells.manage') && (
                <Button size="sm" variant="outline" onClick={() => setStock({ variantId: v.variantId, productName: v.productName, kind: 'purchase', qty: 0, broken: false, note: '' })}>
                  {t('Nhập / xuất vỏ kho')}
                </Button>
              )
            }
          >
            <div className="grid grid-cols-3 gap-2 text-sm">
              <Cell label={t('Bình đầy trong kho')} value={v.fullQty} />
              <Cell label={t('Vỏ rỗng trong kho')} value={v.emptyQty} />
              <Cell label={t('Vỏ hỏng chờ xử lý')} value={v.brokenQty} warn={v.brokenQty > 0} />
              <Cell label={t('Khách đang giữ')} value={v.heldQty} />
              <Cell label={t('Khách đã cọc')} value={`${v.depositQty} · ${money(v.depositMinor)}`} />
              <Cell label={t('Khách nợ vỏ')} value={`${v.owedQty} (${t('{n} khách', { n: v.owingCustomers })})`} warn={v.owedQty > 0} />
            </div>
            <div className="mt-2 text-xs text-slate-500">
              {t('Tổng vỏ đang quản lý: {n} · Cọc {deposit}/vỏ · Giá vỏ {price}', { n: v.totalShells, deposit: money(v.shellDepositMinor), price: money(v.shellPriceMinor) })}
            </div>
          </Card>
        ))}
      </div>
      <div data-tour="shells-tabs">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'owing', label: t('Khách đang nợ vỏ') },
            { value: 'ledger', label: t('Sổ vỏ') },
          ]}
        />
      </div>
      {tab === 'owing' ? <OwingTab /> : <LedgerTab variants={overview.data ?? []} />}
      {stock && <StockDialog value={stock} onClose={() => setStock(null)} />}
    </div>
  );
}

function Cell({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`font-semibold tabular ${warn ? 'text-amber-700' : ''}`}>{value}</div>
    </div>
  );
}

function OwingTab() {
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const list = useQuery({ queryKey: ['shells', 'owing'], queryFn: () => api.get<any[]>('/shells/owing') });
  return (
    <>
      <Table
        rows={list.data ?? []}
        rowKey={(r) => `${r.customerId}:${r.variantId}`}
        onRow={(r) => setCustomer({ id: r.customerId, name: r.customerName })}
        empty={t('Không khách nào đang nợ vỏ')}
        columns={[
          {
            key: 'c',
            header: t('Khách hàng'),
            primary: true,
            render: (r) => (
              <div>
                <div className="font-medium">{r.customerName}</div>
                <div className="text-xs text-slate-500">{[r.customerCode, r.phone].filter(Boolean).join(' · ')}</div>
              </div>
            ),
          },
          { key: 'p', header: t('Loại bình'), render: (r) => r.productName },
          { key: 'h', header: t('Đang giữ'), align: 'right', render: (r) => r.heldQty },
          { key: 'd', header: t('Đã cọc'), align: 'right', render: (r) => r.depositQty },
          { key: 'o', header: t('Nợ vỏ'), align: 'right', render: (r) => <span className="font-semibold text-amber-700">{r.owedQty}</span> },
          { key: 'v', header: t('Giá trị vỏ nợ'), align: 'right', render: (r) => money(r.owedValueMinor) },
          { key: 'l', header: t('Lần cuối'), render: (r) => (r.lastAt ? dt(r.lastAt) : '') },
        ]}
      />
      {customer && (
        <Modal open size="xl" onClose={() => setCustomer(null)} title={t('Vỏ bình: {name}', { name: customer.name })}>
          <CustomerShells customerId={customer.id} />
        </Modal>
      )}
    </>
  );
}

function LedgerTab({ variants }: { variants: any[] }) {
  const [from, setFrom] = useState(monthStartIso());
  const [to, setTo] = useState(todayIso());
  const [variantId, setVariantId] = useState('');
  const [warehouse, setWarehouse] = useState(false);
  const list = useQuery({
    queryKey: ['shells', 'ledger', from, to, variantId, warehouse],
    queryFn: () => api.get<any[]>(`/shells/ledger?from=${from}&to=${to}&variantId=${variantId}${warehouse ? '&warehouse=1' : ''}`),
  });
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label={t('Từ ngày')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label={t('Loại bình')}>
          <Select value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            <option value="">{t('Tất cả')}</option>
            {variants.map((v) => (
              <option key={v.variantId} value={v.variantId}>
                {v.productName}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox checked={warehouse} onChange={setWarehouse} label={t('Chỉ phát sinh ở kho')} />
      </div>
      <LedgerTable rows={list.data ?? []} />
    </div>
  );
}

const signed = (n: number) => (n === 0 ? '' : n > 0 ? `+${n}` : String(n));

/** Sổ vỏ. Ở màn một khách (hideCustomer) ẩn cột khách và cột kho vỏ cho gọn. */
export function LedgerTable({ rows, hideCustomer }: { rows: any[]; hideCustomer?: boolean }) {
  return (
    <Table
      rows={rows}
      rowKey={(r) => r.id}
      empty={t('Chưa có phát sinh vỏ')}
      columns={[
        { key: 'at', header: t('Thời gian'), className: 'whitespace-nowrap', render: (r) => dt(r.createdAt) },
        { key: 'k', header: t('Nghiệp vụ'), primary: true, className: 'min-w-32', render: (r) => t(SHELL_KIND_LABEL[r.kind] ?? r.kind) },
        { key: 'no', header: t('Chứng từ'), className: 'whitespace-nowrap', render: (r) => <span className="font-mono text-xs">{r.docNo ?? ''}</span> },
        ...(hideCustomer ? [] : [{ key: 'c', header: t('Khách hàng'), render: (r: any) => r.customerName ?? '' }]),
        { key: 'p', header: t('Loại bình'), className: 'min-w-44', render: (r) => r.productName },
        { key: 'h', header: t('Khách giữ'), align: 'right', render: (r) => signed(r.heldDelta) },
        { key: 'd', header: t('Cọc'), align: 'right', render: (r) => (r.depositQtyDelta ? `${signed(r.depositQtyDelta)} · ${money(r.depositMinorDelta)}` : '') },
        ...(hideCustomer
          ? []
          : [
              { key: 'e', header: t('Vỏ rỗng kho'), align: 'right' as const, render: (r: any) => signed(r.emptyDelta) },
              { key: 'b', header: t('Vỏ hỏng kho'), align: 'right' as const, render: (r: any) => signed(r.brokenDelta) },
            ]),
        {
          key: 'n',
          header: t('Ghi chú'),
          className: 'min-w-40',
          render: (r) => (
            <div className="text-xs">
              {r.note ?? ''} <span className="text-slate-400">{r.createdBy}</span>
              {r.approvedBy && <span className="text-slate-400"> · {t('duyệt: {name}', { name: r.approvedBy })}</span>}
            </div>
          ),
        },
      ]}
    />
  );
}

function StockDialog({ value, onClose }: { value: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState<any>(value);
  const [busy, setBusy] = useState(false);
  const needNote = v.kind === 'count_adjust' || v.kind === 'dispose';
  const save = async () => {
    setBusy(true);
    try {
      await api.post('/shells/stock', { variantId: v.variantId, kind: v.kind, qty: v.qty, broken: v.broken, note: v.note || null });
      toast(t('Đã ghi sổ vỏ'));
      void qc.invalidateQueries({ queryKey: ['shells'] });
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
      onClose={onClose}
      title={t('Vỏ kho: {name}', { name: v.productName })}
      footer={
        <Button loading={busy} disabled={!v.qty || (needNote && (v.note ?? '').trim().length < 3)} onClick={() => void save()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label={t('Nghiệp vụ')}>
          <Select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value, broken: e.target.value === 'dispose' ? true : v.broken })}>
            <option value="purchase">{t('Nhập vỏ mới (mua thêm vỏ)')}</option>
            <option value="supplier_return">{t('Trả vỏ nhà cung cấp')}</option>
            <option value="dispose">{t('Hủy vỏ hỏng')}</option>
            <option value="count_adjust">{t('Kiểm kê vỏ (chênh lệch, có thể âm)')}</option>
          </Select>
        </Field>
        <Field label={t('Số vỏ')}>
          <IntInput value={v.qty} allowNegative={v.kind === 'count_adjust'} onChange={(x) => setV({ ...v, qty: x })} />
        </Field>
        {v.kind !== 'purchase' && <Checkbox checked={v.broken} onChange={(x) => setV({ ...v, broken: x })} label={t('Vỏ hỏng (không phải vỏ rỗng dùng được)')} />}
        <Field label={needNote ? t('Lý do *') : t('Ghi chú')}>
          <Input value={v.note ?? ''} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </Field>
        {v.kind === 'count_adjust' && <div className="text-xs text-slate-500">{t('Kiểm kê vỏ cần quyền điều chỉnh kho hoặc quản lý nhập mã PIN duyệt.')}</div>}
      </div>
    </Modal>
  );
}

/** Vỏ bình của một khách: số đang giữ, đã cọc, nợ vỏ; thu cọc, trả cọc, báo mất vỏ, điều chỉnh. */
export function CustomerShells({ customerId }: { customerId: string }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const list = useQuery({ queryKey: ['customer', customerId, 'shells'], queryFn: () => api.get<any[]>(`/customers/${customerId}/shells`) });
  const ledger = useQuery({ queryKey: ['shells', 'ledger', 'customer', customerId], queryFn: () => api.get<any[]>(`/shells/ledger?customerId=${customerId}&from=2000-01-01&to=2100-01-01`) });
  const [act, setAct] = useState<any | null>(null);
  const [key, setKey] = useState(newIdemKey());
  const [busy, setBusy] = useState(false);
  const rows = (list.data ?? []).filter((r) => r.heldQty > 0 || r.depositQty > 0);
  const all = list.data ?? [];
  const submit = async () => {
    setBusy(true);
    try {
      await api.post(
        `/customers/${customerId}/shells`,
        { variantId: act.variantId, kind: act.kind, qty: act.qty, method: act.method, note: act.note || null },
        { headers: { 'Idempotency-Key': key } },
      );
      toast(t('Đã ghi sổ vỏ'));
      for (const k of ['customer', 'shells', 'customers', 'customer-ledger', 'shift-current']) void qc.invalidateQueries({ queryKey: [k] });
      setAct(null);
      setKey(newIdemKey());
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const start = (variantId: string, kind: string) => setAct({ variantId, kind, qty: 1, method: kind === 'lost' || kind === 'adjust' ? undefined : 'cash', note: '' });
  const cur = act ? all.find((r) => r.variantId === act.variantId) : null;
  return (
    <div className="space-y-3 text-sm" data-tour="customer-shells">
      {all.length === 0 ? (
        <div className="text-slate-500">{t('Chưa có loại bình có vỏ.')}</div>
      ) : (
        <Table
          rows={rows.length ? rows : all}
          rowKey={(r) => r.variantId}
          columns={[
            { key: 'p', header: t('Loại bình'), primary: true, render: (r) => r.productName },
            { key: 'h', header: t('Đang giữ'), align: 'right', render: (r) => r.heldQty },
            { key: 'd', header: t('Đã cọc'), align: 'right', render: (r) => `${r.depositQty} · ${money(r.depositMinor)}` },
            { key: 'o', header: t('Nợ vỏ'), align: 'right', render: (r) => (r.owedQty > 0 ? <Badge color="amber">{r.owedQty}</Badge> : '0') },
            {
              key: 'a',
              header: '',
              render: (r) =>
                can('shells.manage') && (
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="outline" disabled={r.owedQty <= 0} onClick={() => start(r.variantId, 'deposit')}>
                      {t('Thu cọc')}
                    </Button>
                    <Button size="sm" variant="outline" disabled={r.depositQty <= 0} onClick={() => start(r.variantId, 'refund')}>
                      {t('Trả cọc')}
                    </Button>
                    <Button size="sm" variant="outline" disabled={r.owedQty <= 0} onClick={() => start(r.variantId, 'lost')}>
                      {t('Báo mất vỏ')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => start(r.variantId, 'adjust')}>
                      {t('Điều chỉnh')}
                    </Button>
                  </div>
                ),
            },
          ]}
        />
      )}
      {act && cur && (
        <div className="space-y-3 rounded-lg border border-sky-200 bg-sky-50 p-3">
          <div className="font-semibold">
            {t(SHELL_KIND_LABEL[act.kind] ?? act.kind)} · {cur.productName}
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label={act.kind === 'adjust' ? t('Số vỏ (+ tăng, - giảm)') : t('Số vỏ')}>
              <IntInput value={act.qty} allowNegative={act.kind === 'adjust'} onChange={(x) => setAct({ ...act, qty: x })} />
            </Field>
            {(act.kind === 'deposit' || act.kind === 'refund') && (
              <Field label={act.kind === 'deposit' ? t('Khách trả bằng') : t('Trả khách bằng')}>
                <Select value={act.method} onChange={(e) => setAct({ ...act, method: e.target.value })}>
                  <option value="cash">{t('Tiền mặt')}</option>
                  <option value="bank_transfer">{t('Chuyển khoản')}</option>
                  {act.kind === 'refund' && <option value="debt">{t('Trừ vào công nợ')}</option>}
                </Select>
              </Field>
            )}
            <Field label={act.kind === 'adjust' ? t('Lý do *') : t('Ghi chú')}>
              <Input value={act.note} onChange={(e) => setAct({ ...act, note: e.target.value })} />
            </Field>
          </div>
          <div className="text-xs text-slate-600">
            {act.kind === 'deposit' && t('Tiền cọc: {amount}', { amount: money(act.qty * (cur.shellDepositMinor ?? 0)) })}
            {act.kind === 'refund' && t('Trả lại cọc theo giá cọc bình quân khách đã đặt; vỏ khách trả nhập kho vỏ rỗng.')}
            {act.kind === 'lost' && t('Tính tiền vỏ {amount} vào công nợ của khách.', { amount: money(act.qty * (cur.shellPriceMinor ?? 0)) })}
            {act.kind === 'adjust' && t('Điều chỉnh số vỏ khách giữ cần quyền điều chỉnh vỏ hoặc quản lý nhập mã PIN duyệt.')}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAct(null)}>
              {t('Bỏ qua')}
            </Button>
            <Button loading={busy} disabled={!act.qty || (act.kind === 'adjust' && act.note.trim().length < 3)} onClick={() => void submit()}>
              {t('Lưu')}
            </Button>
          </div>
        </div>
      )}
      <div>
        <div className="mb-1 font-semibold">{t('Sổ vỏ của khách')}</div>
        <LedgerTable rows={ledger.data ?? []} hideCustomer />
      </div>
    </div>
  );
}
