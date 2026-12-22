// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { api, download, errMsg } from '../lib/api.ts';
import { d as dateOnly, dt, money, qty, METHOD_LABEL, dIso } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { t } from '../lib/i18n.ts';
import { DateRange, rangeQs, todayRange, type Range } from '../components/DateRange.tsx';
import { Badge, Button, PageHeader, Select, Stat, Table, Tabs } from '../components/ui.tsx';

type Kind = 'revenue' | 'debts' | 'debt-due' | 'sites' | 'routes' | 'trips' | 'shells' | 'shell-owing' | 'voids';
const WATER_KINDS: Kind[] = ['debt-due', 'sites', 'routes', 'trips', 'shells', 'shell-owing'];
const GROUPS: [string, string][] = [
  ['day', 'Theo ngày'],
  ['product', 'Theo sản phẩm'],
  ['category', 'Theo danh mục'],
  ['cashier', 'Theo thu ngân'],
  ['customer', 'Theo khách hàng'],
  ['payment', 'Theo hình thức thanh toán'],
];
// Tiêu đề cột nhóm theo groupBy (dịch lúc render).
const GROUP_COL: Record<string, string> = {
  day: 'Ngày',
  product: 'Sản phẩm',
  category: 'Danh mục',
  cashier: 'Thu ngân',
  customer: 'Khách hàng',
  payment: 'Hình thức thanh toán',
};

export default function Reports() {
  const [kind, setKind] = useState<Kind>('revenue');
  const [range, setRange] = useState<Range>(todayRange());
  const [groupBy, setGroupBy] = useState('day');
  const [days, setDays] = useState('7');
  const isBu = WATER_KINDS.includes(kind);
  const qs = isBu ? `${rangeQs(range)}&days=${days}` : `${rangeQs(range)}&groupBy=${groupBy}`;
  const path = isBu ? `/water/reports/${kind}` : `/reports/${kind}`;
  const summary = useQuery({ queryKey: ['report-summary', range], queryFn: () => api.get<any>(`/reports/summary?${rangeQs(range)}`), enabled: kind === 'revenue' });
  const data = useQuery({ queryKey: ['report', kind, qs], queryFn: () => api.get<any[]>(`${path}?${qs}`) });
  const exp = (format: 'xlsx' | 'csv') => download(`${path}?${qs}&format=${format}`, `bao-cao.${format}`).catch((e) => toast(errMsg(e), 'error'));
  const s = summary.data;

  return (
    <div>
      <PageHeader
        title={t('Báo cáo')}
        actions={
          <div data-tour="reports-export" className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void exp('xlsx')}>
              <FileSpreadsheet size={16} /> Excel
            </Button>
            <Button variant="outline" onClick={() => void exp('csv')}>
              <FileText size={16} /> CSV
            </Button>
          </div>
        }
      />
      <div data-tour="reports-tabs">
      <Tabs
        value={kind}
        onChange={setKind}
        items={[
          { value: 'revenue', label: t('Doanh thu & lãi gộp') },
          { value: 'debts', label: t('Công nợ khách hàng') },
          { value: 'debt-due', label: t('Nợ đến hạn') },
          { value: 'sites', label: t('Doanh thu điểm giao') },
          { value: 'routes', label: t('Theo tuyến') },
          { value: 'trips', label: t('Đối soát chuyến') },
          { value: 'shells', label: t('Hao hụt vỏ') },
          { value: 'shell-owing', label: t('Khách nợ vỏ') },
          { value: 'voids', label: t('Đơn hủy') },
        ]}
      />
      </div>
      {kind === 'debt-due' && (
        <div className="mb-4 flex items-center gap-3">
          <Select className="w-64" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="0">{t('Chỉ khoản đã quá hạn')}</option>
            <option value="7">{t('Quá hạn và đến hạn trong 7 ngày')}</option>
            <option value="30">{t('Quá hạn và đến hạn trong 30 ngày')}</option>
          </Select>
        </div>
      )}
      {kind !== 'debts' && kind !== 'debt-due' && kind !== 'shell-owing' && (
        <div data-tour="reports-filter" className="mb-4 flex flex-wrap items-center gap-3">
          <DateRange value={range} onChange={setRange} />
          {kind === 'revenue' && (
            <Select className="w-56" value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
              {GROUPS.map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </Select>
          )}
        </div>
      )}
      {kind === 'revenue' && s && (
        <div data-tour="reports-stats" className="mb-4 grid grid-cols-2 gap-2 lg:gap-4 lg:grid-cols-4">
          <Stat label={t('Doanh thu thuần')} value={money(s.netMinor)} sub={t('{orders} đơn · gộp {gross} · giảm {discount}', { orders: s.orders, gross: money(s.grossMinor), discount: money(s.discountMinor) })} />
          <Stat label={t('Lãi gộp')} value={money(s.grossProfitMinor)} sub={t('Giá vốn {amount}', { amount: money(s.cogsMinor) })} tone="green" />
          <Stat label={t('Bán ghi nợ')} value={money(s.debtSoldMinor)} sub={Object.entries(s.byPayment as Record<string, number>).map(([k, v]) => `${t(METHOD_LABEL[k] ?? k)} ${money(v)}`).join(' · ')} />
          <Stat label={t('Đơn hủy')} value={s.voidedCount} sub={money(s.voidedTotalMinor)} tone={s.voidedCount ? 'red' : undefined} />
        </div>
      )}
      {kind === 'revenue' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.key}
          columns={[
            { key: 'l', header: t(GROUP_COL[groupBy] ?? 'Nhóm'), render: (r) => r.label },
            { key: 'o', header: t('Số đơn'), align: 'right', render: (r) => r.orders },
            ...(groupBy === 'product' || groupBy === 'category' ? [{ key: 'q', header: t('Số lượng'), align: 'right' as const, render: (r: any) => (r.unitName ? `${qty(r.qtyMilli)} ${r.unitName}` : qty(r.qtyMilli)) }] : []),
            { key: 'g', header: t('Doanh thu gộp'), align: 'right', render: (r) => money(r.grossMinor) },
            { key: 'd', header: t('Giảm giá'), align: 'right', render: (r) => money(r.discountMinor) },
            { key: 'n', header: t('Doanh thu thuần'), align: 'right', render: (r) => <b>{money(r.netMinor)}</b> },
            ...(groupBy !== 'payment'
              ? [
                  { key: 'c', header: t('Giá vốn'), align: 'right' as const, render: (r: any) => money(r.cogsMinor) },
                  { key: 'p', header: t('Lãi gộp'), align: 'right' as const, render: (r: any) => <span className="text-emerald-700">{money(r.profitMinor)}</span> },
                ]
              : []),
          ]}
        />
      )}
      {kind === 'debts' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.id}
          columns={[
            { key: 'c', header: t('Mã'), render: (r) => r.code },
            { key: 'n', header: t('Khách hàng'), render: (r) => r.name },
            { key: 'p', header: t('SĐT'), render: (r) => r.phone ?? '' },
            { key: 'b', header: t('Dư nợ'), align: 'right', render: (r) => <b className="text-red-600">{money(r.balanceMinor)}</b> },
            { key: 'l', header: t('Hạn mức'), align: 'right', render: (r) => (r.creditLimitMinor === null ? '—' : money(r.creditLimitMinor)) },
            { key: 'a0', header: t('< 30 ngày'), align: 'right', render: (r) => money(r.aging.d0_30) },
            { key: 'a1', header: t('30–60 ngày'), align: 'right', render: (r) => money(r.aging.d30_60) },
            { key: 'a2', header: t('> 60 ngày'), align: 'right', render: (r) => <span className={r.aging.d60 ? 'font-semibold text-red-600' : ''}>{money(r.aging.d60)}</span> },
          ]}
        />
      )}
      {kind === 'debt-due' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => `${r.customerId}-${r.docNo}-${r.createdAt}`}
          columns={[
            { key: 'c', header: t('Khách hàng'), render: (r) => r.customerName },
            { key: 'p', header: t('Điện thoại'), render: (r) => r.phone ?? '' },
            { key: 'pr', header: t('Điểm giao'), render: (r) => r.siteName ?? '' },
            { key: 'd', header: t('Chứng từ'), render: (r) => <span className="font-mono text-xs">{r.docNo}</span> },
            { key: 't', header: t('Ngày phát sinh'), render: (r) => dateOnly(r.createdAt) },
            { key: 'h', header: t('Hạn thanh toán'), render: (r) => dateOnly(r.dueAt) },
            { key: 'o', header: '', render: (r) => (r.daysOverdue > 0 ? <Badge color="red">{t('Quá {n} ngày', { n: r.daysOverdue })}</Badge> : <Badge color="amber">{t('Sắp đến hạn')}</Badge>) },
            { key: 'a', header: t('Còn nợ'), align: 'right', render: (r) => <b>{money(r.outstandingMinor)}</b> },
          ]}
        />
      )}
      {kind === 'sites' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.siteId}
          columns={[
            { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
            { key: 'n', header: t('Điểm giao'), render: (r) => r.name },
            { key: 'k', header: t('Khách hàng'), render: (r) => r.customerName },
            { key: 'o', header: t('Số đơn'), align: 'right', render: (r) => r.orders },
            { key: 'r', header: t('Doanh thu thuần'), align: 'right', render: (r) => <b>{money(r.revenueMinor)}</b> },
            { key: 'g', header: t('Lãi gộp'), align: 'right', render: (r) => <span className="text-emerald-700">{money(r.grossProfitMinor)}</span> },
            { key: 'f', header: t('Phí vận chuyển'), align: 'right', render: (r) => money(r.deliveryFeesMinor) },
            { key: 'd', header: t('Còn nợ'), align: 'right', render: (r) => <span className={r.debtMinor > 0 ? 'text-red-600' : ''}>{money(r.debtMinor)}</span> },
          ]}
        />
      )}
      {kind === 'routes' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.routeId}
          columns={[
            { key: 'c', header: t('Mã'), render: (r) => <span className="font-mono text-xs">{r.code}</span> },
            { key: 'n', header: t('Tuyến'), primary: true, className: 'min-w-40', render: (r) => r.name },
            { key: 'd', header: t('Tài xế'), render: (r) => r.driverName ?? '' },
            { key: 's', header: t('Điểm giao'), align: 'right', render: (r) => r.sites },
            { key: 'l', header: t('Lịch giao'), align: 'right', render: (r) => r.schedules },
            { key: 't', header: t('Số chuyến'), align: 'right', render: (r) => r.trips },
            { key: 'o', header: t('Số đơn'), align: 'right', render: (r) => r.orders },
            { key: 'b', header: t('Bình đã giao'), align: 'right', render: (r) => r.bottles },
            { key: 'r', header: t('Doanh thu thuần'), align: 'right', render: (r) => <b>{money(r.revenueMinor)}</b> },
            { key: 'x', header: t('Còn nợ'), align: 'right', render: (r) => <span className={r.debtMinor > 0 ? 'text-red-600' : ''}>{money(r.debtMinor)}</span> },
          ]}
        />
      )}
      {kind === 'trips' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.id}
          columns={[
            { key: 'no', header: t('Chuyến'), primary: true, className: 'whitespace-nowrap', render: (r) => <span className="font-mono text-xs">{r.docNo}</span> },
            { key: 'd', header: t('Ngày'), className: 'whitespace-nowrap', render: (r) => dIso(r.date) },
            { key: 'rt', header: t('Tuyến'), className: 'min-w-36', render: (r) => r.routeName ?? '' },
            { key: 'dr', header: t('Tài xế'), className: 'min-w-32', render: (r) => r.driverName },
            { key: 'n', header: t('Điểm giao'), align: 'right', render: (r) => `${r.delivered}/${r.deliveries}` },
            { key: 'q', header: t('Bình đã giao'), align: 'right', render: (r) => r.deliveredQty },
            { key: 'fd', header: t('Lệch bình đầy'), align: 'right', render: (r) => <span className={r.fullDiff ? 'text-red-600' : ''}>{r.fullDiff}</span> },
            { key: 'ed', header: t('Lệch vỏ rỗng'), align: 'right', render: (r) => <span className={r.emptiesDiff ? 'text-red-600' : ''}>{r.emptiesDiff}</span> },
            { key: 'e', header: t('Phải nộp'), align: 'right', render: (r) => money(r.expectedCashMinor ?? 0) },
            { key: 's', header: t('Thực nộp'), align: 'right', render: (r) => money(r.cashSubmittedMinor ?? 0) },
            { key: 'x', header: t('Lệch tiền'), align: 'right', render: (r) => <b className={(r.cashDiffMinor ?? 0) < 0 ? 'text-red-600' : ''}>{money(r.cashDiffMinor ?? 0)}</b> },
          ]}
        />
      )}
      {kind === 'shells' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.variantId}
          columns={[
            { key: 'p', header: t('Loại bình'), primary: true, className: 'min-w-48', render: (r) => r.productName },
            { key: 'tot', header: t('Tổng vỏ'), align: 'right', render: (r) => r.totalShells },
            { key: 'h', header: t('Khách giữ'), align: 'right', render: (r) => r.heldQty },
            { key: 'o', header: t('Khách nợ vỏ'), align: 'right', render: (r) => r.owedQty },
            { key: 'l', header: t('Khách mất vỏ'), align: 'right', render: (r) => r.lostByCustomers },
            { key: 'x', header: t('Đổi bình hỏng'), align: 'right', render: (r) => r.exchanges },
            { key: 'ds', header: t('Hủy vỏ hỏng'), align: 'right', render: (r) => r.disposed },
            { key: 'a', header: t('Kiểm kê/điều chỉnh'), align: 'right', render: (r) => r.adjusted },
            { key: 'te', header: t('Lệch vỏ khi đối soát chuyến'), align: 'right', render: (r) => <span className={r.tripEmptiesDiff ? 'text-red-600' : ''}>{r.tripEmptiesDiff}</span> },
            { key: 'tf', header: t('Lệch bình đầy'), align: 'right', render: (r) => <span className={r.tripFullDiff ? 'text-red-600' : ''}>{r.tripFullDiff}</span> },
          ]}
        />
      )}
      {kind === 'shell-owing' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => `${r.customerId}:${r.variantId}`}
          columns={[
            { key: 'c', header: t('Khách hàng'), primary: true, className: 'min-w-40', render: (r) => r.customerName },
            { key: 'ph', header: t('SĐT'), render: (r) => r.phone ?? '' },
            { key: 'p', header: t('Loại bình'), className: 'min-w-48', render: (r) => r.productName },
            { key: 'h', header: t('Đang giữ'), align: 'right', render: (r) => r.heldQty },
            { key: 'd', header: t('Đã cọc'), align: 'right', render: (r) => r.depositQty },
            { key: 'o', header: t('Nợ vỏ'), align: 'right', render: (r) => <b className="text-amber-700">{r.owedQty}</b> },
            { key: 'v', header: t('Giá trị'), align: 'right', render: (r) => money(r.owedValueMinor) },
          ]}
        />
      )}
      {kind === 'voids' && (
        <Table
          rows={data.data ?? []}
          rowKey={(r) => r.id ?? r.invoiceNo}
          columns={[
            { key: 'n', header: t('Số phiếu'), render: (r) => r.invoiceNo },
            { key: 's', header: t('Giờ bán'), render: (r) => dt(r.soldAt) },
            { key: 'v', header: t('Giờ hủy'), render: (r) => dt(r.voidedAt) },
            { key: 't', header: t('Giá trị'), align: 'right', render: (r) => money(r.totalMinor) },
            { key: 'c', header: t('Thu ngân'), render: (r) => r.cashierName },
            { key: 'b', header: t('Người hủy/duyệt'), render: (r) => r.voidedBy },
            { key: 'r', header: t('Lý do'), render: (r) => r.reason },
          ]}
        />
      )}
    </div>
  );
}
