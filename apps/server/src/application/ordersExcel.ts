// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel danh sách đơn hằng ngày, cất cạnh bản sao lưu (tùy chọn trong Sao lưu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO: phần riêng của từng ngành chỉ là hàm dailyOrderSheets() bên dưới
// (đơn là gì, cột nào). Phần còn lại (lịch xuất, tên file, giữ 5 bản, chép ra thư mục ngoài, tải về) giữ nguyên.
import fs from 'node:fs';
import path from 'node:path';
import { businessDate, zonedDateToEpoch } from '@water/shared';
import type { AppContext } from '../core/context.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { backupDir, externalBackupDir } from './backup.ts';
import { sheetToXlsx } from './io.ts';
import type { Sheet } from './reports.ts';

/** Số file Excel giữ lại (mỗi nơi lưu). */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const PREFIX = 'DonHang_';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>('backupOrdersExcel', true);
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupDir(ctx), 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const dashed = (day: string) => `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
const fileName = (day: string) => `${PREFIX}${dashed(day)}.xlsx`;

/** Ngày kinh doanh (YYYYMMDD) cách hôm nay `back` ngày, theo múi giờ cửa hàng. */
function dayBefore(ctx: AppContext, back: number): string {
  const tz = ctx.tz();
  const today = zonedDateToEpoch(businessDate(ctx.now(), tz), tz);
  // Lùi từng ngày theo giờ cửa hàng (an toàn với giờ mùa hè): lấy giữa trưa ngày trước rồi tính lại ngày.
  return businessDate(today - back * 86400_000 + 12 * 3600_000, tz);
}

/** Khoảng giờ [00:00, 24:00) của một ngày kinh doanh theo múi giờ cửa hàng (an toàn với giờ mùa hè). */
function dayRange(ctx: AppContext, day: string): [number, number] {
  const tz = ctx.tz();
  const from = zonedDateToEpoch(day, tz);
  return [from, zonedDateToEpoch(businessDate(from + 36 * 3600_000, tz), tz)];
}

const METHOD: Record<string, string> = { cash: 'Tiền mặt', bank_transfer: 'Chuyển khoản', card: 'Thẻ', debt: 'Ghi nợ' };
const methods = (v: unknown) =>
  String(v ?? '')
    .split(', ')
    .filter(Boolean)
    .map((m) => METHOD[m] ?? m)
    .join(', ');
const SALE_DELIVERY: Record<string, string> = { none: '', pending: 'Chờ giao', partial: 'Giao một phần', done: 'Đã giao' };
const DELIVERY_STATUS: Record<string, string> = { planned: 'Chờ giao', delivered: 'Đã giao', cancelled: 'Đã hủy' };
const SHELL_KIND: Record<string, string> = {
  deliver: 'Giao bình đầy',
  collect: 'Thu vỏ rỗng',
  exchange: 'Đổi bình hỏng',
  deposit: 'Thu cọc vỏ',
  refund: 'Trả cọc vỏ',
  lost: 'Khách mất vỏ',
  adjust: 'Điều chỉnh vỏ khách',
};

/**
 * PHẦN RIÊNG TỪNG APP: các trang tính cho đơn của một ngày kinh doanh.
 * HOLO Water: Đơn hàng (đơn bán trong ngày, cả đơn giao tận nơi và đơn đã hủy) + Chi tiết hàng
 * + Phiếu giao (phiếu lập hoặc giao xong trong ngày) + Vỏ bình (giao/thu vỏ, cọc vỏ của khách trong ngày).
 * Hai trang sau chỉ có khi ngày đó có phát sinh.
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const sid = ctx.storeId();
  const [from, to] = dayRange(ctx, day);
  const orders = ctx.db.all<Row>(
    `SELECT s.id, s.invoice_no, s.sold_at, s.status, s.customer_name_snapshot, u.full_name AS cashier_name, s.fulfillment,
            s.delivery_address, s.delivery_status, st.name AS site_name,
            s.gross_minor, s.discount_minor, s.total_minor, s.paid_minor, s.debt_minor, s.note, s.void_reason,
            (SELECT GROUP_CONCAT(p.method, ', ') FROM payments p WHERE p.sale_id = s.id AND p.kind = 'payment') AS methods
     FROM sales s JOIN users u ON u.id = s.cashier_id LEFT JOIN sites st ON st.id = s.site_id
     WHERE s.store_id = ? AND s.business_date = ? ORDER BY s.sold_at`,
    sid,
    day,
  );
  const items = ctx.db.all<Row>(
    `SELECT s.invoice_no, i.sku_snapshot, i.name_snapshot, i.unit_name_snapshot, i.qty_milli, i.delivered_qty_milli, i.unit_price_minor,
            i.discount_minor + i.allocated_order_discount_minor AS discount_minor, i.line_total_minor, s.status, s.fulfillment
     FROM sale_items i JOIN sales s ON s.id = i.sale_id
     WHERE s.store_id = ? AND s.business_date = ? ORDER BY s.sold_at, i.sort_order`,
    sid,
    day,
  );
  const deliveries = ctx.db.all<Row>(
    `SELECT d.doc_no, s.invoice_no, s.customer_name_snapshot, d.status, d.address, dr.name AS driver_name, v.plate AS vehicle_plate,
            d.created_at, d.delivered_at, d.ship_fee_minor + d.loading_fee_minor AS fee_minor, d.collected_minor, d.collect_method,
            d.receiver_name, d.note, d.cancel_reason
     FROM deliveries d JOIN sales s ON s.id = d.sale_id LEFT JOIN drivers dr ON dr.id = d.driver_id LEFT JOIN vehicles v ON v.id = d.vehicle_id
     WHERE d.store_id = ? AND COALESCE(d.delivered_at, d.created_at) >= ? AND COALESCE(d.delivered_at, d.created_at) < ?
     ORDER BY COALESCE(d.delivered_at, d.created_at)`,
    sid,
    from,
    to,
  );
  const shells = ctx.db.all<Row>(
    `SELECT m.created_at, m.kind, c.name AS customer_name, p.name AS product_name, m.qty, m.deposit_minor_delta, m.money_method,
            COALESCE(m.doc_no, d.doc_no) AS doc_no, m.note
     FROM shell_movements m JOIN product_variants pv ON pv.id = m.variant_id JOIN products p ON p.id = pv.product_id
     LEFT JOIN customers c ON c.id = m.customer_id LEFT JOIN deliveries d ON d.id = m.delivery_id
     WHERE m.store_id = ? AND m.customer_id IS NOT NULL AND m.created_at >= ? AND m.created_at < ? ORDER BY m.created_at`,
    sid,
    from,
    to,
  );
  const sheets: Sheet[] = [
    {
      title: 'Đơn hàng',
      columns: [
        { key: 'invoiceNo', header: 'Số phiếu' },
        { key: 'soldAt', header: 'Giờ bán', type: 'datetime' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'fulfillment', header: 'Nhận hàng' },
        { key: 'address', header: 'Địa chỉ giao' },
        { key: 'delivery', header: 'Giao hàng' },
        { key: 'cashier', header: 'Thu ngân' },
        { key: 'gross', header: 'Tiền hàng', type: 'money' },
        { key: 'discount', header: 'Giảm giá', type: 'money' },
        { key: 'total', header: 'Tổng tiền', type: 'money' },
        { key: 'paid', header: 'Đã trả', type: 'money' },
        { key: 'debt', header: 'Ghi nợ', type: 'money' },
        { key: 'methods', header: 'Hình thức' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: orders.map((o) => ({
        invoiceNo: o.invoice_no,
        soldAt: o.sold_at,
        status: o.status === 'voided' ? 'Đã hủy' : 'Hoàn tất',
        customer: [o.customer_name_snapshot, o.site_name].filter(Boolean).join(' - '),
        fulfillment: o.fulfillment === 'delivery' ? 'Giao tận nơi' : 'Tại cửa hàng',
        address: o.fulfillment === 'delivery' ? o.delivery_address ?? '' : '',
        delivery: o.fulfillment === 'delivery' ? SALE_DELIVERY[o.delivery_status as string] ?? '' : '',
        cashier: o.cashier_name,
        gross: o.gross_minor,
        discount: o.discount_minor,
        total: o.total_minor,
        paid: o.paid_minor,
        debt: o.debt_minor,
        methods: methods(o.methods),
        note: o.status === 'voided' ? o.void_reason ?? '' : o.note ?? '',
      })),
    },
    {
      title: 'Chi tiết hàng',
      columns: [
        { key: 'invoiceNo', header: 'Số phiếu' },
        { key: 'sku', header: 'Mã hàng' },
        { key: 'name', header: 'Tên hàng' },
        { key: 'unit', header: 'Đơn vị' },
        { key: 'qty', header: 'Số lượng', type: 'qty' },
        { key: 'delivered', header: 'Đã giao', type: 'qty' },
        { key: 'price', header: 'Đơn giá', type: 'money' },
        { key: 'discount', header: 'Giảm giá', type: 'money' },
        { key: 'total', header: 'Thành tiền', type: 'money' },
        { key: 'status', header: 'Trạng thái' },
      ],
      rows: items.map((i) => ({
        invoiceNo: i.invoice_no,
        sku: i.sku_snapshot,
        name: i.name_snapshot,
        unit: i.unit_name_snapshot,
        qty: i.qty_milli,
        delivered: i.fulfillment === 'delivery' ? i.delivered_qty_milli : null, // đơn lấy tại cửa hàng: để trống
        price: i.unit_price_minor,
        discount: i.discount_minor,
        total: i.line_total_minor,
        status: i.status === 'voided' ? 'Đã hủy' : 'Hoàn tất',
      })),
    },
  ];
  if (deliveries.length)
    sheets.push({
      title: 'Phiếu giao',
      columns: [
        { key: 'docNo', header: 'Số phiếu giao' },
        { key: 'invoiceNo', header: 'Số phiếu bán' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'address', header: 'Địa chỉ' },
        { key: 'driver', header: 'Tài xế' },
        { key: 'vehicle', header: 'Xe' },
        { key: 'createdAt', header: 'Giờ lập', type: 'datetime' },
        { key: 'deliveredAt', header: 'Giờ giao', type: 'datetime' },
        { key: 'fee', header: 'Phí giao', type: 'money' },
        { key: 'collected', header: 'Thu khi giao', type: 'money' },
        { key: 'collectMethod', header: 'Hình thức thu' },
        { key: 'receiver', header: 'Người nhận' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: deliveries.map((d) => ({
        docNo: d.doc_no,
        invoiceNo: d.invoice_no,
        customer: d.customer_name_snapshot ?? '',
        status: DELIVERY_STATUS[d.status as string] ?? d.status,
        address: d.address,
        driver: d.driver_name ?? '',
        vehicle: d.vehicle_plate ?? '',
        createdAt: d.created_at,
        deliveredAt: d.delivered_at,
        fee: d.fee_minor,
        collected: d.collected_minor,
        collectMethod: d.collect_method ? METHOD[d.collect_method as string] ?? d.collect_method : '',
        receiver: d.receiver_name ?? '',
        note: d.status === 'cancelled' ? d.cancel_reason ?? '' : d.note ?? '',
      })),
    });
  if (shells.length)
    sheets.push({
      title: 'Vỏ bình',
      columns: [
        { key: 'at', header: 'Giờ', type: 'datetime' },
        { key: 'kind', header: 'Nghiệp vụ' },
        { key: 'customer', header: 'Khách hàng' },
        { key: 'product', header: 'Loại bình' },
        { key: 'qty', header: 'Số vỏ', type: 'number' },
        { key: 'deposit', header: 'Tiền cọc', type: 'money' },
        { key: 'method', header: 'Hình thức' },
        { key: 'docNo', header: 'Số phiếu' },
        { key: 'note', header: 'Ghi chú' },
      ],
      rows: shells.map((m) => ({
        at: m.created_at,
        kind: SHELL_KIND[m.kind as string] ?? m.kind,
        customer: m.customer_name ?? '',
        product: m.product_name,
        qty: m.qty,
        deposit: m.deposit_minor_delta,
        method: m.money_method ? METHOD[m.money_method as string] ?? m.money_method : '',
        docNo: m.doc_no ?? '',
        note: m.note ?? '',
      })),
    });
  return sheets;
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày (ghi đè nếu đã có). Ngày không có đơn thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = fileName(day);
  const buf = await sheetToXlsx(ctx, sheets);
  const dir = ordersExcelDir(ctx);
  fs.writeFileSync(path.join(dir, name), buf);
  prune(dir);
  const ext = externalBackupDir(ctx);
  if (ext) {
    try {
      const extDir = path.join(ext, 'excel');
      fs.mkdirSync(extDir, { recursive: true });
      fs.copyFileSync(path.join(dir, name), path.join(extDir, name));
      prune(extDir);
    } catch (e) {
      ctx.setMeta('last_orders_excel_error', (e as Error).message);
    }
  }
  return name;
}

/**
 * Gọi định kỳ (cùng nhịp sao lưu hằng ngày). Xuất các ngày đã kết thúc chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Ngày hôm nay chưa xuất vì còn đang bán.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const yesterday = dayBefore(ctx, 1);
  const last = ctx.getMeta('orders_excel_last_day') ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = dayBefore(ctx, back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta('orders_excel_last_day', yesterday);
  return done;
}

export function listOrdersExcel(ctx: AppContext) {
  const dir = ordersExcelDir(ctx);
  return fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
}

export function readOrdersExcel(ctx: AppContext, name: string): Buffer {
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
