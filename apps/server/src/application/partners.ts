// SPDX-License-Identifier: GPL-3.0-or-later
import { allocateFifo, normalizePhone, normalizeSearch, statementTotals, type PriceLevel, type CustomerInput, type SupplierInput } from '@water/shared';
import type { z } from 'zod';
import type { Row } from '../db/database.ts';
import type { Actor, AppContext } from '../core/context.ts';
import { badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requireOpenShift } from './shifts.ts';

export function listCustomerGroups(ctx: AppContext) {
  return ctx.db
    .all<Row>('SELECT id, code, name, price_level FROM customer_groups WHERE store_id = ? ORDER BY code', ctx.storeId())
    .map((r) => ({ id: r.id, code: r.code, name: r.name, priceLevel: r.price_level as PriceLevel }));
}

function customerDto(r: Row) {
  return {
    id: r.id as string,
    code: r.code as string,
    name: r.name as string,
    phone: r.phone as string | null,
    groupId: r.group_id as string | null,
    groupName: (r.group_name ?? null) as string | null,
    priceLevel: (r.price_level ?? 'retail') as PriceLevel,
    paymentTermDays: (r.payment_term_days ?? 0) as number,
    creditLimitMinor: r.credit_limit_minor as number | null,
    debtBalanceMinor: r.debt_balance_minor as number,
    taxCode: r.tax_code as string | null,
    address: r.address as string | null,
    note: r.note as string | null,
    active: !!r.active,
    createdAt: r.created_at as number,
  };
}
export type CustomerDto = ReturnType<typeof customerDto>;

const CUSTOMER_SELECT = `SELECT c.*, g.name AS group_name, g.price_level FROM customers c LEFT JOIN customer_groups g ON g.id = c.group_id`;

export function searchCustomers(ctx: AppContext, q: string, opts: { onlyDebt?: boolean; limit?: number; offset?: number } = {}) {
  const where = ['c.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (q.trim()) {
    const phone = q.replace(/\D/g, '');
    where.push('(c.search_text LIKE ? OR c.phone_normalized LIKE ? OR c.code = ?)');
    params.push(`%${normalizeSearch(q)}%`, phone.length >= 3 ? `%${phone}%` : '__none__', q.trim());
  }
  if (opts.onlyDebt) where.push('c.debt_balance_minor <> 0');
  const total = ctx.db.get<Row>(`SELECT COUNT(*) AS c FROM customers c WHERE ${where.join(' AND ')}`, ...params)!.c as number;
  const rows = ctx.db.all<Row>(`${CUSTOMER_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.active DESC, c.name LIMIT ? OFFSET ?`, ...params, Math.min(opts.limit ?? 50, 500), opts.offset ?? 0);
  return { items: rows.map(customerDto), total };
}

export function getCustomer(ctx: AppContext, id: string): CustomerDto {
  const r = ctx.db.get<Row>(`${CUSTOMER_SELECT} WHERE c.id = ? AND c.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Khách hàng');
  return customerDto(r);
}

export function saveCustomer(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof CustomerInput>): string {
  const phoneNorm = normalizePhone(input.phone);
  if (input.phone && !phoneNorm) throw badRequest('Số điện thoại không hợp lệ');
  const now = ctx.now();
  return ctx.db.tx(() => {
    if (phoneNorm) {
      const dup = ctx.db.get<Row>('SELECT name FROM customers WHERE store_id = ? AND phone_normalized = ? AND id <> ?', ctx.storeId(), phoneNorm, id ?? '');
      if (dup) throw conflict('DUPLICATE_PHONE', `Số điện thoại đã dùng cho khách ${dup.name}`);
    }
    const search = normalizeSearch(`${input.name} ${phoneNorm ?? ''}`);
    if (!id) {
      id = uuidv7();
      const code = `KH${String(ctx.nextCounter('KH')).padStart(5, '0')}`;
      ctx.db.run(
        `INSERT INTO customers(id, store_id, code, name, search_text, phone, phone_normalized, group_id, credit_limit_minor, debt_balance_minor, tax_code, address, note, active, created_at, updated_at, payment_term_days)
         VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?)`,
        id,
        ctx.storeId(),
        code,
        input.name,
        search,
        input.phone ?? null,
        phoneNorm,
        input.groupId ?? null,
        input.creditLimitMinor ?? null,
        input.taxCode ?? null,
        input.address ?? null,
        input.note ?? null,
        input.active,
        now,
        now,
        input.paymentTermDays ?? 0,
      );
      if (input.openingDebtMinor && input.openingDebtMinor > 0) {
        addLedger(ctx, actor, id, 'opening', 'customer', id, input.openingDebtMinor, null, 'Nợ đầu kỳ');
      }
      ctx.audit(actor, 'customer.create', 'customer', id, { name: input.name });
    } else {
      const r = ctx.db.run(
        `UPDATE customers SET name = ?, search_text = ?, phone = ?, phone_normalized = ?, group_id = ?, credit_limit_minor = ?, tax_code = ?, address = ?, note = ?, active = ?, updated_at = ?, payment_term_days = ?
         WHERE id = ? AND store_id = ?`,
        input.name,
        search,
        input.phone ?? null,
        phoneNorm,
        input.groupId ?? null,
        input.creditLimitMinor ?? null,
        input.taxCode ?? null,
        input.address ?? null,
        input.note ?? null,
        input.active,
        now,
        input.paymentTermDays ?? 0,
        id,
        ctx.storeId(),
      );
      if (!r.changes) throw notFound('Khách hàng');
      ctx.audit(actor, 'customer.update', 'customer', id, { name: input.name });
    }
    ctx.outbox('customer', id, 'customer.saved', { customerId: id });
    return id;
  });
}

/** Ghi sổ nợ + cập nhật số dư cache trong cùng transaction. amount > 0 tăng nợ, < 0 giảm nợ. */
export function addLedger(
  ctx: AppContext,
  actor: Actor,
  customerId: string,
  type: 'opening' | 'sale_debt' | 'debt_payment' | 'void_reversal' | 'adjust' | 'delivery_fee' | 'return_credit' | 'shell_charge' | 'deposit_credit',
  sourceType: string,
  sourceId: string,
  amountMinor: number,
  shiftId: string | null,
  note: string | null,
  extra: { siteId?: string | null; dueAt?: number | null } = {},
): number {
  if (!ctx.db.inTransaction) throw new Error('addLedger phải chạy trong transaction');
  ctx.db.run(
    'INSERT INTO customer_ledger_entries(id, store_id, customer_id, entry_type, source_type, source_id, amount_minor, shift_id, note, created_by, created_at, site_id, due_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    ctx.storeId(),
    customerId,
    type,
    sourceType,
    sourceId,
    amountMinor,
    shiftId,
    note,
    actor.userId,
    ctx.now(),
    extra.siteId ?? null,
    extra.dueAt ?? null,
  );
  ctx.db.run('UPDATE customers SET debt_balance_minor = debt_balance_minor + ?, updated_at = ? WHERE id = ?', amountMinor, ctx.now(), customerId);
  return ctx.db.get<Row>('SELECT debt_balance_minor FROM customers WHERE id = ?', customerId)!.debt_balance_minor as number;
}

const LEDGER_DOC = `CASE e.source_type WHEN 'sale' THEN (SELECT invoice_no FROM sales WHERE id = e.source_id)
                          WHEN 'debt_payment' THEN (SELECT doc_no FROM debt_payments WHERE id = e.source_id)
                          WHEN 'delivery' THEN (SELECT doc_no FROM deliveries WHERE id = e.source_id)
                          WHEN 'sale_return' THEN (SELECT doc_no FROM sale_returns WHERE id = e.source_id)
                          WHEN 'shell' THEN (SELECT doc_no FROM shell_movements WHERE id = e.source_id) END`;

export function customerLedger(ctx: AppContext, customerId: string, siteId?: string | null) {
  getCustomer(ctx, customerId);
  const rows = ctx.db.all<Row>(
    `SELECT e.*, u.full_name AS created_by_name, pr.name AS site_name, ${LEDGER_DOC} AS doc_no
     FROM customer_ledger_entries e JOIN users u ON u.id = e.created_by LEFT JOIN sites pr ON pr.id = e.site_id
     WHERE e.customer_id = ? ${siteId ? 'AND e.site_id = ?' : ''} ORDER BY e.created_at, e.id`,
    customerId,
    ...(siteId ? [siteId] : []),
  );
  let bal = 0;
  return rows.map((r) => {
    bal += r.amount_minor;
    return {
      id: r.id,
      type: r.entry_type,
      sourceType: r.source_type,
      sourceId: r.source_id,
      docNo: r.doc_no,
      amountMinor: r.amount_minor,
      balanceMinor: bal,
      siteId: r.site_id as string | null,
      siteName: r.site_name as string | null,
      dueAt: r.due_at as number | null,
      note: r.note,
      createdBy: r.created_by_name,
      createdAt: r.created_at,
    };
  });
}

export function collectDebt(
  ctx: AppContext,
  actor: Actor,
  customerId: string,
  input: { amountMinor: number; method: 'cash' | 'bank_transfer'; note?: string | null; siteId?: string | null },
  idempotencyKey: string,
): { id: string; docNo: string; balanceMinor: number } {
  return ctx.db.tx(() => {
    const prev = ctx.db.get<Row>('SELECT result_json FROM idempotency_keys WHERE key = ? AND scope = ?', idempotencyKey, 'debt_payment');
    if (prev) return JSON.parse(prev.result_json);
    const shift = requireOpenShift(ctx);
    const c = getCustomer(ctx, customerId);
    if (input.amountMinor > c.debtBalanceMinor) throw badRequest(`Số tiền thu lớn hơn số nợ hiện tại (${c.debtBalanceMinor})`);
    if (input.siteId) {
      const pr = ctx.db.get<Row>('SELECT customer_id FROM sites WHERE id = ? AND store_id = ?', input.siteId, ctx.storeId());
      if (!pr || pr.customer_id !== customerId) throw badRequest('Điểm giao không thuộc khách hàng này');
      const pd = siteDebt(ctx, input.siteId);
      if (input.amountMinor > pd) throw badRequest(`Số tiền thu lớn hơn nợ của điểm giao (${pd})`);
    }
    const id = uuidv7();
    const docNo = ctx.nextDocNo('TN');
    ctx.db.run(
      'INSERT INTO debt_payments(id, store_id, customer_id, doc_no, shift_id, method, amount_minor, note, paid_at, created_by, idempotency_key, site_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      ctx.storeId(),
      customerId,
      docNo,
      shift.id,
      input.method,
      input.amountMinor,
      input.note ?? null,
      ctx.now(),
      actor.userId,
      idempotencyKey,
      input.siteId ?? null,
    );
    const balance = addLedger(ctx, actor, customerId, 'debt_payment', 'debt_payment', id, -input.amountMinor, shift.id, input.note ?? null, { siteId: input.siteId ?? null });
    ctx.audit(actor, 'debt.collect', 'customer', customerId, { amount: input.amountMinor, method: input.method, docNo });
    ctx.outbox('debt_payment', id, 'debt.collected', { customerId, amountMinor: input.amountMinor });
    ctx.touchTxnTime(ctx.now());
    const result = { id, docNo, balanceMinor: balance };
    ctx.db.run('INSERT INTO idempotency_keys(key, scope, result_json, created_at) VALUES (?,?,?,?)', idempotencyKey, 'debt_payment', JSON.stringify(result), ctx.now());
    return result;
  });
}

export function getDebtPayment(ctx: AppContext, id: string) {
  const r = ctx.db.get<Row>(
    `SELECT d.*, c.name AS customer_name, c.debt_balance_minor, u.full_name AS cashier_name, pr.name AS site_name FROM debt_payments d
     JOIN customers c ON c.id = d.customer_id JOIN users u ON u.id = d.created_by LEFT JOIN sites pr ON pr.id = d.site_id WHERE d.id = ? AND d.store_id = ?`,
    id,
    ctx.storeId(),
  );
  if (!r) throw notFound('Phiếu thu');
  return {
    id: r.id,
    docNo: r.doc_no,
    customerName: r.customer_name,
    amountMinor: r.amount_minor,
    method: r.method,
    note: r.note,
    paidAt: r.paid_at,
    cashierName: r.cashier_name,
    balanceAfterMinor: r.debt_balance_minor,
    siteName: r.site_name as string | null,
  };
}

// ---------------- Suppliers
export function searchSuppliers(ctx: AppContext, q: string) {
  const params: any[] = [ctx.storeId()];
  let where = 'store_id = ?';
  if (q.trim()) {
    where += ' AND search_text LIKE ?';
    params.push(`%${normalizeSearch(q)}%`);
  }
  return ctx.db
    .all<Row>(`SELECT * FROM suppliers WHERE ${where} ORDER BY active DESC, name LIMIT 200`, ...params)
    .map((r) => ({ id: r.id, code: r.code, name: r.name, phone: r.phone, address: r.address, note: r.note, active: !!r.active, debtBalanceMinor: r.debt_balance_minor as number }));
}

export function saveSupplier(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof SupplierInput>): string {
  return ctx.db.tx(() => {
    const search = normalizeSearch(`${input.name} ${input.phone ?? ''}`);
    if (!id) {
      id = uuidv7();
      const code = `NCC${String(ctx.nextCounter('NCC')).padStart(4, '0')}`;
      ctx.db.run(
        'INSERT INTO suppliers(id, store_id, code, name, search_text, phone, address, note, active, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        id,
        ctx.storeId(),
        code,
        input.name,
        search,
        input.phone ?? null,
        input.address ?? null,
        input.note ?? null,
        input.active,
        ctx.now(),
      );
    } else {
      const r = ctx.db.run(
        'UPDATE suppliers SET name = ?, search_text = ?, phone = ?, address = ?, note = ?, active = ? WHERE id = ? AND store_id = ?',
        input.name,
        search,
        input.phone ?? null,
        input.address ?? null,
        input.note ?? null,
        input.active,
        id,
        ctx.storeId(),
      );
      if (!r.changes) throw notFound('Nhà cung cấp');
    }
    ctx.audit(actor, 'supplier.save', 'supplier', id, { name: input.name });
    return id;
  });
}

// ---------------- Công nợ theo điểm giao, hạn thanh toán, đối chiếu (BR-12, BR-15, BR-17)
export function siteDebt(ctx: AppContext, siteId: string): number {
  return ctx.db.get<Row>('SELECT COALESCE(SUM(amount_minor), 0) AS b FROM customer_ledger_entries WHERE site_id = ?', siteId)!.b as number;
}

/** Các khoản nợ còn lại của khách theo FIFO (tiền giảm nợ trừ vào khoản cũ nhất). */
export function customerOutstanding(ctx: AppContext, customerId: string) {
  const rows = ctx.db.all<Row>(
    `SELECT e.id, e.amount_minor, e.created_at, e.due_at, e.site_id, ${LEDGER_DOC} AS doc_no FROM customer_ledger_entries e WHERE e.customer_id = ? ORDER BY e.created_at, e.id`,
    customerId,
  );
  const charges = rows.filter((r) => r.amount_minor > 0).map((r) => ({ id: r.id as string, amountMinor: r.amount_minor as number, createdAt: r.created_at as number, dueAt: r.due_at as number | null }));
  const credits = rows.filter((r) => r.amount_minor < 0).reduce((s, r) => s - (r.amount_minor as number), 0);
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  return allocateFifo(charges, credits, ctx.now()).map((c) => ({ ...c, docNo: byId.get(c.id)?.doc_no as string | null, siteId: byId.get(c.id)?.site_id as string | null }));
}

export function customerOverdue(ctx: AppContext, customerId: string): number {
  return customerOutstanding(ctx, customerId)
    .filter((c) => c.overdue)
    .reduce((s, c) => s + c.outstandingMinor, 0);
}

/** Đối chiếu công nợ một khoảng thời gian: đầu kỳ + tăng - giảm = cuối kỳ, có thể lọc theo điểm giao. */
export function customerStatement(ctx: AppContext, customerId: string, from: number, to: number, siteId?: string | null) {
  const customer = getCustomer(ctx, customerId);
  const all = customerLedger(ctx, customerId, siteId);
  const totals = statementTotals(
    all.map((e) => ({ at: e.createdAt, amountMinor: e.amountMinor })),
    from,
    to,
  );
  let running = totals.openingMinor;
  const entries = all
    .filter((e) => e.createdAt >= from && e.createdAt < to)
    .map((e) => {
      running += e.amountMinor;
      return { ...e, balanceMinor: running };
    });
  const site = siteId ? (ctx.db.get<Row>('SELECT name, address FROM sites WHERE id = ?', siteId) ?? null) : null;
  return { customer, site: site ? { name: site.name as string, address: site.address as string | null } : null, from, to, ...totals, entries };
}

// ---------------- Công nợ nhà cung cấp (BR-18)
export function addSupplierLedger(
  ctx: AppContext,
  actor: Actor,
  supplierId: string,
  type: 'opening' | 'receipt' | 'payment' | 'adjust',
  sourceType: string,
  sourceId: string,
  amountMinor: number,
  note: string | null,
): number {
  if (!ctx.db.inTransaction) throw new Error('addSupplierLedger phải chạy trong transaction');
  ctx.db.run(
    'INSERT INTO supplier_ledger_entries(id, store_id, supplier_id, entry_type, source_type, source_id, amount_minor, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    ctx.storeId(),
    supplierId,
    type,
    sourceType,
    sourceId,
    amountMinor,
    note,
    actor.userId,
    ctx.now(),
  );
  ctx.db.run('UPDATE suppliers SET debt_balance_minor = debt_balance_minor + ? WHERE id = ?', amountMinor, supplierId);
  return ctx.db.get<Row>('SELECT debt_balance_minor FROM suppliers WHERE id = ?', supplierId)!.debt_balance_minor as number;
}

export function supplierLedger(ctx: AppContext, supplierId: string) {
  const sup = ctx.db.get<Row>('SELECT id FROM suppliers WHERE id = ? AND store_id = ?', supplierId, ctx.storeId());
  if (!sup) throw notFound('Nhà cung cấp');
  const rows = ctx.db.all<Row>(
    `SELECT e.*, u.full_name AS created_by_name,
       CASE e.source_type WHEN 'receipt' THEN (SELECT receipt_no FROM stock_receipts WHERE id = e.source_id)
                          WHEN 'supplier_payment' THEN (SELECT doc_no FROM supplier_payments WHERE id = e.source_id) END AS doc_no
     FROM supplier_ledger_entries e JOIN users u ON u.id = e.created_by WHERE e.supplier_id = ? ORDER BY e.created_at, e.id`,
    supplierId,
  );
  let bal = 0;
  return rows.map((r) => {
    bal += r.amount_minor;
    return { id: r.id, type: r.entry_type, docNo: r.doc_no, amountMinor: r.amount_minor, balanceMinor: bal, note: r.note, createdBy: r.created_by_name, createdAt: r.created_at };
  });
}

export function supplierOpening(ctx: AppContext, actor: Actor, supplierId: string, amountMinor: number, note: string): number {
  return ctx.db.tx(() => {
    const sup = ctx.db.get<Row>('SELECT id FROM suppliers WHERE id = ? AND store_id = ?', supplierId, ctx.storeId());
    if (!sup) throw notFound('Nhà cung cấp');
    const bal = addSupplierLedger(ctx, actor, supplierId, 'adjust', 'supplier', supplierId, amountMinor, note);
    ctx.audit(actor, 'supplier.debt_adjust', 'supplier', supplierId, { amountMinor, note });
    return bal;
  });
}

export function paySupplier(
  ctx: AppContext,
  actor: Actor,
  supplierId: string,
  input: { amountMinor: number; method: 'cash' | 'bank_transfer'; note?: string | null },
  idempotencyKey: string,
): { id: string; docNo: string; balanceMinor: number } {
  if (!idempotencyKey || idempotencyKey.length < 8) throw badRequest('Thiếu Idempotency-Key');
  return ctx.db.tx(() => {
    const prev = ctx.db.get<Row>('SELECT result_json FROM idempotency_keys WHERE key = ? AND scope = ?', idempotencyKey, 'supplier_payment');
    if (prev) return JSON.parse(prev.result_json);
    const sup = ctx.db.get<Row>('SELECT id, name, debt_balance_minor FROM suppliers WHERE id = ? AND store_id = ?', supplierId, ctx.storeId());
    if (!sup) throw notFound('Nhà cung cấp');
    if (input.amountMinor > sup.debt_balance_minor) throw badRequest(`Số tiền trả lớn hơn số đang nợ nhà cung cấp (${sup.debt_balance_minor})`);
    // Trả tiền mặt lấy từ két => phải có ca mở và trừ vào tiền dự kiến của ca (BR-19)
    const shiftId = input.method === 'cash' ? requireOpenShift(ctx).id : null;
    const id = uuidv7();
    const docNo = ctx.nextDocNo('TNCC');
    ctx.db.run(
      'INSERT INTO supplier_payments(id, store_id, supplier_id, doc_no, method, amount_minor, shift_id, note, paid_at, created_by, idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id,
      ctx.storeId(),
      supplierId,
      docNo,
      input.method,
      input.amountMinor,
      shiftId,
      input.note ?? null,
      ctx.now(),
      actor.userId,
      idempotencyKey,
    );
    const balance = addSupplierLedger(ctx, actor, supplierId, 'payment', 'supplier_payment', id, -input.amountMinor, input.note ?? null);
    ctx.audit(actor, 'supplier.pay', 'supplier', supplierId, { amount: input.amountMinor, method: input.method, docNo });
    const result = { id, docNo, balanceMinor: balance };
    ctx.db.run('INSERT INTO idempotency_keys(key, scope, result_json, created_at) VALUES (?,?,?,?)', idempotencyKey, 'supplier_payment', JSON.stringify(result), ctx.now());
    return result;
  });
}
