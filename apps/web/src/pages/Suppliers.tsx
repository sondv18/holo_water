// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api, errMsg, uuid } from '../lib/api.ts';
import { dt, money } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Badge, Button, Checkbox, Field, Input, Modal, MoneyInput, PageHeader, Select, Table, Textarea } from '../components/ui.tsx';

export default function Suppliers() {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<any | null>(null);
  const [debt, setDebt] = useState<any | null>(null);
  const list = useQuery({ queryKey: ['suppliers', q], queryFn: () => api.get<any[]>(`/suppliers?q=${encodeURIComponent(q)}`) });
  const save = async () => {
    try {
      const body = { name: edit.name, phone: edit.phone || null, address: edit.address || null, note: edit.note || null, active: edit.active ?? true };
      if (edit.id) await api.put(`/suppliers/${edit.id}`, body);
      else await api.post('/suppliers', body);
      toast(t('Đã lưu nhà cung cấp'));
      void qc.invalidateQueries({ queryKey: ['suppliers'] });
      setEdit(null);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <div>
      <PageHeader
        title={t('Nhà cung cấp & công nợ')}
        actions={
          can('inventory.receive') && (
            <Button onClick={() => setEdit({ name: '', active: true })}>
              <Plus size={16} /> {t('Thêm nhà cung cấp')}
            </Button>
          )
        }
      />
      <Input className="mb-3 w-72" placeholder={t('Tìm…')} value={q} onChange={(e) => setQ(e.target.value)} />
      <Table
        rows={list.data ?? []}
        rowKey={(r) => r.id}
        onRow={can('inventory.receive') ? (r) => setEdit(r) : undefined}
        columns={[
          { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          { key: 'n', header: t('Tên'), primary: true, render: (r) => r.name },
          { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
          { key: 'a', header: t('Địa chỉ'), render: (r) => r.address ?? '' },
          {
            key: 'd',
            header: t('Phải trả'),
            align: 'right',
            render: (r) => (
              <button
                className={r.debtBalanceMinor > 0 ? 'font-semibold text-red-600 underline decoration-dotted' : 'text-slate-500 underline decoration-dotted'}
                onClick={(e) => {
                  e.stopPropagation();
                  setDebt(r);
                }}
              >
                {money(r.debtBalanceMinor)}
              </button>
            ),
          },
          { key: 's', header: '', render: (r) => (!r.active ? <Badge>{t('Ngừng')}</Badge> : null) },
        ]}
      />
      {debt && <SupplierDebt supplier={debt} onClose={() => setDebt(null)} />}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? t('Sửa nhà cung cấp') : t('Thêm nhà cung cấp')} footer={<Button onClick={() => void save()} disabled={!edit.name?.trim()}>{t('Lưu')}</Button>}>
          <div className="space-y-3">
            <Field label={t('Tên *')}>
              <Input autoFocus value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label={t('Số điện thoại')}>
              <Input value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
            </Field>
            <Field label={t('Địa chỉ')}>
              <Input value={edit.address ?? ''} onChange={(e) => setEdit({ ...edit, address: e.target.value })} />
            </Field>
            <Field label={t('Ghi chú')}>
              <Textarea rows={2} value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
            </Field>
            {edit.id && <Checkbox checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={t('Đang giao dịch')} />}
          </div>
        </Modal>
      )}
    </div>
  );
}

const ENTRY: Record<string, string> = { opening: 'Nợ đầu kỳ', receipt: 'Nhập hàng', payment: 'Trả tiền', adjust: 'Điều chỉnh' };

function SupplierDebt({ supplier, onClose }: { supplier: any; onClose: () => void }) {
  const qc = useQueryClient();
  const can = useApp((s) => s.can);
  const ledger = useQuery({ queryKey: ['supplier-ledger', supplier.id], queryFn: () => api.get<any[]>(`/suppliers/${supplier.id}/ledger`) });
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<'cash' | 'bank_transfer'>('bank_transfer');
  const [note, setNote] = useState('');
  const [key, setKey] = useState(uuid());
  const [busy, setBusy] = useState(false);
  const balance = ledger.data?.at(-1)?.balanceMinor ?? supplier.debtBalanceMinor;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['supplier-ledger', supplier.id] });
    void qc.invalidateQueries({ queryKey: ['suppliers'] });
  };
  const pay = async () => {
    if (!amount) return;
    setBusy(true);
    try {
      const r = await api.post<any>(`/suppliers/${supplier.id}/payments`, { amountMinor: amount, method, note: note || null }, { headers: { 'Idempotency-Key': key } });
      toast(t('Đã trả {amount} ({no})', { amount: money(amount), no: r.docNo }));
      setAmount(null);
      setNote('');
      setKey(uuid());
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const adjust = async () => {
    if (!amount || !note.trim()) return toast(t('Nhập số tiền và lý do điều chỉnh'), 'error');
    try {
      await api.post(`/suppliers/${supplier.id}/debt-adjust`, { amountMinor: amount, note });
      toast(t('Đã ghi tăng công nợ'));
      setAmount(null);
      setNote('');
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Modal open size="lg" onClose={onClose} title={t('Công nợ: {name}', { name: supplier.name })}>
      <div className="mb-3 text-sm">
        {t('Đang nợ nhà cung cấp')}: <b className="text-red-600">{money(balance)}</b>
      </div>
      {can('supplier_debt.pay') && (
        <div className="mb-4 grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-4">
          <Field label={t('Số tiền')}>
            <MoneyInput value={amount} onChange={setAmount} />
          </Field>
          <Field label={t('Hình thức')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value as any)}>
              <option value="bank_transfer">{t('Chuyển khoản')}</option>
              <option value="cash">{t('Tiền mặt (lấy từ két ca)')}</option>
            </Select>
          </Field>
          <Field label={t('Ghi chú / lý do')}>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex items-end gap-2">
            <Button loading={busy} disabled={!amount} onClick={() => void pay()}>
              {t('Trả tiền')}
            </Button>
            <Button variant="outline" disabled={!amount} onClick={() => void adjust()} title={t('Ghi tăng nợ đầu kỳ / điều chỉnh')}>
              {t('Ghi tăng nợ')}
            </Button>
          </div>
        </div>
      )}
      <Table
        rows={[...(ledger.data ?? [])].reverse()}
        rowKey={(r) => r.id}
        columns={[
          { key: 'at', header: t('Thời gian'), render: (r) => dt(r.createdAt) },
          { key: 'type', header: t('Loại'), render: (r) => t(ENTRY[r.type] ?? r.type) },
          { key: 'doc', header: t('Chứng từ'), render: (r) => r.docNo ?? '' },
          { key: 'amt', header: t('Số tiền'), align: 'right', render: (r) => money(r.amountMinor) },
          { key: 'bal', header: t('Còn nợ'), align: 'right', render: (r) => money(r.balanceMinor) },
          { key: 'note', header: t('Ghi chú'), render: (r) => r.note ?? '' },
        ]}
      />
    </Modal>
  );
}
