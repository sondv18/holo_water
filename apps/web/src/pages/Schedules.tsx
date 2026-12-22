// SPDX-License-Identifier: GPL-3.0-or-later
// Lịch giao định kỳ: khách nhận nước theo chu kỳ ngày hoặc theo thứ; tạo đơn theo lịch có bước xác nhận,
// khách nghỉ lịch, bỏ qua một lần (BR-30 .. BR-33).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, PauseCircle, Plus } from 'lucide-react';
import { addDays } from '@water/shared';
import { api, errMsg } from '../lib/api.ts';
import { money, qty, todayIso, dIso } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { Alert, Badge, Button, Checkbox, Field, Input, Modal, PageHeader, QtyInput, Select, Table, Tabs } from '../components/ui.tsx';

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function scheduleText(s: { mode: string; intervalDays: number; weekdays: number }): string {
  if (s.mode === 'weekly') {
    const days = WEEKDAYS.filter((_, i) => s.weekdays & (1 << i)).map((d) => t(d));
    return t('Hằng tuần: {days}', { days: days.join(', ') });
  }
  return s.intervalDays === 1 ? t('Mỗi ngày') : t('Mỗi {n} ngày', { n: s.intervalDays });
}

export default function Schedules() {
  const can = useApp((s) => s.can);
  const [tab, setTab] = useState<'due' | 'all'>('due');
  return (
    <div>
      <PageHeader title={t('Lịch giao định kỳ')}>{t('Khách nhận nước theo chu kỳ. Mỗi ngày xem danh sách đến hạn, chọn rồi bấm tạo đơn.')}</PageHeader>
      <div data-tour="schedules-tabs">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'due', label: t('Đến hạn giao') },
            { value: 'all', label: t('Tất cả lịch') },
          ]}
        />
      </div>
      {tab === 'due' ? <DueTab canWrite={can('schedules.manage')} /> : <AllTab canWrite={can('schedules.manage')} />}
    </div>
  );
}

function DueTab({ canWrite }: { canWrite: boolean }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(todayIso());
  const [route, setRoute] = useState('');
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [result, setResult] = useState<any | null>(null);
  const [skip, setSkip] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const routes = useQuery({ queryKey: ['routes'], queryFn: () => api.get<any[]>('/routes') });
  const due = useQuery({ queryKey: ['schedules', 'due', date, route], queryFn: () => api.get<any>(`/schedules/due?date=${date}&routeId=${route}`) });
  const items: any[] = due.data?.items ?? [];
  const pending = items.filter((x) => !x.runStatus && !x.blocked);
  // Mặc định chọn mọi lịch chưa tạo đơn, trừ khách vượt hạn mức hoặc có nợ quá hạn (cần xem lại)
  const sel = picked ?? new Set(pending.filter((x) => !x.overLimit && x.overdueMinor <= 0).map((x) => x.id));
  const toggle = (id: string, v: boolean) => {
    const n = new Set(sel);
    if (v) n.add(id);
    else n.delete(id);
    setPicked(n);
  };
  const total = items.filter((x) => sel.has(x.id)).reduce((s, x) => s + x.estimatedMinor, 0);
  const generate = async () => {
    setBusy(true);
    try {
      const r = await api.post<any>('/schedules/generate', { date, scheduleIds: [...sel] });
      setResult(r);
      setPicked(null);
      for (const k of ['schedules', 'sales', 'deliveries']) void qc.invalidateQueries({ queryKey: [k] });
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div data-tour="schedules-due-filter" className="mb-3 flex flex-wrap items-end gap-2">
        <Field label={t('Ngày giao')}>
          <Input type="date" value={date} onChange={(e) => (setDate(e.target.value), setPicked(null))} />
        </Field>
        <Button variant="outline" onClick={() => (setDate(addDays(date, -1)), setPicked(null))}>
          {t('Hôm trước')}
        </Button>
        <Button variant="outline" onClick={() => (setDate(addDays(date, 1)), setPicked(null))}>
          {t('Hôm sau')}
        </Button>
        <Field label={t('Tuyến')}>
          <Select className="w-56" value={route} onChange={(e) => (setRoute(e.target.value), setPicked(null))}>
            <option value="">{t('Mọi tuyến')}</option>
            {(routes.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="ml-auto flex items-end gap-2">
          <div className="text-right text-sm">
            <div className="text-slate-500">{t('Đã chọn {n} lịch', { n: sel.size })}</div>
            <div className="font-semibold">{money(total)}</div>
          </div>
          {canWrite && (
            <Button data-tour="schedules-generate" loading={busy} disabled={sel.size === 0} onClick={() => void generate()}>
              <CalendarCheck size={16} /> {t('Xác nhận tạo đơn giao')}
            </Button>
          )}
        </div>
      </div>
      {result && (
        <div className="mb-3 space-y-2">
          {result.created.length > 0 && <Alert kind="ok">{t('Đã tạo {n} đơn giao. Vào Chuyến giao để xếp chuyến cho tài xế.', { n: result.created.length })}</Alert>}
          {result.skipped.length > 0 && (
            <Alert kind="warn">
              <div className="font-semibold">{t('Bỏ qua {n} lịch:', { n: result.skipped.length })}</div>
              <ul className="list-disc pl-5">
                {result.skipped.map((s: any) => (
                  <li key={s.scheduleId}>
                    {s.code ?? ''} {s.reason}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
        </div>
      )}
      <div data-tour="schedules-due-list">
        <Table
          rows={items}
          rowKey={(r) => r.id}
          empty={t('Không có lịch nào đến hạn ngày này')}
          columns={[
            {
              key: 'x',
              header: '',
              render: (r) => (!r.runStatus && !r.blocked ? <Checkbox checked={sel.has(r.id)} onChange={(v) => toggle(r.id, v)} label="" /> : null),
            },
            {
              key: 'site',
              header: t('Điểm giao'),
              primary: true,
              render: (r) => (
                <div>
                  <div className="font-medium">
                    {r.customerName} · {r.siteName}
                  </div>
                  <div className="text-xs text-slate-500">{r.address ?? ''}</div>
                </div>
              ),
            },
            { key: 'rt', header: t('Tuyến'), render: (r) => (r.routeName ? `${r.routeName} · ${r.routeSeq}` : '') },
            { key: 'p', header: t('Hàng'), render: (r) => `${qty(r.qtyMilli)} ${r.unitName} ${r.productName}` },
            { key: 'm', header: t('Tạm tính'), align: 'right', render: (r) => money(r.estimatedMinor) },
            {
              key: 'w',
              header: t('Lưu ý'),
              render: (r) => (
                <div className="flex flex-wrap gap-1">
                  {r.blocked && <Badge color="red">{t(r.blocked)}</Badge>}
                  {r.overLimit && <Badge color="red">{t('Vượt hạn mức nợ')}</Badge>}
                  {r.overdueMinor > 0 && <Badge color="amber">{t('Nợ quá hạn {amount}', { amount: money(r.overdueMinor) })}</Badge>}
                </div>
              ),
            },
            {
              key: 's',
              header: t('Tình trạng'),
              render: (r) =>
                r.runStatus === 'created' ? (
                  <Badge color="green">{t('Đã tạo đơn {no}', { no: r.invoiceNo ?? '' })}</Badge>
                ) : r.runStatus === 'skipped' ? (
                  <Badge>{t('Bỏ qua: {reason}', { reason: r.runReason ?? '' })}</Badge>
                ) : canWrite ? (
                  <Button size="sm" variant="ghost" onClick={() => setSkip(r)}>
                    {t('Bỏ qua lần này')}
                  </Button>
                ) : (
                  <Badge color="amber">{t('Chờ tạo đơn')}</Badge>
                ),
            },
          ]}
        />
      </div>
      {skip && <SkipDialog schedule={skip} date={date} onClose={() => setSkip(null)} />}
    </div>
  );
}

function SkipDialog({ schedule, date, onClose }: { schedule: any; date: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const save = async () => {
    try {
      await api.post(`/schedules/${schedule.id}/skip`, { date, reason });
      toast(t('Đã bỏ qua lần giao này'));
      void qc.invalidateQueries({ queryKey: ['schedules'] });
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Modal open onClose={onClose} title={t('Bỏ qua lần giao ngày {date}', { date })} footer={<Button disabled={reason.trim().length < 3} onClick={() => void save()}>{t('Lưu')}</Button>}>
      <div className="space-y-3 text-sm">
        <div>
          {schedule.customerName} · {schedule.siteName}
        </div>
        <Field label={t('Lý do *')}>
          <Input autoFocus placeholder={t('VD: khách còn nước, khách đi vắng')} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function AllTab({ canWrite }: { canWrite: boolean }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState('1');
  const [edit, setEdit] = useState<any | null>(null);
  const [pause, setPause] = useState<any | null>(null);
  const list = useQuery({ queryKey: ['schedules', 'list', q, active], queryFn: () => api.get<any[]>(`/schedules?q=${encodeURIComponent(q)}&active=${active}`) });
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input className="w-72" placeholder={t('Tìm khách, điểm giao, địa chỉ, mã lịch…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="w-40" value={active} onChange={(e) => setActive(e.target.value)}>
          <option value="1">{t('Đang dùng')}</option>
          <option value="0">{t('Đã ngừng')}</option>
          <option value="">{t('Tất cả')}</option>
        </Select>
        {canWrite && (
          <Button data-tour="schedules-add" className="ml-auto" onClick={() => setEdit({ mode: 'interval', intervalDays: 7, weekdays: 0, startDate: todayIso(), qtyMilli: 1000, active: true })}>
            <Plus size={16} /> {t('Thêm lịch giao')}
          </Button>
        )}
      </div>
      <Table
        rows={list.data ?? []}
        rowKey={(r) => r.id}
        onRow={canWrite ? (r) => setEdit(r) : undefined}
        empty={t('Chưa có lịch giao định kỳ')}
        columns={[
          { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
          {
            key: 'site',
            header: t('Điểm giao'),
            primary: true,
            render: (r) => (
              <div>
                <div className="font-medium">
                  {r.customerName} · {r.siteName}
                </div>
                <div className="text-xs text-slate-500">{r.routeName ?? t('Chưa xếp tuyến')}</div>
              </div>
            ),
          },
          { key: 'p', header: t('Hàng'), render: (r) => `${qty(r.qtyMilli)} ${r.unitName} ${r.productName}` },
          { key: 'f', header: t('Chu kỳ'), render: (r) => scheduleText(r) },
          { key: 'n', header: t('Lần giao tới'), render: (r) => r.nextDates.map(dIso).join(', ') },
          {
            key: 's',
            header: '',
            render: (r) => (
              <div className="flex items-center gap-1">
                {!r.active && <Badge>{t('Ngừng')}</Badge>}
                {r.pauseFrom && <Badge color="amber">{r.pauseTo ? t('Nghỉ {from} đến {to}', { from: dIso(r.pauseFrom), to: dIso(r.pauseTo) }) : t('Nghỉ từ {from}', { from: dIso(r.pauseFrom) })}</Badge>}
                {canWrite && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPause(r);
                    }}
                  >
                    <PauseCircle size={14} /> {t('Nghỉ lịch')}
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />
      {edit && <ScheduleForm value={edit} onClose={() => setEdit(null)} />}
      {pause && <PauseDialog schedule={pause} onClose={() => setPause(null)} />}
    </div>
  );
}

function PauseDialog({ schedule, onClose }: { schedule: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [from, setFrom] = useState<string>(schedule.pauseFrom ?? todayIso());
  const [to, setTo] = useState<string>(schedule.pauseTo ?? '');
  const [reason, setReason] = useState(schedule.pauseReason ?? '');
  const save = async (clear: boolean) => {
    try {
      await api.post(`/schedules/${schedule.id}/pause`, clear ? { pauseFrom: null, reason: reason || t('Khách giao lại') } : { pauseFrom: from, pauseTo: to || null, reason });
      toast(clear ? t('Đã mở lại lịch giao') : t('Đã đặt khách nghỉ lịch'));
      void qc.invalidateQueries({ queryKey: ['schedules'] });
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Khách nghỉ lịch')}
      footer={
        <>
          {schedule.pauseFrom && (
            <Button variant="outline" onClick={() => void save(true)}>
              {t('Giao lại bình thường')}
            </Button>
          )}
          <Button disabled={!from || reason.trim().length < 3} onClick={() => void save(false)}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <div className="md:col-span-2">
          {schedule.customerName} · {schedule.siteName}
        </div>
        <Field label={t('Nghỉ từ ngày')}>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t('Đến ngày')} hint={t('Để trống nếu chưa hẹn ngày giao lại')}>
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label={t('Lý do *')} className="md:col-span-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('VD: khách về quê, văn phòng nghỉ Tết')} />
        </Field>
      </div>
    </Modal>
  );
}

function ScheduleForm({ value, onClose }: { value: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState<any>(value);
  const [sq, setSq] = useState('');
  const [pq, setPq] = useState('');
  const sites = useQuery({ queryKey: ['sites', 'pick', sq], queryFn: () => api.get<any[]>(`/sites?status=active&q=${encodeURIComponent(sq)}`) });
  const products = useQuery({ queryKey: ['products', 'pick', pq], queryFn: () => api.get<any>(`/products?limit=30&active=1&q=${encodeURIComponent(pq)}`) });
  const unitOptions = (products.data?.items ?? []).flatMap((p: any) => p.units.filter((u: any) => u.active).map((u: any) => ({ id: u.id, label: `${p.name} · ${u.unitName}` })));
  const save = async () => {
    try {
      const body = {
        siteId: v.siteId,
        productUnitId: v.productUnitId,
        qtyMilli: v.qtyMilli,
        mode: v.mode,
        intervalDays: Number(v.intervalDays) || 1,
        weekdays: v.mode === 'weekly' ? v.weekdays : 0,
        startDate: v.startDate,
        endDate: v.endDate || null,
        pauseFrom: v.pauseFrom || null,
        pauseTo: v.pauseTo || null,
        active: v.active ?? true,
        note: v.note || null,
      };
      if (v.id) await api.put(`/schedules/${v.id}`, body);
      else await api.post('/schedules', body);
      toast(t('Đã lưu lịch giao'));
      void qc.invalidateQueries({ queryKey: ['schedules'] });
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
      title={v.id ? t('Sửa lịch giao') : t('Thêm lịch giao')}
      footer={
        <Button disabled={!v.siteId || !v.productUnitId || !v.qtyMilli || !v.startDate || (v.mode === 'weekly' && !v.weekdays)} onClick={() => void save()}>
          {t('Lưu')}
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t('Điểm giao *')} className="md:col-span-2">
          <div className="flex gap-2">
            <Input className="w-48" placeholder={t('Tìm khách, điểm giao…')} value={sq} onChange={(e) => setSq(e.target.value)} />
            <Select value={v.siteId ?? ''} onChange={(e) => setV({ ...v, siteId: e.target.value })}>
              <option value="">{t('Chọn…')}</option>
              {v.siteId && !(sites.data ?? []).some((s) => s.id === v.siteId) && <option value={v.siteId}>{`${v.customerName ?? ''} · ${v.siteName ?? ''}`}</option>}
              {(sites.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.customerName} · {s.name}
                </option>
              ))}
            </Select>
          </div>
        </Field>
        <Field label={t('Hàng giao *')} className="md:col-span-2">
          <div className="flex gap-2">
            <Input className="w-48" placeholder={t('Tìm sản phẩm…')} value={pq} onChange={(e) => setPq(e.target.value)} />
            <Select value={v.productUnitId ?? ''} onChange={(e) => setV({ ...v, productUnitId: e.target.value })}>
              <option value="">{t('Chọn…')}</option>
              {v.productUnitId && !unitOptions.some((u: any) => u.id === v.productUnitId) && <option value={v.productUnitId}>{`${v.productName ?? ''} · ${v.unitName ?? ''}`}</option>}
              {unitOptions.map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </Select>
          </div>
        </Field>
        <Field label={t('Số lượng mỗi lần *')}>
          <QtyInput value={v.qtyMilli} onChange={(x) => setV({ ...v, qtyMilli: x })} />
        </Field>
        <Field label={t('Kiểu lịch')}>
          <Select value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}>
            <option value="interval">{t('Theo chu kỳ ngày')}</option>
            <option value="weekly">{t('Theo thứ trong tuần')}</option>
          </Select>
        </Field>
        {v.mode === 'interval' ? (
          <Field label={t('Cứ mấy ngày giao một lần')}>
            <Input inputMode="numeric" value={String(v.intervalDays ?? 7)} onChange={(e) => setV({ ...v, intervalDays: Number(e.target.value.replace(/\D/g, '')) || '' })} />
          </Field>
        ) : (
          <Field label={t('Giao vào các thứ')} className="md:col-span-2">
            <div className="flex flex-wrap gap-3">
              {WEEKDAYS.map((d, i) => (
                <Checkbox key={d} checked={(v.weekdays & (1 << i)) !== 0} onChange={(on) => setV({ ...v, weekdays: on ? v.weekdays | (1 << i) : v.weekdays & ~(1 << i) })} label={t(d)} />
              ))}
            </div>
          </Field>
        )}
        <Field label={t('Bắt đầu từ ngày *')}>
          <Input type="date" value={v.startDate ?? ''} onChange={(e) => setV({ ...v, startDate: e.target.value })} />
        </Field>
        <Field label={t('Kết thúc ngày')} hint={t('Để trống nếu giao lâu dài')}>
          <Input type="date" value={v.endDate ?? ''} onChange={(e) => setV({ ...v, endDate: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')} className="md:col-span-2">
          <Input value={v.note ?? ''} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </Field>
        {v.id && <Checkbox checked={v.active} onChange={(x) => setV({ ...v, active: x })} label={t('Đang dùng')} />}
      </div>
    </Modal>
  );
}
