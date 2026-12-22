// SPDX-License-Identifier: GPL-3.0-or-later
// Phiếu chuyến giao cho tài xế: hàng xuất lên xe, danh sách điểm giao theo thứ tự tuyến, ô ghi vỏ thu và tiền thu (BR-41).
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { dt, money, dIso } from '../lib/format.ts';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { PrintA4 } from './PrintA4.tsx';

export default function PrintTrip() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ['print-trip', id], queryFn: () => api.get<any>(`/trips/${id}`) });
  const tr = q.data;
  return (
    <PrintA4 ready={!!tr} title={t('PHIẾU CHUYẾN GIAO')} sub={tr && t('Số: {no} · Ngày: {date}', { no: tr.docNo, date: dIso(tr.date) })}>
      {tr && (
        <>
          <div className="meta">
            <div>{t('Tuyến: {name}', { name: tr.routeName ?? '' })}</div>
            <div>{t('Tài xế: {name} {phone}', { name: tr.driverName, phone: tr.driverPhone ?? '' })}</div>
            <div>{t('Xe: {v}', { v: tr.plate ?? '' })}</div>
            <div>{t('Lập lúc {at} bởi {by}', { at: dt(tr.createdAt), by: tr.createdBy })}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>{t('Hàng xuất lên xe')}</th>
                <th>{t('ĐVT')}</th>
                <th className="r">{t('Số lượng')}</th>
                <th className="r">{t('Đầy mang về')}</th>
                <th className="r">{t('Vỏ rỗng về')}</th>
                <th className="r">{t('Vỏ hỏng về')}</th>
              </tr>
            </thead>
            <tbody>
              {tr.lines.map((l: any) => (
                <tr key={l.variantId}>
                  <td>{l.productName}</td>
                  <td>{l.unitName}</td>
                  <td className="r">{l.loadedQty}</td>
                  <td className="r">{l.returnedFull ?? ''}</td>
                  <td className="r">{l.returnable ? (l.returnedEmpties ?? '') : ''}</td>
                  <td className="r">{l.returnable ? (l.returnedBroken ?? '') : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>{t('Khách / điểm giao')}</th>
                <th>{t('Địa chỉ')}</th>
                <th>{t('Phiếu giao')}</th>
                <th className="r">{t('Tiền đơn')}</th>
                <th className="r">{t('Vỏ thu')}</th>
                <th className="r">{t('Tiền thu')}</th>
                <th>{t('Ký nhận')}</th>
              </tr>
            </thead>
            <tbody>
              {tr.deliveries
                .filter((d: any) => d.status !== 'cancelled')
                .map((d: any, i: number) => (
                  <tr key={d.id}>
                    <td className="c">{i + 1}</td>
                    <td>{[d.customerName, d.siteName].filter(Boolean).join(' · ')}</td>
                    <td>{d.address}</td>
                    <td>{d.docNo}</td>
                    <td className="r">{money(d.orderTotalMinor)}</td>
                    <td className="r">{d.status === 'delivered' ? d.emptiesCollected + (d.brokenExchanged ? ` (+${d.brokenExchanged} ${t('hỏng')})` : '') : ''}</td>
                    <td className="r">{d.collectedMinor ? money(d.collectedMinor) : ''}</td>
                    <td></td>
                  </tr>
                ))}
            </tbody>
          </table>
          {tr.note && <div>{t('Ghi chú: {note}', { note: tr.note })}</div>}
          {tr.status === 'settled' && (
            <div>
              {t('Tài xế phải nộp {expected}, thực nộp {submitted}, lệch {diff}', {
                expected: money(tr.expectedCashMinor),
                submitted: money(tr.cashSubmittedMinor ?? 0),
                diff: money(tr.cashDiffMinor ?? 0),
              })}
            </div>
          )}
          <div className="sign">
            <div>
              <b>{t('Tài xế')}</b>
              <div>{t('(ký, ghi rõ họ tên)')}</div>
            </div>
            <div>
              <b>{t('Thủ kho')}</b>
              <div>{t('(ký, ghi rõ họ tên)')}</div>
            </div>
            <div>
              <b>{t('Thu ngân')}</b>
              <div>{t('(ký, ghi rõ họ tên)')}</div>
            </div>
          </div>
        </>
      )}
    </PrintA4>
  );
}
