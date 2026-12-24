// SPDX-License-Identifier: GPL-3.0-or-later
// Lịch giao định kỳ (BR-30 .. BR-33): khách nhận nước theo chu kỳ ngày hoặc theo thứ trong tuần.
// Tạo đơn tự động theo lịch có bước xác nhận: xem danh sách đến hạn, chọn, rồi mới tạo đơn (gộp theo điểm giao).
import { addDays, isScheduleDue, nextDueDates, priceForLevel, type PriceLevel, type ScheduleInput, type ScheduleRule } from '@water/shared';
import type { Row } from '../db/database.ts';
import { requirePerm, type Actor, type AppContext } from '../core/context.ts';
import { AppError, badRequest, conflict, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { customerOverdue } from './partners.ts';
import { addItem, checkout, createDraft, getDraft, patchDraft } from './sales.ts';

function ruleOf(r: Row): ScheduleRule {
  return {
    mode: r.mode,
    intervalDays: r.interval_days,
    weekdays: r.weekdays,
    startDate: r.start_date,
    endDate: r.end_date,
    pauseFrom: r.pause_from,
    pauseTo: r.pause_to,
    active: !!r.active,
  };
}

const SELECT = `SELECT sc.*, st.name AS site_name, st.address, st.route_id, st.route_seq, st.status AS site_status, rt.name AS route_name,
    c.name AS customer_name, c.phone AS customer_phone, c.debt_balance_minor, c.credit_limit_minor, c.active AS customer_active,
    COALESCE(g.price_level, 'retail') AS price_level,
    p.name AS product_name, p.active AS product_active, u.name AS unit_name, pu.retail_price_minor, pu.business_price_minor, pu.dealer_price_minor, pu.active AS unit_active
  FROM delivery_schedules sc JOIN sites st ON st.id = sc.site_id LEFT JOIN routes rt ON rt.id = st.route_id
  JOIN customers c ON c.id = sc.customer_id LEFT JOIN customer_groups g ON g.id = c.group_id
  JOIN product_units pu ON pu.id = sc.product_unit_id JOIN units u ON u.id = pu.unit_id
  JOIN product_variants v ON v.id = pu.variant_id JOIN products p ON p.id = v.product_id`;

/** doneToday: lịch đã tạo đơn / bỏ qua cho hôm nay => lần giao tới tính từ ngày mai. */
function dto(r: Row, today?: string, doneToday = false) {
  const rule = ruleOf(r);
  const unitPrice = priceForLevel(
    { retail_price_minor: r.retail_price_minor, business_price_minor: r.business_price_minor, dealer_price_minor: r.dealer_price_minor },
    r.price_level as PriceLevel,
  );
  return {
    id: r.id as string,
    code: r.code as string,
    siteId: r.site_id as string,
    siteName: r.site_name as string,
    address: r.address as string | null,
    routeId: r.route_id as string | null,
    routeName: r.route_name as string | null,
    routeSeq: r.route_seq as number,
    customerId: r.customer_id as string,
    customerName: r.customer_name as string,
    customerPhone: r.customer_phone as string | null,
    productUnitId: r.product_unit_id as string,
    productName: r.product_name as string,
    unitName: r.unit_name as string,
    qtyMilli: r.qty_milli as number,
    unitPriceMinor: unitPrice,
    estimatedMinor: Math.round((unitPrice * (r.qty_milli as number)) / 1000),
    mode: rule.mode,
    intervalDays: rule.intervalDays,
    weekdays: rule.weekdays,
    startDate: rule.startDate,
    endDate: rule.endDate,
    pauseFrom: rule.pauseFrom,
    pauseTo: rule.pauseTo,
    pauseReason: r.pause_reason as string | null,
    active: rule.active,
    note: r.note as string | null,
    nextDates: today ? nextDueDates(rule, doneToday ? addDays(today, 1) : today, 3) : [],
  };
}

export function listSchedules(ctx: AppContext, opts: { q?: string; siteId?: string; customerId?: string; routeId?: string; active?: string; today?: string } = {}) {
  const where = ['sc.store_id = ?'];
  const params: any[] = [ctx.storeId()];
  if (opts.siteId) {
    where.push('sc.site_id = ?');
    params.push(opts.siteId);
  }
  if (opts.customerId) {
    where.push('sc.customer_id = ?');
    params.push(opts.customerId);
  }
  if (opts.routeId) {
    where.push('st.route_id = ?');
    params.push(opts.routeId);
  }
  if (opts.active === '1' || opts.active === '0') {
    where.push('sc.active = ?');
    params.push(Number(opts.active));
  }
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim()}%`;
    where.push('(sc.code LIKE ? OR st.name LIKE ? OR st.address LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
    params.push(like, like, like, like, like);
  }
  const rows = ctx.db.all<Row>(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY rt.name, st.route_seq, c.name LIMIT 1000`, ...params);
  const done = opts.today ? ranOn(ctx, opts.today) : new Set<string>();
  return rows.map((r) => dto(r, opts.today, done.has(r.id as string)));
}

/** Các lịch đã chạy (tạo đơn hoặc bỏ qua) trong ngày. */
function ranOn(ctx: AppContext, day: string): Set<string> {
  const rows = ctx.db.all<Row>(
    'SELECT r.schedule_id FROM schedule_runs r JOIN delivery_schedules sc ON sc.id = r.schedule_id WHERE r.run_date = ? AND sc.store_id = ?',
    day,
    ctx.storeId(),
  );
  return new Set(rows.map((x) => x.schedule_id as string));
}

export function getSchedule(ctx: AppContext, id: string, today?: string) {
  const r = ctx.db.get<Row>(`${SELECT} WHERE sc.id = ? AND sc.store_id = ?`, id, ctx.storeId());
  if (!r) throw notFound('Lịch giao');
  return dto(r, today, !!today && ranOn(ctx, today).has(id));
}

export function saveSchedule(ctx: AppContext, actor: Actor, id: string | null, input: ScheduleInput): string {
  requirePerm(actor, 'schedules.manage');
  return ctx.db.tx(() => {
    const site = ctx.db.get<Row>('SELECT id, customer_id, status FROM sites WHERE id = ? AND store_id = ?', input.siteId, ctx.storeId());
    if (!site) throw badRequest('Điểm giao không tồn tại');
    if (site.status !== 'active') throw badRequest('Điểm giao đã đóng');
    const pu = ctx.db.get<Row>(
      'SELECT pu.id, pu.active, p.active AS p_active, u.allow_decimal FROM product_units pu JOIN units u ON u.id = pu.unit_id JOIN product_variants v ON v.id = pu.variant_id JOIN products p ON p.id = v.product_id WHERE pu.id = ? AND p.store_id = ?',
      input.productUnitId,
      ctx.storeId(),
    );
    if (!pu || !pu.active || !pu.p_active) throw badRequest('Sản phẩm / đơn vị không tồn tại hoặc đã ngừng bán');
    if (!pu.allow_decimal && input.qtyMilli % 1000 !== 0) throw badRequest('Đơn vị này chỉ nhận số nguyên');
    const now = ctx.now();
    if (!id) {
      id = uuidv7();
      const code = `LG${String(ctx.nextCounter('LG')).padStart(5, '0')}`;
      ctx.db.run(
        `INSERT INTO delivery_schedules(id, store_id, code, site_id, customer_id, product_unit_id, qty_milli, mode, interval_days, weekdays, start_date, end_date,
           pause_from, pause_to, active, note, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id,
        ctx.storeId(),
        code,
        input.siteId,
        site.customer_id,
        input.productUnitId,
        input.qtyMilli,
        input.mode,
        input.intervalDays,
        input.mode === 'weekly' ? input.weekdays : 0,
        input.startDate,
        input.endDate ?? null,
        input.pauseFrom ?? null,
        input.pauseTo ?? null,
        input.active ? 1 : 0,
        input.note ?? null,
        actor.userId,
        now,
        now,
      );
    } else {
      const cur = ctx.db.get<Row>('SELECT id FROM delivery_schedules WHERE id = ? AND store_id = ?', id, ctx.storeId());
      if (!cur) throw notFound('Lịch giao');
      ctx.db.run(
        `UPDATE delivery_schedules SET site_id = ?, customer_id = ?, product_unit_id = ?, qty_milli = ?, mode = ?, interval_days = ?, weekdays = ?, start_date = ?,
           end_date = ?, pause_from = ?, pause_to = ?, active = ?, note = ?, updated_at = ? WHERE id = ?`,
        input.siteId,
        site.customer_id,
        input.productUnitId,
        input.qtyMilli,
        input.mode,
        input.intervalDays,
        input.mode === 'weekly' ? input.weekdays : 0,
        input.startDate,
        input.endDate ?? null,
        input.pauseFrom ?? null,
        input.pauseTo ?? null,
        input.active ? 1 : 0,
        input.note ?? null,
        now,
        id,
      );
    }
    ctx.audit(actor, 'schedule.save', 'schedule', id, input);
    return id;
  });
}

/** Khách nghỉ lịch (BR-32): đặt khoảng nghỉ, bỏ trống để mở lại; lưu lý do. */
export function pauseSchedule(ctx: AppContext, actor: Actor, id: string, input: { pauseFrom: string | null; pauseTo?: string | null; reason: string }) {
  requirePerm(actor, 'schedules.manage');
  ctx.db.tx(() => {
    const cur = ctx.db.get<Row>('SELECT code FROM delivery_schedules WHERE id = ? AND store_id = ?', id, ctx.storeId());
    if (!cur) throw notFound('Lịch giao');
    if (input.pauseFrom && input.pauseTo && input.pauseTo < input.pauseFrom) throw badRequest('Ngày nghỉ đến phải sau ngày nghỉ từ');
    ctx.db.run(
      'UPDATE delivery_schedules SET pause_from = ?, pause_to = ?, pause_reason = ?, updated_at = ? WHERE id = ?',
      input.pauseFrom,
      input.pauseFrom ? (input.pauseTo ?? null) : null,
      input.reason,
      ctx.now(),
      id,
    );
    ctx.audit(actor, input.pauseFrom ? 'schedule.pause' : 'schedule.resume', 'schedule', id, { code: cur.code, ...input });
  });
}

/** Bỏ qua một lần giao theo lịch (khách báo không lấy hôm nay). */
export function skipScheduleRun(ctx: AppContext, actor: Actor, id: string, date: string, reason: string) {
  requirePerm(actor, 'schedules.manage');
  ctx.db.tx(() => {
    const cur = ctx.db.get<Row>('SELECT code FROM delivery_schedules WHERE id = ? AND store_id = ?', id, ctx.storeId());
    if (!cur) throw notFound('Lịch giao');
    const run = ctx.db.get<Row>('SELECT status FROM schedule_runs WHERE schedule_id = ? AND run_date = ?', id, date);
    if (run) throw conflict('SCHEDULE_RUN_EXISTS', run.status === 'created' ? 'Lịch ngày này đã tạo đơn' : 'Lịch ngày này đã bỏ qua');
    ctx.db.run("INSERT INTO schedule_runs(id, schedule_id, run_date, status, reason, created_by, created_at) VALUES (?,?,?,'skipped',?,?,?)", uuidv7(), id, date, reason, actor.userId, ctx.now());
    ctx.audit(actor, 'schedule.skip', 'schedule', id, { code: cur.code, date, reason });
  });
}

/** Danh sách lịch đến hạn ngày `date` kèm tình trạng đã tạo đơn / bỏ qua và cảnh báo công nợ (BR-31). */
export function dueSchedules(ctx: AppContext, date: string, routeId?: string) {
  const all = listSchedules(ctx, { routeId, active: '1' });
  const runs = new Map(
    ctx.db
      .all<Row>(
        `SELECT r.schedule_id, r.status, r.reason, s.invoice_no, s.id AS sale_id FROM schedule_runs r LEFT JOIN sales s ON s.id = r.sale_id
         JOIN delivery_schedules sc ON sc.id = r.schedule_id WHERE sc.store_id = ? AND r.run_date = ?`,
        ctx.storeId(),
        date,
      )
      .map((r) => [r.schedule_id as string, r]),
  );
  const rows = ctx.db.all<Row>(`${SELECT} WHERE sc.store_id = ? AND sc.active = 1`, ctx.storeId());
  const byId = new Map(rows.map((r) => [r.id as string, r]));
  const warn = new Map<string, { overdueMinor: number; overLimit: boolean }>();
  return all
    .filter((s) => isScheduleDue(ruleOf(byId.get(s.id)!), date))
    .map((s) => {
      const r = byId.get(s.id)!;
      if (!warn.has(s.customerId)) {
        warn.set(s.customerId, {
          overdueMinor: customerOverdue(ctx, s.customerId),
          overLimit: r.credit_limit_minor !== null && (r.debt_balance_minor as number) >= (r.credit_limit_minor as number),
        });
      }
      const run = runs.get(s.id);
      const blocked = !r.customer_active ? 'Khách đã ngừng' : r.site_status !== 'active' ? 'Điểm giao đã đóng' : !r.product_active || !r.unit_active ? 'Sản phẩm đã ngừng bán' : null;
      return {
        ...s,
        runStatus: (run?.status ?? null) as 'created' | 'skipped' | null,
        runReason: (run?.reason ?? null) as string | null,
        saleId: (run?.sale_id ?? null) as string | null,
        invoiceNo: (run?.invoice_no ?? null) as string | null,
        debtBalanceMinor: r.debt_balance_minor as number,
        ...warn.get(s.customerId)!,
        blocked,
      };
    });
}

/**
 * Tạo đơn giao theo lịch đã xác nhận (BR-31, BR-33). Các lịch cùng điểm giao gộp thành một đơn.
 * Đơn ghi công nợ toàn bộ; tài xế thu tiền tại chỗ thì trừ nợ khi xác nhận giao.
 * Mỗi lịch chỉ tạo đơn một lần mỗi ngày; nhóm nào lỗi (vượt hạn mức, hết hàng...) thì bỏ qua và báo lý do.
 */
export function generateScheduledOrders(ctx: AppContext, actor: Actor, date: string, scheduleIds: string[]) {
  requirePerm(actor, 'schedules.manage');
  const due = new Map(dueSchedules(ctx, date).map((d) => [d.id, d]));
  const groups = new Map<string, typeof scheduleIds>();
  const skipped: { scheduleId: string; code: string | null; reason: string }[] = [];
  for (const sid of new Set(scheduleIds)) {
    const d = due.get(sid);
    if (!d) {
      skipped.push({ scheduleId: sid, code: null, reason: 'Lịch không đến hạn ngày này' });
      continue;
    }
    if (d.runStatus) {
      skipped.push({ scheduleId: sid, code: d.code, reason: d.runStatus === 'created' ? 'Đã tạo đơn' : 'Đã bỏ qua' });
      continue;
    }
    if (d.blocked) {
      skipped.push({ scheduleId: sid, code: d.code, reason: d.blocked });
      continue;
    }
    groups.set(d.siteId, [...(groups.get(d.siteId) ?? []), sid]);
  }
  const created: { saleId: string; invoiceNo: string; siteName: string; customerName: string; totalMinor: number; scheduleIds: string[] }[] = [];
  for (const [siteId, ids] of groups) {
    const first = due.get(ids[0]!)!;
    try {
      const res = ctx.db.tx(() => {
        const draft = createDraft(ctx, actor, `sched:${siteId}:${date}`);
        if (draft.status !== 'open') throw conflict('SCHEDULE_RUN_EXISTS', 'Đơn theo lịch của điểm giao này đã được tạo');
        patchDraft(ctx, actor, draft.id, { customerId: first.customerId });
        patchDraft(ctx, actor, draft.id, { siteId, fulfillment: 'delivery', note: `Giao theo lịch ${date.split('-').reverse().join('/')}`, label: first.siteName.slice(0, 40) });
        for (const sid of ids) {
          const s = due.get(sid)!;
          addItem(ctx, actor, draft.id, { productUnitId: s.productUnitId, qtyMilli: s.qtyMilli });
        }
        const cur = getDraft(ctx, draft.id);
        const r = checkout(ctx, actor, draft.id, { expectedVersion: cur.version, payments: [], debtMinor: cur.totals.totalMinor }, `sched:${siteId}:${date}`, null);
        ctx.db.run('UPDATE sales SET scheduled_date = ? WHERE id = ?', date, r.saleId);
        for (const sid of ids) {
          ctx.db.run("INSERT INTO schedule_runs(id, schedule_id, run_date, status, sale_id, created_by, created_at) VALUES (?,?,?,'created',?,?,?)", uuidv7(), sid, date, r.saleId, actor.userId, ctx.now());
        }
        ctx.audit(actor, 'schedule.generate', 'sale', r.saleId, { date, siteId, schedules: ids, invoiceNo: r.invoiceNo });
        return { saleId: r.saleId, invoiceNo: r.invoiceNo, totalMinor: r.totalMinor };
      });
      created.push({ ...res, siteName: first.siteName, customerName: first.customerName, scheduleIds: ids });
    } catch (e) {
      const reason = e instanceof AppError ? (e.code === 'APPROVAL_REQUIRED' ? `Cần quản lý duyệt: ${e.message}` : e.message) : (e as Error).message;
      for (const sid of ids) skipped.push({ scheduleId: sid, code: due.get(sid)!.code, reason });
    }
  }
  return { date, created, skipped };
}
