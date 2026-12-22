// SPDX-License-Identifier: GPL-3.0-or-later
// Biên bản đối chiếu công nợ in cho khách ký (BR-17). Tham số: ?from=&to=&siteId=
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.ts';
import { d as day, money } from '../lib/format.ts';
import { t } from '../lib/i18n.ts';
import { PrintA4 } from './PrintA4.tsx';

const TYPE: Record<string, string> = {
  opening: 'Nợ đầu kỳ',
  sale_debt: 'Bán chịu',
  debt_payment: 'Thu nợ',
  void_reversal: 'Hủy đơn',
  adjust: 'Điều chỉnh',
  delivery_fee: 'Phí vận chuyển',
  return_credit: 'Trả hàng / hủy phần chưa giao',
};

export default function PrintStatement() {
  const { id } = useParams();
  const sp = new URLSearchParams(location.search);
  const qs = new URLSearchParams({ from: sp.get('from') ?? '', to: sp.get('to') ?? '' });
  if (sp.get('siteId')) qs.set('siteId', sp.get('siteId')!);
  const q = useQuery({ queryKey: ['print-statement', id, qs.toString()], queryFn: () => api.get<any>(`/customers/${id}/statement?${qs}`) });
  const s = q.data;
  return (
    <PrintA4 ready={!!s} title={t('BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ')} sub={s && t('Từ {from} đến {to}', { from: day(s.from), to: day(s.to - 1) })}>
      {s && (
        <>
          <div className="meta">
            <div>{t('Khách hàng: {name}', { name: s.customer.name })}</div>
            <div>{t('Điện thoại: {phone}', { phone: s.customer.phone ?? '' })}</div>
            {s.site && <div style={{ gridColumn: 'span 2' }}>{t('Điểm giao: {name}', { name: `${s.site.name}${s.site.address ? ` (${s.site.address})` : ''}` })}</div>}
          </div>
          <table>
            <thead>
              <tr>
                <th>{t('Ngày')}</th>
                <th>{t('Chứng từ')}</th>
                <th>{t('Diễn giải')}</th>
                {!s.site && <th>{t('Điểm giao')}</th>}
                <th className="r">{t('Phát sinh tăng')}</th>
                <th className="r">{t('Phát sinh giảm')}</th>
                <th className="r">{t('Còn nợ')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={s.site ? 5 : 6} className="b">
                  {t('Nợ đầu kỳ')}
                </td>
                <td className="r b">{money(s.openingMinor)}</td>
              </tr>
              {s.entries.map((e: any) => (
                <tr key={e.id}>
                  <td>{day(e.createdAt)}</td>
                  <td>{e.docNo ?? ''}</td>
                  <td>{t(TYPE[e.type] ?? e.type)}{e.note ? ` · ${e.note}` : ''}</td>
                  {!s.site && <td>{e.siteName ?? ''}</td>}
                  <td className="r">{e.amountMinor > 0 ? money(e.amountMinor) : ''}</td>
                  <td className="r">{e.amountMinor < 0 ? money(-e.amountMinor) : ''}</td>
                  <td className="r">{money(e.balanceMinor)}</td>
                </tr>
              ))}
              <tr className="b">
                <td colSpan={s.site ? 3 : 4}>{t('Cộng phát sinh / nợ cuối kỳ')}</td>
                <td className="r">{money(s.increaseMinor)}</td>
                <td className="r">{money(s.decreaseMinor)}</td>
                <td className="r">{money(s.closingMinor)}</td>
              </tr>
            </tbody>
          </table>
          <p>{t('Hai bên thống nhất số nợ đến hết ngày {to} là {amount}.', { to: day(s.to - 1), amount: money(s.closingMinor) })}</p>
          <div className="sign">
            <div>
              <b>{t('Đại diện khách hàng')}</b>
              <div>{t('(ký, ghi rõ họ tên)')}</div>
            </div>
            <div>
              <b>{t('Đại diện cửa hàng')}</b>
              <div>{t('(ký, ghi rõ họ tên)')}</div>
            </div>
          </div>
        </>
      )}
    </PrintA4>
  );
}
