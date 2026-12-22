// SPDX-License-Identifier: GPL-3.0-or-later
// Tiền: INTEGER số đồng (minor). Số lượng: INTEGER qty_milli = số lượng x 1000.
// Mọi phép tính tiền/số lượng của hệ thống PHẢI đi qua các hàm trong file này.

export const QTY_SCALE = 1000;
export const BP_SCALE = 10000; // basis points: 10000 = 100%

export class MoneyOverflowError extends Error {
  constructor(what: string) {
    super(`Giá trị vượt giới hạn an toàn: ${what}`);
  }
}

function toSafe(v: bigint, what: string): number {
  if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new MoneyOverflowError(what);
  }
  return Number(v);
}

/** Chia làm tròn half-up (0.5 -> lên, -0.5 -> xuống theo trị tuyệt đối). b > 0. */
export function divRoundHalfUp(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new Error('Số chia phải dương');
  const neg = a < 0n;
  const abs = neg ? -a : a;
  const q = (abs * 2n + b) / (2n * b);
  return neg ? -q : q;
}

export function assertInt(v: number, what: string): void {
  if (!Number.isSafeInteger(v)) throw new MoneyOverflowError(what);
}

/** Thành tiền chưa chiết khấu của dòng = round(qtyMilli * unitPrice / 1000). */
export function lineGross(qtyMilli: number, unitPriceMinor: number): number {
  assertInt(qtyMilli, 'qty');
  assertInt(unitPriceMinor, 'price');
  return toSafe(divRoundHalfUp(BigInt(qtyMilli) * BigInt(unitPriceMinor), BigInt(QTY_SCALE)), 'line gross');
}

/** Giá trị tồn = qtyMilli * cost / 1000. */
export function valueOf(qtyMilli: number, unitCostMinor: number): number {
  return lineGross(qtyMilli, unitCostMinor);
}

/** % (basis points) của số tiền, làm tròn half-up. */
export function percentOf(amountMinor: number, bp: number): number {
  assertInt(amountMinor, 'amount');
  assertInt(bp, 'bp');
  return toSafe(divRoundHalfUp(BigInt(amountMinor) * BigInt(bp), BigInt(BP_SCALE)), 'percent');
}

/** Tỷ lệ discount/base theo basis points (làm tròn lên để kiểm tra hạn mức chặt). */
export function ratioBp(part: number, base: number): number {
  if (base <= 0) return part > 0 ? Number.MAX_SAFE_INTEGER : 0;
  return Number((BigInt(part) * BigInt(BP_SCALE) + BigInt(base) - 1n) / BigInt(base));
}

/** Hệ số quy đổi lưu dạng milli: 1000 = 1 đơn vị gốc; 7220 = 7,22 đơn vị gốc (vd 1 can = 7,22 lít). */
export const FACTOR_SCALE = 1000;

/** Quy đổi số lượng theo đơn vị bán về đơn vị gốc: round(qtyMilli x factorMilli / 1000). */
export function toBaseQty(qtyMilli: number, factorMilli: number): number {
  assertInt(qtyMilli, 'qty');
  assertInt(factorMilli, 'factor');
  if (factorMilli < 1) throw new Error('Hệ số quy đổi phải > 0');
  return toSafe(divRoundHalfUp(BigInt(qtyMilli) * BigInt(factorMilli), BigInt(FACTOR_SCALE)), 'base qty');
}

/** Quy đổi số lượng gốc ra đơn vị khác (làm tròn 0,001). */
export function fromBaseQty(baseQtyMilli: number, factorMilli: number): number {
  assertInt(baseQtyMilli, 'qty');
  assertInt(factorMilli, 'factor');
  if (factorMilli < 1) throw new Error('Hệ số quy đổi phải > 0');
  return toSafe(divRoundHalfUp(BigInt(baseQtyMilli) * BigInt(FACTOR_SCALE), BigInt(factorMilli)), 'unit qty');
}

/** Quy đổi giữa hai đơn vị bất kỳ của cùng một hàng (qua đơn vị gốc). */
export function convertQty(qtyMilli: number, fromFactorMilli: number, toFactorMilli: number): number {
  if (fromFactorMilli === toFactorMilli) return qtyMilli;
  return fromBaseQty(toBaseQty(qtyMilli, fromFactorMilli), toFactorMilli);
}

/** Hệ số của đơn vị khai theo một đơn vị trung gian (nhiều cấp): 1 tấn = 1000 kg, 1 kg = gốc => tấn = 1000 x 1. */
export function chainFactor(perParentMilli: number, parentFactorMilli: number): number {
  assertInt(perParentMilli, 'factor');
  assertInt(parentFactorMilli, 'factor');
  return toSafe(divRoundHalfUp(BigInt(perParentMilli) * BigInt(parentFactorMilli), BigInt(FACTOR_SCALE)), 'factor');
}

/** Tách số lượng gốc thành các đơn vị lớn -> nhỏ (vd 47 bao với tấn = 20 bao: 2 tấn 7 bao). Chỉ dùng hệ số nguyên. */
export function splitByUnits(baseQtyMilli: number, units: { name: string; factorMilli: number }[]): { name: string; qtyMilli: number }[] {
  const sorted = [...units].filter((u) => u.factorMilli > 0).sort((a, b) => b.factorMilli - a.factorMilli);
  const out: { name: string; qtyMilli: number }[] = [];
  let rest = Math.abs(baseQtyMilli);
  const sign = baseQtyMilli < 0 ? -1 : 1;
  sorted.forEach((u, idx) => {
    const last = idx === sorted.length - 1;
    if (last) {
      if (rest > 0 || !out.length) out.push({ name: u.name, qtyMilli: sign * fromBaseQty(rest, u.factorMilli) });
      rest = 0;
      return;
    }
    const whole = Math.floor((rest * FACTOR_SCALE) / u.factorMilli / 1000) * 1000;
    if (whole > 0) {
      out.push({ name: u.name, qtyMilli: sign * whole });
      rest -= toBaseQty(whole, u.factorMilli);
    }
  });
  return out;
}

/**
 * Giá vốn bình quân gia quyền di động sau khi nhập thêm.
 * oldQtyMilli/oldAvg: tồn trước (đơn vị cơ sở). inQtyMilli: lượng nhập (cơ sở). inValueMinor: tổng giá trị nhập.
 */
export function movingAverage(oldQtyMilli: number, oldAvgMinor: number, inQtyMilli: number, inValueMinor: number): number {
  if (inQtyMilli <= 0) return oldAvgMinor;
  if (oldQtyMilli <= 0) {
    return toSafe(divRoundHalfUp(BigInt(inValueMinor) * BigInt(QTY_SCALE), BigInt(inQtyMilli)), 'avg');
  }
  const totalValueX1000 = BigInt(oldQtyMilli) * BigInt(oldAvgMinor) + BigInt(inValueMinor) * BigInt(QTY_SCALE);
  return toSafe(divRoundHalfUp(totalValueX1000, BigInt(oldQtyMilli + inQtyMilli)), 'avg');
}

export interface PricedLine {
  qtyMilli: number;
  unitPriceMinor: number;
  discountMinor: number;
}

export interface ComputedLine {
  grossMinor: number;
  discountMinor: number;
  allocatedOrderDiscountMinor: number;
  lineTotalMinor: number;
}

export interface ComputedOrder {
  lines: ComputedLine[];
  grossMinor: number;
  lineDiscountMinor: number;
  subtotalMinor: number; // sau chiết khấu dòng
  orderDiscountMinor: number;
  discountMinor: number; // tổng chiết khấu (dòng + đơn)
  totalMinor: number;
}

export class PricingError extends Error {}

/**
 * Tính đơn: chiết khấu dòng trước, chiết khấu toàn đơn phân bổ theo tỷ lệ giá trị dòng,
 * phần dư làm tròn dồn vào dòng cuối có giá trị. Tổng không âm.
 */
export function computeOrder(lines: PricedLine[], orderDiscountMinor: number): ComputedOrder {
  assertInt(orderDiscountMinor, 'order discount');
  if (orderDiscountMinor < 0) throw new PricingError('Chiết khấu đơn không được âm');
  const computed: ComputedLine[] = lines.map((l) => {
    if (l.qtyMilli <= 0) throw new PricingError('Số lượng phải lớn hơn 0');
    if (l.unitPriceMinor < 0) throw new PricingError('Đơn giá không được âm');
    if (l.discountMinor < 0) throw new PricingError('Chiết khấu dòng không được âm');
    const gross = lineGross(l.qtyMilli, l.unitPriceMinor);
    if (l.discountMinor > gross) throw new PricingError('Chiết khấu dòng lớn hơn thành tiền');
    return { grossMinor: gross, discountMinor: l.discountMinor, allocatedOrderDiscountMinor: 0, lineTotalMinor: gross - l.discountMinor };
  });
  const gross = computed.reduce((s, l) => s + l.grossMinor, 0);
  const lineDiscount = computed.reduce((s, l) => s + l.discountMinor, 0);
  const subtotal = gross - lineDiscount;
  if (orderDiscountMinor > subtotal) throw new PricingError('Chiết khấu đơn lớn hơn tổng tiền');
  if (orderDiscountMinor > 0 && subtotal > 0) {
    let allocated = 0;
    let lastIdx = -1;
    computed.forEach((l, i) => {
      if (l.lineTotalMinor > 0) lastIdx = i;
    });
    computed.forEach((l, i) => {
      if (l.lineTotalMinor <= 0) return;
      const share =
        i === lastIdx
          ? orderDiscountMinor - allocated
          : toSafe(divRoundHalfUp(BigInt(orderDiscountMinor) * BigInt(l.lineTotalMinor), BigInt(subtotal)), 'alloc');
      const capped = Math.min(share, l.lineTotalMinor);
      l.allocatedOrderDiscountMinor = capped;
      l.lineTotalMinor -= capped;
      allocated += capped;
    });
    // nếu do làm tròn mà dòng cuối bị cap, dồn phần còn lại sang các dòng khác
    let rest = orderDiscountMinor - allocated;
    for (const l of computed) {
      if (rest <= 0) break;
      const take = Math.min(rest, l.lineTotalMinor);
      l.allocatedOrderDiscountMinor += take;
      l.lineTotalMinor -= take;
      rest -= take;
    }
  }
  const total = subtotal - orderDiscountMinor;
  return {
    lines: computed,
    grossMinor: gross,
    lineDiscountMinor: lineDiscount,
    subtotalMinor: subtotal,
    orderDiscountMinor,
    discountMinor: lineDiscount + orderDiscountMinor,
    totalMinor: total,
  };
}

const vnd = new Intl.NumberFormat('vi-VN');
export function formatMoney(minor: number): string {
  return `${vnd.format(minor + 0)} ₫`; // + 0: -0 hiện "0 ₫", không phải "-0 ₫"
}
export function formatNumber(n: number): string {
  return vnd.format(n + 0);
}

/** 1500 -> "1,5"; 3000 -> "3" */
export function formatQty(qtyMilli: number): string {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(qtyMilli / QTY_SCALE + 0);
}

/** Hệ số milli -> chuỗi hiển thị: 7220 -> "7,22". */
export function formatFactor(factorMilli: number): string {
  return formatQty(factorMilli);
}

/** "1,5" | "1.5" | "2" -> milli. Trả null nếu không hợp lệ hoặc quá 3 chữ số thập phân. */
export function parseQty(input: string): number | null {
  const s = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  const [i, f = ''] = s.split('.');
  const v = Number(i) * QTY_SCALE + Number((f + '000').slice(0, 3));
  return Number.isSafeInteger(v) ? v : null;
}

/** "1.234.567" | "1234567" -> 1234567. Tiền VND không có phần lẻ. */
export function parseMoney(input: string): number | null {
  const s = input.trim().replace(/[.\s₫đ,]/gi, '');
  if (s === '') return null;
  if (!/^-?\d+$/.test(s)) return null;
  const v = Number(s);
  return Number.isSafeInteger(v) ? v : null;
}
