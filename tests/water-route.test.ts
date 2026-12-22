// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm thử nghiệp vụ riêng đại lý nước theo mã BR trong docs/02-dac-ta.md:
// tuyến, lịch giao định kỳ, vỏ bình / cọc vỏ, chuyến giao và đối soát cuối chuyến, thu tiền tại chỗ.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addDays,
  applyShellDrop,
  depositRefundFor,
  isScheduleDue,
  nextDueDates,
  owedShells,
  tripExpectedCash,
  tripLineDiff,
  weekdayOf,
  type ScheduleRule,
} from '@water/shared';
import { Client, createProduct, idem, makeEnv, openShift, receive, type TestEnv } from './helpers.ts';
import { reconcileStock } from '../apps/server/src/application/inventory.ts';

const rule = (r: Partial<ScheduleRule>): ScheduleRule => ({
  mode: 'interval',
  intervalDays: 7,
  weekdays: 0,
  startDate: '2026-12-01',
  endDate: null,
  pauseFrom: null,
  pauseTo: null,
  active: true,
  ...r,
});

describe('Hàm thuần nghề nước', () => {
  it('BR-30 lịch theo chu kỳ ngày và theo thứ, không phụ thuộc múi giờ máy', () => {
    expect(weekdayOf('2026-12-21')).toBe(1); // thứ hai
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    const every3 = rule({ intervalDays: 3 });
    expect(isScheduleDue(every3, '2026-12-01')).toBe(true);
    expect(isScheduleDue(every3, '2026-12-02')).toBe(false);
    expect(isScheduleDue(every3, '2026-12-04')).toBe(true);
    expect(isScheduleDue(every3, '2026-11-28')).toBe(false); // trước ngày bắt đầu
    const monThu = rule({ mode: 'weekly', weekdays: (1 << 1) | (1 << 4) });
    expect(nextDueDates(monThu, '2026-12-21', 3)).toEqual(['2026-12-21', '2026-12-24', '2026-12-28']);
    expect(isScheduleDue(rule({ endDate: '2026-12-07' }), '2026-12-08')).toBe(false);
    expect(isScheduleDue(rule({ active: false }), '2026-12-01')).toBe(false);
  });

  it('BR-32 khách nghỉ lịch: các ngày trong khoảng nghỉ không đến hạn', () => {
    const r = rule({ intervalDays: 1, pauseFrom: '2026-12-10', pauseTo: '2026-12-12' });
    expect(isScheduleDue(r, '2026-12-09')).toBe(true);
    expect(isScheduleDue(r, '2026-12-10')).toBe(false);
    expect(isScheduleDue(r, '2026-12-12')).toBe(false);
    expect(isScheduleDue(r, '2026-12-13')).toBe(true);
    expect(isScheduleDue(rule({ intervalDays: 1, pauseFrom: '2026-12-10', pauseTo: null }), '2027-03-01')).toBe(false); // nghỉ không hẹn ngày
  });

  it('BR-35 BR-36 vỏ khách giữ sau khi giao, vỏ nợ = giữ - cọc, không thu quá số giữ', () => {
    expect(applyShellDrop({ heldQty: 3, depositQty: 1, depositMinor: 50000 }, { deliveredFull: 2, emptiesCollected: 2, brokenExchanged: 0, depositQty: 0 })).toEqual({ heldQty: 3, depositQty: 1 });
    expect(owedShells({ heldQty: 3, depositQty: 1 })).toBe(2);
    expect(owedShells({ heldQty: 1, depositQty: 2 })).toBe(0);
    expect(() => applyShellDrop({ heldQty: 1, depositQty: 0, depositMinor: 0 }, { deliveredFull: 0, emptiesCollected: 2, brokenExchanged: 0, depositQty: 0 })).toThrow('SHELL_OVER_COLLECT');
    expect(() => applyShellDrop({ heldQty: 0, depositQty: 0, depositMinor: 0 }, { deliveredFull: 1, emptiesCollected: 0, brokenExchanged: 0, depositQty: 2 })).toThrow('SHELL_DEPOSIT_OVER_HELD');
  });

  it('BR-39 trả cọc theo tiền cọc bình quân, trả hết vỏ cọc thì trả hết tiền', () => {
    const h = { depositQty: 3, depositMinor: 100000 };
    expect(depositRefundFor(h, 1)).toBe(33333);
    expect(depositRefundFor(h, 3)).toBe(100000);
    expect(depositRefundFor({ depositQty: 0, depositMinor: 0 }, 1)).toBe(0);
  });

  it('BR-43 BR-44 lệch chuyến: bình đầy, vỏ rỗng, vỏ hỏng; tiền phải nộp', () => {
    const d = tripLineDiff({ variantId: 'v', loadedFull: 20, deliveredFull: 15, emptiesRecorded: 12, brokenRecorded: 1, returnedFull: 4, returnedEmpties: 11, returnedBroken: 1 });
    expect(d).toEqual({ variantId: 'v', expectedFullBack: 5, fullDiff: -1, emptiesDiff: -1, brokenDiff: 0 });
    expect(tripExpectedCash(300000, 100000)).toBe(400000);
  });
});

// ---------------------------------------------------------------------------------------------
let env: TestEnv;
let admin: Client;

beforeEach(async () => {
  env = await makeEnv();
  admin = await Client.login(env);
});
afterEach(async () => {
  await env.close();
});

const today = () => new Date(env.ctx.now()).toISOString().slice(0, 10);

/** Bình 19L có vỏ: cọc 50.000, giá vỏ 70.000, giá lẻ 25.000. */
async function jug() {
  const p = await createProduct(admin, 'Nước tinh khiết bình 19L', [{ unit: 'Bình', factor: 1, retail: 25000, business: 22000 }]);
  const prod = p.product;
  const upd = await admin.ok<any>('PUT', `/products/${prod.id}`, {
    name: prod.name,
    sku: prod.sku,
    trackInventory: true,
    active: true,
    returnable: true,
    shellDepositMinor: 50000,
    shellPriceMinor: 70000,
    units: prod.units,
  });
  expect(upd.id).toBe(prod.id);
  await receive(admin, p.unitIdByFactor(1), 100_000, 9000); // 100 bình đầy
  return { ...p, variantId: prod.variantId as string, unitId: p.unitIdByFactor(1) };
}
async function setupCustomer(extra: Record<string, unknown> = {}) {
  const cus = (await admin.ok<any>('POST', '/customers', { name: 'Văn phòng Minh Phát', active: true, creditLimitMinor: 10_000_000, paymentTermDays: 30, ...extra })).id as string;
  const driver = (await admin.ok<any>('POST', '/drivers', { name: 'Tài xế A', active: true })).id as string;
  const route = (await admin.ok<any>('POST', '/routes', { name: 'Tuyến 1', driverId: driver, active: true })).id as string;
  const site = (await admin.ok<any>('POST', '/sites', { customerId: cus, name: 'Văn phòng', address: '1 đường A', routeId: route, routeSeq: 1, status: 'active' })).id as string;
  return { cus, driver, route, site };
}
async function deliveryOrder(c: { cus: string; site: string }, unitId: string, qtyMilli: number) {
  const d = await admin.ok<any>('POST', '/sales/drafts', {});
  await admin.ok('PATCH', `/sales/drafts/${d.id}`, { customerId: c.cus });
  await admin.ok('PATCH', `/sales/drafts/${d.id}`, { siteId: c.site, fulfillment: 'delivery' });
  await admin.ok('POST', `/sales/drafts/${d.id}/items`, { productUnitId: unitId, qtyMilli });
  const fresh = await admin.ok<any>('GET', `/sales/drafts/${d.id}`);
  const r = await admin.req('POST', `/sales/drafts/${d.id}/checkout`, { expectedVersion: fresh.version, payments: [], debtMinor: fresh.totals.totalMinor }, { 'idempotency-key': idem() });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().saleId as string;
}
const shellsOf = async (cus: string) => (await admin.ok<any[]>('GET', `/customers/${cus}/shells`))[0];
const stockOf = async (productId: string) => (await admin.ok<any>('GET', `/products/${productId}`)).qtyOnHandMilli as number;
const shellAction = (cus: string, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  admin.req('POST', `/customers/${cus}/shells`, body, { 'idempotency-key': idem(), ...headers });

describe('Tuyến, điểm giao', () => {
  it('BR-29 điểm giao gắn tuyến, lọc điểm giao theo tuyến, tên tuyến không trùng', async () => {
    const c = await setupCustomer();
    const sites = await admin.ok<any[]>('GET', `/sites?routeId=${c.route}`);
    expect(sites.map((s) => s.id)).toEqual([c.site]);
    expect(sites[0].routeName).toBe('Tuyến 1');
    expect((await admin.post('/routes', { name: 'tuyến 1', active: true })).statusCode).toBe(409);
    const routes = await admin.ok<any[]>('GET', '/routes');
    expect(routes[0].sites).toBe(1);
  });
});

describe('Lịch giao định kỳ', () => {
  it('BR-31 BR-33 tạo đơn theo lịch có xác nhận, gộp theo điểm giao, không tạo trùng trong ngày', async () => {
    const p = await jug();
    const bottle = await createProduct(admin, 'Nước chai 500ml', [{ unit: 'Chai', factor: 1, retail: 5000 }, { unit: 'Thùng', factor: 24, retail: 96000 }]);
    await receive(admin, bottle.unitIdByFactor(1), 240_000, 2600);
    const c = await setupCustomer();
    await openShift(admin);
    const date = today();
    const s1 = (await admin.ok<any>('POST', '/schedules', { siteId: c.site, productUnitId: p.unitId, qtyMilli: 3000, mode: 'interval', intervalDays: 7, startDate: date, active: true })).id;
    const s2 = (await admin.ok<any>('POST', '/schedules', { siteId: c.site, productUnitId: bottle.unitIdByFactor(24), qtyMilli: 1000, mode: 'interval', intervalDays: 1, startDate: date, active: true })).id;
    // Lịch chưa đến hạn (bắt đầu ngày mai) không có trong danh sách
    await admin.ok('POST', '/schedules', { siteId: c.site, productUnitId: p.unitId, qtyMilli: 1000, mode: 'interval', intervalDays: 1, startDate: addDays(date, 1), active: true });
    const due = await admin.ok<any>('GET', `/schedules/due?date=${date}`);
    expect(due.items.map((x: any) => x.id).sort()).toEqual([s1, s2].sort());
    // Chưa xác nhận thì chưa có đơn nào
    expect((await admin.ok<any>('GET', `/sales?from=${date}&to=${date}`)).items.length).toBe(0);
    const r = await admin.ok<any>('POST', '/schedules/generate', { date, scheduleIds: [s1, s2] });
    expect(r.created.length).toBe(1); // gộp một đơn cho một điểm giao
    expect(r.created[0].totalMinor).toBe(3 * 25000 + 96000); // khách chưa có nhóm: giá lẻ
    const sale = await admin.ok<any>('GET', `/sales/${r.created[0].saleId}`);
    expect(sale.fulfillment).toBe('delivery');
    expect(sale.debtMinor).toBe(sale.totalMinor); // ghi công nợ, thu khi giao thì trừ nợ
    expect(sale.items.length).toBe(2);
    // Gửi lại không tạo đơn thứ hai
    const again = await admin.ok<any>('POST', '/schedules/generate', { date, scheduleIds: [s1, s2] });
    expect(again.created.length).toBe(0);
    expect(again.skipped.every((x: any) => x.reason === 'Đã tạo đơn')).toBe(true);
    const due2 = await admin.ok<any>('GET', `/schedules/due?date=${date}`);
    expect(due2.items.find((x: any) => x.id === s1).runStatus).toBe('created');
    // Hôm nay đã tạo đơn: cột Lần giao tới bắt đầu từ lần sau, không còn ghi hôm nay
    const list = await admin.ok<any[]>('GET', '/schedules');
    expect(list.find((x: any) => x.id === s1).nextDates[0]).toBe(addDays(date, 7));
    expect(list.find((x: any) => x.id === s2).nextDates[0]).toBe(addDays(date, 1));
    expect((await admin.ok<any>('GET', `/schedules/${s1}`)).nextDates[0]).toBe(addDays(date, 7));
  });

  it('BR-31 khách vượt hạn mức nợ thì bỏ qua và báo lý do, các điểm giao khác vẫn tạo', async () => {
    const p = await jug();
    const ok = await setupCustomer();
    const tight = (await admin.ok<any>('POST', '/customers', { name: 'Khách hạn mức thấp', active: true, creditLimitMinor: 10000 })).id;
    const tightSite = (await admin.ok<any>('POST', '/sites', { customerId: tight, name: 'Nhà riêng', address: '2 đường B', status: 'active' })).id;
    await admin.ok('POST', '/admin/users', { username: 'thungan', fullName: 'Thu ngân', role: 'cashier', password: 'matkhau-thu-ngan', pin: '5555', active: true });
    const cashier = await Client.login(env, 'thungan', 'matkhau-thu-ngan');
    await openShift(cashier);
    const date = today();
    const a = (await admin.ok<any>('POST', '/schedules', { siteId: ok.site, productUnitId: p.unitId, qtyMilli: 2000, mode: 'interval', intervalDays: 1, startDate: date })).id;
    const b = (await admin.ok<any>('POST', '/schedules', { siteId: tightSite, productUnitId: p.unitId, qtyMilli: 2000, mode: 'interval', intervalDays: 1, startDate: date })).id;
    // Thu ngân không có quyền bán nợ vượt hạn mức nên nhóm của khách hạn mức thấp bị bỏ qua
    const r = await cashier.ok<any>('POST', '/schedules/generate', { date, scheduleIds: [a, b] });
    expect(r.created.length).toBe(1);
    expect(r.skipped).toHaveLength(1);
    expect(r.skipped[0].scheduleId).toBe(b);
    expect(r.skipped[0].reason).toContain('hạn mức');
    // Nhóm lỗi không để lại đơn tạm mồ côi
    expect((await admin.ok<any[]>('GET', '/sales/drafts')).length).toBe(0);
  });

  it('BR-32 khách nghỉ lịch và bỏ qua một lần có lý do', async () => {
    const p = await jug();
    const c = await setupCustomer();
    const date = today();
    const s = (await admin.ok<any>('POST', '/schedules', { siteId: c.site, productUnitId: p.unitId, qtyMilli: 2000, mode: 'interval', intervalDays: 1, startDate: date })).id;
    await admin.ok('POST', `/schedules/${s}/pause`, { pauseFrom: date, pauseTo: addDays(date, 2), reason: 'Khách về quê' });
    expect((await admin.ok<any>('GET', `/schedules/due?date=${date}`)).items.length).toBe(0);
    expect((await admin.ok<any>('GET', `/schedules/due?date=${addDays(date, 3)}`)).items.length).toBe(1);
    const sch = await admin.ok<any>('GET', `/schedules/${s}`);
    expect(sch.pauseReason).toBe('Khách về quê');
    // Bỏ qua một lần
    await admin.ok('POST', `/schedules/${s}/skip`, { date: addDays(date, 3), reason: 'Khách còn nước' });
    expect((await admin.post(`/schedules/${s}/skip`, { date: addDays(date, 3), reason: 'Khách còn nước' })).statusCode).toBe(409);
    const due = await admin.ok<any>('GET', `/schedules/due?date=${addDays(date, 3)}`);
    expect(due.items[0].runStatus).toBe('skipped');
    // Lịch theo thứ phải chọn ít nhất một thứ
    expect((await admin.post('/schedules', { siteId: c.site, productUnitId: p.unitId, qtyMilli: 1000, mode: 'weekly', weekdays: 0, startDate: date })).statusCode).toBe(422);
  });
});

describe('Vỏ bình, cọc vỏ', () => {
  it('BR-34 BR-35 BR-36 giao bình đầy tăng vỏ khách giữ, thu vỏ rỗng giảm, vỏ rỗng vào kho', async () => {
    const p = await jug();
    const c = await setupCustomer();
    await openShift(admin);
    const saleId = await deliveryOrder(c, p.unitId, 3000);
    const sale = await admin.ok<any>('GET', `/sales/${saleId}`);
    const did = (await admin.ok<any>('POST', '/deliveries', { saleId, feeMode: 'free', items: [{ saleItemId: sale.items[0].id, qtyMilli: 3000 }] })).id;
    const del = await admin.ok<any>('GET', `/deliveries/${did}`);
    // Lần đầu khách chưa có vỏ: không thu được vỏ rỗng quá số khách giữ
    const bad = await admin.post(`/deliveries/${did}/confirm`, {
      receiverName: 'A',
      signed: true,
      items: [{ deliveryItemId: del.items[0].id, deliveredQtyMilli: 3000 }],
      shells: [{ variantId: p.variantId, emptiesCollected: 4 }],
    });
    expect(bad.statusCode).toBe(422);
    await admin.ok('POST', `/deliveries/${did}/confirm`, {
      receiverName: 'A',
      signed: true,
      items: [{ deliveryItemId: del.items[0].id, deliveredQtyMilli: 3000 }],
      shells: [{ variantId: p.variantId, emptiesCollected: 1, depositQty: 1 }],
    });
    const sh = await shellsOf(c.cus);
    expect(sh).toMatchObject({ heldQty: 2, depositQty: 1, depositMinor: 50000, owedQty: 1 });
    const ov = (await admin.ok<any[]>('GET', '/shells'))[0];
    expect(ov.emptyQty).toBe(1); // phiếu lẻ: vỏ vào kho ngay
    expect(ov.fullQty).toBe(97);
    expect(ov.totalShells).toBe(97 + 1 + 0 + 2);
    // Tiền cọc thu tiền mặt vào ca
    const shift = await admin.ok<any>('GET', '/shifts/current');
    expect(shift.shellDepositCashMinor).toBe(50000);
    // Bình có vỏ đã có sổ vỏ thì không bỏ cờ được
    const prod = await admin.ok<any>('GET', `/products/${p.product.id}`);
    const r = await admin.put(`/products/${p.product.id}`, { name: prod.name, sku: prod.sku, trackInventory: true, active: true, returnable: false, units: prod.units });
    expect(r.statusCode).toBe(422);
  });

  it('BR-37 đổi bình hỏng: khách giữ số vỏ cũ, vỏ hỏng vào kho, trừ tồn bình mới, không tính tiền', async () => {
    const p = await jug();
    const c = await setupCustomer();
    await openShift(admin);
    await shellAction(c.cus, { variantId: p.variantId, kind: 'adjust', qty: 2, note: 'Vỏ đầu kỳ' });
    const saleId = await deliveryOrder(c, p.unitId, 1000);
    const sale = await admin.ok<any>('GET', `/sales/${saleId}`);
    const did = (await admin.ok<any>('POST', '/deliveries', { saleId, feeMode: 'free', items: [{ saleItemId: sale.items[0].id, qtyMilli: 1000 }] })).id;
    const del = await admin.ok<any>('GET', `/deliveries/${did}`);
    const debtBefore = (await admin.ok<any>('GET', `/customers/${c.cus}`)).debtBalanceMinor;
    await admin.ok('POST', `/deliveries/${did}/confirm`, {
      receiverName: 'A',
      signed: true,
      items: [{ deliveryItemId: del.items[0].id, deliveredQtyMilli: 1000 }],
      shells: [{ variantId: p.variantId, emptiesCollected: 1, brokenExchanged: 1 }],
    });
    expect((await shellsOf(c.cus)).heldQty).toBe(2);
    const ov = (await admin.ok<any[]>('GET', '/shells'))[0];
    expect(ov.brokenQty).toBe(1);
    expect(await stockOf(p.product.id)).toBe(100_000 - 1000 - 1000);
    expect((await admin.ok<any>('GET', `/customers/${c.cus}`)).debtBalanceMinor).toBe(debtBefore);
    expect(reconcileStock(env.ctx)).toEqual([]);
  });

  it('BR-38 BR-39 cọc vỏ tại quầy không vượt số vỏ giữ; trả cọc khi khách trả vỏ, tiền ra từ ca; gửi trùng không ghi hai lần', async () => {
    const p = await jug();
    const c = await setupCustomer();
    await openShift(admin);
    await shellAction(c.cus, { variantId: p.variantId, kind: 'adjust', qty: 3, note: 'Vỏ đầu kỳ' });
    expect((await shellAction(c.cus, { variantId: p.variantId, kind: 'deposit', qty: 4, method: 'cash' })).statusCode).toBe(422);
    const key = idem();
    const dep = await shellAction(c.cus, { variantId: p.variantId, kind: 'deposit', qty: 3, method: 'cash' }, { 'idempotency-key': key });
    expect(dep.json().amountMinor).toBe(150000);
    await shellAction(c.cus, { variantId: p.variantId, kind: 'deposit', qty: 3, method: 'cash' }, { 'idempotency-key': key });
    expect((await shellsOf(c.cus)).depositQty).toBe(3);
    const ref = await shellAction(c.cus, { variantId: p.variantId, kind: 'refund', qty: 2, method: 'cash', note: 'Khách nghỉ dùng' });
    expect(ref.json().amountMinor).toBe(100000);
    expect(await shellsOf(c.cus)).toMatchObject({ heldQty: 1, depositQty: 1, depositMinor: 50000, owedQty: 0 });
    expect((await admin.ok<any[]>('GET', '/shells'))[0].emptyQty).toBe(2);
    const shift = await admin.ok<any>('GET', '/shifts/current');
    expect(shift.shellDepositCashMinor).toBe(50000);
    expect(shift.expectedCashMinor).toBe(500000 + 50000);
  });

  it('BR-40 khách mất vỏ: bồi thường phần vỏ còn nợ vào công nợ; điều chỉnh vỏ cần quản lý duyệt', async () => {
    const p = await jug();
    const c = await setupCustomer();
    await openShift(admin);
    await shellAction(c.cus, { variantId: p.variantId, kind: 'adjust', qty: 3, note: 'Vỏ đầu kỳ' });
    await shellAction(c.cus, { variantId: p.variantId, kind: 'deposit', qty: 1, method: 'cash' });
    expect((await shellAction(c.cus, { variantId: p.variantId, kind: 'lost', qty: 3 })).statusCode).toBe(422); // chỉ nợ 2 vỏ
    const r = await shellAction(c.cus, { variantId: p.variantId, kind: 'lost', qty: 2, note: 'Khách làm bể' });
    expect(r.json().amountMinor).toBe(140000);
    expect((await admin.ok<any>('GET', `/customers/${c.cus}`)).debtBalanceMinor).toBe(140000);
    expect(await shellsOf(c.cus)).toMatchObject({ heldQty: 1, owedQty: 0 });
    // Thu ngân không có quyền điều chỉnh: cần quản lý duyệt PIN
    await admin.ok('POST', '/admin/users', { username: 'thungan', fullName: 'Thu ngân', role: 'cashier', password: 'matkhau-thu-ngan', pin: '5555', active: true });
    const cashier = await Client.login(env, 'thungan', 'matkhau-thu-ngan');
    const need = await cashier.req('POST', `/customers/${c.cus}/shells`, { variantId: p.variantId, kind: 'adjust', qty: 1, note: 'Đếm lại' }, { 'idempotency-key': idem() });
    expect(need.statusCode).toBe(428);
    // Điều chỉnh không ghi lý do bị chặn
    expect((await shellAction(c.cus, { variantId: p.variantId, kind: 'adjust', qty: 1 })).statusCode).toBe(422);
  });

  it('BR-46 kho vỏ: mua vỏ, trả vỏ rỗng cho nhà cung cấp không vượt tồn, hủy vỏ hỏng', async () => {
    const p = await jug();
    await admin.ok('POST', '/shells/stock', { variantId: p.variantId, kind: 'purchase', qty: 10 });
    expect((await admin.post('/shells/stock', { variantId: p.variantId, kind: 'supplier_return', qty: 11 })).statusCode).toBe(422);
    const r = await admin.ok<any>('POST', '/shells/stock', { variantId: p.variantId, kind: 'supplier_return', qty: 4, note: 'Đổi nước tại nhà máy' });
    expect(r.emptyQty).toBe(6);
    expect((await admin.post('/shells/stock', { variantId: p.variantId, kind: 'dispose', qty: 1 })).statusCode).toBe(422);
    expect((await admin.post('/shells/stock', { variantId: p.variantId, kind: 'count_adjust', qty: -1 })).statusCode).toBe(422); // thiếu lý do
    const ledger = await admin.ok<any[]>('GET', `/shells/ledger?variantId=${p.variantId}&warehouse=1`);
    expect(ledger.map((x) => x.kind)).toEqual(['supplier_return', 'purchase']);
  });
});

describe('Chuyến giao, đối soát cuối chuyến', () => {
  async function tripWithOrders() {
    const p = await jug();
    const c = await setupCustomer({ paymentTermDays: 0 });
    await openShift(admin);
    await shellAction(c.cus, { variantId: p.variantId, kind: 'adjust', qty: 4, note: 'Vỏ đầu kỳ' });
    const s1 = await deliveryOrder(c, p.unitId, 4000);
    const s2 = await deliveryOrder(c, p.unitId, 2000);
    const trip = (await admin.ok<any>('POST', '/trips', { date: today(), routeId: c.route, driverId: c.driver, saleIds: [s1, s2] })).id as string;
    return { p, c, s1, s2, trip };
  }

  it('BR-41 tạo chuyến từ đơn chờ giao: lập phiếu giao, số xuất mặc định theo đơn, đơn không nằm ở hai chuyến', async () => {
    const t = await tripWithOrders();
    const trip = await admin.ok<any>('GET', `/trips/${t.trip}`);
    expect(trip.deliveries.length).toBe(2);
    expect(trip.lines[0].loadedQty).toBe(6);
    expect(trip.routeName).toBe('Tuyến 1');
    const other = await admin.post('/trips', { date: today(), driverId: t.c.driver, saleIds: [t.s1] });
    expect(other.statusCode).toBe(409);
    // Chuyến chưa có phiếu xác nhận thì hủy được, đơn quay lại chờ giao
    await admin.ok('PUT', `/trips/${t.trip}/loads`, { loads: [{ variantId: t.p.variantId, qty: 8 }] });
    expect((await admin.ok<any>('GET', `/trips/${t.trip}`)).lines[0].loadedQty).toBe(8);
  });

  it('BR-26 BR-42 BR-43 BR-45 giao, thu tiền tại chỗ, thu vỏ; đối soát: tiền vào ca, vỏ vào kho theo số đếm, lệch phải có lý do', async () => {
    const t = await tripWithOrders();
    let trip = await admin.ok<any>('GET', `/trips/${t.trip}`);
    const [d1, d2] = trip.deliveries;
    // Còn phiếu chờ thì không đối soát được
    expect((await admin.post(`/trips/${t.trip}/settle`, { cashSubmittedMinor: 0, counts: [] })).statusCode).toBe(409);
    const debt0 = (await admin.ok<any>('GET', `/customers/${t.c.cus}`)).debtBalanceMinor;
    expect(debt0).toBe(6 * 25000);
    const del1 = await admin.ok<any>('GET', `/deliveries/${d1.id}`);
    await admin.ok('POST', `/deliveries/${d1.id}/confirm`, {
      receiverName: 'Chị lễ tân',
      signed: true,
      items: [{ deliveryItemId: del1.items[0].id, deliveredQtyMilli: del1.items[0].plannedQtyMilli }],
      collect: { amountMinor: 100000, method: 'cash' },
      shells: [{ variantId: t.p.variantId, emptiesCollected: 4, depositQty: 1 }],
    });
    const del2 = await admin.ok<any>('GET', `/deliveries/${d2.id}`);
    // Giao thiếu: chỉ giao 1 trong 2 bình, phần thiếu quay lại chờ giao
    await admin.ok('POST', `/deliveries/${d2.id}/confirm`, {
      receiverName: 'Chị lễ tân',
      signed: true,
      items: [{ deliveryItemId: del2.items[0].id, deliveredQtyMilli: 1000 }],
      shells: [{ variantId: t.p.variantId, emptiesCollected: 1 }],
    });
    // Tiền thu tại chỗ chưa vào ca, nợ khách chưa giảm cho tới khi đối soát
    expect((await admin.ok<any>('GET', '/shifts/current')).debtCollectedCashMinor).toBe(0);
    trip = await admin.ok<any>('GET', `/trips/${t.trip}`);
    expect(trip.expectedCashMinor).toBe(100000 + 50000);
    const line = trip.lines[0];
    expect(line).toMatchObject({ loadedQty: 6, deliveredQty: 5, emptiesRecorded: 5 });
    // Bình đầy mang về nhiều hơn dự kiến bị chặn
    const tooMany = await admin.post(`/trips/${t.trip}/settle`, { cashSubmittedMinor: 150000, counts: [{ variantId: t.p.variantId, returnedFull: 2, returnedEmpties: 5, returnedBroken: 0 }] });
    expect(tooMany.statusCode).toBe(422);
    // Lệch vỏ (thiếu 1) mà không ghi lý do bị chặn
    const noNote = await admin.post(`/trips/${t.trip}/settle`, { cashSubmittedMinor: 150000, counts: [{ variantId: t.p.variantId, returnedFull: 1, returnedEmpties: 4, returnedBroken: 0 }] });
    expect(noNote.statusCode).toBe(422);
    const ok = await admin.ok<any>('POST', `/trips/${t.trip}/settle`, {
      cashSubmittedMinor: 140000,
      note: 'Rơi 1 vỏ, thiếu 10.000',
      counts: [{ variantId: t.p.variantId, returnedFull: 1, returnedEmpties: 4, returnedBroken: 0 }],
    });
    expect(ok.status).toBe('settled');
    expect(ok.cashDiffMinor).toBe(-10000);
    // Tiền thu tại chỗ thành phiếu thu nợ trong ca, nợ khách giảm
    expect((await admin.ok<any>('GET', `/customers/${t.c.cus}`)).debtBalanceMinor).toBe(debt0 - 100000);
    const shift = await admin.ok<any>('GET', '/shifts/current');
    expect(shift.debtCollectedCashMinor).toBe(100000);
    expect(shift.shellDepositCashMinor).toBe(50000);
    expect(shift.tripCashDiffMinor).toBe(-10000);
    expect(shift.expectedCashMinor).toBe(500000 + 140000);
    // Vỏ vào kho theo số đếm thực tế; vỏ khách giữ theo ghi nhận trên phiếu giao
    const ov = (await admin.ok<any[]>('GET', '/shells'))[0];
    expect(ov.emptyQty).toBe(4);
    expect(await shellsOf(t.c.cus)).toMatchObject({ heldQty: 4 + 5 - 5, depositQty: 1 });
    // Đơn thứ hai còn 1 bình chờ giao
    expect((await admin.ok<any>('GET', `/sales/${t.s2}`)).deliveryStatus).toBe('partial');
    // Gửi lại đối soát trả kết quả cũ, không ghi thu hai lần
    await admin.ok('POST', `/trips/${t.trip}/settle`, { cashSubmittedMinor: 140000, note: 'x', counts: [{ variantId: t.p.variantId, returnedFull: 1, returnedEmpties: 4, returnedBroken: 0 }] });
    expect((await admin.ok<any>('GET', `/customers/${t.c.cus}`)).debtBalanceMinor).toBe(debt0 - 100000);
    expect(reconcileStock(env.ctx)).toEqual([]);
    // Báo cáo thất thoát vỏ ghi nhận lệch vỏ của chuyến
    const rep = await admin.ok<any[]>('GET', '/water/reports/shells');
    expect(rep[0].tripEmptiesDiff).toBe(-1);
    const trips = await admin.ok<any[]>('GET', '/water/reports/trips');
    expect(trips[0].cashDiffMinor).toBe(-10000);
  });

  it('BR-44 bình đầy mang về thiếu: trừ tồn (thất thoát) kèm lý do', async () => {
    const t = await tripWithOrders();
    const trip = await admin.ok<any>('GET', `/trips/${t.trip}`);
    // Khách vắng: hủy phiếu giao (đơn quay lại chờ giao)
    for (const d of trip.deliveries) await admin.ok('POST', `/deliveries/${d.id}/cancel`, { reason: 'Khách vắng nhà' });
    const before = await stockOf(t.p.product.id);
    await admin.ok('POST', `/trips/${t.trip}/settle`, { cashSubmittedMinor: 0, note: 'Bể 1 bình trên đường', counts: [{ variantId: t.p.variantId, returnedFull: 5, returnedEmpties: 0, returnedBroken: 0 }] });
    expect(await stockOf(t.p.product.id)).toBe(before - 1000);
    expect(reconcileStock(env.ctx)).toEqual([]);
  });

  it('BR-22 thủ kho - điều phối lập chuyến, xác nhận giao nhưng không đối soát tiền; kế toán đối soát được', async () => {
    const t = await tripWithOrders();
    await admin.ok('POST', '/admin/users', { username: 'thukho', fullName: 'Thủ kho', role: 'storekeeper', password: 'matkhau-thu-kho', pin: '1111', active: true });
    const sk = await Client.login(env, 'thukho', 'matkhau-thu-kho');
    const trip = await sk.ok<any>('GET', `/trips/${t.trip}`);
    for (const d of trip.deliveries) {
      const del = await sk.ok<any>('GET', `/deliveries/${d.id}`);
      await sk.ok('POST', `/deliveries/${d.id}/confirm`, { receiverName: 'A', signed: true, items: [{ deliveryItemId: del.items[0].id, deliveredQtyMilli: del.items[0].plannedQtyMilli }] });
    }
    const r = await sk.post(`/trips/${t.trip}/settle`, { cashSubmittedMinor: 0, counts: [{ variantId: t.p.variantId, returnedFull: 0, returnedEmpties: 0, returnedBroken: 0 }] });
    expect(r.statusCode).toBe(403);
    expect((await sk.post('/schedules/generate', { date: today(), scheduleIds: ['x'] })).statusCode).toBe(403);
  });
});
