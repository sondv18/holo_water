// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ đại lý nước: điểm giao, xe/tài xế, phiếu giao (ký nhận, thu tiền tại chỗ, thu vỏ, cọc vỏ),
// trả hàng / hủy phần chưa giao, báo cáo nợ đến hạn, doanh thu điểm giao.
import {
  businessDate,
  deliveryStatus,
  netAmountFor,
  normalizeSearch,
  remainingQty,
  returnableQty,
  shippingFee,
  toBaseQty,
  tripProfit,
  valueOf,
  type DeliveryConfirmInput,
  type DeliveryCreateInput,
  type FeeMode,
  type SiteInput,
  type ReturnInput,
} from '@water/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import { permOrApproval, requirePerm, type Actor, type AppContext } from '../core/context.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { addLedger, customerOutstanding, siteDebt } from './partners.ts';
import { customerShells, recordDeliveryShells } from './shells.ts';
import { requireOpenShift } from './shifts.ts';
import { allowNegativeStock, defaultWarehouseId, getBalance, postMovement } from './stock.ts';

// ======================================================================
// Điểm giao (BR-12)
// ======================================================================
function siteDto(r: Row) {
  return {
    id: r.id as string,
    code: r.code as string,
    customerId: r.customer_id as string,
    customerName: r.customer_name as string,
    name: r.name as string,
    address: r.address as string | null,
    contactName: r.contact_name as string | null,
    contactPhone: r.contact_phone as string | null,
    distanceKmMilli: r.distance_km_milli as number | null,
    routeId: r.route_id as string | null,
    routeName: (r.route_name ?? null) as string | null,
    routeSeq: (r.route_seq ?? 0) as number,
    status: r.status as 'active' | 'closed',
    note: r.note as string | null,
    debtMinor: (r.debt_minor ?? 0) as number,
    revenueMinor: (r.revenue_minor ?? 0) as number,
  };
}

const SITE_SELECT = `SELECT pr.*, c.name AS customer_name, rt.name AS route_name,
  (SELECT COALESCE(SUM(amount_minor),0) FROM customer_ledger_entries e WHERE e.site_id = pr.id) AS debt_minor,
  (SELECT COALESCE(SUM(total_minor - returned_minor),0) FROM sales s WHERE s.site_id = pr.id AND s.status = 'completed') AS revenue_minor
  FROM sites pr JOIN customers c ON c.id = pr.customer_id LEFT JOIN routes rt ON rt.id = pr.route_id`;

export function listSites(ctx: AppContext, opts: { customerId?: string; q?: string; status?: string; routeId?: string } = {}) {
  const where = ['pr.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (opts.customerId) {
    where.push('pr.customer_id = ?');
    params.push(opts.customerId);
  }
  if (opts.status) {
    where.push('pr.status = ?');
    params.push(opts.status);
  }
  if (opts.routeId) {
    where.push(opts.routeId === 'none' ? 'pr.route_id IS NULL' : 'pr.route_id = ?');
    if (opts.routeId !== 'none') params.push(opts.routeId);
  }
  if (opts.q?.trim()) {
    where.push('(pr.name LIKE ? OR pr.code LIKE ? OR pr.address LIKE ? OR c.search_text LIKE ?)');
    const like = `%${opts.q.trim()}%`;
    params.push(like, like, like, `%${normalizeSearch(opts.q)}%`);
  }
  return ctx.db.all<Row>(`${SITE_SELECT} WHERE ${where.join(' AND ')} ORDER BY pr.status, rt.name, pr.route_seq, pr.created_at DESC LIMIT 500`, ...params).map(siteDto);
}

export function getSite(ctx: AppContext, id: string) {
  const r = ctx.db.get<Row>(`${SITE_SELECT} WHERE pr.id = ? AND pr.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Điểm giao');
  return siteDto(r);
}

export function saveSite(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof SiteInput>): string {
  requirePerm(actor, 'sites.write');
  return ctx.db.tx(() => {
    const c = ctx.db.get<Row>('SELECT id FROM customers WHERE id = ? AND store_id = ?', input.customerId, ctx.storeId());
    if (!c) throw badRequest('Khách hàng không tồn tại');
    if (input.routeId && !ctx.db.get('SELECT 1 FROM routes WHERE id = ? AND store_id = ?', input.routeId, ctx.storeId())) throw badRequest('Tuyến không tồn tại');
    const now = ctx.now();
    if (!id) {
      id = uuidv7();
      const code = `DG${String(ctx.nextCounter('DG')).padStart(5, '0')}`;
      ctx.db.run(
        `INSERT INTO sites(id, store_id, customer_id, code, name, address, contact_name, contact_phone, distance_km_milli, status, note, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        ctx.storeId(),
        input.customerId,
        code,
        input.name,
        input.address ?? null,
        input.contactName ?? null,
        input.contactPhone ?? null,
        input.distanceKmMilli ?? null,
        input.status,
        input.note ?? null,
        now,
        now,
      );
    } else {
      const cur = ctx.db.get<Row>('SELECT customer_id FROM sites WHERE id = ? AND store_id = ?', id, ctx.storeId());
      if (!cur) throw notFound('Điểm giao');
      if (cur.customer_id !== input.customerId && (ctx.db.get('SELECT 1 FROM customer_ledger_entries WHERE site_id = ? LIMIT 1', id) || ctx.db.get('SELECT 1 FROM delivery_schedules WHERE site_id = ? LIMIT 1', id))) {
        throw badRequest('Điểm giao đã có công nợ hoặc lịch giao, không đổi sang khách khác được');
      }
      ctx.db.run(
        `UPDATE sites SET customer_id = ?, name = ?, address = ?, contact_name = ?, contact_phone = ?, distance_km_milli = ?, status = ?, note = ?, updated_at = ? WHERE id = ?`,
        input.customerId,
        input.name,
        input.address ?? null,
        input.contactName ?? null,
        input.contactPhone ?? null,
        input.distanceKmMilli ?? null,
        input.status,
        input.note ?? null,
        now,
        id,
      );
    }
    ctx.db.run('UPDATE sites SET route_id = ?, route_seq = ? WHERE id = ?', input.routeId ?? null, input.routeSeq, id);
    ctx.audit(actor, 'site.save', 'site', id, { name: input.name, status: input.status, routeId: input.routeId ?? null });
    return id;
  });
}

// ======================================================================
// Xe và tài xế
// ======================================================================
export function listVehicles(ctx: AppContext) {
  return ctx.db
    .all<Row>('SELECT * FROM vehicles WHERE store_id = ? ORDER BY active DESC, plate', ctx.storeId())
    .map((r) => ({ id: r.id as string, plate: r.plate as string, name: r.name as string, capacityNote: r.capacity_note as string | null, active: !!r.active }));
}

export function saveVehicle(ctx: AppContext, actor: Actor, id: string | null, input: { plate: string; name: string; capacityNote?: string | null; active: boolean }): string {
  requirePerm(actor, 'fleet.manage');
  return ctx.db.tx(() => {
    const dup = ctx.db.get('SELECT 1 FROM vehicles WHERE store_id = ? AND plate = ? COLLATE NOCASE AND id <> ?', ctx.storeId(), input.plate, id ?? '');
    if (dup) throw conflict('DUPLICATE', 'Biển số đã tồn tại');
    if (!id) {
      id = uuidv7();
      ctx.db.run('INSERT INTO vehicles(id, store_id, plate, name, capacity_note, active, created_at) VALUES (?,?,?,?,?,?,?)', id, ctx.storeId(), input.plate, input.name, input.capacityNote ?? null, input.active, ctx.now());
    } else {
      const r = ctx.db.run('UPDATE vehicles SET plate = ?, name = ?, capacity_note = ?, active = ? WHERE id = ? AND store_id = ?', input.plate, input.name, input.capacityNote ?? null, input.active, id, ctx.storeId());
      if (!r.changes) throw notFound('Xe');
    }
    ctx.audit(actor, 'vehicle.save', 'vehicle', id, input);
    return id;
  });
}

export function listDrivers(ctx: AppContext) {
  return ctx.db
    .all<Row>('SELECT * FROM drivers WHERE store_id = ? ORDER BY active DESC, name', ctx.storeId())
    .map((r) => ({ id: r.id as string, name: r.name as string, phone: r.phone as string | null, active: !!r.active }));
}

export function saveDriver(ctx: AppContext, actor: Actor, id: string | null, input: { name: string; phone?: string | null; active: boolean }): string {
  requirePerm(actor, 'fleet.manage');
  return ctx.db.tx(() => {
    if (!id) {
      id = uuidv7();
      ctx.db.run('INSERT INTO drivers(id, store_id, name, phone, active, created_at) VALUES (?,?,?,?,?,?)', id, ctx.storeId(), input.name, input.phone ?? null, input.active, ctx.now());
    } else {
      const r = ctx.db.run('UPDATE drivers SET name = ?, phone = ?, active = ? WHERE id = ? AND store_id = ?', input.name, input.phone ?? null, input.active, id, ctx.storeId());
      if (!r.changes) throw notFound('Tài xế');
    }
    ctx.audit(actor, 'driver.save', 'driver', id, input);
    return id;
  });
}

// ======================================================================
// Tuyến giao (BR-29)
// ======================================================================
export function listRoutes(ctx: AppContext) {
  return ctx.db
    .all<Row>(
      `SELECT rt.*, dr.name AS driver_name, v.plate,
         (SELECT COUNT(*) FROM sites st WHERE st.route_id = rt.id AND st.status = 'active') AS n_sites,
         (SELECT COUNT(*) FROM delivery_schedules sc JOIN sites st ON st.id = sc.site_id WHERE st.route_id = rt.id AND sc.active = 1) AS n_schedules
       FROM routes rt LEFT JOIN drivers dr ON dr.id = rt.driver_id LEFT JOIN vehicles v ON v.id = rt.vehicle_id
       WHERE rt.store_id = ? ORDER BY rt.active DESC, rt.name`,
      ctx.storeId(),
    )
    .map((r) => ({
      id: r.id as string,
      code: r.code as string,
      name: r.name as string,
      driverId: r.driver_id as string | null,
      driverName: r.driver_name as string | null,
      vehicleId: r.vehicle_id as string | null,
      plate: r.plate as string | null,
      note: r.note as string | null,
      active: !!r.active,
      sites: r.n_sites as number,
      schedules: r.n_schedules as number,
    }));
}

export function saveRoute(
  ctx: AppContext,
  actor: Actor,
  id: string | null,
  input: { name: string; driverId?: string | null; vehicleId?: string | null; note?: string | null; active: boolean },
): string {
  requirePerm(actor, 'fleet.manage');
  return ctx.db.tx(() => {
    if (input.driverId && !ctx.db.get('SELECT 1 FROM drivers WHERE id = ? AND store_id = ?', input.driverId, ctx.storeId())) throw badRequest('Tài xế không tồn tại');
    if (input.vehicleId && !ctx.db.get('SELECT 1 FROM vehicles WHERE id = ? AND store_id = ?', input.vehicleId, ctx.storeId())) throw badRequest('Xe không tồn tại');
    const dup = ctx.db.get('SELECT 1 FROM routes WHERE store_id = ? AND name = ? COLLATE NOCASE AND id <> ?', ctx.storeId(), input.name, id ?? '');
    if (dup) throw conflict('DUPLICATE', 'Tên tuyến đã tồn tại');
    if (!id) {
      id = uuidv7();
      const code = `T${String(ctx.nextCounter('TUYEN')).padStart(3, '0')}`;
      ctx.db.run(
        'INSERT INTO routes(id, store_id, code, name, driver_id, vehicle_id, note, active, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        id,
        ctx.storeId(),
        code,
        input.name,
        input.driverId ?? null,
        input.vehicleId ?? null,
        input.note ?? null,
        input.active ? 1 : 0,
        ctx.now(),
      );
    } else {
      const r = ctx.db.run(
        'UPDATE routes SET name = ?, driver_id = ?, vehicle_id = ?, note = ?, active = ? WHERE id = ? AND store_id = ?',
        input.name,
        input.driverId ?? null,
        input.vehicleId ?? null,
        input.note ?? null,
        input.active ? 1 : 0,
        id,
        ctx.storeId(),
      );
      if (!r.changes) throw notFound('Tuyến');
    }
    ctx.audit(actor, 'route.save', 'route', id, input);
    return id;
  });
}

/** Báo cáo theo tuyến: điểm giao, lịch, đơn, doanh thu, số bình giao, công nợ của điểm giao trên tuyến. */
export function routeReport(ctx: AppContext, from: number, to: number) {
  return ctx.db
    .all<Row>(
      `SELECT rt.id, rt.code, rt.name, dr.name AS driver_name,
         (SELECT COUNT(*) FROM sites st WHERE st.route_id = rt.id AND st.status = 'active') AS n_sites,
         (SELECT COUNT(*) FROM delivery_schedules sc JOIN sites st ON st.id = sc.site_id WHERE st.route_id = rt.id AND sc.active = 1) AS n_schedules,
         (SELECT COUNT(*) FROM sales s JOIN sites st ON st.id = s.site_id WHERE st.route_id = rt.id AND s.status = 'completed' AND s.sold_at >= ? AND s.sold_at < ?) AS n_orders,
         (SELECT COALESCE(SUM(s.total_minor - s.returned_minor),0) FROM sales s JOIN sites st ON st.id = s.site_id
            WHERE st.route_id = rt.id AND s.status = 'completed' AND s.sold_at >= ? AND s.sold_at < ?) AS revenue,
         (SELECT COALESCE(SUM(di.base_qty_milli),0) FROM delivery_items di JOIN deliveries d ON d.id = di.delivery_id JOIN sales s ON s.id = d.sale_id
            JOIN sites st ON st.id = s.site_id JOIN sale_items si ON si.id = di.sale_item_id JOIN product_variants v ON v.id = si.variant_id
            JOIN products p ON p.id = v.product_id
            WHERE st.route_id = rt.id AND p.returnable = 1 AND d.status = 'delivered' AND d.delivered_at >= ? AND d.delivered_at < ?) AS bottles_milli,
         (SELECT COALESCE(SUM(e.amount_minor),0) FROM customer_ledger_entries e JOIN sites st ON st.id = e.site_id WHERE st.route_id = rt.id) AS debt,
         (SELECT COUNT(*) FROM trips t WHERE t.route_id = rt.id AND t.status = 'settled' AND t.settled_at >= ? AND t.settled_at < ?) AS n_trips
       FROM routes rt LEFT JOIN drivers dr ON dr.id = rt.driver_id WHERE rt.store_id = ? ORDER BY rt.name`,
      from,
      to,
      from,
      to,
      from,
      to,
      from,
      to,
      ctx.storeId(),
    )
    .map((r) => ({
      routeId: r.id as string,
      code: r.code as string,
      name: r.name as string,
      driverName: r.driver_name as string | null,
      sites: r.n_sites as number,
      schedules: r.n_schedules as number,
      orders: r.n_orders as number,
      trips: r.n_trips as number,
      revenueMinor: r.revenue as number,
      bottles: Math.round((r.bottles_milli as number) / 1000),
      debtMinor: r.debt as number,
    }));
}

// ======================================================================
// Phiếu giao hàng (BR-06 .. BR-09)
// ======================================================================
function saleForDelivery(ctx: AppContext, saleId: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM sales WHERE id = ? AND store_id = ?', saleId, ctx.storeId());
  if (!s) throw notFound('Đơn bán');
  if (s.status !== 'completed') throw conflict('SALE_VOIDED', 'Đơn đã hủy');
  if (s.fulfillment !== 'delivery') throw badRequest('Đơn này không phải đơn giao hàng');
  return s;
}

function plannedQtyOf(ctx: AppContext, saleItemId: string, excludeDeliveryId = ''): number {
  return ctx.db.get<Row>(
    `SELECT COALESCE(SUM(di.planned_qty_milli), 0) AS q FROM delivery_items di JOIN deliveries d ON d.id = di.delivery_id
     WHERE di.sale_item_id = ? AND d.status = 'planned' AND d.id <> ?`,
    saleItemId,
    excludeDeliveryId,
  )!.q as number;
}

function progressOf(r: Row) {
  return { qtyMilli: r.qty_milli as number, deliveredQtyMilli: r.delivered_qty_milli as number, cancelledQtyMilli: r.cancelled_qty_milli as number, returnedQtyMilli: r.returned_qty_milli as number };
}

/** Cập nhật trạng thái giao của đơn theo phần còn lại các dòng. */
export function refreshDeliveryStatus(ctx: AppContext, saleId: string): void {
  const s = ctx.db.get<Row>('SELECT fulfillment FROM sales WHERE id = ?', saleId)!;
  const lines = ctx.db.all<Row>('SELECT qty_milli, delivered_qty_milli, cancelled_qty_milli, returned_qty_milli FROM sale_items WHERE sale_id = ?', saleId).map(progressOf);
  ctx.db.run('UPDATE sales SET delivery_status = ? WHERE id = ?', deliveryStatus(s.fulfillment, lines), saleId);
}

export function createDelivery(ctx: AppContext, actor: Actor, input: DeliveryCreateInput): string {
  requirePerm(actor, 'delivery.manage');
  return ctx.db.tx(() => {
    const s = saleForDelivery(ctx, input.saleId);
    if (!s.customer_id) throw badRequest('Đơn giao hàng cần khách hàng');
    const address = input.address?.trim() || (s.delivery_address as string | null);
    if (!address) throw badRequest('Thiếu địa chỉ giao');
    if (input.vehicleId && !ctx.db.get('SELECT 1 FROM vehicles WHERE id = ? AND store_id = ? AND active = 1', input.vehicleId, ctx.storeId())) throw badRequest('Xe không tồn tại hoặc đã ngừng');
    if (input.driverId && !ctx.db.get('SELECT 1 FROM drivers WHERE id = ? AND store_id = ? AND active = 1', input.driverId, ctx.storeId())) throw badRequest('Tài xế không tồn tại hoặc đã ngừng');
    const ids = input.items.map((i) => i.saleItemId);
    if (new Set(ids).size !== ids.length) throw badRequest('Một dòng hàng chỉ xuất hiện một lần trong phiếu giao');
    const id = uuidv7();
    const docNo = ctx.nextDocNo('PG');
    const fee = shippingFee(input.feeMode as FeeMode, input.distanceKmMilli, input.rateMinor);
    ctx.db.run(
      `INSERT INTO deliveries(id, store_id, sale_id, doc_no, status, vehicle_id, driver_id, address, distance_km_milli, fee_mode, rate_minor, ship_fee_minor,
         loading_fee_minor, trip_cost_minor, scheduled_at, note, created_by, created_at)
       VALUES (?,?,?,?,'planned',?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      ctx.storeId(),
      s.id,
      docNo,
      input.vehicleId ?? null,
      input.driverId ?? null,
      address,
      input.distanceKmMilli,
      input.feeMode,
      input.rateMinor,
      fee,
      input.loadingFeeMinor,
      input.tripCostMinor,
      input.scheduledAt ?? null,
      input.note ?? null,
      actor.userId,
      ctx.now(),
    );
    for (const it of input.items) {
      const si = ctx.db.get<Row>('SELECT * FROM sale_items WHERE id = ? AND sale_id = ?', it.saleItemId, s.id);
      if (!si) throw badRequest('Dòng hàng không thuộc đơn');
      // BR-07: chỉ giao tối đa phần còn lại, trừ phần đã lên phiếu giao khác chưa xác nhận
      const free = remainingQty(progressOf(si)) - plannedQtyOf(ctx, si.id);
      if (it.qtyMilli > free) throw badRequest(`${si.name_snapshot} chỉ còn ${free / 1000} ${si.unit_name_snapshot} chưa lên phiếu giao`);
      ctx.db.run('INSERT INTO delivery_items(id, delivery_id, sale_item_id, planned_qty_milli) VALUES (?,?,?,?)', uuidv7(), id, si.id, it.qtyMilli);
    }
    ctx.audit(actor, 'delivery.create', 'delivery', id, { docNo, saleId: s.id, fee, items: input.items.length });
    return id;
  });
}

export function getDelivery(ctx: AppContext, id: string) {
  const d = ctx.db.get<Row>(
    `SELECT d.*, s.invoice_no, s.customer_name_snapshot, s.customer_id, c.phone AS customer_phone, pr.name AS site_name, pr.contact_name, pr.contact_phone,
       v.plate, v.name AS vehicle_name, dr.name AS driver_name, dr.phone AS driver_phone, u.full_name AS created_by_name, cu.full_name AS confirmed_by_name,
       c.debt_balance_minor AS customer_debt_minor, t.doc_no AS trip_doc_no, t.status AS trip_status
     FROM deliveries d JOIN sales s ON s.id = d.sale_id LEFT JOIN customers c ON c.id = s.customer_id LEFT JOIN sites pr ON pr.id = s.site_id
     LEFT JOIN trips t ON t.id = d.trip_id
     LEFT JOIN vehicles v ON v.id = d.vehicle_id LEFT JOIN drivers dr ON dr.id = d.driver_id
     JOIN users u ON u.id = d.created_by LEFT JOIN users cu ON cu.id = d.confirmed_by
     WHERE d.id = ? AND d.store_id = ?`,
    id,
    ctx.storeId(),
  );
  if (!d) throw notFound('Phiếu giao');
  const items = ctx.db.all<Row>(
    `SELECT di.*, si.variant_id, si.name_snapshot, si.sku_snapshot, si.unit_name_snapshot, si.factor_milli_snapshot, bu.name AS base_unit_name, p.returnable
     FROM delivery_items di JOIN sale_items si ON si.id = di.sale_item_id JOIN product_variants v ON v.id = si.variant_id JOIN units bu ON bu.id = v.base_unit_id
     JOIN products p ON p.id = v.product_id
     WHERE di.delivery_id = ? ORDER BY si.sort_order`,
    id,
  );
  // Vỏ của khách theo các loại bình có vỏ (đang giữ / đã cọc) và vỏ đã ghi trên phiếu này
  const recorded = ctx.db.all<Row>(
    `SELECT variant_id, SUM(CASE WHEN kind = 'collect' THEN qty ELSE 0 END) AS empties, SUM(CASE WHEN kind = 'exchange' THEN qty ELSE 0 END) AS broken,
       SUM(CASE WHEN kind = 'deposit' THEN qty ELSE 0 END) AS dep_qty, SUM(CASE WHEN kind = 'deposit' THEN deposit_minor_delta ELSE 0 END) AS dep_minor
     FROM shell_movements WHERE delivery_id = ? GROUP BY variant_id`,
    id,
  );
  const shells = d.customer_id
    ? customerShells(ctx, d.customer_id as string)
        .filter((c) => c.heldQty > 0 || c.depositQty > 0 || items.some((i) => i.variant_id === c.variantId) || recorded.some((r) => r.variant_id === c.variantId))
        .map((c) => {
          const r = recorded.find((x) => x.variant_id === c.variantId);
          return {
            ...c,
            emptiesCollected: (r?.empties ?? 0) as number,
            brokenExchanged: (r?.broken ?? 0) as number,
            depositQtyRecorded: (r?.dep_qty ?? 0) as number,
            depositMinorRecorded: (r?.dep_minor ?? 0) as number,
          };
        })
    : [];
  return {
    id: d.id as string,
    docNo: d.doc_no as string,
    status: d.status as 'planned' | 'delivered' | 'cancelled',
    tripId: d.trip_id as string | null,
    tripDocNo: d.trip_doc_no as string | null,
    tripStatus: d.trip_status as string | null,
    collectedMinor: d.collected_minor as number,
    collectMethod: d.collect_method as 'cash' | 'bank_transfer' | null,
    customerDebtMinor: (d.customer_debt_minor ?? 0) as number,
    shells,
    saleId: d.sale_id as string,
    invoiceNo: d.invoice_no as string,
    customerId: d.customer_id as string | null,
    customerName: d.customer_name_snapshot as string | null,
    customerPhone: d.customer_phone as string | null,
    siteName: d.site_name as string | null,
    contactName: d.contact_name as string | null,
    contactPhone: d.contact_phone as string | null,
    address: d.address as string,
    vehicleId: d.vehicle_id as string | null,
    vehicle: d.plate ? `${d.plate} - ${d.vehicle_name}` : null,
    driverId: d.driver_id as string | null,
    driverName: d.driver_name as string | null,
    driverPhone: d.driver_phone as string | null,
    distanceKmMilli: d.distance_km_milli as number,
    feeMode: d.fee_mode as FeeMode,
    rateMinor: d.rate_minor as number,
    shipFeeMinor: d.ship_fee_minor as number,
    loadingFeeMinor: d.loading_fee_minor as number,
    tripCostMinor: d.trip_cost_minor as number,
    tripProfitMinor: tripProfit(d.ship_fee_minor, d.loading_fee_minor, d.trip_cost_minor),
    cogsMinor: d.cogs_minor as number,
    scheduledAt: d.scheduled_at as number | null,
    deliveredAt: d.delivered_at as number | null,
    receiverName: d.receiver_name as string | null,
    receiverPhone: d.receiver_phone as string | null,
    signed: !!d.signed,
    note: d.note as string | null,
    cancelReason: d.cancel_reason as string | null,
    createdBy: d.created_by_name as string,
    confirmedBy: d.confirmed_by_name as string | null,
    createdAt: d.created_at as number,
    items: items.map((i) => ({
      id: i.id as string,
      saleItemId: i.sale_item_id as string,
      name: i.name_snapshot as string,
      sku: i.sku_snapshot as string,
      unitName: i.unit_name_snapshot as string,
      factorMilli: i.factor_milli_snapshot as number,
      baseUnitName: i.base_unit_name as string,
      plannedQtyMilli: i.planned_qty_milli as number,
      deliveredQtyMilli: i.delivered_qty_milli as number | null,
      baseQtyMilli: toBaseQty((i.delivered_qty_milli ?? i.planned_qty_milli) as number, i.factor_milli_snapshot as number),
      variantId: i.variant_id as string,
      returnable: !!i.returnable,
      note: i.note as string | null,
    })),
  };
}

export function listDeliveries(ctx: AppContext, opts: { status?: string; saleId?: string; tripId?: string; from?: number; to?: number; q?: string } = {}) {
  const where = ['d.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (opts.status) {
    where.push('d.status = ?');
    params.push(opts.status);
  }
  if (opts.saleId) {
    where.push('d.sale_id = ?');
    params.push(opts.saleId);
  }
  if (opts.tripId) {
    where.push('d.trip_id = ?');
    params.push(opts.tripId);
  }
  if (opts.from !== undefined && opts.to !== undefined) {
    where.push('COALESCE(d.delivered_at, d.scheduled_at, d.created_at) >= ? AND COALESCE(d.delivered_at, d.scheduled_at, d.created_at) < ?');
    params.push(opts.from, opts.to);
  }
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim()}%`;
    where.push('(d.doc_no LIKE ? OR s.invoice_no LIKE ? OR s.customer_name_snapshot LIKE ? OR d.address LIKE ?)');
    params.push(like, like, like, like);
  }
  return ctx.db
    .all<Row>(
      `SELECT d.*, s.invoice_no, s.customer_name_snapshot, pr.name AS site_name, v.plate, dr.name AS driver_name, t.doc_no AS trip_doc_no, rt.name AS route_name
       FROM deliveries d JOIN sales s ON s.id = d.sale_id LEFT JOIN sites pr ON pr.id = s.site_id LEFT JOIN trips t ON t.id = d.trip_id
       LEFT JOIN routes rt ON rt.id = pr.route_id
       LEFT JOIN vehicles v ON v.id = d.vehicle_id LEFT JOIN drivers dr ON dr.id = d.driver_id
       WHERE ${where.join(' AND ')} ORDER BY d.status = 'planned' DESC, COALESCE(d.scheduled_at, d.created_at) DESC LIMIT 300`,
      ...params,
    )
    .map((r) => ({
      id: r.id as string,
      docNo: r.doc_no as string,
      status: r.status as string,
      saleId: r.sale_id as string,
      invoiceNo: r.invoice_no as string,
      customerName: r.customer_name_snapshot as string | null,
      siteName: r.site_name as string | null,
      routeName: r.route_name as string | null,
      tripId: r.trip_id as string | null,
      tripDocNo: r.trip_doc_no as string | null,
      collectedMinor: r.collected_minor as number,
      address: r.address as string,
      plate: r.plate as string | null,
      driverName: r.driver_name as string | null,
      shipFeeMinor: r.ship_fee_minor as number,
      loadingFeeMinor: r.loading_fee_minor as number,
      tripCostMinor: r.trip_cost_minor as number,
      tripProfitMinor: tripProfit(r.ship_fee_minor, r.loading_fee_minor, r.trip_cost_minor),
      scheduledAt: r.scheduled_at as number | null,
      deliveredAt: r.delivered_at as number | null,
      signed: !!r.signed,
    }));
}

/** Xác nhận đã giao: trừ tồn theo SL thực giao, ghi giá vốn, ghi phí vận chuyển vào công nợ điểm giao (BR-06, BR-08, BR-09). */
export function confirmDelivery(ctx: AppContext, actor: Actor, id: string, input: DeliveryConfirmInput) {
  requirePerm(actor, 'delivery.manage');
  return ctx.db.tx(() => {
    const d = ctx.db.get<Row>('SELECT * FROM deliveries WHERE id = ? AND store_id = ?', id, ctx.storeId());
    if (!d) throw notFound('Phiếu giao');
    if (d.status === 'delivered') return getDelivery(ctx, id); // gửi lại do mất mạng: trả kết quả cũ
    if (d.status !== 'planned') throw conflict('DELIVERY_CANCELLED', 'Phiếu giao đã hủy');
    const s = saleForDelivery(ctx, d.sale_id);
    const lines = ctx.db.all<Row>(
      `SELECT di.*, si.variant_id, si.qty_milli, si.delivered_qty_milli AS si_delivered, si.cancelled_qty_milli, si.returned_qty_milli, si.factor_milli_snapshot, si.name_snapshot,
         si.unit_name_snapshot, p.track_inventory, p.returnable
       FROM delivery_items di JOIN sale_items si ON si.id = di.sale_item_id JOIN product_variants v ON v.id = si.variant_id JOIN products p ON p.id = v.product_id
       WHERE di.delivery_id = ?`,
      id,
    );
    const given = new Map(input.items.map((i) => [i.deliveryItemId, i]));
    const wh = defaultWarehouseId(ctx);
    let cogs = 0;
    let total = 0;
    const deliveredFull = new Map<string, number>();
    for (const l of lines) {
      const g = given.get(l.id);
      if (!g) throw badRequest(`Thiếu số lượng thực giao của ${l.name_snapshot}`);
      const rem = remainingQty({ qtyMilli: l.qty_milli, deliveredQtyMilli: l.si_delivered, cancelledQtyMilli: l.cancelled_qty_milli, returnedQtyMilli: l.returned_qty_milli });
      if (g.deliveredQtyMilli > rem) throw badRequest(`${l.name_snapshot} giao vượt phần còn lại của đơn`);
      total += g.deliveredQtyMilli;
      const base = toBaseQty(g.deliveredQtyMilli, l.factor_milli_snapshot);
      if (l.returnable && base > 0) {
        // BR-35: bình có vỏ giao theo số bình nguyên
        if (base % 1000 !== 0) throw badRequest(`${l.name_snapshot} là bình có vỏ, phải giao số bình nguyên`);
        deliveredFull.set(l.variant_id, (deliveredFull.get(l.variant_id) ?? 0) + base / 1000);
      }
      let cost = 0;
      if (g.deliveredQtyMilli > 0) {
        if (l.track_inventory) {
          if (!allowNegativeStock(ctx) && getBalance(ctx, wh, l.variant_id).qty < base) throw conflict('INSUFFICIENT_STOCK', `Không đủ tồn kho để giao ${l.name_snapshot}`);
          cost = postMovement(ctx, { warehouseId: wh, variantId: l.variant_id, type: 'delivery', sourceType: 'delivery', sourceId: id, qtyDeltaMilli: -base }).unitCostMinor;
        } else {
          cost = ctx.db.get<Row>('SELECT avg_cost_minor FROM product_variants WHERE id = ?', l.variant_id)!.avg_cost_minor as number;
        }
        const lineCogs = valueOf(base, cost);
        cogs += lineCogs;
        ctx.db.run(
          'UPDATE sale_items SET delivered_qty_milli = delivered_qty_milli + ?, cogs_minor = cogs_minor + ?, cost_price_minor = ? WHERE id = ?',
          g.deliveredQtyMilli,
          lineCogs,
          cost,
          l.sale_item_id,
        );
      }
      ctx.db.run('UPDATE delivery_items SET delivered_qty_milli = ?, base_qty_milli = ?, cost_price_minor = ?, note = ? WHERE id = ?', g.deliveredQtyMilli, base, cost, g.note ?? null, l.id);
    }
    if (total === 0) throw badRequest('Phiếu giao phải có ít nhất một dòng giao số lượng lớn hơn 0');
    const tripCost = input.tripCostMinor ?? (d.trip_cost_minor as number);
    const now = ctx.now();
    ctx.db.run(
      `UPDATE deliveries SET status = 'delivered', delivered_at = ?, receiver_name = ?, receiver_phone = ?, signed = ?, trip_cost_minor = ?, cogs_minor = ?,
         note = COALESCE(?, note), confirmed_by = ? WHERE id = ?`,
      now,
      input.receiverName,
      input.receiverPhone ?? null,
      input.signed,
      tripCost,
      cogs,
      input.note ?? null,
      actor.userId,
      id,
    );
    ctx.db.run('UPDATE sales SET cogs_minor = cogs_minor + ? WHERE id = ?', cogs, s.id);
    const feeTotal = (d.ship_fee_minor as number) + (d.loading_fee_minor as number);
    if (feeTotal > 0 && s.customer_id) {
      const term = ctx.db.get<Row>('SELECT payment_term_days FROM customers WHERE id = ?', s.customer_id)!.payment_term_days as number;
      addLedger(ctx, actor, s.customer_id, 'delivery_fee', 'delivery', id, feeTotal, null, `Phí vận chuyển, bốc xếp ${d.doc_no}`, {
        siteId: s.site_id,
        dueAt: term > 0 ? now + term * 86_400_000 : null,
      });
    }
    // Vỏ: bình đầy giao, vỏ rỗng thu, bình hỏng đổi, cọc thêm (BR-35..BR-37)
    let depositCash = 0;
    if (s.customer_id) {
      depositCash = recordDeliveryShells(ctx, actor, { id, docNo: d.doc_no, tripId: d.trip_id ?? null, customerId: s.customer_id }, deliveredFull, input.shells ?? []);
    } else if (deliveredFull.size || input.shells?.length) {
      throw badRequest('Giao bình có vỏ cần đơn có khách hàng');
    }
    // Thu tiền tại chỗ (BR-26): phiếu trong chuyến thì tài xế giữ tiền tới khi đối soát; phiếu lẻ thì vào ca ngay
    const collect = input.collect && input.collect.amountMinor > 0 ? input.collect : null;
    if (collect) {
      if (!s.customer_id) throw badRequest('Thu tiền tại chỗ cần đơn có khách hàng');
      const bal = ctx.db.get<Row>('SELECT debt_balance_minor FROM customers WHERE id = ?', s.customer_id)!.debt_balance_minor as number;
      if (collect.amountMinor > bal) throw badRequest(`Số tiền thu lớn hơn số nợ hiện tại của khách (${bal})`);
      ctx.db.run('UPDATE deliveries SET collected_minor = ?, collect_method = ? WHERE id = ?', collect.amountMinor, collect.method, id);
      if (!d.trip_id) {
        const shift = requireOpenShift(ctx);
        const pid = postCollectedPayment(ctx, actor, {
          customerId: s.customer_id,
          siteId: s.site_id ?? null,
          amountMinor: collect.amountMinor,
          method: collect.method,
          shiftId: shift.id,
          tripId: null,
          deliveryId: id,
          note: `Thu khi giao ${d.doc_no}`,
        });
        ctx.db.run('UPDATE deliveries SET debt_payment_id = ? WHERE id = ?', pid, id);
      }
    }
    refreshDeliveryStatus(ctx, s.id);
    ctx.audit(actor, 'delivery.confirm', 'delivery', id, {
      docNo: d.doc_no,
      receiver: input.receiverName,
      signed: input.signed,
      fee: feeTotal,
      cogs,
      collected: collect?.amountMinor ?? 0,
      depositCash,
      shells: input.shells ?? [],
    });
    ctx.outbox('delivery', id, 'delivery.confirmed', { deliveryId: id, saleId: s.id });
    ctx.touchTxnTime(now);
    return getDelivery(ctx, id);
  });
}

/** Ghi phiếu thu nợ (TN) cho tiền thu khi giao: một phiếu cho mỗi phiếu giao, chống trùng theo phiếu giao. */
export function postCollectedPayment(
  ctx: AppContext,
  actor: Actor,
  p: { customerId: string; siteId: string | null; amountMinor: number; method: 'cash' | 'bank_transfer'; shiftId: string; tripId: string | null; deliveryId: string; note: string },
): string {
  const pid = uuidv7();
  const docNo = ctx.nextDocNo('TN');
  ctx.db.run(
    `INSERT INTO debt_payments(id, store_id, customer_id, doc_no, shift_id, method, amount_minor, note, paid_at, created_by, idempotency_key, site_id, trip_id, delivery_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    pid,
    ctx.storeId(),
    p.customerId,
    docNo,
    p.shiftId,
    p.method,
    p.amountMinor,
    p.note,
    ctx.now(),
    actor.userId,
    `delivery:${p.deliveryId}`,
    p.siteId,
    p.tripId,
    p.deliveryId,
  );
  addLedger(ctx, actor, p.customerId, 'debt_payment', 'debt_payment', pid, -p.amountMinor, p.shiftId, p.note, { siteId: p.siteId });
  return pid;
}

export function cancelDelivery(ctx: AppContext, actor: Actor, id: string, reason: string): void {
  requirePerm(actor, 'delivery.manage');
  ctx.db.tx(() => {
    const d = ctx.db.get<Row>('SELECT status, doc_no FROM deliveries WHERE id = ? AND store_id = ?', id, ctx.storeId());
    if (!d) throw notFound('Phiếu giao');
    if (d.status !== 'planned') throw conflict('DELIVERY_LOCKED', 'Chỉ hủy được phiếu giao chưa xác nhận; phiếu đã giao điều chỉnh bằng phiếu trả hàng');
    ctx.db.run("UPDATE deliveries SET status = 'cancelled', cancel_reason = ? WHERE id = ?", reason, id);
    ctx.audit(actor, 'delivery.cancel', 'delivery', id, { docNo: d.doc_no, reason });
  });
}

/** Các dòng còn phải giao của một đơn (để lập phiếu giao). */
export function deliveryPlan(ctx: AppContext, saleId: string) {
  const s = saleForDelivery(ctx, saleId);
  const items = ctx.db.all<Row>('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY sort_order', saleId);
  const pr = s.site_id ? ctx.db.get<Row>('SELECT name, distance_km_milli FROM sites WHERE id = ?', s.site_id) : null;
  return {
    saleId,
    invoiceNo: s.invoice_no as string,
    customerName: s.customer_name_snapshot as string | null,
    siteName: (pr?.name ?? null) as string | null,
    address: s.delivery_address as string | null,
    distanceKmMilli: (pr?.distance_km_milli ?? null) as number | null,
    items: items.map((i) => {
      const rem = remainingQty(progressOf(i));
      const planned = plannedQtyOf(ctx, i.id);
      return {
        saleItemId: i.id as string,
        name: i.name_snapshot as string,
        unitName: i.unit_name_snapshot as string,
        qtyMilli: i.qty_milli as number,
        deliveredQtyMilli: i.delivered_qty_milli as number,
        cancelledQtyMilli: i.cancelled_qty_milli as number,
        plannedQtyMilli: planned,
        availableQtyMilli: Math.max(0, rem - planned),
      };
    }),
  };
}

// ======================================================================
// Trả hàng / hủy phần chưa giao (BR-10, BR-11)
// ======================================================================
export function createReturn(ctx: AppContext, actor: Actor, saleId: string, input: ReturnInput, idempotencyKey: string, approvalToken?: string | null) {
  if (!idempotencyKey || idempotencyKey.length < 8) throw badRequest('Thiếu Idempotency-Key');
  return ctx.db.tx(() => {
    const prev = ctx.db.get<Row>('SELECT result_json FROM sale_returns WHERE idempotency_key = ?', idempotencyKey);
    if (prev) return JSON.parse(prev.result_json) as { id: string; docNo: string; amountMinor: number };
    const s = ctx.db.get<Row>('SELECT * FROM sales WHERE id = ? AND store_id = ?', saleId, ctx.storeId());
    if (!s) throw notFound('Đơn bán');
    if (s.status !== 'completed') throw conflict('SALE_VOIDED', 'Đơn đã hủy');
    if (input.kind === 'cancel' && s.fulfillment !== 'delivery') throw badRequest('Chỉ đơn giao hàng mới hủy được phần chưa giao');
    const approver = permOrApproval(ctx, actor, 'returns.create', approvalToken, 'Cần quản lý duyệt để nhận trả hàng / hủy phần chưa giao');
    if (input.refundMethod === 'debt' && !s.customer_id) throw badRequest('Trừ công nợ cần đơn có khách hàng');
    const shift = input.refundMethod === 'debt' ? null : requireOpenShift(ctx);
    const ids = input.items.map((i) => i.saleItemId);
    if (new Set(ids).size !== ids.length) throw badRequest('Một dòng hàng chỉ xuất hiện một lần');
    const id = uuidv7();
    const docNo = ctx.nextDocNo(input.kind === 'return' ? 'TH' : 'HG');
    const wh = defaultWarehouseId(ctx);
    let amount = 0;
    const rows: { si: Row; qty: number; base: number; amount: number; cost: number }[] = [];
    for (const it of input.items) {
      const si = ctx.db.get<Row>(
        'SELECT si.*, p.track_inventory FROM sale_items si JOIN product_variants v ON v.id = si.variant_id JOIN products p ON p.id = v.product_id WHERE si.id = ? AND si.sale_id = ?',
        it.saleItemId,
        saleId,
      );
      if (!si) throw badRequest('Dòng hàng không thuộc đơn');
      const pg = progressOf(si);
      if (input.kind === 'return') {
        const max = returnableQty(pg, s.fulfillment);
        if (it.qtyMilli > max) throw badRequest(`${si.name_snapshot} chỉ trả được tối đa ${max / 1000} ${si.unit_name_snapshot}`);
      } else {
        const max = remainingQty(pg) - plannedQtyOf(ctx, si.id);
        if (it.qtyMilli > max) throw badRequest(`${si.name_snapshot} chỉ hủy được tối đa ${max / 1000} ${si.unit_name_snapshot} chưa giao (trừ phần đã lên phiếu giao)`);
      }
      const lineAmount = netAmountFor(it.qtyMilli, { qtyMilli: si.qty_milli, lineTotalMinor: si.line_total_minor });
      amount += lineAmount;
      rows.push({ si, qty: it.qtyMilli, base: toBaseQty(it.qtyMilli, si.factor_milli_snapshot), amount: lineAmount, cost: si.cost_price_minor });
    }
    ctx.db.run(
      `INSERT INTO sale_returns(id, store_id, sale_id, doc_no, kind, refund_method, amount_minor, reason, shift_id, approved_by, created_by, created_at, idempotency_key, result_json)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'{}')`,
      id,
      ctx.storeId(),
      saleId,
      docNo,
      input.kind,
      input.refundMethod,
      amount,
      input.reason,
      shift?.id ?? null,
      approver,
      actor.userId,
      ctx.now(),
      idempotencyKey,
    );
    let cogsBack = 0;
    for (const r of rows) {
      ctx.db.run(
        'INSERT INTO sale_return_items(id, return_id, sale_item_id, qty_milli, base_qty_milli, amount_minor, cost_price_minor) VALUES (?,?,?,?,?,?,?)',
        uuidv7(),
        id,
        r.si.id,
        r.qty,
        r.base,
        r.amount,
        r.cost,
      );
      if (input.kind === 'return') {
        if (r.si.track_inventory) {
          postMovement(ctx, { warehouseId: wh, variantId: r.si.variant_id, type: 'return', sourceType: 'sale_return', sourceId: id, qtyDeltaMilli: r.base, inValueMinor: valueOf(r.base, r.cost) });
        }
        const back = valueOf(r.base, r.cost);
        cogsBack += back;
        ctx.db.run('UPDATE sale_items SET returned_qty_milli = returned_qty_milli + ?, cogs_minor = cogs_minor - ? WHERE id = ?', r.qty, back, r.si.id);
      } else {
        ctx.db.run('UPDATE sale_items SET cancelled_qty_milli = cancelled_qty_milli + ? WHERE id = ?', r.qty, r.si.id);
      }
    }
    ctx.db.run('UPDATE sales SET returned_minor = returned_minor + ?, cogs_minor = cogs_minor - ? WHERE id = ?', amount, cogsBack, saleId);
    if (input.refundMethod === 'debt' && amount > 0) {
      addLedger(ctx, actor, s.customer_id, 'return_credit', 'sale_return', id, -amount, null, `${input.kind === 'return' ? 'Trả hàng' : 'Hủy phần chưa giao'} ${docNo}`, {
        siteId: s.site_id,
      });
    }
    refreshDeliveryStatus(ctx, saleId);
    const result = { id, docNo, amountMinor: amount };
    ctx.db.run('UPDATE sale_returns SET result_json = ? WHERE id = ?', JSON.stringify(result), id);
    ctx.audit(actor, input.kind === 'return' ? 'sale.return' : 'sale.cancel_remaining', 'sale', saleId, { docNo, amount, reason: input.reason, method: input.refundMethod }, approver);
    ctx.touchTxnTime(ctx.now());
    return result;
  });
}

export function listReturns(ctx: AppContext, saleId: string) {
  return ctx.db
    .all<Row>('SELECT r.*, u.full_name AS created_by_name FROM sale_returns r JOIN users u ON u.id = r.created_by WHERE r.sale_id = ? AND r.store_id = ? ORDER BY r.created_at', saleId, ctx.storeId())
    .map((r) => ({
      id: r.id as string,
      docNo: r.doc_no as string,
      kind: r.kind as 'return' | 'cancel',
      refundMethod: r.refund_method as string,
      amountMinor: r.amount_minor as number,
      reason: r.reason as string,
      createdBy: r.created_by_name as string,
      createdAt: r.created_at as number,
    }));
}

// ======================================================================
// Báo cáo riêng
// ======================================================================
/** Nợ đến hạn / quá hạn theo FIFO, toàn cửa hàng (BR-15). */
export function debtDueReport(ctx: AppContext, withinDays = 7) {
  const now = ctx.now();
  const limit = now + withinDays * 86_400_000;
  const customers = ctx.db.all<Row>('SELECT id, code, name, phone, debt_balance_minor, credit_limit_minor FROM customers WHERE store_id = ? AND debt_balance_minor > 0 ORDER BY name', ctx.storeId());
  const siteNames = new Map(ctx.db.all<Row>('SELECT id, name FROM sites WHERE store_id = ?', ctx.storeId()).map((r) => [r.id as string, r.name as string]));
  const rows: {
    customerId: string;
    customerName: string;
    phone: string | null;
    docNo: string | null;
    siteName: string | null;
    createdAt: number;
    dueAt: number | null;
    outstandingMinor: number;
    overdue: boolean;
    daysOverdue: number;
  }[] = [];
  for (const c of customers) {
    for (const o of customerOutstanding(ctx, c.id)) {
      if (o.dueAt === null || o.dueAt > limit) continue;
      rows.push({
        customerId: c.id,
        customerName: c.name,
        phone: c.phone,
        docNo: o.docNo,
        siteName: o.siteId ? (siteNames.get(o.siteId) ?? null) : null,
        createdAt: o.createdAt,
        dueAt: o.dueAt,
        outstandingMinor: o.outstandingMinor,
        overdue: o.overdue,
        daysOverdue: o.overdue ? Math.floor((now - o.dueAt) / 86_400_000) : 0,
      });
    }
  }
  rows.sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
  return rows;
}

/** Doanh thu, giá vốn, lãi gộp, công nợ theo điểm giao trong khoảng thời gian. */
export function siteRevenueReport(ctx: AppContext, from: number, to: number) {
  return ctx.db
    .all<Row>(
      `SELECT pr.id, pr.code, pr.name, c.name AS customer_name,
         COALESCE(SUM(s.total_minor - s.returned_minor), 0) AS revenue, COALESCE(SUM(s.cogs_minor), 0) AS cogs, COUNT(s.id) AS orders,
         (SELECT COALESCE(SUM(amount_minor),0) FROM customer_ledger_entries e WHERE e.site_id = pr.id) AS debt,
         (SELECT COALESCE(SUM(d.ship_fee_minor + d.loading_fee_minor),0) FROM deliveries d JOIN sales s2 ON s2.id = d.sale_id
            WHERE s2.site_id = pr.id AND d.status = 'delivered' AND d.delivered_at >= ? AND d.delivered_at < ?) AS fees
       FROM sites pr JOIN customers c ON c.id = pr.customer_id
       LEFT JOIN sales s ON s.site_id = pr.id AND s.status = 'completed' AND s.sold_at >= ? AND s.sold_at < ?
       WHERE pr.store_id = ? GROUP BY pr.id ORDER BY revenue DESC`,
      from,
      to,
      from,
      to,
      ctx.storeId(),
    )
    .map((r) => ({
      siteId: r.id as string,
      code: r.code as string,
      name: r.name as string,
      customerName: r.customer_name as string,
      orders: r.orders as number,
      revenueMinor: r.revenue as number,
      cogsMinor: r.cogs as number,
      grossProfitMinor: (r.revenue as number) - (r.cogs as number),
      deliveryFeesMinor: r.fees as number,
      debtMinor: r.debt as number,
    }));
}

/** Tóm tắt cho màn Tổng quan: đơn chờ giao, phiếu giao chờ, chuyến đang chạy, nợ quá hạn, vỏ khách nợ, phải trả NCC. */
export function waterDashboard(ctx: AppContext) {
  const tz = ctx.tz();
  const today = businessDate(ctx.now(), tz);
  const pending = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM sales WHERE store_id = ? AND status = 'completed' AND delivery_status IN ('pending','partial')", ctx.storeId())!.n as number;
  const planned = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM deliveries WHERE store_id = ? AND status = 'planned'", ctx.storeId())!.n as number;
  const due = debtDueReport(ctx, 0);
  const overdue = due.filter((d) => d.overdue).reduce((s, d) => s + d.outstandingMinor, 0);
  const payable = ctx.db.get<Row>('SELECT COALESCE(SUM(debt_balance_minor),0) AS b FROM suppliers WHERE store_id = ?', ctx.storeId())!.b as number;
  const openTrips = ctx.db.get<Row>("SELECT COUNT(*) AS n FROM trips WHERE store_id = ? AND status = 'open'", ctx.storeId())!.n as number;
  const owed = ctx.db.get<Row>(
    `SELECT COALESCE(SUM(CASE WHEN h > d THEN h - d ELSE 0 END),0) AS owed FROM
       (SELECT SUM(held_delta) AS h, SUM(deposit_qty_delta) AS d FROM shell_movements WHERE store_id = ? AND customer_id IS NOT NULL GROUP BY customer_id, variant_id)`,
    ctx.storeId(),
  )!.owed as number;
  return {
    today,
    pendingDeliveryOrders: pending,
    plannedDeliveries: planned,
    openTrips,
    owedShells: owed,
    overdueMinor: overdue,
    overdueCustomers: new Set(due.filter((d) => d.overdue).map((d) => d.customerId)).size,
    supplierPayableMinor: payable,
  };
}

export { siteDebt };
