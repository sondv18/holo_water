// SPDX-License-Identifier: GPL-3.0-or-later
// Báo giá in từ đơn tạm (giá theo nhóm khách của đơn).
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { DraftDto } from '@water/shared';
import { api } from '../lib/api.ts';
import { dt, money, qty } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { PrintA4 } from './PrintA4.tsx';

export default function PrintQuote() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['print-quote', id], queryFn: () => api.get<DraftDto>(`/sales/drafts/${id}`) });
  const d = q.data;
  return (
    <PrintA4 ready={!!d} title={t('BẢNG BÁO GIÁ')} sub={dt(Date.now())}>
      {d && (
        <>
          <div className="meta">
            <div>{t('Kính gửi: {name}', { name: d.customer?.name ?? '' })}</div>
            {d.site && <div>{t('Điểm giao: {name}', { name: d.site.name })}</div>}
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t('Hàng hóa')}</th>
                <th>{t('ĐVT')}</th>
                <th className="r">{t('Số lượng')}</th>
                <th className="r">{t('Đơn giá')}</th>
                <th className="r">{t('Thành tiền')}</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i, idx) => (
                <tr key={i.id}>
                  <td className="c">{idx + 1}</td>
                  <td>{i.productName}</td>
                  <td>{i.unitName}</td>
                  <td className="r">{qty(i.qtyMilli)}</td>
                  <td className="r">{money(i.unitPriceMinor)}</td>
                  <td className="r">{money(i.lineTotalMinor)}</td>
                </tr>
              ))}
              {d.orderDiscountMinor > 0 && (
                <tr>
                  <td colSpan={5}>{t('Chiết khấu')}</td>
                  <td className="r">-{money(d.orderDiscountMinor)}</td>
                </tr>
              )}
              <tr className="b">
                <td colSpan={5}>{t('Tổng cộng')}</td>
                <td className="r">{money(d.totals.totalMinor)}</td>
              </tr>
            </tbody>
          </table>
          <p>{t('Giá chưa gồm phí vận chuyển, bốc xếp (nếu có). Báo giá có hiệu lực 7 ngày, tồn kho thực tế xác nhận khi đặt hàng.')}</p>
          <div className="sign">
            <div />
            <div>
              <b>{t('Người báo giá')}</b>
              <div>{t('(ký, ghi rõ họ tên)')}</div>
            </div>
          </div>
        </>
      )}
    </PrintA4>
  );
}
