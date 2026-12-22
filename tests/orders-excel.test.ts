// SPDX-License-Identifier: GPL-3.0-or-later
// Excel đơn hàng hằng ngày: tùy chọn trong Sao lưu, mặc định bật, giữ 5 bản gần nhất.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { Client, createProduct, idem, makeEnv, openShift, receive, type TestEnv } from './helpers.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/application/ordersExcel.ts';

let env: TestEnv;
let admin: Client;
const DAY = 86400_000;
// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');

beforeEach(async () => {
  env = await makeEnv();
  admin = await Client.login(env);
});
afterEach(async () => {
  await env.close();
});

async function sellThree() {
  const p = await createProduct(admin, 'Nước ngọt Cola', [{ unit: 'Lon', factor: 1, retail: 10000, wholesale: 9000, barcode: '8930000000011' }]);
  await receive(admin, p.unitIdByFactor(1), 10000, 7000);
  await openShift(admin);
  const d = await admin.ok<any>('POST', '/sales/drafts', {});
  await admin.ok('POST', `/sales/drafts/${d.id}/items`, { barcode: '8930000000011', qtyMilli: 3000 });
  const fresh = await admin.ok<any>('GET', `/sales/drafts/${d.id}`);
  const r = await admin.req(
    'POST',
    `/sales/drafts/${d.id}/checkout`,
    { expectedVersion: fresh.version, payments: [{ method: 'cash', amountMinor: 30000, tenderedMinor: 30000 }], debtMinor: 0 },
    { 'idempotency-key': idem() },
  );
  expect(r.statusCode).toBe(201);
  return r.json();
}

/** Bình 19L có vỏ (cọc 50.000), đơn giao tận nơi 3 bình, giao xong thu cọc 1 vỏ. */
async function deliverJugs() {
  const p = await createProduct(admin, 'Nước tinh khiết bình 19L', [{ unit: 'Bình', factor: 1, retail: 25000 }]);
  const prod = p.product;
  await admin.ok('PUT', `/products/${prod.id}`, { name: prod.name, sku: prod.sku, trackInventory: true, active: true, returnable: true, shellDepositMinor: 50000, shellPriceMinor: 70000, units: prod.units });
  await receive(admin, p.unitIdByFactor(1), 100_000, 9000);
  const cus = (await admin.ok<any>('POST', '/customers', { name: 'Văn phòng Minh Phát', active: true, creditLimitMinor: 10_000_000, paymentTermDays: 30 })).id;
  const site = (await admin.ok<any>('POST', '/sites', { customerId: cus, name: 'Văn phòng', address: '1 đường A', status: 'active' })).id;
  const d = await admin.ok<any>('POST', '/sales/drafts', {});
  await admin.ok('PATCH', `/sales/drafts/${d.id}`, { customerId: cus });
  await admin.ok('PATCH', `/sales/drafts/${d.id}`, { siteId: site, fulfillment: 'delivery' });
  await admin.ok('POST', `/sales/drafts/${d.id}/items`, { productUnitId: p.unitIdByFactor(1), qtyMilli: 3000 });
  const fresh = await admin.ok<any>('GET', `/sales/drafts/${d.id}`);
  const r = await admin.req('POST', `/sales/drafts/${d.id}/checkout`, { expectedVersion: fresh.version, payments: [], debtMinor: fresh.totals.totalMinor }, { 'idempotency-key': idem() });
  expect(r.statusCode, r.body).toBe(201);
  const sale = await admin.ok<any>('GET', `/sales/${r.json().saleId}`);
  const did = (await admin.ok<any>('POST', '/deliveries', { saleId: sale.id, feeMode: 'free', items: [{ saleItemId: sale.items[0].id, qtyMilli: 3000 }] })).id;
  const del = await admin.ok<any>('GET', `/deliveries/${did}`);
  await admin.ok('POST', `/deliveries/${did}/confirm`, {
    receiverName: 'Chị Lan',
    signed: true,
    items: [{ deliveryItemId: del.items[0].id, deliveredQtyMilli: 3000 }],
    shells: [{ variantId: prod.variantId, emptiesCollected: 0, depositQty: 1 }],
  });
  return del;
}

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày xuất đúng 1 file có đơn, dòng hàng, phiếu giao, vỏ bình; chạy lại không xuất trùng', async () => {
    const settings = await admin.ok<any>('GET', '/settings');
    expect(settings.backupOrdersExcel).toBe(true);
    await sellThree();
    const del = await deliverJugs();
    expect(await runDailyOrdersExcel(env.ctx)).toEqual([]); // ngày đang bán chưa xuất
    env.clock.now += DAY;
    expect(await runDailyOrdersExcel(env.ctx)).toEqual(['DonHang_2026-12-14.xlsx']);
    expect(await runDailyOrdersExcel(env.ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(env.ctx), 'DonHang_2026-12-14.xlsx'));
    const orders = wb.getWorksheet('Đơn hàng')!;
    expect(orders.rowCount).toBe(3);
    const pickup = orders.getRow(2);
    expect(pickup.getCell(5).value).toBe('Tại cửa hàng');
    expect(pickup.getCell(11).value).toBe(30000); // Tổng tiền
    expect(pickup.getCell(14).value).toBe('Tiền mặt');
    const delivery = orders.getRow(3);
    expect(delivery.getCell(4).value).toBe('Văn phòng Minh Phát - Văn phòng');
    expect(delivery.getCell(5).value).toBe('Giao tận nơi');
    expect(delivery.getCell(6).value).toBe('1 đường A');
    expect(delivery.getCell(7).value).toBe('Đã giao');
    expect(delivery.getCell(11).value).toBe(75000);
    expect(delivery.getCell(13).value).toBe(75000); // Ghi nợ
    const items = wb.getWorksheet('Chi tiết hàng')!;
    expect(items.rowCount).toBe(3);
    expect(items.getRow(2).getCell(3).value).toBe('Nước ngọt Cola');
    expect(items.getRow(2).getCell(5).value).toBe(3);
    expect(items.getRow(2).getCell(6).value).toBeNull(); // đơn lấy tại cửa hàng: cột Đã giao để trống
    expect(items.getRow(3).getCell(6).value).toBe(3); // Đã giao
    const trips = wb.getWorksheet('Phiếu giao')!;
    expect(trips.rowCount).toBe(2);
    expect(trips.getRow(2).getCell(1).value).toBe(del.docNo);
    expect(trips.getRow(2).getCell(4).value).toBe('Đã giao');
    expect(trips.getRow(2).getCell(13).value).toBe('Chị Lan');
    const shells = wb.getWorksheet('Vỏ bình')!;
    const kinds = [2, 3].map((r) => [shells.getRow(r).getCell(2).value, shells.getRow(r).getCell(5).value, shells.getRow(r).getCell(6).value]);
    expect(kinds).toEqual(expect.arrayContaining([['Giao bình đầy', 3, 0], ['Thu cọc vỏ', 1, 50000]]));
  });

  it('API liệt kê và tải về; thu ngân không có quyền; tên file lạ bị chặn', async () => {
    await sellThree();
    env.clock.now += DAY;
    await runDailyOrdersExcel(env.ctx);
    admin = await Client.login(env); // phiên cũ hết hạn sau khi đồng hồ qua ngày
    const list = await admin.ok<any>('GET', '/admin/orders-excel');
    expect(list.enabled).toBe(true);
    expect(list.keep).toBe(5);
    expect(list.items.map((f: any) => f.name)).toEqual(['DonHang_2026-12-14.xlsx']);
    const dl = await admin.get('/admin/orders-excel/DonHang_2026-12-14.xlsx/download');
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await admin.get('/admin/orders-excel/..%2Fpos.db/download')).statusCode).toBe(422);
    await admin.ok('POST', '/admin/users', { username: 'thungan', fullName: 'Thu Ngân', role: 'cashier', password: 'cashier123', pin: '5555', active: true });
    const cashier = await Client.login(env, 'thungan', 'cashier123');
    expect((await cashier.get('/admin/orders-excel')).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, cả ở thư mục sao lưu ngoài', async () => {
    const ext = path.join(env.dir, 'usb');
    env.ctx.setSetting('backupExternalDir', ext);
    await sellThree();
    const dir = ordersExcelDir(env.ctx);
    fs.mkdirSync(path.join(ext, 'excel'), { recursive: true });
    for (let d = 1; d <= 6; d++) {
      const n = `DonHang_2026-12-0${d}.xlsx`;
      fs.writeFileSync(path.join(dir, n), 'x');
      fs.writeFileSync(path.join(ext, 'excel', n), 'x');
    }
    fs.writeFileSync(path.join(dir, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(env.ctx, '20261214')).toBe('DonHang_2026-12-14.xlsx');
    const kept = fs.readdirSync(dir).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', 'DonHang_2026-12-14.xlsx']);
    expect(fs.readdirSync(path.join(ext, 'excel')).sort()).toEqual(kept);
    expect(fs.existsSync(path.join(dir, 'ghi-chu.txt'))).toBe(true);
  });

  it('ngày không có đơn không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(env.ctx, '20261214')).toBeNull();
    const s = await admin.ok<any>('GET', '/settings');
    await admin.ok('PUT', '/settings', { ...s, backupOrdersExcel: false, timezone: undefined });
    expect((await admin.ok<any>('GET', '/settings')).backupOrdersExcel).toBe(false);
    await sellThree();
    env.clock.now += DAY;
    expect(await runDailyOrdersExcel(env.ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(env.ctx))).toEqual([]);
  });
});
