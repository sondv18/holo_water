// SPDX-License-Identifier: GPL-3.0-or-later

export const PERMISSIONS = [
  'products.read',
  'products.write',
  'products.price_override',
  'inventory.read',
  'inventory.receive',
  'inventory.count',
  'inventory.adjust',
  'sales.create',
  'sales.discount',
  'sales.void',
  'sales.view_all',
  'customers.read',
  'customers.write',
  'debt.sell',
  'debt.collect',
  'debt.override_limit',
  'shifts.open_close',
  'shifts.view_all',
  'labels.print',
  'delivery.read',
  'delivery.manage',
  'returns.create',
  'sites.write',
  'supplier_debt.pay',
  'fleet.manage',
  'schedules.manage',
  'trips.manage',
  'trips.settle',
  'shells.manage',
  'shells.adjust',
  'reports.view',
  'users.manage',
  'settings.manage',
  'backup.create',
  'backup.restore',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type RoleCode = 'admin' | 'manager' | 'cashier' | 'storekeeper' | 'accountant';
export const ROLE_CODES: RoleCode[] = ['admin', 'manager', 'cashier', 'storekeeper', 'accountant'];
/** Vai trò có hạn mức giảm giá (được bán hàng). */
export type SellerRole = 'admin' | 'manager' | 'cashier';

export const ROLE_NAMES: Record<RoleCode, string> = {
  admin: 'Quản trị',
  manager: 'Quản lý',
  cashier: 'Bán hàng/thu ngân',
  storekeeper: 'Thủ kho - điều phối',
  accountant: 'Kế toán',
};

const MANAGER_DENY: Permission[] = ['users.manage', 'backup.restore', 'settings.manage'];
// Quản lý có shells.adjust; thu ngân / thủ kho cần quản lý duyệt PIN khi điều chỉnh số vỏ khách giữ.

export const ROLE_PERMISSIONS: Record<RoleCode, Permission[]> = {
  admin: [...PERMISSIONS],
  manager: PERMISSIONS.filter((p) => !MANAGER_DENY.includes(p)),
  cashier: [
    'products.read',
    'inventory.read',
    'sales.create',
    'sales.discount',
    'customers.read',
    'customers.write',
    'debt.sell',
    'debt.collect',
    'shifts.open_close',
    'labels.print',
    'delivery.read',
    'delivery.manage',
    'sites.write',
    'schedules.manage',
    'trips.manage',
    'trips.settle',
    'shells.manage',
  ],
  // Thủ kho - điều phối: nhập kho, kiểm kê, vỏ trong kho, chuyến giao (xuất bình, xác nhận giao); không bán, không thu tiền đối soát, không xem báo cáo tiền (BR-22)
  storekeeper: [
    'products.read',
    'inventory.read',
    'inventory.receive',
    'inventory.count',
    'labels.print',
    'customers.read',
    'delivery.read',
    'delivery.manage',
    'fleet.manage',
    'trips.manage',
    'shells.manage',
  ],
  // Kế toán: công nợ khách + NCC, báo cáo; không sửa kho, không bán (BR-22)
  accountant: [
    'products.read',
    'inventory.read',
    'customers.read',
    'customers.write',
    'sites.write',
    'debt.collect',
    'supplier_debt.pay',
    'sales.view_all',
    'shifts.open_close',
    'shifts.view_all',
    'delivery.read',
    'trips.settle',
    'reports.view',
  ],
};

export const PERMISSION_LABELS: Partial<Record<Permission, string>> = {
  'products.price_override': 'Sửa giá bán',
  'sales.discount': 'Giảm giá',
  'sales.void': 'Hủy đơn',
  'debt.override_limit': 'Bán nợ vượt hạn mức',
  'inventory.adjust': 'Điều chỉnh kho',
  'users.manage': 'Quản lý tài khoản',
  'returns.create': 'Nhận hàng trả lại',
  'supplier_debt.pay': 'Trả nợ nhà cung cấp',
  'shells.adjust': 'Điều chỉnh số vỏ khách giữ',
};

/** Hạn mức giảm giá theo vai trò. null = không giới hạn. */
export interface DiscountLimit {
  lineBp: number | null;
  orderBp: number | null;
  maxOrderMinor: number | null;
}
export type DiscountLimits = Record<SellerRole, DiscountLimit>;

export const DEFAULT_DISCOUNT_LIMITS: DiscountLimits = {
  cashier: { lineBp: 500, orderBp: 500, maxOrderMinor: null },
  manager: { lineBp: null, orderBp: null, maxOrderMinor: null },
  admin: { lineBp: null, orderBp: null, maxOrderMinor: null },
};
