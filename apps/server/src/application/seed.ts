// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu mẫu để dùng thử (chọn trong wizard). Toàn bộ hàng mẫu có tiền tố mã "DEMO"; tên khách, NCC đều là tên giả.
import type { Row } from '../db/database.ts';
import type { AppContext } from '../core/context.ts';
import { loadActor } from './auth.ts';
import { businessDate, compactToDate } from '@water/shared';
import { saveRoute, saveSite, saveDriver, saveVehicle } from './water.ts';
import { saveSchedule } from './schedules.ts';
import { customerShellAction, shellStockAction } from './shells.ts';
import { saveCategory, saveProduct } from './catalog.ts';
import { confirmReceipt, saveReceipt } from './inventory.ts';
import { saveCustomer, saveSupplier } from './partners.ts';

interface U {
  u: string;
  /** hệ số so với đơn vị gốc (số thực, sẽ x1000) */
  f: number;
  retail: number;
  vp?: number;
  đl?: number;
}

export function seedSampleData(ctx: AppContext, adminId: string): void {
  const actor = loadActor(ctx, adminId, 'seed')!;
  const unit = (name: string) => ctx.db.get<Row>('SELECT id FROM units WHERE name = ?', name)!.id as string;
  const cat = {
    jug: saveCategory(ctx, actor, null, { name: 'Nước bình', active: true }),
    bottle: saveCategory(ctx, actor, null, { name: 'Nước chai', active: true }),
    acc: saveCategory(ctx, actor, null, { name: 'Phụ kiện', active: true }),
  };
  const P = (sku: string, name: string, categoryId: string, units: U[], shell?: { deposit: number; price: number }) =>
    saveProduct(ctx, actor, null, {
      sku,
      name,
      categoryId,
      trackInventory: true,
      active: true,
      returnable: !!shell,
      shellDepositMinor: shell?.deposit ?? 0,
      shellPriceMinor: shell?.price ?? 0,
      units: units.map((x) => ({
        unitId: unit(x.u),
        factorMilli: Math.round(x.f * 1000),
        isBase: x.f === 1,
        retailPriceMinor: x.retail,
        businessPriceMinor: x.vp ?? null,
        dealerPriceMinor: x.đl ?? null,
        barcodes: [],
        active: true,
      })),
    });
  const ids: Record<string, string> = {};
  ids.jug19 = P('DEMO01', 'Nước tinh khiết bình 19L (mẫu)', cat.jug, [{ u: 'Bình', f: 1, retail: 25000, vp: 22000, đl: 18000 }], { deposit: 50000, price: 70000 });
  ids.jug20 = P('DEMO02', 'Nước khoáng bình 20L có vòi (mẫu)', cat.jug, [{ u: 'Bình', f: 1, retail: 35000, vp: 32000, đl: 28000 }], { deposit: 60000, price: 80000 });
  ids.b500 = P('DEMO03', 'Nước tinh khiết chai 500ml (mẫu)', cat.bottle, [
    { u: 'Chai', f: 1, retail: 5000, vp: 4500, đl: 4000 },
    { u: 'Thùng', f: 24, retail: 96000, vp: 90000, đl: 84000 },
  ]);
  ids.b1500 = P('DEMO04', 'Nước tinh khiết chai 1,5L (mẫu)', cat.bottle, [
    { u: 'Chai', f: 1, retail: 9000, vp: 8500, đl: 7800 },
    { u: 'Lốc', f: 6, retail: 50000, vp: 48000, đl: 45000 },
    { u: 'Thùng', f: 12, retail: 96000, vp: 92000, đl: 86000 },
  ]);
  ids.pump = P('DEMO05', 'Vòi bơm bình nước (mẫu)', cat.acc, [{ u: 'Cái', f: 1, retail: 35000, vp: 32000, đl: 28000 }]);

  const sup = saveSupplier(ctx, actor, null, { name: 'Nhà máy nước tinh khiết (mẫu)', phone: '0900000001', address: null, note: 'Dữ liệu mẫu', active: true });
  const group = (code: string) => ctx.db.get<Row>('SELECT id FROM customer_groups WHERE code = ?', code)!.id as string;
  const cty = saveCustomer(ctx, actor, null, {
    name: 'Công ty An Phát (mẫu)',
    phone: '0911111111',
    groupId: group('VP'),
    creditLimitMinor: 5000000,
    paymentTermDays: 30,
    address: 'Tòa nhà mẫu, phường mẫu',
    taxCode: null,
    note: 'Công nợ tháng',
    active: true,
  });
  const hoa = saveCustomer(ctx, actor, null, {
    name: 'Chị Hoa (mẫu)',
    phone: '0922222222',
    groupId: group('LE'),
    creditLimitMinor: 500000,
    paymentTermDays: 0,
    address: 'Hẻm mẫu, phường mẫu',
    taxCode: null,
    note: 'Thu tiền khi giao',
    active: true,
  });
  const quan = saveCustomer(ctx, actor, null, { name: 'Quán cơm Bình Minh (mẫu)', phone: '0933333333', groupId: group('LE'), creditLimitMinor: 1000000, paymentTermDays: 7, address: null, taxCode: null, note: null, active: true });
  saveCustomer(ctx, actor, null, { name: 'Đại lý cấp 2 Phú Lợi (mẫu)', phone: '0944444444', groupId: group('DL'), creditLimitMinor: 10000000, paymentTermDays: 15, address: 'Huyện mẫu', taxCode: null, note: null, active: true });

  const v1 = saveVehicle(ctx, actor, null, { plate: '59X-000.01', name: 'Xe ba gác máy', capacityNote: '20 bình 19L', active: true });
  const v2 = saveVehicle(ctx, actor, null, { plate: '51C-000.02', name: 'Xe tải nhỏ 1 tấn', capacityNote: '60 bình 19L', active: true });
  const d1 = saveDriver(ctx, actor, null, { name: 'Tài xế Hùng (mẫu)', phone: '0955555555', active: true });
  const d2 = saveDriver(ctx, actor, null, { name: 'Tài xế Phúc (mẫu)', phone: '0966666666', active: true });
  const t1 = saveRoute(ctx, actor, null, { name: 'Tuyến 1 - phường mẫu (mẫu)', driverId: d1, vehicleId: v1, note: 'Giao buổi sáng', active: true });
  const t2 = saveRoute(ctx, actor, null, { name: 'Tuyến 2 - khu công nghiệp (mẫu)', driverId: d2, vehicleId: v2, note: null, active: true });

  const s1 = saveSite(ctx, actor, null, {
    customerId: cty,
    name: 'Văn phòng tầng 3 (mẫu)',
    address: 'Tầng 3 tòa nhà mẫu, phường mẫu',
    contactName: 'Chị Lễ tân',
    contactPhone: '0911111111',
    distanceKmMilli: 2500,
    routeId: t1,
    routeSeq: 1,
    status: 'active',
    note: 'Giao trước 9 giờ',
  });
  const s2 = saveSite(ctx, actor, null, {
    customerId: cty,
    name: 'Xưởng sản xuất (mẫu)',
    address: 'Lô B3 khu công nghiệp mẫu',
    contactName: 'Anh Bảo vệ',
    contactPhone: '0977777777',
    distanceKmMilli: 12000,
    routeId: t2,
    routeSeq: 1,
    status: 'active',
    note: null,
  });
  const s3 = saveSite(ctx, actor, null, {
    customerId: hoa,
    name: 'Nhà chị Hoa (mẫu)',
    address: 'Số 5 hẻm mẫu, phường mẫu',
    contactName: 'Chị Hoa',
    contactPhone: '0922222222',
    distanceKmMilli: 1500,
    routeId: t1,
    routeSeq: 2,
    status: 'active',
    note: null,
  });
  saveSite(ctx, actor, null, { customerId: quan, name: 'Quán cơm Bình Minh (mẫu)', address: 'Chợ mẫu, phường mẫu', contactName: null, contactPhone: null, distanceKmMilli: 3000, routeId: t1, routeSeq: 3, status: 'active', note: null });

  const unitOf = (productId: string, name = '') =>
    ctx.db.get<Row>(
      `SELECT pu.id FROM product_units pu JOIN product_variants v ON v.id = pu.variant_id JOIN units u ON u.id = pu.unit_id WHERE v.product_id = ? AND ${name ? 'u.name = ?' : 'pu.is_base = 1'}`,
      productId,
      ...(name ? [name] : []),
    )!.id as string;
  const variantOf = (productId: string) => ctx.db.get<Row>('SELECT id FROM product_variants WHERE product_id = ?', productId)!.id as string;
  const r1 = saveReceipt(ctx, actor, null, {
    supplierId: sup,
    note: 'Tồn đầu kỳ (dữ liệu mẫu)',
    items: [
      { productUnitId: unitOf(ids.jug19), qtyMilli: 200000, unitCostMinor: 9000 },
      { productUnitId: unitOf(ids.jug20), qtyMilli: 80000, unitCostMinor: 16000 },
      { productUnitId: unitOf(ids.b500), qtyMilli: 1200000, unitCostMinor: 2600 },
      { productUnitId: unitOf(ids.b1500), qtyMilli: 600000, unitCostMinor: 5200 },
      { productUnitId: unitOf(ids.pump), qtyMilli: 30000, unitCostMinor: 18000 },
    ],
  });
  confirmReceipt(ctx, actor, r1);
  // Vỏ rỗng đầu kỳ trong kho và vỏ khách đang giữ (đầu kỳ)
  shellStockAction(ctx, actor, { variantId: variantOf(ids.jug19), kind: 'purchase', qty: 60, broken: false, note: 'Vỏ rỗng đầu kỳ (dữ liệu mẫu)' });
  shellStockAction(ctx, actor, { variantId: variantOf(ids.jug20), kind: 'purchase', qty: 20, broken: false, note: 'Vỏ rỗng đầu kỳ (dữ liệu mẫu)' });
  customerShellAction(ctx, actor, cty, { variantId: variantOf(ids.jug19), kind: 'adjust', qty: 8, note: 'Vỏ khách giữ đầu kỳ (dữ liệu mẫu)' }, 'seed-shell-cty-19', null);
  customerShellAction(ctx, actor, hoa, { variantId: variantOf(ids.jug19), kind: 'adjust', qty: 2, note: 'Vỏ khách giữ đầu kỳ (dữ liệu mẫu)' }, 'seed-shell-hoa-19', null);

  const today = compactToDate(businessDate(ctx.now(), ctx.tz()));
  saveSchedule(ctx, actor, null, { siteId: s1, productUnitId: unitOf(ids.jug19), qtyMilli: 6000, mode: 'weekly', intervalDays: 7, weekdays: 0b0111110, startDate: today, active: true, note: 'Thứ 2 đến thứ 6' });
  saveSchedule(ctx, actor, null, { siteId: s2, productUnitId: unitOf(ids.jug20), qtyMilli: 4000, mode: 'interval', intervalDays: 3, weekdays: 0, startDate: today, active: true, note: null });
  saveSchedule(ctx, actor, null, { siteId: s3, productUnitId: unitOf(ids.jug19), qtyMilli: 2000, mode: 'interval', intervalDays: 7, weekdays: 0, startDate: today, active: true, note: null });
}
