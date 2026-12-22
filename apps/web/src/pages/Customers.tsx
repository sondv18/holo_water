// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, HandCoins, Plus, Printer } from 'lucide-react';
import { api, errMsg, newIdemKey } from '../lib/api.ts';
import { dt, money } from '../lib/format.ts';
import { printUrl } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { SaleDetail } from './Sales.tsx';
import { SiteForm, StatementDialog, type SiteRow } from './Sites.tsx';
import { CustomerShells } from './Shells.tsx';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Pager, Select, Table, Tabs, Textarea } from '../components/ui.tsx';

export default function Customers() {
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const [onlyDebt, setOnlyDebt] = useState(false);
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<any | 'new' | null>(null);
  const [view, setView] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['customers', q, onlyDebt, offset],
    queryFn: () => api.get<{ items: any[]; total: number }>(`/customers?q=${encodeURIComponent(q)}&onlyDebt=${onlyDebt ? 1 : 0}&limit=50&offset=${offset}`),
  });
  return (
    <div>
      <PageHeader
        title={t('Khách hàng & công nợ')}
        actions={
          can('customers.write') && (
            <Button data-tour="customers-add" onClick={() => setEdit('new')}>
              <Plus size={16} /> {t('Thêm khách')}
            </Button>
          )
        }
      />
      <div data-tour="customers-filter" className="mb-3 flex items-center gap-3">
        <Input
          className="w-72"
          placeholder={t('Tên, SĐT, mã khách…')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
        <div className="shrink-0 whitespace-nowrap">
          <Checkbox checked={onlyDebt} onChange={setOnlyDebt} label={t('Chỉ khách đang nợ')} />
        </div>
      </div>
      <div data-tour="customers-list">
      <Table
        rows={list.data?.items ?? []}
        rowKey={(r) => r.id}
        onRow={(r) => setView(r.id)}
        columns={[
          { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          { key: 'n', header: t('Tên khách'), primary: true, render: (r) => <span className="font-medium">{r.name}</span> },
          { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
          { key: 'g', header: t('Nhóm'), render: (r) => (r.priceLevel && r.priceLevel !== 'retail' ? <Badge color={r.priceLevel === 'dealer' ? 'green' : 'blue'}>{r.groupName}</Badge> : r.groupName) },
          { key: 'l', header: t('Hạn mức nợ'), align: 'right', render: (r) => (r.creditLimitMinor === null ? t('Không giới hạn') : money(r.creditLimitMinor)) },
          { key: 'd', header: t('Đang nợ'), align: 'right', render: (r) => <span className={r.debtBalanceMinor > 0 ? 'font-bold text-red-600' : ''}>{money(r.debtBalanceMinor)}</span> },
        ]}
      />
      </div>
      <Pager total={list.data?.total ?? 0} limit={50} offset={offset} onChange={setOffset} />
      {edit && <CustomerForm customer={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {view && (
        <CustomerDetail
          id={view}
          onClose={() => setView(null)}
          onEdit={(c) => {
            setView(null);
            setEdit(c);
          }}
        />
      )}
    </div>
  );
}

function CustomerForm({ customer, onClose }: { customer: any | null; onClose: () => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const groups = useQuery({ queryKey: ['customer-groups'], queryFn: () => api.get<any[]>('/customer-groups') });
  const [f, setF] = useState({
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    groupId: customer?.groupId ?? '',
    address: customer?.address ?? '',
    taxCode: customer?.taxCode ?? '',
    note: customer?.note ?? '',
    active: customer?.active ?? true,
  });
  const [termDays, setTermDays] = useState<string>(String(customer?.paymentTermDays ?? 0));
  const [limited, setLimited] = useState(customer ? customer.creditLimitMinor !== null : false);
  const [limit, setLimit] = useState<number | null>(customer?.creditLimitMinor ?? 0);
  const [opening, setOpening] = useState<number | null>(0);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canLimit = can('debt.override_limit');
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body: any = { ...f, paymentTermDays: Math.max(0, Math.floor(Number(termDays) || 0)), phone: f.phone || null, groupId: f.groupId || null, address: f.address || null, taxCode: f.taxCode || null, note: f.note || null };
      if (canLimit) body.creditLimitMinor = limited ? (limit ?? 0) : null;
      else if (customer) body.creditLimitMinor = customer.creditLimitMinor;
      if (!customer && opening && canLimit) body.openingDebtMinor = opening;
      if (customer) await api.put(`/customers/${customer.id}`, body);
      else await api.post('/customers', body);
      toast(t('Đã lưu khách hàng'));
      void qc.invalidateQueries({ queryKey: ['customers'] });
      void qc.invalidateQueries({ queryKey: ['customer'] });
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal
      open
      onClose={onClose}
      title={customer ? t('Sửa khách: {name}', { name: customer.name }) : t('Thêm khách hàng')}
      footer={
        <Button onClick={() => void save()} loading={busy} disabled={!f.name.trim()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên khách *')} className="sm:col-span-2">
          <Input autoFocus value={f.name} onChange={set('name')} />
        </Field>
        <Field label={t('Số điện thoại')}>
          <Input value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label={t('Nhóm giá')}>
          <Select value={f.groupId} onChange={set('groupId')}>
            <option value="">{t('Mặc định')}</option>
            {groups.data?.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Địa chỉ')} className="sm:col-span-2">
          <Input value={f.address} onChange={set('address')} />
        </Field>
        <Field label={t('Mã số thuế')}>
          <Input value={f.taxCode} onChange={set('taxCode')} />
        </Field>
        <Field label={t('Hạn thanh toán (số ngày, 0 = không hạn)')}>
          <Input inputMode="numeric" value={termDays} onChange={(e) => setTermDays(e.target.value.replace(/[^0-9]/g, ''))} />
        </Field>
        <div className="pt-6">{customer && <Checkbox checked={f.active} onChange={(v) => setF({ ...f, active: v })} label={t('Đang giao dịch')} />}</div>
        <div className="sm:col-span-2">
          <Checkbox checked={limited} disabled={!canLimit} onChange={setLimited} label={t('Giới hạn hạn mức nợ')} />
          {limited && <MoneyInput value={limit} onChange={setLimit} disabled={!canLimit} className="mt-2" />}
          {!canLimit && <div className="mt-1 text-xs text-slate-500">{t('Chỉ quản lý được đặt hạn mức nợ.')}</div>}
        </div>
        {!customer && canLimit && (
          <Field label={t('Nợ đầu kỳ (nếu khách đang nợ từ trước)')} className="sm:col-span-2">
            <MoneyInput value={opening} onChange={setOpening} />
          </Field>
        )}
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Textarea rows={2} value={f.note} onChange={set('note')} />
        </Field>
        {err && (
          <div className="sm:col-span-2">
            <Alert kind="error">{err}</Alert>
          </div>
        )}
      </div>
    </Modal>
  );
}

const LEDGER_TYPE: Record<string, string> = {
  sale_debt: 'Bán ghi nợ',
  debt_payment: 'Thu nợ',
  void_reversal: 'Hủy đơn',
  opening: 'Nợ đầu kỳ',
  adjustment: 'Điều chỉnh',
  delivery_fee: 'Phí giao hàng',
  return_credit: 'Trả hàng/hủy phần chưa giao',
};

function CustomerDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (c: any) => void }) {
  const can = useApp((s) => s.can);
  const [tab, setTab] = useState<'ledger' | 'sales' | 'sites' | 'due' | 'shells'>('ledger');
  const [paying, setPaying] = useState(false);
  const [siteFilter, setSiteFilter] = useState('');
  const [editSite, setEditSite] = useState<Partial<SiteRow> | null>(null);
  const [statement, setStatement] = useState<{ siteId: string | null; title: string } | null>(null);
  const sites = useQuery({ queryKey: ['sites', 'customer', id], queryFn: () => api.get<SiteRow[]>(`/sites?customerId=${id}`) });
  const outstanding = useQuery({ queryKey: ['customer-outstanding', id], queryFn: () => api.get<any[]>(`/customers/${id}/outstanding`) });
  const overdue = (outstanding.data ?? []).filter((x) => x.overdue).reduce((s, x) => s + x.outstandingMinor, 0);
  const [sale, setSale] = useState<string | null>(null);
  const c = useQuery({ queryKey: ['customer', id], queryFn: () => api.get<any>(`/customers/${id}`) });
  const ledger = useQuery({
    queryKey: ['customer-ledger', id, siteFilter],
    queryFn: () => api.get<any[]>(`/customers/${id}/ledger${siteFilter ? `?siteId=${siteFilter}` : ''}`),
  });
  const sales = useQuery({ queryKey: ['customer-sales', id], queryFn: () => api.get<any[]>(`/customers/${id}/sales`), enabled: tab === 'sales' });
  const d = c.data;
  return (
    <Modal
      open
      size="xl"
      onClose={onClose}
      title={d ? `${d.name} (${d.code})` : t('Khách hàng')}
      footer={
        d && (
          <>
            {can('customers.write') && (
              <Button variant="outline" onClick={() => onEdit(d)}>
                {t('Sửa thông tin')}
              </Button>
            )}
            <Button variant="outline" onClick={() => setStatement({ siteId: siteFilter || null, title: d.name })}>
              <FileText size={16} /> {t('Đối chiếu công nợ')}
            </Button>
            {can('debt.collect') && d.debtBalanceMinor > 0 && (
              <Button onClick={() => setPaying(true)}>
                <HandCoins size={16} /> {t('Thu nợ')}
              </Button>
            )}
          </>
        )
      }
    >
      {d && (
        <>
          <div data-tour="customer-detail" className="mb-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-red-50 p-3">
              <div className="text-xs text-slate-500">{t('Đang nợ')}</div>
              <div className="text-2xl font-bold text-red-600 tabular">{money(d.debtBalanceMinor)}</div>
            </div>
            <div className={`rounded-lg p-3 ${overdue > 0 ? 'bg-amber-50' : 'bg-slate-50'}`}>
              <div className="text-xs text-slate-500">{t('Quá hạn')}</div>
              <div className={`text-xl font-semibold tabular ${overdue > 0 ? 'text-amber-700' : ''}`}>{money(overdue)}</div>
              <div className="text-xs text-slate-500">{d.paymentTermDays ? t('Hạn {n} ngày', { n: d.paymentTermDays }) : t('Không đặt hạn')}</div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">{t('Hạn mức')}</div>
              <div className="text-xl font-semibold tabular">{d.creditLimitMinor === null ? t('Không giới hạn') : money(d.creditLimitMinor)}</div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-sm">
              <div>{d.phone ?? t('Chưa có SĐT')}</div>
              <div className="text-slate-500">{d.address ?? ''}</div>
              <div className="text-slate-500">{d.groupName}</div>
            </div>
          </div>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'ledger', label: t('Sổ công nợ') },
              { value: 'due', label: t('Khoản nợ chưa trả') },
              { value: 'sites', label: t('Điểm giao ({n})', { n: sites.data?.length ?? 0 }) },
              { value: 'shells', label: t('Vỏ bình') },
              { value: 'sales', label: t('Lịch sử mua hàng') },
            ]}
          />
          {tab === 'shells' ? (
            <CustomerShells customerId={id} />
          ) : tab === 'sites' ? (
            <div>
              {can('sites.write') && (
                <Button className="mb-2" variant="outline" onClick={() => setEditSite({ status: 'active' })}>
                  <Plus size={16} /> {t('Thêm điểm giao')}
                </Button>
              )}
              <Table
                rows={sites.data ?? []}
                rowKey={(r) => r.id}
                onRow={(r) => can('sites.write') && setEditSite(r)}
                columns={[
                  { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
                  { key: 'n', header: t('Điểm giao'), primary: true, render: (r) => <span className="font-medium">{r.name}</span> },
                  { key: 'a', header: t('Địa chỉ'), render: (r) => r.address ?? '' },
                  { key: 'r', header: t('Doanh thu'), align: 'right', render: (r) => money(r.revenueMinor) },
                  { key: 'd', header: t('Đang nợ'), align: 'right', render: (r) => <span className={r.debtMinor > 0 ? 'font-bold text-red-600' : ''}>{money(r.debtMinor)}</span> },
                  { key: 's', header: '', render: (r) => (r.status === 'closed' ? <Badge color="slate">{t('Đã đóng')}</Badge> : null) },
                  {
                    key: 'p',
                    header: '',
                    render: (r) => (
                      <button
                        className="text-slate-500 hover:text-brand-700"
                        title={t('Đối chiếu công nợ')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setStatement({ siteId: r.id, title: `${d.name} — ${r.name}` });
                        }}
                      >
                        <FileText size={14} />
                      </button>
                    ),
                  },
                ]}
              />
            </div>
          ) : tab === 'due' ? (
            <Table
              rows={outstanding.data ?? []}
              rowKey={(r) => r.id}
              columns={[
                { key: 'd', header: t('Chứng từ'), render: (r) => <span className="font-mono text-xs">{r.docNo}</span> },
                { key: 't', header: t('Ngày phát sinh'), render: (r) => dt(r.createdAt) },
                { key: 'h', header: t('Hạn trả'), render: (r) => (r.dueAt ? dt(r.dueAt) : '') },
                { key: 'p', header: t('Điểm giao'), render: (r) => sites.data?.find((p) => p.id === r.siteId)?.name ?? '' },
                { key: 'a', header: t('Còn nợ'), align: 'right', render: (r) => money(r.outstandingMinor) },
                { key: 's', header: '', render: (r) => (r.overdue ? <Badge color="amber">{t('Quá hạn')}</Badge> : null) },
              ]}
            />
          ) : tab === 'ledger' ? (
            <div>
              {(sites.data?.length ?? 0) > 0 && (
                <Select className="mb-2 w-72" value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)}>
                  <option value="">{t('Tất cả điểm giao')}</option>
                  {sites.data!.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              )}
            <Table
              rows={ledger.data ?? []}
              rowKey={(r) => r.id}
              columns={[
                { key: 't', header: t('Thời gian'), render: (r) => dt(r.createdAt) },
                { key: 'k', header: t('Loại'), render: (r) => t(LEDGER_TYPE[r.type] ?? r.type) },
                { key: 'd', header: t('Chứng từ'), render: (r) => <span className="font-mono text-xs">{r.docNo}</span> },
                { key: 'pr', header: t('Điểm giao'), render: (r) => <span className="text-xs">{r.siteName ?? ''}</span> },
                { key: 'a', header: t('Phát sinh'), align: 'right', render: (r) => <span className={r.amountMinor > 0 ? 'text-red-600' : 'text-emerald-600'}>{(r.amountMinor > 0 ? '+' : '') + money(r.amountMinor)}</span> },
                { key: 'b', header: t('Dư nợ'), align: 'right', render: (r) => <b>{money(r.balanceMinor)}</b> },
                { key: 'n', header: t('Ghi chú'), render: (r) => <span className="text-xs">{r.note ?? ''}</span> },
                {
                  key: 'p',
                  header: '',
                  render: (r) =>
                    r.sourceType === 'debt_payment' ? (
                      <button className="text-slate-500 hover:text-brand-700" title={t('In phiếu thu')} onClick={() => void printUrl(`/print/debt/${r.sourceId}`)}>
                        <Printer size={14} />
                      </button>
                    ) : null,
                },
              ]}
            />
            </div>
          ) : (
            <Table
              rows={sales.data ?? []}
              rowKey={(r) => r.id}
              onRow={(r) => setSale(r.id)}
              columns={[
                { key: 'n', header: t('Số phiếu'), render: (r) => <span className="font-mono">{r.invoiceNo}</span> },
                { key: 't', header: t('Thời gian'), render: (r) => dt(r.soldAt) },
                { key: 'v', header: t('Tổng'), align: 'right', render: (r) => money(r.totalMinor) },
                { key: 'd', header: t('Ghi nợ'), align: 'right', render: (r) => (r.debtMinor ? money(r.debtMinor) : '') },
                { key: 's', header: '', render: (r) => (r.status === 'voided' ? <Badge color="red">{t('Đã hủy')}</Badge> : null) },
              ]}
            />
          )}
        </>
      )}
      {paying && d && <DebtPayment customer={d} sites={sites.data ?? []} onClose={() => setPaying(false)} />}
      {editSite && d && <SiteForm site={{ ...editSite, customerId: d.id }} fixedCustomer={{ id: d.id, name: d.name }} onClose={() => setEditSite(null)} />}
      {statement && <StatementDialog customerId={id} siteId={statement.siteId} title={statement.title} onClose={() => setStatement(null)} />}
      {sale && <SaleDetail id={sale} onClose={() => setSale(null)} />}
    </Modal>
  );
}

function DebtPayment({ customer, sites, onClose }: { customer: any; sites: SiteRow[]; onClose: () => void }) {
  const [siteId, setSiteId] = useState('');
  const withDebt = sites.filter((p) => p.debtMinor > 0);
  const maxAmount = siteId ? (withDebt.find((p) => p.id === siteId)?.debtMinor ?? 0) : customer.debtBalanceMinor;
  const qc = useQueryClient();
  const [amount, setAmount] = useState<number | null>(customer.debtBalanceMinor);
  const [method, setMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [note, setNote] = useState('');
  const [print, setPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key] = useState(newIdemKey());
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<any>(`/customers/${customer.id}/debt-payments`, { amountMinor: amount, method, note: note || null, siteId: siteId || null }, { headers: { 'Idempotency-Key': key } });
      toast(t('Đã thu {amount} · còn nợ {balance}', { amount: money(amount), balance: money(r.balanceMinor) }));
      for (const k of ['customer', 'customer-ledger', 'customers', 'shift-current', 'sites', 'customer-outstanding']) void qc.invalidateQueries({ queryKey: [k] });
      if (print) void printUrl(`/print/debt/${r.id}`);
      onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={t('Thu nợ: {name}', { name: customer.name })}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={!amount || amount > maxAmount}>
          {t('Xác nhận thu')}
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="text-sm">
          {t('Đang nợ:')} <b className="text-red-600">{money(customer.debtBalanceMinor)}</b>
        </div>
        {withDebt.length > 0 && (
          <Field label={t('Thu cho điểm giao')}>
            <Select
              value={siteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                const p = withDebt.find((x) => x.id === e.target.value);
                setAmount(p ? p.debtMinor : customer.debtBalanceMinor);
              }}
            >
              <option value="">{t('Không theo điểm giao (trừ nợ cũ nhất trước)')}</option>
              {withDebt.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {money(p.debtMinor)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={t('Số tiền thu')}>
          <MoneyInput autoFocus value={amount} onChange={setAmount} className="h-12 text-xl" />
        </Field>
        <Field label={t('Hình thức')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
            <option value="cash">{t('Tiền mặt')}</option>
            <option value="bank_transfer">{t('Chuyển khoản')}</option>
          </Select>
        </Field>
        <Field label={t('Ghi chú')}>
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Checkbox checked={print} onChange={setPrint} label={t('In phiếu thu')} />
        <div className="text-xs text-slate-500">{t('Cần có ca đang mở. Tiền mặt thu nợ được cộng vào két của ca.')}</div>
        {err && <Alert kind="error">{err}</Alert>}
      </div>
    </Modal>
  );
}
