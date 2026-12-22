// SPDX-License-Identifier: GPL-3.0-or-later
// Zod schemas cho input API (dùng chung server validate + web form) và kiểu DTO trả về.
import { z } from 'zod';
import type { Permission, RoleCode, DiscountLimits } from './permissions.ts';
import type { PriceLevel } from './water.ts';

const id = z.string().min(1).max(64);
const money = z.number().int().min(0).max(1e13);
const qty = z.number().int().positive().max(1e12);
const text = (max = 255) => z.string().trim().max(max);
const optText = (max = 255) => z.string().trim().max(max).optional().nullable();

// ---------------- Auth / setup
export const SetupInput = z.object({
  storeName: text(120).min(1),
  storePhone: optText(30),
  storeAddress: optText(255),
  adminUsername: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.]+$/),
  adminFullName: text(80).min(1),
  adminPassword: z.string().min(8).max(128),
  adminPin: z.string().regex(/^\d{4,6}$/),
  sampleData: z.boolean().default(false),
  /** Chỉ chế độ máy chủ: mã khởi tạo in ra trong nhật ký máy chủ lần chạy đầu. */
  setupToken: z.string().trim().max(64).optional(),
});
export type SetupInput = z.infer<typeof SetupInput>;

export const LoginInput = z.object({ username: z.string().trim().min(1).max(40), password: z.string().min(1).max(128) });
export const ApproveInput = z.object({ username: z.string().trim().min(1).max(40), pin: z.string().regex(/^\d{4,6}$/), permission: z.string().max(60) });
export const ChangePasswordInput = z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(8).max(128) });

export const UserInput = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9_.]+$/),
  fullName: text(80).min(1),
  role: z.enum(['admin', 'manager', 'cashier', 'storekeeper', 'accountant']),
  password: z.string().min(8).max(128).optional(),
  pin: z.string().regex(/^\d{4,6}$/).optional().nullable(),
  active: z.boolean().default(true),
});

// ---------------- Catalog
export const CategoryInput = z.object({ name: text(80).min(1), active: z.boolean().default(true) });
export const UnitInput = z.object({ name: text(30).min(1), allowDecimal: z.boolean().default(false), active: z.boolean().default(true) });

export const ProductUnitInput = z.object({
  id: id.optional(),
  unitId: id,
  /** Hệ số so với đơn vị gốc, x1000 (7,22 kg/cây => 7220). */
  factorMilli: z.number().int().min(1).max(1e9),
  isBase: z.boolean(),
  retailPriceMinor: money,
  businessPriceMinor: money.nullable().optional(),
  dealerPriceMinor: money.nullable().optional(),
  barcodes: z.array(z.string().trim().min(1).max(64)).max(10).default([]),
  active: z.boolean().default(true),
});
export const ProductInput = z.object({
  sku: z.string().trim().max(40).optional().nullable(), // trống -> tự sinh
  name: text(200).min(1),
  categoryId: id.nullable().optional(),
  trackInventory: z.boolean().default(true),
  active: z.boolean().default(true),
  /** Bình có vỏ phải thu hồi (bình 19L, 20L...): theo dõi vỏ khách giữ, cọc vỏ. */
  returnable: z.boolean().default(false),
  shellDepositMinor: money.default(0),
  shellPriceMinor: money.default(0),
  units: z.array(ProductUnitInput).min(1).max(10),
});
export type ProductInput = z.infer<typeof ProductInput>;

// ---------------- Partners
export const CustomerInput = z.object({
  name: text(120).min(1),
  phone: optText(30),
  groupId: id.nullable().optional(),
  creditLimitMinor: money.nullable().optional(),
  address: optText(255),
  taxCode: optText(20),
  note: optText(500),
  openingDebtMinor: z.number().int().min(0).max(1e13).optional(),
  paymentTermDays: z.number().int().min(0).max(365).default(0),
  active: z.boolean().default(true),
});
export const SupplierInput = z.object({
  name: text(120).min(1),
  phone: optText(30),
  address: optText(255),
  note: optText(500),
  active: z.boolean().default(true),
});

// ---------------- Inventory
export const ReceiptItemInput = z.object({ productUnitId: id, qtyMilli: qty, unitCostMinor: money });
export const ReceiptInput = z.object({
  supplierId: id.nullable().optional(),
  receivedAt: z.number().int().optional(),
  note: optText(500),
  items: z.array(ReceiptItemInput).max(1000),
});
export const CountCreateInput = z.object({ categoryId: id.nullable().optional(), note: optText(500) });
export const CountItemsInput = z.object({
  items: z.array(z.object({ variantId: id, countedQtyMilli: z.number().int().min(0).max(1e12).nullable() })).max(5000),
});
export const AdjustmentInput = z.object({
  reason: z.enum(['damaged', 'lost', 'internal_use', 'other']),
  note: optText(500),
  items: z.array(z.object({ variantId: id, qtyDeltaMilli: z.number().int().refine((v) => v !== 0) })).min(1).max(1000),
});

// ---------------- Shifts
export const ShiftOpenInput = z.object({ openingCashMinor: money });
export const ShiftCloseInput = z.object({ countedCashMinor: money, note: optText(500) });

// ---------------- Sales
export const DraftCreateInput = z.object({ clientRef: z.string().max(64).optional() });
export const DraftPatchInput = z.object({
  customerId: id.nullable().optional(),
  siteId: id.nullable().optional(),
  fulfillment: z.enum(['pickup', 'delivery']).optional(),
  deliveryAddress: optText(255),
  note: optText(500),
  orderDiscountMinor: money.optional(),
  label: optText(40),
});
export const DraftAddItemInput = z
  .object({ productUnitId: id.optional(), barcode: z.string().trim().max(64).optional(), qtyMilli: qty.default(1000) })
  .refine((v) => v.productUnitId || v.barcode, 'Cần productUnitId hoặc barcode');
export const DraftItemPatchInput = z.object({
  qtyMilli: qty.optional(),
  unitPriceMinor: money.optional(),
  discountMinor: money.optional(),
});
export const PaymentMethod = z.enum(['cash', 'bank_transfer', 'card']);
export type PaymentMethod = z.infer<typeof PaymentMethod>;
export const CheckoutInput = z.object({
  expectedVersion: z.number().int().min(0),
  payments: z
    .array(
      z.object({
        method: PaymentMethod,
        amountMinor: money,
        tenderedMinor: money.optional(),
        reference: optText(60),
      }),
    )
    .max(5),
  debtMinor: money.default(0),
  confirmClock: z.boolean().optional(),
});
export type CheckoutInput = z.infer<typeof CheckoutInput>;
export const VoidInput = z.object({ reason: text(255).min(3) });
export const DebtPaymentInput = z.object({ amountMinor: money.refine((v) => v > 0), method: z.enum(['cash', 'bank_transfer']), note: optText(500), siteId: id.nullable().optional() });

// ---------------- Settings
export const StoreSettingsInput = z.object({
  name: text(120).min(1),
  phone: optText(30),
  address: optText(255),
  taxCode: optText(20),
  receiptFooter: optText(300),
  paperWidth: z.enum(['58', '80']),
  kioskPrinting: z.boolean(),
  allowNegativeStock: z.boolean(),
  bankBin: z.string().regex(/^\d{6}$/).nullable().optional(),
  bankAccountNo: z.string().regex(/^[0-9A-Za-z]{1,19}$/).nullable().optional(),
  bankAccountName: optText(80),
  showQrOnReceipt: z.boolean(),
  backupExternalDir: optText(400),
  backupPasswordEnabled: z.boolean().optional(),
  backupOrdersExcel: z.boolean().optional(),
  updateCheckEnabled: z.boolean(),
  blockOverdueDebt: z.boolean().optional(),
  defaultFeeMode: z.enum(['per_km', 'per_trip', 'free']).optional(),
  defaultFeeRateMinor: money.optional(),
  sessionIdleHours: z.number().int().min(1).max(72),
});
export type StoreSettingsInput = z.infer<typeof StoreSettingsInput>;

// ---------------- DTOs
export interface MeDto {
  user: { id: string; username: string; fullName: string; role: RoleCode };
  permissions: Permission[];
  csrfToken: string;
  store: { id: string; name: string; timezone: string };
}

export interface DiscountLimitsDto {
  limits: DiscountLimits;
}

export interface ProductUnitDto {
  id: string;
  variantId: string;
  unitId: string;
  unitName: string;
  allowDecimal: boolean;
  factorMilli: number;
  isBase: boolean;
  retailPriceMinor: number;
  businessPriceMinor: number | null;
  dealerPriceMinor: number | null;
  barcodes: string[];
  active: boolean;
}
export interface ProductDto {
  id: string;
  sku: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  trackInventory: boolean;
  active: boolean;
  returnable: boolean;
  shellDepositMinor: number;
  shellPriceMinor: number;
  variantId: string;
  baseUnitName: string;
  avgCostMinor: number;
  qtyOnHandMilli: number;
  units: ProductUnitDto[];
}

export interface DraftItemDto {
  id: string;
  productUnitId: string;
  variantId: string;
  productName: string;
  sku: string;
  unitName: string;
  allowDecimal: boolean;
  factorMilli: number;
  qtyMilli: number;
  listPriceMinor: number;
  currentListPriceMinor: number;
  unitPriceMinor: number;
  priceSource: 'list' | 'manual';
  discountMinor: number;
  grossMinor: number;
  lineTotalMinor: number;
  qtyOnHandMilli: number;
}
export interface DraftDto {
  id: string;
  label: string | null;
  status: string;
  version: number;
  customer: { id: string; name: string; phone: string | null; priceLevel: PriceLevel; debtBalanceMinor: number; creditLimitMinor: number | null; overdueMinor: number } | null;
  site: { id: string; name: string; address: string | null; distanceKmMilli: number | null } | null;
  fulfillment: 'pickup' | 'delivery';
  deliveryAddress: string | null;
  note: string | null;
  orderDiscountMinor: number;
  items: DraftItemDto[];
  totals: { grossMinor: number; discountMinor: number; totalMinor: number };
  transferRef: string;
  createdAt: number;
  updatedAt: number;
}

export interface CheckoutResultDto {
  saleId: string;
  invoiceNo: string;
  totalMinor: number;
  paidMinor: number;
  debtMinor: number;
  changeMinor: number;
  customerDebtBalanceMinor: number | null;
}

export interface ApiErrorDto {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

// ---------------- Đại lý nước: điểm giao, tuyến, giao hàng, trả hàng, công nợ NCC
export const SiteInput = z.object({
  customerId: id,
  name: text(160).min(1),
  address: optText(255),
  contactName: optText(80),
  contactPhone: optText(30),
  distanceKmMilli: z.number().int().min(0).max(1e7).nullable().optional(),
  routeId: id.nullable().optional(),
  routeSeq: z.number().int().min(0).max(9999).default(0),
  status: z.enum(['active', 'closed']).default('active'),
  note: optText(500),
});
export const RouteInput = z.object({
  name: text(80).min(1),
  driverId: id.nullable().optional(),
  vehicleId: id.nullable().optional(),
  note: optText(255),
  active: z.boolean().default(true),
});
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const ScheduleInput = z
  .object({
    siteId: id,
    productUnitId: id,
    qtyMilli: qty,
    mode: z.enum(['interval', 'weekly']),
    intervalDays: z.number().int().min(1).max(90).default(7),
    weekdays: z.number().int().min(0).max(127).default(0),
    startDate: dateStr,
    endDate: dateStr.nullable().optional(),
    pauseFrom: dateStr.nullable().optional(),
    pauseTo: dateStr.nullable().optional(),
    active: z.boolean().default(true),
    note: optText(255),
  })
  .refine((v) => v.mode !== 'weekly' || v.weekdays > 0, 'Chọn ít nhất một thứ trong tuần')
  .refine((v) => !v.endDate || v.endDate >= v.startDate, 'Ngày kết thúc phải sau ngày bắt đầu')
  .refine((v) => !v.pauseFrom || !v.pauseTo || v.pauseTo >= v.pauseFrom, 'Ngày nghỉ đến phải sau ngày nghỉ từ');
export type ScheduleInput = z.infer<typeof ScheduleInput>;
export const SchedulePauseInput = z.object({ pauseFrom: dateStr.nullable(), pauseTo: dateStr.nullable().optional(), reason: text(255).min(3) });
export const ScheduleGenerateInput = z.object({ date: dateStr, scheduleIds: z.array(id).min(1).max(1000) });
export const ScheduleSkipInput = z.object({ date: dateStr, reason: text(255).min(3) });
export const TripCreateInput = z.object({
  date: dateStr,
  routeId: id.nullable().optional(),
  driverId: id,
  vehicleId: id.nullable().optional(),
  note: optText(255),
  loads: z.array(z.object({ variantId: id, qty: z.number().int().min(0).max(100000) })).max(50).default([]),
  saleIds: z.array(id).max(500).default([]),
});
export type TripCreateInput = z.infer<typeof TripCreateInput>;
export const TripLoadsInput = z.object({ loads: z.array(z.object({ variantId: id, qty: z.number().int().min(0).max(100000) })).max(50) });
export const TripAddOrdersInput = z.object({ saleIds: z.array(id).min(1).max(500) });
export const TripSettleInput = z.object({
  cashSubmittedMinor: money,
  note: optText(500),
  counts: z
    .array(
      z.object({
        variantId: id,
        returnedFull: z.number().int().min(0).max(100000),
        returnedEmpties: z.number().int().min(0).max(100000),
        returnedBroken: z.number().int().min(0).max(100000),
      }),
    )
    .max(50),
});
export type TripSettleInput = z.infer<typeof TripSettleInput>;
export const ShellActionInput = z.object({
  variantId: id,
  kind: z.enum(['deposit', 'refund', 'lost', 'adjust']),
  /** Số vỏ; với điều chỉnh có thể âm (giảm số vỏ khách giữ). */
  qty: z.number().int().min(-100000).max(100000).refine((v) => v !== 0, 'Số vỏ phải khác 0'),
  method: z.enum(['cash', 'bank_transfer', 'debt']).optional(),
  note: optText(255),
});
export type ShellActionInput = z.infer<typeof ShellActionInput>;
export const ShellStockInput = z.object({
  variantId: id,
  kind: z.enum(['purchase', 'supplier_return', 'dispose', 'count_adjust']),
  qty: z.number().int().min(-100000).max(100000).refine((v) => v !== 0, 'Số vỏ phải khác 0'),
  broken: z.boolean().default(false),
  note: optText(255),
});
export type ShellStockInput = z.infer<typeof ShellStockInput>;
export const VehicleInput = z.object({ plate: text(20).min(1), name: text(80).min(1), capacityNote: optText(120), active: z.boolean().default(true) });
export const DriverInput = z.object({ name: text(80).min(1), phone: optText(30), active: z.boolean().default(true) });
export const DeliveryCreateInput = z.object({
  saleId: id,
  vehicleId: id.nullable().optional(),
  driverId: id.nullable().optional(),
  address: optText(255),
  distanceKmMilli: z.number().int().min(0).max(1e7).default(0),
  feeMode: z.enum(['per_km', 'per_trip', 'free']),
  rateMinor: money.default(0),
  loadingFeeMinor: money.default(0),
  tripCostMinor: money.default(0),
  scheduledAt: z.number().int().nullable().optional(),
  note: optText(500),
  items: z.array(z.object({ saleItemId: id, qtyMilli: qty })).min(1).max(500),
});
export type DeliveryCreateInput = z.infer<typeof DeliveryCreateInput>;
export const DeliveryConfirmInput = z.object({
  receiverName: text(80).min(1),
  receiverPhone: optText(30),
  signed: z.boolean(),
  tripCostMinor: money.optional(),
  note: optText(500),
  items: z.array(z.object({ deliveryItemId: id, deliveredQtyMilli: z.number().int().min(0).max(1e12), note: optText(200) })).min(1).max(500),
  /** Tiền thu tại chỗ (trừ vào công nợ đơn). Trống = ghi công nợ tháng. */
  collect: z.object({ amountMinor: money, method: z.enum(['cash', 'bank_transfer']) }).optional(),
  /** Vỏ thu về, bình hỏng đổi, cọc vỏ thêm theo từng loại bình có vỏ. */
  shells: z
    .array(
      z.object({
        variantId: id,
        emptiesCollected: z.number().int().min(0).max(100000),
        brokenExchanged: z.number().int().min(0).max(100000).default(0),
        depositQty: z.number().int().min(0).max(100000).default(0),
      }),
    )
    .max(50)
    .default([]),
});
export type DeliveryConfirmInput = z.infer<typeof DeliveryConfirmInput>;
export const DeliveryCancelInput = z.object({ reason: text(255).min(3) });
export const ReturnInput = z.object({
  kind: z.enum(['return', 'cancel']),
  refundMethod: z.enum(['debt', 'cash', 'bank_transfer']),
  reason: text(255).min(3),
  items: z.array(z.object({ saleItemId: id, qtyMilli: qty })).min(1).max(500),
});
export type ReturnInput = z.infer<typeof ReturnInput>;
export const SupplierPaymentInput = z.object({ amountMinor: money.refine((v) => v > 0), method: z.enum(['cash', 'bank_transfer']), note: optText(500) });
export const SupplierOpeningInput = z.object({ amountMinor: z.number().int().min(-1e13).max(1e13).refine((v) => v !== 0), note: text(255).min(3) });
