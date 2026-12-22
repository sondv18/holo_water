// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ riêng đại lý nước uống (thuần, không đụng DB): mức giá theo nhóm khách, phí giao,
// phần còn phải giao, công nợ FIFO, đối chiếu, lịch giao định kỳ, vỏ bình/cọc vỏ, đối soát chuyến.
import { lineGross } from './money.ts';

// ---------------- Giá theo nhóm khách (BR-03)
export const PRICE_LEVELS = ['retail', 'business', 'dealer'] as const;
export type PriceLevel = (typeof PRICE_LEVELS)[number];
export const PRICE_LEVEL_NAMES: Record<PriceLevel, string> = {
  retail: 'Giá lẻ',
  business: 'Giá văn phòng/công ty',
  dealer: 'Giá đại lý',
};

export interface UnitPrices {
  retail_price_minor: number;
  business_price_minor: number | null;
  dealer_price_minor: number | null;
}

/** Giá áp dụng theo mức giá của nhóm khách; mức không khai giá riêng thì dùng giá lẻ. */
export function priceForLevel(unit: UnitPrices, level: PriceLevel): number {
  if (level === 'business' && unit.business_price_minor !== null) return unit.business_price_minor;
  if (level === 'dealer' && unit.dealer_price_minor !== null) return unit.dealer_price_minor;
  return unit.retail_price_minor;
}

// ---------------- Phí vận chuyển (BR-09)
export const FEE_MODES = ['per_km', 'per_trip', 'free'] as const;
export type FeeMode = (typeof FEE_MODES)[number];

/** Phí vận chuyển: theo km = km x đơn giá; theo chuyến = đơn giá; miễn phí = 0. km lưu milli (1500 = 1,5 km). */
export function shippingFee(mode: FeeMode, distanceKmMilli: number, rateMinor: number): number {
  if (mode === 'free') return 0;
  if (mode === 'per_trip') return rateMinor;
  return lineGross(distanceKmMilli, rateMinor);
}

/** Lãi giao hàng của một phiếu giao = phí vận chuyển + bốc xếp thu của khách - chi phí giao (xăng, lương tài xế, bốc vác). */
export function tripProfit(shipFeeMinor: number, loadingFeeMinor: number, tripCostMinor: number): number {
  return shipFeeMinor + loadingFeeMinor - tripCostMinor;
}

// ---------------- Giao nhiều lần (BR-07)
export interface LineProgress {
  qtyMilli: number;
  deliveredQtyMilli: number;
  cancelledQtyMilli: number;
  returnedQtyMilli: number;
}

/** Phần còn phải giao của một dòng = đặt - đã giao - đã hủy. */
export function remainingQty(l: LineProgress): number {
  return Math.max(0, l.qtyMilli - l.deliveredQtyMilli - l.cancelledQtyMilli);
}

/** Số lượng còn trả lại được: đơn giao = đã giao - đã trả; đơn lấy tại quầy = đã bán - đã trả. */
export function returnableQty(l: LineProgress, fulfillment: 'pickup' | 'delivery'): number {
  const out = fulfillment === 'delivery' ? l.deliveredQtyMilli : l.qtyMilli - l.cancelledQtyMilli;
  return Math.max(0, out - l.returnedQtyMilli);
}

export type DeliveryStatus = 'none' | 'pending' | 'partial' | 'done';

export function deliveryStatus(fulfillment: 'pickup' | 'delivery', lines: LineProgress[]): DeliveryStatus {
  if (fulfillment !== 'delivery') return 'none';
  const rem = lines.reduce((s, l) => s + remainingQty(l), 0);
  const delivered = lines.reduce((s, l) => s + l.deliveredQtyMilli, 0);
  if (rem === 0) return 'done';
  return delivered > 0 ? 'partial' : 'pending';
}

/** Đơn giá thực của một dòng sau mọi chiết khấu (để tính tiền hàng trả / hủy phần chưa giao). */
export function netAmountFor(qtyMilli: number, line: { qtyMilli: number; lineTotalMinor: number }): number {
  if (line.qtyMilli <= 0) return 0;
  if (qtyMilli >= line.qtyMilli) return line.lineTotalMinor;
  return Math.round((line.lineTotalMinor * qtyMilli) / line.qtyMilli);
}

// ---------------- Công nợ FIFO và hạn thanh toán (BR-15)
export interface DebtCharge {
  id: string;
  amountMinor: number;
  createdAt: number;
  dueAt: number | null;
}

export interface ChargeOutstanding extends DebtCharge {
  outstandingMinor: number;
  overdue: boolean;
}

/**
 * Phân bổ tổng tiền đã giảm nợ (thu nợ, trả hàng, hủy) vào các khoản nợ cũ nhất trước.
 * Trả về các khoản còn nợ, đánh dấu quá hạn khi dueAt < now.
 */
export function allocateFifo(charges: DebtCharge[], creditsMinor: number, now: number): ChargeOutstanding[] {
  let credit = Math.max(0, creditsMinor);
  const sorted = [...charges].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const out: ChargeOutstanding[] = [];
  for (const c of sorted) {
    const used = Math.min(credit, c.amountMinor);
    credit -= used;
    const outstanding = c.amountMinor - used;
    if (outstanding > 0) out.push({ ...c, outstandingMinor: outstanding, overdue: c.dueAt !== null && c.dueAt < now });
  }
  return out;
}

/** Hạn thanh toán = thời điểm phát sinh + số ngày nợ (0 = không có hạn). */
export function dueAtFrom(createdAt: number, termDays: number): number | null {
  if (!termDays || termDays <= 0) return null;
  return createdAt + termDays * 86_400_000;
}

// ---------------- Đối chiếu công nợ (BR-17)
export interface StatementEntry {
  at: number;
  amountMinor: number;
}

export function statementTotals(entries: StatementEntry[], from: number, to: number) {
  let opening = 0;
  let increase = 0;
  let decrease = 0;
  for (const e of entries) {
    if (e.at < from) opening += e.amountMinor;
    else if (e.at < to) {
      if (e.amountMinor >= 0) increase += e.amountMinor;
      else decrease += -e.amountMinor;
    }
  }
  return { openingMinor: opening, increaseMinor: increase, decreaseMinor: decrease, closingMinor: opening + increase - decrease };
}

// ---------------- Lịch giao định kỳ (BR-30 .. BR-33)
/** Ngày kinh doanh dạng YYYY-MM-DD (theo múi giờ cửa hàng). Phép tính ngày dùng UTC để không lệch múi giờ máy. */
export type DateStr = string;

const DAY_MS = 86_400_000;

export function dateToDays(d: DateStr): number {
  const [y, m, dd] = d.split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, dd!) / DAY_MS);
}
export function daysToDate(n: number): DateStr {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}
export function addDays(d: DateStr, n: number): DateStr {
  return daysToDate(dateToDays(d) + n);
}
/** 0 = Chủ nhật ... 6 = Thứ bảy. */
export function weekdayOf(d: DateStr): number {
  return new Date(dateToDays(d) * DAY_MS).getUTCDay();
}
/** Đổi YYYYMMDD (businessDate) sang YYYY-MM-DD. */
export function compactToDate(s: string): DateStr {
  return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : s;
}

export const SCHEDULE_MODES = ['interval', 'weekly'] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

export interface ScheduleRule {
  mode: ScheduleMode;
  /** Chu kỳ ngày khi mode = interval (1 = mỗi ngày, 7 = mỗi tuần). */
  intervalDays: number;
  /** Bit thứ trong tuần khi mode = weekly: bit 0 = Chủ nhật ... bit 6 = Thứ bảy. */
  weekdays: number;
  startDate: DateStr;
  endDate: DateStr | null;
  /** Khách nghỉ lịch từ ngày .. đến ngày (gồm cả hai đầu). */
  pauseFrom: DateStr | null;
  pauseTo: DateStr | null;
  active: boolean;
}

export function isPaused(rule: Pick<ScheduleRule, 'pauseFrom' | 'pauseTo'>, date: DateStr): boolean {
  if (!rule.pauseFrom) return false;
  return date >= rule.pauseFrom && (!rule.pauseTo || date <= rule.pauseTo);
}

/** Lịch có đến hạn giao vào ngày này không (chưa xét đã tạo đơn hay chưa). */
export function isScheduleDue(rule: ScheduleRule, date: DateStr): boolean {
  if (!rule.active || date < rule.startDate) return false;
  if (rule.endDate && date > rule.endDate) return false;
  if (isPaused(rule, date)) return false;
  if (rule.mode === 'weekly') return (rule.weekdays & (1 << weekdayOf(date))) !== 0;
  const every = Math.max(1, rule.intervalDays);
  return (dateToDays(date) - dateToDays(rule.startDate)) % every === 0;
}

/** Các ngày đến hạn kế tiếp kể từ ngày from (gồm from), tối đa count ngày, tìm trong 400 ngày. */
export function nextDueDates(rule: ScheduleRule, from: DateStr, count = 3): DateStr[] {
  const out: DateStr[] = [];
  for (let i = 0; i < 400 && out.length < count; i++) {
    const d = addDays(from, i);
    if (isScheduleDue(rule, d)) out.push(d);
  }
  return out;
}

// ---------------- Vỏ bình, cọc vỏ (BR-34 .. BR-40)
export interface ShellHolding {
  /** Số vỏ khách đang giữ (đã giao đầy - đã thu rỗng). */
  heldQty: number;
  /** Số vỏ khách đã đặt cọc. */
  depositQty: number;
  /** Tiền cọc đang giữ của khách. */
  depositMinor: number;
}

/** Vỏ khách còn nợ = vỏ đang giữ - vỏ đã cọc (không âm). */
export function owedShells(h: Pick<ShellHolding, 'heldQty' | 'depositQty'>): number {
  return Math.max(0, h.heldQty - h.depositQty);
}

/** Tiền trả cọc cho n vỏ = tiền cọc bình quân mỗi vỏ x n (làm tròn đồng); trả hết vỏ cọc thì trả hết tiền. */
export function depositRefundFor(h: Pick<ShellHolding, 'depositQty' | 'depositMinor'>, n: number): number {
  if (n <= 0 || h.depositQty <= 0) return 0;
  if (n >= h.depositQty) return h.depositMinor;
  return Math.round((h.depositMinor * n) / h.depositQty);
}

export interface ShellDrop {
  /** Bình đầy giao (theo đơn vị gốc của sản phẩm có vỏ). */
  deliveredFull: number;
  /** Vỏ rỗng thu về. */
  emptiesCollected: number;
  /** Bình hỏng/lỗi đổi bình mới (khách trả 1 bình hỏng, nhận 1 bình mới, không tính tiền). */
  brokenExchanged: number;
  /** Số vỏ khách đặt cọc thêm lần này. */
  depositQty: number;
}

/**
 * Số vỏ khách giữ sau một lần giao (BR-35): giữ cũ + bình đầy giao - vỏ rỗng thu.
 * Đổi bình hỏng không làm đổi số vỏ khách giữ. Ném lỗi khi thu vỏ quá số khách giữ hoặc cọc vượt số vỏ khách giữ.
 */
export function applyShellDrop(h: ShellHolding, d: ShellDrop): { heldQty: number; depositQty: number } {
  if (d.deliveredFull < 0 || d.emptiesCollected < 0 || d.brokenExchanged < 0 || d.depositQty < 0) throw new Error('SHELL_NEGATIVE');
  const held = h.heldQty + d.deliveredFull - d.emptiesCollected;
  if (held < 0) throw new Error('SHELL_OVER_COLLECT');
  if (d.brokenExchanged > h.heldQty + d.deliveredFull) throw new Error('SHELL_OVER_EXCHANGE');
  const dep = h.depositQty + d.depositQty;
  if (d.depositQty > 0 && dep > held) throw new Error('SHELL_DEPOSIT_OVER_HELD');
  return { heldQty: held, depositQty: dep };
}

// ---------------- Đối soát chuyến (BR-41 .. BR-44)
export interface TripLoadCount {
  variantId: string;
  /** Bình đầy xuất lên xe. */
  loadedFull: number;
  /** Bình đầy đã giao (theo phiếu giao đã xác nhận) + bình đổi hỏng. */
  deliveredFull: number;
  /** Vỏ rỗng ghi thu trên các phiếu giao. */
  emptiesRecorded: number;
  /** Bình hỏng ghi nhận đổi trên các phiếu giao. */
  brokenRecorded: number;
  /** Đếm thực tế khi xe về. */
  returnedFull: number;
  returnedEmpties: number;
  returnedBroken: number;
}

export interface TripLineDiff {
  variantId: string;
  expectedFullBack: number;
  fullDiff: number;
  emptiesDiff: number;
  brokenDiff: number;
}

/** Chênh lệch từng loại bình: số âm là thiếu (thất thoát), số dương là thừa so với ghi nhận. */
export function tripLineDiff(l: TripLoadCount): TripLineDiff {
  const expectedFullBack = l.loadedFull - l.deliveredFull;
  return {
    variantId: l.variantId,
    expectedFullBack,
    fullDiff: l.returnedFull - expectedFullBack,
    emptiesDiff: l.returnedEmpties - l.emptiesRecorded,
    brokenDiff: l.returnedBroken - l.brokenRecorded,
  };
}

/** Tiền tài xế phải nộp = tiền thu tại chỗ + tiền cọc vỏ thu tiền mặt - tiền trả cọc bằng tiền mặt trên chuyến. */
export function tripExpectedCash(collectedCashMinor: number, depositCashMinor: number, refundCashMinor = 0): number {
  return collectedCashMinor + depositCashMinor - refundCashMinor;
}

export function tripHasDiff(lines: TripLineDiff[], cashDiffMinor: number): boolean {
  return cashDiffMinor !== 0 || lines.some((l) => l.fullDiff !== 0 || l.emptiesDiff !== 0 || l.brokenDiff !== 0);
}
