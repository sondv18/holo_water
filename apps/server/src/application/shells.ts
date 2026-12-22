// SPDX-License-Identifier: GPL-3.0-or-later
// Sổ vỏ bình (BR-34 .. BR-40): vỏ khách đang giữ, cọc vỏ, trả cọc, bồi thường vỏ mất, kho vỏ rỗng / vỏ hỏng.
// Mọi biến động vỏ đi qua insertShellMovement() trong transaction của chứng từ.
import { applyShellDrop, depositRefundFor, owedShells, type ShellActionInput, type ShellHolding, type ShellStockInput } from '@water/shared';
import type { Row } from '../db/database.ts';
import { permOrApproval, requirePerm, type Actor, type AppContext } from '../core/context.ts';
import { badRequest, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { addLedger } from './partners.ts';
import { requireOpenShift } from './shifts.ts';
import { defaultWarehouseId, getBalance, postMovement } from './stock.ts';

export type ShellKind =
  | 'deliver'
  | 'collect'
  | 'exchange'
  | 'deposit'
  | 'refund'
  | 'lost'
  | 'adjust'
  | 'trip_return'
  | 'purchase'
  | 'supplier_return'
  | 'dispose'
  | 'count_adjust';

export interface ShellMovementInput {
  variantId: string;
  customerId?: string | null;
  kind: ShellKind;
  /** Số vỏ của chứng từ (dương), để hiển thị; số dư tính từ các cột *_delta. */
  qty?: number;
  heldDelta?: number;
  depositQtyDelta?: number;
  depositMinorDelta?: number;
  emptyDelta?: number;
  brokenDelta?: number;
  moneyMethod?: 'cash' | 'bank_transfer' | 'debt' | null;
  shiftId?: string | null;
  deliveryId?: string | null;
  tripId?: string | null;
  docNo?: string | null;
  note?: string | null;
  approvedBy?: string | null;
}

export function insertShellMovement(ctx: AppContext, actor: Actor, m: ShellMovementInput): string {
  if (!ctx.db.inTransaction) throw new Error('insertShellMovement phải chạy trong transaction');
  const id = uuidv7();
  ctx.db.run(
    `INSERT INTO shell_movements(id, store_id, variant_id, customer_id, kind, qty, held_delta, deposit_qty_delta, deposit_minor_delta, empty_delta, broken_delta,
       money_method, shift_id, delivery_id, trip_id, doc_no, note, approved_by, created_by, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    ctx.storeId(),
    m.variantId,
    m.customerId ?? null,
    m.kind,
    Math.abs(m.qty ?? m.heldDelta ?? m.emptyDelta ?? m.brokenDelta ?? 0),
    m.heldDelta ?? 0,
    m.depositQtyDelta ?? 0,
    m.depositMinorDelta ?? 0,
    m.emptyDelta ?? 0,
    m.brokenDelta ?? 0,
    m.moneyMethod ?? null,
    m.shiftId ?? null,
    m.deliveryId ?? null,
    m.tripId ?? null,
    m.docNo ?? null,
    m.note ?? null,
    m.approvedBy ?? null,
    actor.userId,
    ctx.now(),
  );
  return id;
}

/** Thông tin bình có vỏ theo biến thể; ném lỗi nếu sản phẩm không phải bình có vỏ. */
export function returnableVariant(ctx: AppContext, variantId: string) {
  const r = ctx.db.get<Row>(
    `SELECT v.id, p.name, p.returnable, p.shell_deposit_minor, p.shell_price_minor FROM product_variants v JOIN products p ON p.id = v.product_id
     WHERE v.id = ? AND p.store_id = ?`,
    variantId,
    ctx.storeId(),
  );
  if (!r) throw notFound('Sản phẩm');
  if (!r.returnable) throw badRequest(`${r.name} không phải bình có vỏ`);
  return { variantId: r.id as string, name: r.name as string, depositMinor: r.shell_deposit_minor as number, priceMinor: r.shell_price_minor as number };
}

export function shellHolding(ctx: AppContext, customerId: string, variantId: string): ShellHolding {
  const r = ctx.db.get<Row>(
    `SELECT COALESCE(SUM(held_delta),0) AS held, COALESCE(SUM(deposit_qty_delta),0) AS dq, COALESCE(SUM(deposit_minor_delta),0) AS dm
     FROM shell_movements WHERE customer_id = ? AND variant_id = ?`,
    customerId,
    variantId,
  )!;
  return { heldQty: r.held as number, depositQty: r.dq as number, depositMinor: r.dm as number };
}

export function warehouseShellStock(ctx: AppContext, variantId: string): { emptyQty: number; brokenQty: number } {
  const r = ctx.db.get<Row>('SELECT COALESCE(SUM(empty_delta),0) AS e, COALESCE(SUM(broken_delta),0) AS b FROM shell_movements WHERE store_id = ? AND variant_id = ?', ctx.storeId(), variantId)!;
  return { emptyQty: r.e as number, brokenQty: r.b as number };
}

/** Vỏ từng loại bình của một khách. */
export function customerShells(ctx: AppContext, customerId: string) {
  return ctx.db
    .all<Row>(
      `SELECT v.id AS variant_id, p.name, p.shell_deposit_minor, p.shell_price_minor,
         COALESCE(SUM(m.held_delta),0) AS held, COALESCE(SUM(m.deposit_qty_delta),0) AS dq, COALESCE(SUM(m.deposit_minor_delta),0) AS dm
       FROM products p JOIN product_variants v ON v.product_id = p.id
       LEFT JOIN shell_movements m ON m.variant_id = v.id AND m.customer_id = ?
       WHERE p.store_id = ? AND p.returnable = 1 GROUP BY v.id ORDER BY p.name`,
      customerId,
      ctx.storeId(),
    )
    .map((r) => ({
      variantId: r.variant_id as string,
      productName: r.name as string,
      shellDepositMinor: r.shell_deposit_minor as number,
      shellPriceMinor: r.shell_price_minor as number,
      heldQty: r.held as number,
      depositQty: r.dq as number,
      depositMinor: r.dm as number,
      owedQty: owedShells({ heldQty: r.held as number, depositQty: r.dq as number }),
    }));
}

/** Tóm tắt vỏ toàn cửa hàng theo loại bình: vỏ rỗng, vỏ hỏng trong kho, bình đầy tồn, vỏ ở khách (có cọc / còn nợ). */
export function shellOverview(ctx: AppContext) {
  const wh = defaultWarehouseId(ctx);
  const rows = ctx.db.all<Row>(
    `SELECT v.id AS variant_id, p.name, p.shell_deposit_minor, p.shell_price_minor,
       COALESCE((SELECT SUM(empty_delta) FROM shell_movements WHERE variant_id = v.id), 0) AS empty_qty,
       COALESCE((SELECT SUM(broken_delta) FROM shell_movements WHERE variant_id = v.id), 0) AS broken_qty,
       COALESCE((SELECT SUM(held_delta) FROM shell_movements WHERE variant_id = v.id), 0) AS held_qty,
       COALESCE((SELECT SUM(deposit_qty_delta) FROM shell_movements WHERE variant_id = v.id), 0) AS deposit_qty,
       COALESCE((SELECT SUM(deposit_minor_delta) FROM shell_movements WHERE variant_id = v.id), 0) AS deposit_minor
     FROM products p JOIN product_variants v ON v.product_id = p.id WHERE p.store_id = ? AND p.returnable = 1 ORDER BY p.name`,
    ctx.storeId(),
  );
  return rows.map((r) => {
    const owed = ctx.db.get<Row>(
      `SELECT COALESCE(SUM(CASE WHEN h > d THEN h - d ELSE 0 END), 0) AS owed, COUNT(*) FILTER (WHERE h > d) AS n FROM
         (SELECT customer_id, SUM(held_delta) AS h, SUM(deposit_qty_delta) AS d FROM shell_movements WHERE variant_id = ? AND customer_id IS NOT NULL GROUP BY customer_id)`,
      r.variant_id,
    )!;
    const full = Math.floor(getBalance(ctx, wh, r.variant_id as string).qty / 1000);
    return {
      variantId: r.variant_id as string,
      productName: r.name as string,
      shellDepositMinor: r.shell_deposit_minor as number,
      shellPriceMinor: r.shell_price_minor as number,
      fullQty: full,
      emptyQty: r.empty_qty as number,
      brokenQty: r.broken_qty as number,
      heldQty: r.held_qty as number,
      depositQty: r.deposit_qty as number,
      depositMinor: r.deposit_minor as number,
      owedQty: owed.owed as number,
      owingCustomers: owed.n as number,
      /** Tổng vỏ cửa hàng đang quản lý = bình đầy + vỏ rỗng + vỏ hỏng + vỏ ở khách. */
      totalShells: full + (r.empty_qty as number) + (r.broken_qty as number) + (r.held_qty as number),
    };
  });
}

/** Khách đang nợ vỏ (giữ nhiều hơn số đã cọc). */
export function customersOwingShells(ctx: AppContext, variantId?: string) {
  return ctx.db
    .all<Row>(
      `SELECT x.customer_id, x.variant_id, x.h, x.d, x.dm, c.code, c.name, c.phone, p.name AS product_name, p.shell_price_minor,
         (SELECT MAX(created_at) FROM shell_movements WHERE customer_id = x.customer_id AND variant_id = x.variant_id) AS last_at
       FROM (SELECT customer_id, variant_id, SUM(held_delta) AS h, SUM(deposit_qty_delta) AS d, SUM(deposit_minor_delta) AS dm
             FROM shell_movements WHERE store_id = ? AND customer_id IS NOT NULL ${variantId ? 'AND variant_id = ?' : ''} GROUP BY customer_id, variant_id) x
       JOIN customers c ON c.id = x.customer_id JOIN product_variants v ON v.id = x.variant_id JOIN products p ON p.id = v.product_id
       WHERE x.h > 0 OR x.d > 0 ORDER BY (x.h - x.d) DESC, c.name`,
      ctx.storeId(),
      ...(variantId ? [variantId] : []),
    )
    .map((r) => ({
      customerId: r.customer_id as string,
      customerCode: r.code as string,
      customerName: r.name as string,
      phone: r.phone as string | null,
      variantId: r.variant_id as string,
      productName: r.product_name as string,
      heldQty: r.h as number,
      depositQty: r.d as number,
      depositMinor: r.dm as number,
      owedQty: owedShells({ heldQty: r.h as number, depositQty: r.d as number }),
      owedValueMinor: owedShells({ heldQty: r.h as number, depositQty: r.d as number }) * (r.shell_price_minor as number),
      lastAt: r.last_at as number | null,
    }));
}

const KIND_DOC: Partial<Record<ShellKind, string>> = { deposit: 'CV', refund: 'TC', lost: 'BV', adjust: 'DCV', purchase: 'NV', supplier_return: 'TV', dispose: 'HV', count_adjust: 'KV' };

export function shellLedger(ctx: AppContext, opts: { customerId?: string; variantId?: string; from?: number; to?: number; warehouseOnly?: boolean } = {}) {
  const where = ['m.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (opts.customerId) {
    where.push('m.customer_id = ?');
    params.push(opts.customerId);
  }
  if (opts.variantId) {
    where.push('m.variant_id = ?');
    params.push(opts.variantId);
  }
  if (opts.warehouseOnly) where.push('(m.empty_delta <> 0 OR m.broken_delta <> 0)');
  if (opts.from !== undefined && opts.to !== undefined) {
    where.push('m.created_at >= ? AND m.created_at < ?');
    params.push(opts.from, opts.to);
  }
  return ctx.db
    .all<Row>(
      `SELECT m.*, p.name AS product_name, c.name AS customer_name, u.full_name AS created_by_name, au.full_name AS approved_by_name,
         d.doc_no AS delivery_doc, t.doc_no AS trip_doc
       FROM shell_movements m JOIN product_variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id
       LEFT JOIN customers c ON c.id = m.customer_id JOIN users u ON u.id = m.created_by LEFT JOIN users au ON au.id = m.approved_by
       LEFT JOIN deliveries d ON d.id = m.delivery_id LEFT JOIN trips t ON t.id = m.trip_id
       WHERE ${where.join(' AND ')} ORDER BY m.created_at DESC, m.id DESC LIMIT 500`,
      ...params,
    )
    .map((r) => ({
      id: r.id as string,
      kind: r.kind as ShellKind,
      qty: r.qty as number,
      docNo: (r.doc_no ?? r.delivery_doc ?? r.trip_doc ?? null) as string | null,
      productName: r.product_name as string,
      customerId: r.customer_id as string | null,
      customerName: r.customer_name as string | null,
      heldDelta: r.held_delta as number,
      depositQtyDelta: r.deposit_qty_delta as number,
      depositMinorDelta: r.deposit_minor_delta as number,
      emptyDelta: r.empty_delta as number,
      brokenDelta: r.broken_delta as number,
      moneyMethod: r.money_method as string | null,
      note: r.note as string | null,
      createdBy: r.created_by_name as string,
      approvedBy: r.approved_by_name as string | null,
      createdAt: r.created_at as number,
    }));
}

// ----------------------------------------------------------------------
// Vỏ trên phiếu giao (BR-35, BR-36, BR-37)
// ----------------------------------------------------------------------
export interface DeliveryShellLine {
  variantId: string;
  emptiesCollected: number;
  brokenExchanged: number;
  depositQty: number;
}

/**
 * Ghi vỏ của một phiếu giao: bình đầy giao làm tăng vỏ khách giữ, vỏ rỗng thu làm giảm.
 * Phiếu trong chuyến: vỏ rỗng / vỏ hỏng vào kho khi đối soát chuyến; tiền cọc chờ nộp khi đối soát.
 * Phiếu lẻ (không chuyến): vỏ vào kho ngay, tiền cọc vào ca đang mở.
 * Trả về tiền cọc tiền mặt đã thu.
 */
export function recordDeliveryShells(
  ctx: AppContext,
  actor: Actor,
  d: { id: string; docNo: string; tripId: string | null; customerId: string },
  deliveredFull: Map<string, number>,
  lines: DeliveryShellLine[],
): number {
  const byVariant = new Map<string, DeliveryShellLine>();
  for (const l of lines) {
    if (byVariant.has(l.variantId)) throw badRequest('Mỗi loại bình chỉ nhập vỏ một lần trên phiếu giao');
    byVariant.set(l.variantId, l);
  }
  const variants = new Set<string>([...deliveredFull.keys(), ...byVariant.keys()]);
  const wh = defaultWarehouseId(ctx);
  let depositCash = 0;
  let shiftId: string | null = null;
  for (const variantId of variants) {
    const info = returnableVariant(ctx, variantId);
    const l = byVariant.get(variantId) ?? { variantId, emptiesCollected: 0, brokenExchanged: 0, depositQty: 0 };
    const full = deliveredFull.get(variantId) ?? 0;
    const h = shellHolding(ctx, d.customerId, variantId);
    try {
      applyShellDrop(h, { deliveredFull: full, emptiesCollected: l.emptiesCollected, brokenExchanged: l.brokenExchanged, depositQty: l.depositQty });
    } catch (e) {
      const code = (e as Error).message;
      if (code === 'SHELL_OVER_COLLECT') throw badRequest(`${info.name}: thu ${l.emptiesCollected} vỏ nhưng khách chỉ giữ ${h.heldQty + full} vỏ`);
      if (code === 'SHELL_OVER_EXCHANGE') throw badRequest(`${info.name}: đổi bình hỏng vượt số bình khách đang giữ`);
      if (code === 'SHELL_DEPOSIT_OVER_HELD') throw badRequest(`${info.name}: số vỏ cọc vượt số vỏ khách giữ`);
      throw e;
    }
    const base = { variantId, customerId: d.customerId, deliveryId: d.id, tripId: d.tripId, docNo: d.docNo };
    if (full > 0) insertShellMovement(ctx, actor, { ...base, kind: 'deliver', qty: full, heldDelta: full });
    if (l.emptiesCollected > 0) insertShellMovement(ctx, actor, { ...base, kind: 'collect', qty: l.emptiesCollected, heldDelta: -l.emptiesCollected, emptyDelta: d.tripId ? 0 : l.emptiesCollected });
    if (l.brokenExchanged > 0) {
      // BR-37: đổi bình hỏng: khách trả bình hỏng (vào kho vỏ hỏng), nhận bình đầy mới không tính tiền (trừ tồn)
      insertShellMovement(ctx, actor, { ...base, kind: 'exchange', qty: l.brokenExchanged, brokenDelta: d.tripId ? 0 : l.brokenExchanged });
      postMovement(ctx, { warehouseId: wh, variantId, type: 'adjust', sourceType: 'shell_exchange', sourceId: d.id, qtyDeltaMilli: -l.brokenExchanged * 1000 });
    }
    if (l.depositQty > 0) {
      if (info.depositMinor <= 0) throw badRequest(`${info.name} chưa khai giá cọc vỏ`);
      if (!d.tripId && !shiftId) shiftId = requireOpenShift(ctx).id;
      const amount = l.depositQty * info.depositMinor;
      depositCash += amount;
      insertShellMovement(ctx, actor, { ...base, kind: 'deposit', qty: l.depositQty, depositQtyDelta: l.depositQty, depositMinorDelta: amount, moneyMethod: 'cash', shiftId: d.tripId ? null : shiftId });
    }
  }
  return depositCash;
}

// ----------------------------------------------------------------------
// Thao tác vỏ của khách tại quầy (BR-38, BR-39, BR-40)
// ----------------------------------------------------------------------
export function customerShellAction(ctx: AppContext, actor: Actor, customerId: string, input: ShellActionInput, idempotencyKey: string, approvalToken?: string | null) {
  requirePerm(actor, 'shells.manage');
  if (!idempotencyKey || idempotencyKey.length < 8) throw badRequest('Thiếu Idempotency-Key');
  return ctx.db.tx(() => {
    const prev = ctx.db.get<Row>('SELECT result_json FROM idempotency_keys WHERE key = ? AND scope = ?', idempotencyKey, 'shell');
    if (prev) return JSON.parse(prev.result_json) as { id: string; docNo: string; amountMinor: number };
    const c = ctx.db.get<Row>('SELECT id, name FROM customers WHERE id = ? AND store_id = ?', customerId, ctx.storeId());
    if (!c) throw notFound('Khách hàng');
    const info = returnableVariant(ctx, input.variantId);
    const h = shellHolding(ctx, customerId, input.variantId);
    const docNo = ctx.nextDocNo(KIND_DOC[input.kind]!);
    const base = { variantId: input.variantId, customerId, docNo, note: input.note ?? null };
    let amount = 0;
    let id: string;
    let approver: string | null = null;
    const qty = input.qty;
    if (input.kind !== 'adjust' && qty <= 0) throw badRequest('Số vỏ phải lớn hơn 0');
    if (input.kind === 'deposit') {
      // BR-38: cọc vỏ không vượt số vỏ khách đang giữ
      if (info.depositMinor <= 0) throw badRequest(`${info.name} chưa khai giá cọc vỏ`);
      if (h.depositQty + qty > h.heldQty) throw badRequest(`Khách chỉ đang giữ ${h.heldQty} vỏ, đã cọc ${h.depositQty} vỏ`);
      const method = input.method ?? 'cash';
      if (method === 'debt') throw badRequest('Tiền cọc vỏ thu bằng tiền mặt hoặc chuyển khoản');
      const shift = requireOpenShift(ctx);
      amount = qty * info.depositMinor;
      id = insertShellMovement(ctx, actor, { ...base, kind: 'deposit', qty, depositQtyDelta: qty, depositMinorDelta: amount, moneyMethod: method, shiftId: shift.id });
    } else if (input.kind === 'refund') {
      // BR-39: trả cọc khi khách trả vỏ: vỏ về kho, hoàn tiền cọc bình quân
      if (qty > h.depositQty) throw badRequest(`Khách chỉ đã cọc ${h.depositQty} vỏ`);
      if (qty > h.heldQty) throw badRequest(`Khách chỉ đang giữ ${h.heldQty} vỏ`);
      amount = depositRefundFor(h, qty);
      const method = input.method ?? 'cash';
      const shift = method === 'debt' ? null : requireOpenShift(ctx);
      id = insertShellMovement(ctx, actor, {
        ...base,
        kind: 'refund',
        qty,
        heldDelta: -qty,
        depositQtyDelta: -qty,
        depositMinorDelta: -amount,
        emptyDelta: qty,
        moneyMethod: method,
        shiftId: shift?.id ?? null,
      });
      if (method === 'debt' && amount > 0) addLedger(ctx, actor, customerId, 'deposit_credit', 'shell', id, -amount, null, `Trả cọc vỏ ${docNo}`);
    } else if (input.kind === 'lost') {
      // BR-40: khách làm mất vỏ: chỉ tính tiền phần vỏ còn nợ (chưa cọc), ghi vào công nợ
      const owed = owedShells(h);
      if (qty > owed) throw badRequest(`Khách chỉ đang nợ ${owed} vỏ (phần đã cọc xử lý bằng trả cọc)`);
      if (info.priceMinor <= 0) throw badRequest(`${info.name} chưa khai giá vỏ`);
      amount = qty * info.priceMinor;
      id = insertShellMovement(ctx, actor, { ...base, kind: 'lost', heldDelta: -qty, moneyMethod: 'debt' });
      addLedger(ctx, actor, customerId, 'shell_charge', 'shell', id, amount, null, `Bồi thường ${qty} vỏ ${info.name} ${docNo}`);
    } else {
      // Điều chỉnh số vỏ khách giữ (đầu kỳ, kiểm đếm tại nhà khách): cần quyền hoặc quản lý duyệt, bắt buộc ghi chú
      approver = permOrApproval(ctx, actor, 'shells.adjust', approvalToken, 'Cần quản lý duyệt để điều chỉnh số vỏ khách giữ');
      if (!input.note?.trim()) throw badRequest('Điều chỉnh vỏ cần ghi lý do');
      if (h.heldQty + qty < 0) throw badRequest(`Khách chỉ đang giữ ${h.heldQty} vỏ`);
      if (h.heldQty + qty < h.depositQty) throw badRequest('Số vỏ sau điều chỉnh ít hơn số vỏ đã cọc, hãy trả cọc trước');
      id = insertShellMovement(ctx, actor, { ...base, kind: 'adjust', heldDelta: qty, approvedBy: approver });
    }
    const result = { id, docNo, amountMinor: amount };
    ctx.db.run('INSERT INTO idempotency_keys(key, scope, result_json, created_at) VALUES (?,?,?,?)', idempotencyKey, 'shell', JSON.stringify(result), ctx.now());
    ctx.audit(actor, `shell.${input.kind}`, 'customer', customerId, { docNo, variantId: input.variantId, qty, amount, method: input.method ?? null, note: input.note ?? null }, approver);
    ctx.touchTxnTime(ctx.now());
    return result;
  });
}

// ----------------------------------------------------------------------
// Kho vỏ: mua vỏ mới, trả vỏ rỗng cho nhà cung cấp, hủy vỏ hỏng, kiểm đếm vỏ
// ----------------------------------------------------------------------
export function shellStockAction(ctx: AppContext, actor: Actor, input: ShellStockInput, approvalToken?: string | null) {
  requirePerm(actor, 'shells.manage');
  return ctx.db.tx(() => {
    const info = returnableVariant(ctx, input.variantId);
    const stock = warehouseShellStock(ctx, input.variantId);
    let empty = 0;
    let broken = 0;
    let approver: string | null = null;
    if (input.kind !== 'count_adjust' && input.qty <= 0) throw badRequest('Số vỏ phải lớn hơn 0');
    if (input.kind === 'purchase') empty = input.qty;
    else if (input.kind === 'supplier_return') {
      if (input.qty > stock.emptyQty) throw badRequest(`Kho chỉ còn ${stock.emptyQty} vỏ rỗng ${info.name}`);
      empty = -input.qty;
    } else if (input.kind === 'dispose') {
      if (input.qty > stock.brokenQty) throw badRequest(`Kho chỉ còn ${stock.brokenQty} vỏ hỏng ${info.name}`);
      broken = -input.qty;
    } else {
      approver = permOrApproval(ctx, actor, 'inventory.adjust', approvalToken, 'Cần quản lý duyệt để điều chỉnh số vỏ trong kho');
      if (!input.note?.trim()) throw badRequest('Điều chỉnh vỏ cần ghi lý do');
      if (input.broken) {
        if (stock.brokenQty + input.qty < 0) throw badRequest('Số vỏ hỏng sau điều chỉnh bị âm');
        broken = input.qty;
      } else {
        if (stock.emptyQty + input.qty < 0) throw badRequest('Số vỏ rỗng sau điều chỉnh bị âm');
        empty = input.qty;
      }
    }
    const docNo = ctx.nextDocNo(KIND_DOC[input.kind]!);
    const id = insertShellMovement(ctx, actor, { variantId: input.variantId, kind: input.kind, emptyDelta: empty, brokenDelta: broken, docNo, note: input.note ?? null, approvedBy: approver });
    ctx.audit(actor, `shell_stock.${input.kind}`, 'shell', id, { docNo, variantId: input.variantId, qty: input.qty, broken: input.broken, note: input.note ?? null }, approver);
    return { id, docNo, ...warehouseShellStock(ctx, input.variantId) };
  });
}

/** Báo cáo thất thoát vỏ trong kỳ: vỏ thiếu khi đối soát chuyến, vỏ khách làm mất, vỏ hủy, điều chỉnh. */
export function shellLossReport(ctx: AppContext, from: number, to: number) {
  const overview = shellOverview(ctx);
  const period = ctx.db.all<Row>(
    `SELECT variant_id,
       COALESCE(SUM(CASE WHEN kind = 'lost' THEN -held_delta ELSE 0 END), 0) AS lost_by_customers,
       COALESCE(SUM(CASE WHEN kind = 'dispose' THEN -broken_delta ELSE 0 END), 0) AS disposed,
       COALESCE(SUM(CASE WHEN kind IN ('adjust','count_adjust') THEN held_delta + empty_delta + broken_delta ELSE 0 END), 0) AS adjusted,
       COALESCE(SUM(CASE WHEN kind = 'exchange' THEN qty ELSE 0 END), 0) AS exchanges
     FROM shell_movements WHERE store_id = ? AND created_at >= ? AND created_at < ? GROUP BY variant_id`,
    ctx.storeId(),
    from,
    to,
  );
  const trips = ctx.db.all<Row>(
    `SELECT tl.variant_id, COALESCE(SUM(tl.returned_empties - tl.empties_recorded), 0) AS empties_diff,
       COALESCE(SUM(tl.returned_broken - tl.broken_recorded), 0) AS broken_diff,
       COALESCE(SUM(tl.returned_full - (tl.loaded_qty - tl.delivered_qty)), 0) AS full_diff
     FROM trip_loads tl JOIN trips t ON t.id = tl.trip_id
     WHERE t.store_id = ? AND t.status = 'settled' AND t.settled_at >= ? AND t.settled_at < ? GROUP BY tl.variant_id`,
    ctx.storeId(),
    from,
    to,
  );
  return overview.map((o) => {
    const p = period.find((r) => r.variant_id === o.variantId);
    const t = trips.find((r) => r.variant_id === o.variantId);
    return {
      ...o,
      lostByCustomers: (p?.lost_by_customers ?? 0) as number,
      disposed: (p?.disposed ?? 0) as number,
      adjusted: (p?.adjusted ?? 0) as number,
      exchanges: (p?.exchanges ?? 0) as number,
      tripEmptiesDiff: (t?.empties_diff ?? 0) as number,
      tripBrokenDiff: (t?.broken_diff ?? 0) as number,
      tripFullDiff: (t?.full_diff ?? 0) as number,
    };
  });
}
