// SPDX-License-Identifier: GPL-3.0-or-later
// Chuyến giao (BR-41 .. BR-45): phân tài xế, xuất bình đầy lên xe, gom phiếu giao theo tuyến,
// đối soát cuối chuyến: bình đầy mang về, vỏ rỗng / vỏ hỏng đếm thực tế, tiền tài xế nộp.
import {
  remainingQty,
  shippingFee,
  tripExpectedCash,
  tripHasDiff,
  tripLineDiff,
  type FeeMode,
  type TripCreateInput,
  type TripSettleInput,
} from '@water/shared';
import type { Row } from '../db/database.ts';
import { requirePerm, type Actor, type AppContext } from '../core/context.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { insertShellMovement } from './shells.ts';
import { requireOpenShift } from './shifts.ts';
import { defaultWarehouseId, postMovement } from './stock.ts';
import { postCollectedPayment } from './water.ts';

function tripRow(ctx: AppContext, id: string): Row {
  const t = ctx.db.get<Row>('SELECT * FROM trips WHERE id = ? AND store_id = ?', id, ctx.storeId());
  if (!t) throw notFound('Chuyến giao');
  return t;
}

function openTrip(ctx: AppContext, id: string): Row {
  const t = tripRow(ctx, id);
  if (t.status !== 'open') throw conflict('TRIP_CLOSED', t.status === 'settled' ? 'Chuyến đã đối soát, không sửa được' : 'Chuyến đã hủy');
  return t;
}

function setLoads(ctx: AppContext, tripId: string, loads: { variantId: string; qty: number }[]): void {
  const seen = new Set<string>();
  for (const l of loads) {
    if (seen.has(l.variantId)) throw badRequest('Mỗi loại hàng chỉ nhập một dòng xuất lên xe');
    seen.add(l.variantId);
    if (!ctx.db.get('SELECT 1 FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ? AND p.store_id = ?', l.variantId, ctx.storeId())) throw badRequest('Sản phẩm không tồn tại');
  }
  ctx.db.run('DELETE FROM trip_loads WHERE trip_id = ?', tripId);
  for (const l of loads) {
    if (l.qty <= 0) continue;
    ctx.db.run('INSERT INTO trip_loads(id, trip_id, variant_id, loaded_qty) VALUES (?,?,?,?)', uuidv7(), tripId, l.variantId, l.qty);
  }
}

/** Gắn đơn giao vào chuyến: dùng lại phiếu giao chờ chưa thuộc chuyến nào, phần còn lại lập phiếu giao mới (BR-41). */
function attachOrders(ctx: AppContext, actor: Actor, trip: Row, saleIds: string[]): number {
  let added = 0;
  const feeMode = ctx.getSetting<FeeMode>('defaultFeeMode', 'free');
  const rate = ctx.getSetting<number>('defaultFeeRateMinor', 0);
  for (const saleId of new Set(saleIds)) {
    const s = ctx.db.get<Row>(
      `SELECT s.*, st.distance_km_milli FROM sales s LEFT JOIN sites st ON st.id = s.site_id WHERE s.id = ? AND s.store_id = ?`,
      saleId,
      ctx.storeId(),
    );
    if (!s) throw notFound('Đơn bán');
    if (s.status !== 'completed') throw conflict('SALE_VOIDED', `Đơn ${s.invoice_no} đã hủy`);
    if (s.fulfillment !== 'delivery') throw badRequest(`Đơn ${s.invoice_no} không phải đơn giao hàng`);
    if (ctx.db.get("SELECT 1 FROM deliveries WHERE sale_id = ? AND status = 'planned' AND trip_id IS NOT NULL AND trip_id <> ?", saleId, trip.id)) {
      throw conflict('IN_OTHER_TRIP', `Đơn ${s.invoice_no} đang nằm trong chuyến khác`);
    }
    const loose = ctx.db.all<Row>("SELECT id FROM deliveries WHERE sale_id = ? AND status = 'planned' AND trip_id IS NULL", saleId);
    for (const d of loose) {
      ctx.db.run('UPDATE deliveries SET trip_id = ?, driver_id = ?, vehicle_id = COALESCE(?, vehicle_id) WHERE id = ?', trip.id, trip.driver_id, trip.vehicle_id, d.id);
      added++;
    }
    const items = ctx.db.all<Row>('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY sort_order', saleId);
    const free = items
      .map((i) => {
        const planned = ctx.db.get<Row>(
          "SELECT COALESCE(SUM(di.planned_qty_milli),0) AS q FROM delivery_items di JOIN deliveries d ON d.id = di.delivery_id WHERE di.sale_item_id = ? AND d.status = 'planned'",
          i.id,
        )!.q as number;
        const rem = remainingQty({ qtyMilli: i.qty_milli, deliveredQtyMilli: i.delivered_qty_milli, cancelledQtyMilli: i.cancelled_qty_milli, returnedQtyMilli: i.returned_qty_milli });
        return { id: i.id as string, qty: rem - planned };
      })
      .filter((x) => x.qty > 0);
    if (!free.length) {
      if (!loose.length && !ctx.db.get("SELECT 1 FROM deliveries WHERE sale_id = ? AND status = 'planned' AND trip_id = ?", saleId, trip.id)) {
        throw badRequest(`Đơn ${s.invoice_no} không còn hàng chờ giao`);
      }
      continue;
    }
    const id = uuidv7();
    const docNo = ctx.nextDocNo('PG');
    const km = (s.distance_km_milli ?? 0) as number;
    ctx.db.run(
      `INSERT INTO deliveries(id, store_id, sale_id, doc_no, status, vehicle_id, driver_id, address, distance_km_milli, fee_mode, rate_minor, ship_fee_minor,
         loading_fee_minor, trip_cost_minor, scheduled_at, note, created_by, created_at, trip_id)
       VALUES (?,?,?,?,'planned',?,?,?,?,?,?,?,0,0,NULL,NULL,?,?,?)`,
      id,
      ctx.storeId(),
      saleId,
      docNo,
      trip.vehicle_id,
      trip.driver_id,
      s.delivery_address ?? '',
      km,
      feeMode,
      rate,
      shippingFee(feeMode, km, rate),
      actor.userId,
      ctx.now(),
      trip.id,
    );
    for (const f of free) ctx.db.run('INSERT INTO delivery_items(id, delivery_id, sale_item_id, planned_qty_milli) VALUES (?,?,?,?)', uuidv7(), id, f.id, f.qty);
    added++;
  }
  return added;
}

/**
 * Đơn chờ giao để xếp vào chuyến: đơn giao hàng còn hàng chưa giao và không nằm trong chuyến đang mở khác.
 * Sắp theo tuyến, thứ tự trên tuyến; kèm tóm tắt hàng.
 */
export function tripCandidates(ctx: AppContext, opts: { routeId?: string; date?: string } = {}) {
  const where = ["s.store_id = ?", "s.status = 'completed'", "s.fulfillment = 'delivery'", "s.delivery_status IN ('pending','partial')",
    "NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.sale_id = s.id AND d.status = 'planned' AND d.trip_id IS NOT NULL)"];
  const params: any[] = [ctx.storeId()];
  if (opts.routeId === 'none') where.push('st.route_id IS NULL');
  else if (opts.routeId) {
    where.push('st.route_id = ?');
    params.push(opts.routeId);
  }
  if (opts.date) {
    where.push('(s.scheduled_date IS NULL OR s.scheduled_date <= ?)');
    params.push(opts.date);
  }
  const rows = ctx.db.all<Row>(
    `SELECT s.id, s.invoice_no, s.customer_name_snapshot, s.total_minor, s.delivery_address, s.scheduled_date, s.sold_at, st.name AS site_name, st.route_seq, rt.name AS route_name
     FROM sales s LEFT JOIN sites st ON st.id = s.site_id LEFT JOIN routes rt ON rt.id = st.route_id
     WHERE ${where.join(' AND ')} ORDER BY rt.name IS NULL, rt.name, st.route_seq, s.sold_at LIMIT 500`,
    ...params,
  );
  return rows.map((r) => {
    const items = ctx.db.all<Row>(
      `SELECT si.name_snapshot AS name, si.unit_name_snapshot AS unit, si.qty_milli - si.delivered_qty_milli - si.cancelled_qty_milli - si.returned_qty_milli AS rem
       FROM sale_items si WHERE si.sale_id = ? ORDER BY si.sort_order`,
      r.id,
    );
    return {
      id: r.id as string,
      invoiceNo: r.invoice_no as string,
      customerName: r.customer_name_snapshot as string | null,
      siteName: r.site_name as string | null,
      routeName: r.route_name as string | null,
      routeSeq: (r.route_seq ?? null) as number | null,
      address: r.delivery_address as string | null,
      scheduledDate: r.scheduled_date as string | null,
      soldAt: r.sold_at as number,
      totalMinor: r.total_minor as number,
      items: items.filter((i) => (i.rem as number) > 0).map((i) => ({ name: i.name as string, unit: i.unit as string, qtyMilli: i.rem as number })),
    };
  });
}

/** Số bình đầy cần xuất cho các phiếu giao chờ của chuyến (làm tròn lên theo đơn vị gốc). */
function plannedLoads(ctx: AppContext, tripId: string): { variantId: string; qty: number }[] {
  return ctx.db
    .all<Row>(
      `SELECT si.variant_id, SUM(di.planned_qty_milli * si.factor_milli_snapshot / 1000) AS base FROM delivery_items di
       JOIN deliveries d ON d.id = di.delivery_id JOIN sale_items si ON si.id = di.sale_item_id JOIN product_variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       WHERE d.trip_id = ? AND d.status = 'planned' AND p.track_inventory = 1 GROUP BY si.variant_id`,
      tripId,
    )
    .map((r) => ({ variantId: r.variant_id as string, qty: Math.ceil((r.base as number) / 1000) }));
}

export function createTrip(ctx: AppContext, actor: Actor, input: TripCreateInput): string {
  requirePerm(actor, 'trips.manage');
  return ctx.db.tx(() => {
    if (!ctx.db.get('SELECT 1 FROM drivers WHERE id = ? AND store_id = ? AND active = 1', input.driverId, ctx.storeId())) throw badRequest('Tài xế không tồn tại hoặc đã ngừng');
    if (input.vehicleId && !ctx.db.get('SELECT 1 FROM vehicles WHERE id = ? AND store_id = ? AND active = 1', input.vehicleId, ctx.storeId())) throw badRequest('Xe không tồn tại hoặc đã ngừng');
    if (input.routeId && !ctx.db.get('SELECT 1 FROM routes WHERE id = ? AND store_id = ?', input.routeId, ctx.storeId())) throw badRequest('Tuyến không tồn tại');
    const id = uuidv7();
    const docNo = ctx.nextDocNo('CG');
    ctx.db.run(
      `INSERT INTO trips(id, store_id, doc_no, trip_date, route_id, driver_id, vehicle_id, status, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,'open',?,?,?)`,
      id,
      ctx.storeId(),
      docNo,
      input.date,
      input.routeId ?? null,
      input.driverId,
      input.vehicleId ?? null,
      input.note ?? null,
      actor.userId,
      ctx.now(),
    );
    const trip = tripRow(ctx, id);
    const n = input.saleIds.length ? attachOrders(ctx, actor, trip, input.saleIds) : 0;
    // Không nhập số xuất thì lấy theo tổng các phiếu giao của chuyến
    setLoads(ctx, id, input.loads.length ? input.loads : plannedLoads(ctx, id));
    ctx.audit(actor, 'trip.create', 'trip', id, { docNo, date: input.date, driverId: input.driverId, deliveries: n, loads: input.loads });
    return id;
  });
}

export function addOrdersToTrip(ctx: AppContext, actor: Actor, tripId: string, saleIds: string[], refreshLoads = false) {
  requirePerm(actor, 'trips.manage');
  return ctx.db.tx(() => {
    const t = openTrip(ctx, tripId);
    const n = attachOrders(ctx, actor, t, saleIds);
    if (refreshLoads) setLoads(ctx, tripId, plannedLoads(ctx, tripId));
    ctx.audit(actor, 'trip.add_orders', 'trip', tripId, { docNo: t.doc_no, saleIds, deliveries: n });
    return n;
  });
}

export function updateTripLoads(ctx: AppContext, actor: Actor, tripId: string, loads: { variantId: string; qty: number }[]) {
  requirePerm(actor, 'trips.manage');
  ctx.db.tx(() => {
    const t = openTrip(ctx, tripId);
    setLoads(ctx, tripId, loads);
    ctx.audit(actor, 'trip.loads', 'trip', tripId, { docNo: t.doc_no, loads });
  });
}

/** Rút một phiếu giao chưa xác nhận ra khỏi chuyến (đơn quay lại chờ giao). */
export function detachDelivery(ctx: AppContext, actor: Actor, tripId: string, deliveryId: string) {
  requirePerm(actor, 'trips.manage');
  ctx.db.tx(() => {
    const t = openTrip(ctx, tripId);
    const d = ctx.db.get<Row>('SELECT status, doc_no FROM deliveries WHERE id = ? AND trip_id = ?', deliveryId, tripId);
    if (!d) throw notFound('Phiếu giao');
    if (d.status !== 'planned') throw conflict('DELIVERY_LOCKED', 'Phiếu giao đã xác nhận, không rút khỏi chuyến được');
    ctx.db.run('UPDATE deliveries SET trip_id = NULL WHERE id = ?', deliveryId);
    ctx.audit(actor, 'trip.detach', 'trip', tripId, { docNo: t.doc_no, delivery: d.doc_no });
  });
}

export function cancelTrip(ctx: AppContext, actor: Actor, tripId: string, reason: string) {
  requirePerm(actor, 'trips.manage');
  ctx.db.tx(() => {
    const t = openTrip(ctx, tripId);
    if (ctx.db.get("SELECT 1 FROM deliveries WHERE trip_id = ? AND status = 'delivered'", tripId)) {
      throw conflict('TRIP_HAS_DELIVERED', 'Chuyến đã có phiếu giao xác nhận, phải đối soát chuyến thay vì hủy');
    }
    ctx.db.run("UPDATE deliveries SET trip_id = NULL WHERE trip_id = ? AND status = 'planned'", tripId);
    ctx.db.run("UPDATE trips SET status = 'cancelled', settle_note = ? WHERE id = ?", reason, tripId);
    ctx.audit(actor, 'trip.cancel', 'trip', tripId, { docNo: t.doc_no, reason });
  });
}

/** Số liệu ghi nhận trên các phiếu giao đã xác nhận của chuyến, theo loại hàng. */
function recordedByVariant(ctx: AppContext, tripId: string) {
  const delivered = ctx.db.all<Row>(
    `SELECT si.variant_id, SUM(di.base_qty_milli) AS base FROM delivery_items di JOIN deliveries d ON d.id = di.delivery_id
     JOIN sale_items si ON si.id = di.sale_item_id WHERE d.trip_id = ? AND d.status = 'delivered' GROUP BY si.variant_id`,
    tripId,
  );
  const shells = ctx.db.all<Row>(
    `SELECT variant_id, SUM(CASE WHEN kind = 'collect' THEN qty ELSE 0 END) AS empties, SUM(CASE WHEN kind = 'exchange' THEN qty ELSE 0 END) AS broken
     FROM shell_movements WHERE trip_id = ? AND delivery_id IS NOT NULL GROUP BY variant_id`,
    tripId,
  );
  const map = new Map<string, { deliveredFull: number; emptiesRecorded: number; brokenRecorded: number }>();
  const get = (v: string) => map.get(v) ?? map.set(v, { deliveredFull: 0, emptiesRecorded: 0, brokenRecorded: 0 }).get(v)!;
  for (const d of delivered) get(d.variant_id).deliveredFull += Math.round((d.base as number) / 1000);
  for (const s of shells) {
    const g = get(s.variant_id);
    g.emptiesRecorded += s.empties as number;
    g.brokenRecorded += s.broken as number;
    g.deliveredFull += s.broken as number; // bình mới đổi cho bình hỏng cũng lấy từ xe
  }
  return map;
}

function tripCash(ctx: AppContext, tripId: string) {
  const collected = ctx.db.get<Row>(
    "SELECT COALESCE(SUM(CASE WHEN collect_method = 'cash' THEN collected_minor ELSE 0 END),0) AS cash, COALESCE(SUM(CASE WHEN collect_method = 'bank_transfer' THEN collected_minor ELSE 0 END),0) AS transfer FROM deliveries WHERE trip_id = ? AND status = 'delivered'",
    tripId,
  )!;
  const deposit = ctx.db.get<Row>("SELECT COALESCE(SUM(deposit_minor_delta),0) AS d FROM shell_movements WHERE trip_id = ? AND kind = 'deposit' AND money_method = 'cash'", tripId)!;
  return {
    collectedCashMinor: collected.cash as number,
    collectedTransferMinor: collected.transfer as number,
    depositCashMinor: deposit.d as number,
    expectedCashMinor: tripExpectedCash(collected.cash as number, deposit.d as number),
  };
}

export function getTrip(ctx: AppContext, id: string) {
  const t = ctx.db.get<Row>(
    `SELECT t.*, rt.name AS route_name, dr.name AS driver_name, dr.phone AS driver_phone, v.plate, u.full_name AS created_by_name, su.full_name AS settled_by_name
     FROM trips t LEFT JOIN routes rt ON rt.id = t.route_id JOIN drivers dr ON dr.id = t.driver_id LEFT JOIN vehicles v ON v.id = t.vehicle_id
     JOIN users u ON u.id = t.created_by LEFT JOIN users su ON su.id = t.settled_by WHERE t.id = ? AND t.store_id = ?`,
    id,
    ctx.storeId(),
  );
  if (!t) throw notFound('Chuyến giao');
  const loads = ctx.db.all<Row>(
    `SELECT tl.*, p.name, p.returnable, bu.name AS unit_name FROM trip_loads tl JOIN product_variants v ON v.id = tl.variant_id JOIN products p ON p.id = v.product_id
     JOIN units bu ON bu.id = v.base_unit_id WHERE tl.trip_id = ? ORDER BY p.name`,
    id,
  );
  const rec = recordedByVariant(ctx, id);
  const variants = new Set<string>([...loads.map((l) => l.variant_id as string), ...rec.keys()]);
  const names = new Map<string, Row>();
  for (const v of variants) {
    if (!loads.find((l) => l.variant_id === v)) {
      const r = ctx.db.get<Row>('SELECT p.name, p.returnable, bu.name AS unit_name FROM product_variants v JOIN products p ON p.id = v.product_id JOIN units bu ON bu.id = v.base_unit_id WHERE v.id = ?', v)!;
      names.set(v, r);
    }
  }
  const lines = [...variants].map((v) => {
    const l = loads.find((x) => x.variant_id === v);
    const r = rec.get(v) ?? { deliveredFull: 0, emptiesRecorded: 0, brokenRecorded: 0 };
    const meta = l ?? names.get(v)!;
    const settled = t.status === 'settled' && l && l.returned_full !== null;
    return {
      variantId: v,
      productName: meta.name as string,
      unitName: meta.unit_name as string,
      returnable: !!meta.returnable,
      loadedQty: (l?.loaded_qty ?? 0) as number,
      deliveredQty: settled ? (l!.delivered_qty as number) : r.deliveredFull,
      emptiesRecorded: settled ? (l!.empties_recorded as number) : r.emptiesRecorded,
      brokenRecorded: settled ? (l!.broken_recorded as number) : r.brokenRecorded,
      returnedFull: (l?.returned_full ?? null) as number | null,
      returnedEmpties: (l?.returned_empties ?? null) as number | null,
      returnedBroken: (l?.returned_broken ?? null) as number | null,
    };
  });
  const deliveries = ctx.db
    .all<Row>(
      `SELECT d.id, d.doc_no, d.status, d.address, d.collected_minor, d.collect_method, s.invoice_no, s.customer_name_snapshot, s.total_minor, st.name AS site_name, st.route_seq,
         (SELECT COALESCE(SUM(m.qty),0) FROM shell_movements m WHERE m.delivery_id = d.id AND m.kind = 'collect') AS empties_collected,
         (SELECT COALESCE(SUM(m.qty),0) FROM shell_movements m WHERE m.delivery_id = d.id AND m.kind = 'exchange') AS broken_exchanged
       FROM deliveries d JOIN sales s ON s.id = d.sale_id LEFT JOIN sites st ON st.id = s.site_id WHERE d.trip_id = ? ORDER BY st.route_seq, d.created_at`,
      id,
    )
    .map((d) => ({
      id: d.id as string,
      docNo: d.doc_no as string,
      status: d.status as string,
      invoiceNo: d.invoice_no as string,
      customerName: d.customer_name_snapshot as string | null,
      siteName: d.site_name as string | null,
      address: d.address as string,
      orderTotalMinor: d.total_minor as number,
      collectedMinor: d.collected_minor as number,
      collectMethod: d.collect_method as string | null,
      emptiesCollected: d.empties_collected as number,
      brokenExchanged: d.broken_exchanged as number,
    }));
  const cash = tripCash(ctx, id);
  return {
    id: t.id as string,
    docNo: t.doc_no as string,
    date: t.trip_date as string,
    status: t.status as 'open' | 'settled' | 'cancelled',
    routeId: t.route_id as string | null,
    routeName: t.route_name as string | null,
    driverId: t.driver_id as string,
    driverName: t.driver_name as string,
    driverPhone: t.driver_phone as string | null,
    vehicleId: t.vehicle_id as string | null,
    plate: t.plate as string | null,
    note: t.note as string | null,
    ...cash,
    expectedCashMinor: t.status === 'settled' ? (t.expected_cash_minor as number) : cash.expectedCashMinor,
    cashSubmittedMinor: t.cash_submitted_minor as number | null,
    cashDiffMinor: t.cash_diff_minor as number | null,
    settleNote: t.settle_note as string | null,
    createdBy: t.created_by_name as string,
    createdAt: t.created_at as number,
    settledBy: t.settled_by_name as string | null,
    settledAt: t.settled_at as number | null,
    lines,
    deliveries,
  };
}

export function listTrips(ctx: AppContext, opts: { status?: string; from?: string; to?: string; q?: string; routeId?: string } = {}) {
  const where = ['t.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (opts.status) {
    where.push('t.status = ?');
    params.push(opts.status);
  }
  if (opts.routeId) {
    where.push('t.route_id = ?');
    params.push(opts.routeId);
  }
  if (opts.from) {
    where.push('t.trip_date >= ?');
    params.push(opts.from);
  }
  if (opts.to) {
    where.push('t.trip_date <= ?');
    params.push(opts.to);
  }
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim()}%`;
    where.push('(t.doc_no LIKE ? OR dr.name LIKE ? OR rt.name LIKE ?)');
    params.push(like, like, like);
  }
  return ctx.db
    .all<Row>(
      `SELECT t.*, rt.name AS route_name, dr.name AS driver_name, v.plate,
         (SELECT COUNT(*) FROM deliveries d WHERE d.trip_id = t.id) AS n_deliveries,
         (SELECT COUNT(*) FROM deliveries d WHERE d.trip_id = t.id AND d.status = 'delivered') AS n_delivered,
         (SELECT COALESCE(SUM(loaded_qty),0) FROM trip_loads WHERE trip_id = t.id) AS loaded
       FROM trips t LEFT JOIN routes rt ON rt.id = t.route_id JOIN drivers dr ON dr.id = t.driver_id LEFT JOIN vehicles v ON v.id = t.vehicle_id
       WHERE ${where.join(' AND ')} ORDER BY t.status = 'open' DESC, t.trip_date DESC, t.created_at DESC LIMIT 300`,
      ...params,
    )
    .map((r) => ({
      id: r.id as string,
      docNo: r.doc_no as string,
      date: r.trip_date as string,
      status: r.status as string,
      routeName: r.route_name as string | null,
      driverName: r.driver_name as string,
      plate: r.plate as string | null,
      deliveries: r.n_deliveries as number,
      delivered: r.n_delivered as number,
      loadedQty: r.loaded as number,
      expectedCashMinor: r.expected_cash_minor as number | null,
      cashSubmittedMinor: r.cash_submitted_minor as number | null,
      cashDiffMinor: r.cash_diff_minor as number | null,
    }));
}

/**
 * Đối soát cuối chuyến (BR-42 .. BR-45).
 * - Không còn phiếu giao chờ xác nhận.
 * - Bình đầy mang về không được nhiều hơn dự kiến; thiếu thì trừ tồn (thất thoát) kèm lý do.
 * - Vỏ rỗng / vỏ hỏng vào kho theo số đếm thực tế; lệch so với ghi nhận cần lý do.
 * - Tiền thu tại chỗ ghi phiếu thu nợ vào ca đang mở; tiền nộp lệch cần lý do, phần lệch tính vào ca.
 */
export function settleTrip(ctx: AppContext, actor: Actor, tripId: string, input: TripSettleInput) {
  requirePerm(actor, 'trips.settle');
  return ctx.db.tx(() => {
    const t = tripRow(ctx, tripId);
    if (t.status === 'settled') return getTrip(ctx, tripId); // gửi lại do mất mạng: trả kết quả cũ
    if (t.status !== 'open') throw conflict('TRIP_CLOSED', 'Chuyến đã hủy');
    if (ctx.db.get("SELECT 1 FROM deliveries WHERE trip_id = ? AND status = 'planned'", tripId)) {
      throw conflict('TRIP_HAS_PLANNED', 'Còn phiếu giao chưa xác nhận: hãy xác nhận số thực giao, hủy phiếu (khách vắng) hoặc rút khỏi chuyến');
    }
    const shift = requireOpenShift(ctx);
    const view = getTrip(ctx, tripId);
    const counts = new Map(input.counts.map((c) => [c.variantId, c]));
    const diffs = view.lines.map((l) => {
      const c = counts.get(l.variantId);
      if (!c) throw badRequest(`Thiếu số đếm khi xe về của ${l.productName}`);
      if (!l.returnable && (c.returnedEmpties > 0 || c.returnedBroken > 0)) throw badRequest(`${l.productName} không phải bình có vỏ`);
      const diff = tripLineDiff({
        variantId: l.variantId,
        loadedFull: l.loadedQty,
        deliveredFull: l.deliveredQty,
        emptiesRecorded: l.emptiesRecorded,
        brokenRecorded: l.brokenRecorded,
        returnedFull: c.returnedFull,
        returnedEmpties: c.returnedEmpties,
        returnedBroken: c.returnedBroken,
      });
      if (diff.fullDiff > 0) throw badRequest(`${l.productName}: bình đầy mang về nhiều hơn dự kiến ${diff.fullDiff}, kiểm tra lại số thực giao trên phiếu giao`);
      return { line: l, count: c, diff };
    });
    for (const c of input.counts) if (!view.lines.find((l) => l.variantId === c.variantId)) throw badRequest('Số đếm có loại hàng không thuộc chuyến');
    const cashDiff = input.cashSubmittedMinor - view.expectedCashMinor;
    if (tripHasDiff(diffs.map((d) => d.diff), cashDiff) && !input.note?.trim()) throw badRequest('Chuyến bị lệch hàng, vỏ hoặc tiền: vui lòng ghi lý do');
    const wh = defaultWarehouseId(ctx);
    for (const { line, count, diff } of diffs) {
      if (line.returnable && (count.returnedEmpties > 0 || count.returnedBroken > 0)) {
        insertShellMovement(ctx, actor, {
          variantId: line.variantId,
          kind: 'trip_return',
          qty: count.returnedEmpties + count.returnedBroken,
          emptyDelta: count.returnedEmpties,
          brokenDelta: count.returnedBroken,
          tripId,
          docNo: t.doc_no,
          note: input.note ?? null,
        });
      }
      if (diff.fullDiff < 0) {
        postMovement(ctx, { warehouseId: wh, variantId: line.variantId, type: 'adjust', sourceType: 'trip', sourceId: tripId, qtyDeltaMilli: diff.fullDiff * 1000 });
      }
      ctx.db.run(
        `INSERT INTO trip_loads(id, trip_id, variant_id, loaded_qty, delivered_qty, empties_recorded, broken_recorded, returned_full, returned_empties, returned_broken)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(trip_id, variant_id) DO UPDATE SET delivered_qty = excluded.delivered_qty, empties_recorded = excluded.empties_recorded,
           broken_recorded = excluded.broken_recorded, returned_full = excluded.returned_full, returned_empties = excluded.returned_empties, returned_broken = excluded.returned_broken`,
        uuidv7(),
        tripId,
        line.variantId,
        line.loadedQty,
        line.deliveredQty,
        line.emptiesRecorded,
        line.brokenRecorded,
        count.returnedFull,
        count.returnedEmpties,
        count.returnedBroken,
      );
    }
    // Tiền thu tại chỗ: ghi phiếu thu nợ vào ca hiện tại
    const collected = ctx.db.all<Row>(
      `SELECT d.id, d.doc_no, d.collected_minor, d.collect_method, s.customer_id, s.site_id FROM deliveries d JOIN sales s ON s.id = d.sale_id
       WHERE d.trip_id = ? AND d.status = 'delivered' AND d.collected_minor > 0 AND d.debt_payment_id IS NULL`,
      tripId,
    );
    for (const c of collected) {
      const pid = postCollectedPayment(ctx, actor, {
        customerId: c.customer_id,
        siteId: c.site_id ?? null,
        amountMinor: c.collected_minor,
        method: c.collect_method,
        shiftId: shift.id,
        tripId,
        deliveryId: c.id,
        note: `Thu khi giao ${c.doc_no} (${t.doc_no})`,
      });
      ctx.db.run('UPDATE deliveries SET debt_payment_id = ? WHERE id = ?', pid, c.id);
    }
    ctx.db.run("UPDATE shell_movements SET shift_id = ? WHERE trip_id = ? AND kind = 'deposit' AND shift_id IS NULL", shift.id, tripId);
    const now = ctx.now();
    ctx.db.run(
      `UPDATE trips SET status = 'settled', expected_cash_minor = ?, cash_submitted_minor = ?, cash_diff_minor = ?, settle_note = ?, shift_id = ?, settled_by = ?, settled_at = ? WHERE id = ?`,
      view.expectedCashMinor,
      input.cashSubmittedMinor,
      cashDiff,
      input.note ?? null,
      shift.id,
      actor.userId,
      now,
      tripId,
    );
    ctx.audit(actor, 'trip.settle', 'trip', tripId, {
      docNo: t.doc_no,
      expectedCash: view.expectedCashMinor,
      submitted: input.cashSubmittedMinor,
      cashDiff,
      lines: diffs.map((d) => d.diff),
      note: input.note ?? null,
    });
    ctx.touchTxnTime(now);
    return getTrip(ctx, tripId);
  });
}

/** Báo cáo chuyến đã đối soát trong khoảng ngày: số phiếu, bình giao, tiền, lệch. */
export function tripReport(ctx: AppContext, from: string, to: string) {
  return listTrips(ctx, { status: 'settled', from, to }).map((t) => {
    const lines = ctx.db.get<Row>(
      `SELECT COALESCE(SUM(delivered_qty),0) AS delivered, COALESCE(SUM(returned_empties - empties_recorded),0) AS empties_diff,
         COALESCE(SUM(returned_full - (loaded_qty - delivered_qty)),0) AS full_diff FROM trip_loads WHERE trip_id = ?`,
      t.id,
    )!;
    return { ...t, deliveredQty: lines.delivered as number, emptiesDiff: lines.empties_diff as number, fullDiff: lines.full_diff as number };
  });
}
