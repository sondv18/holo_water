# Kiến trúc HOLO Water

```
WaterHoloAI.exe (C# launcher, khay hệ thống)
   │ chạy ẩn                       │ mở
   ▼                               ▼
runtime\node.exe server\main.cjs   msedge --app=http://127.0.0.1:<port>/pos --kiosk-printing
   │  Fastify 127.0.0.1 only  ◄────┘  (React SPA từ web\)
   ▼
%LOCALAPPDATA%\WaterHoloAI\data\water.db (SQLite WAL) + backups\*.wabak + logs\
```

## Nguyên tắc dữ liệu
- Tiền: số nguyên đồng (`*_minor`). Số lượng: nghìn phần (`qty_milli`). Hệ số quy đổi: nghìn phần (`factor_milli`, ví dụ 24000 = 24 chai/thùng), quy về đơn vị gốc bằng `toBaseQty`. Làm tròn half-up bằng BigInt (`packages/shared/src/money.ts`).
- Tồn kho theo đơn vị cơ bản; mọi thay đổi tồn đi qua `postMovement` (ghi `stock_movements` + `stock_balances` + giá vốn bình quân) trong cùng transaction.
- Mọi lệnh ghi: `BEGIN IMMEDIATE` (lồng nhau dùng SAVEPOINT), audit log + outbox trong cùng transaction.
- Số chứng từ theo ngày kinh doanh (múi giờ cửa hàng): `BH-YYYYMMDD-0001`, `PN-`, `KK-`, `DC-`, `TN-`, phiếu giao `PG-`, trả hàng `TH-`, hủy phần chưa giao `HG-`, trả nhà cung cấp `TNCC-`, chuyến giao `CG-`, cọc vỏ `CV-`, trả cọc `TC-`, mất vỏ `BV-`, điều chỉnh vỏ `DCV-`, nhập vỏ `NV-`, trả vỏ nhà cung cấp `TV-`, hủy vỏ `HV-`, kiểm kê vỏ `KV-`; mã tuyến `T001`, điểm giao `DG…`, lịch giao `LG…`; không tái sử dụng.
- Checkout / thu nợ idempotent bằng `Idempotency-Key`. Đơn tạm có `version` (optimistic).
- Snapshot tên/giá/giá vốn vào `sale_items`; sửa sản phẩm không ảnh hưởng đơn cũ.

## Bảo mật cục bộ
- Server chỉ nghe 127.0.0.1; kiểm tra Host/Origin (chống DNS rebinding / CSRF từ trang khác).
- Cookie phiên HttpOnly SameSite=Strict + header `X-CSRF-Token`; CSP chặn script ngoài.
- Mật khẩu/PIN băm scrypt; giới hạn đăng nhập sai.
- Thao tác vượt quyền trả `428 APPROVAL_REQUIRED`; quản lý nhập PIN ⇒ token duyệt dùng 1 lần, hết hạn 2 phút, ghi `approver_id` vào audit.
- Endpoint launcher dùng token ngẫu nhiên trong file `data/launcher.token`.

## Sao lưu
`.wabak` = zip(manifest.json, water.db) tạo bằng `DatabaseSync.backup()` (an toàn khi đang chạy); tùy chọn mã hóa AES-256-GCM (header `WABAKENC1`, khóa dẫn xuất scrypt). Khôi phục: kiểm tra checksum, schema, `integrity_check` trên bản tạm, tự sao lưu bản hiện tại trước khi thay.

## In
- Hóa đơn: iframe ẩn tải `/print/sale/:id?auto=1` ⇒ `window.print()`; với `--kiosk-printing` đi thẳng máy in mặc định.
- Tem mã vạch: server dựng HTML (`/label-print/:token`, token 30 phút) và mở bằng trình duyệt mặc định để người dùng chọn máy in tem.

## Nghiệp vụ riêng đại lý nước
- Lõi dùng lại được nằm ở `packages/shared/src/water.ts`: giá theo nhóm khách, phí giao, tiến độ giao/trả, phân bổ nợ FIFO, đối chiếu; **lịch giao** (`isScheduleDue`, `nextDueDates`, ngày dạng `YYYY-MM-DD` tính theo số ngày UTC nên không phụ thuộc múi giờ); **vỏ bình** (`owedShells`, `applyShellDrop`, `depositRefundFor`); **đối soát chuyến** (`tripLineDiff`, `tripExpectedCash`). Không phụ thuộc cơ sở dữ liệu, test thuần được.
- Nghiệp vụ server:
  - `schedules.ts`: lịch giao (`delivery_schedules`), danh sách đến hạn, tạo đơn theo lịch (`schedule_runs` UNIQUE(lịch, ngày) chống tạo trùng; mỗi điểm giao một transaction, lỗi của một điểm không chặn điểm khác).
  - `trips.ts`: chuyến giao (`trips`, `trip_loads`), gắn phiếu giao vào chuyến, đối soát cuối chuyến.
  - `shells.ts`: sổ vỏ `shell_movements` (một dòng mỗi nghiệp vụ, cột chênh lệch `held_delta`, `deposit_qty_delta`, `deposit_minor_delta`, `empty_delta`, `broken_delta`; số dư = SUM), cọc, trả cọc, mất vỏ, kho vỏ, báo cáo hao hụt.
  - `water.ts`: tuyến, điểm giao, phiếu giao (xác nhận kèm thu vỏ, thu tiền), trả hàng, báo cáo; bán hàng và công nợ mở rộng trong `sales.ts`, `partners.ts`.
- Đơn giao hàng không trừ kho lúc bán: số lượng chưa giao được tính là **giữ tồn** (`reservedQty`), tồn khả dụng = tồn thực − giữ. Xác nhận phiếu giao mới ghi `stock_movements` loại `delivery` và giá vốn. Bình đầy là tồn kho thường; vỏ rỗng, vỏ hỏng chỉ ở sổ vỏ.
- Đơn theo lịch ghi nợ toàn bộ khi tạo; tiền thu tại chỗ là phiếu thu nợ (`debt_payments`). Phiếu giao không thuộc chuyến: phiếu thu ghi ngay vào ca đang mở. Phiếu trong chuyến: tài xế giữ tiền, phiếu thu được ghi khi đối soát chuyến (vào ca đang mở), lệch tiền tính vào tiền mặt dự kiến của ca.
- Công nợ khách: `customer_ledger_entries` có `site_id` và `due_at`; nợ quá hạn tính bằng phân bổ FIFO các khoản giảm vào khoản tăng cũ nhất. Tiền vỏ mất ghi `shell_charge`, trả cọc vào công nợ ghi `deposit_credit`.
- Migration `0002_water` chỉ thêm bảng/cột mới so với khuôn.
