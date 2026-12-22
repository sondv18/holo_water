// SPDX-License-Identifier: GPL-3.0-or-later
// Khung in khổ A4 (phiếu giao hàng có ký nhận, đối chiếu công nợ, báo giá).
import { useEffect, type ReactNode } from 'react';
import { autoPrint } from '../lib/print.ts';
import { t } from '../lib/i18n.ts';
import { useStoreSettings } from './PrintShell.tsx';

export function PrintA4({ ready, title, sub, children }: { ready: boolean; title: string; sub?: ReactNode; children: ReactNode }) {
  const s = useStoreSettings();
  const ok = ready && !!s.data;
  useEffect(() => {
    if (ok) autoPrint();
  }, [ok]);
  if (!s.data) return null;
  return (
    <div className="a4">
      <style>{`
        @page { size: A4; margin: 12mm; }
        html, body, #root { height: auto; background: #fff; }
        .a4 { font-family: Arial, 'Segoe UI', sans-serif; font-size: 12px; color: #000; line-height: 1.4; max-width: 186mm; margin: 0 auto; }
        .a4 h1 { font-size: 18px; text-align: center; margin: 8px 0 2px; }
        .a4 .sub { text-align: center; margin-bottom: 10px; }
        .a4 table { width: 100%; border-collapse: collapse; margin: 8px 0; }
        .a4 th, .a4 td { border: 1px solid #555; padding: 3px 5px; vertical-align: top; }
        .a4 th { background: #eee; }
        .a4 .r { text-align: right; }
        .a4 .c { text-align: center; }
        .a4 .b { font-weight: bold; }
        .a4 .sign { display: flex; justify-content: space-around; margin-top: 18px; text-align: center; }
        .a4 .sign > div { width: 30%; height: 90px; }
        .a4 .sign > div > div { font-size: 11px; color: #555; }
        .a4 .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; }
        @media screen { body { background: #e2e8f0; } .a4 { background: #fff; padding: 12mm; margin: 16px auto; box-shadow: 0 1px 4px rgba(0,0,0,.2); } }
      `}</style>
      <div>
        <div className="b" style={{ fontSize: 14 }}>{s.data.name}</div>
        {s.data.address && <div>{s.data.address}</div>}
        {s.data.phone && <div>{t('ĐT: {phone}', { phone: s.data.phone })}</div>}
        {s.data.taxCode && <div>{t('MST: {code}', { code: s.data.taxCode })}</div>}
      </div>
      <h1>{title}</h1>
      {sub && <div className="sub">{sub}</div>}
      {children}
    </div>
  );
}
