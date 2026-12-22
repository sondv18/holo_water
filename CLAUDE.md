# HOLO Water — ghi chú cho AI/agent

Phần mềm quản lý đại lý nước uống, dựng từ khuôn `holo_building` (giao hàng, công nợ). Là khuôn cho HOLO Gas (bình gas có vỏ, cọc vỏ, giao định kỳ, chuyến giao).

- Monorepo pnpm: `apps/server` (Fastify + node:sqlite), `apps/web` (React/Vite/Tailwind 4), `packages/shared`, `launcher` (C# 5, .NET 4.8, build bằng `launcher/build.ps1`), `installer` (NSIS).
- Tên kỹ thuật: `WaterHoloAI`, biến môi trường `WA_`, cổng 48280, gói `@water/...`, localStorage `wa.`, cookie phiên `wasid`, CSDL `water.db`, sao lưu `.wabak`.
- Node portable ở `.tools/node` (gitignore): trong bash `export PATH="$PWD/.tools/node:$PATH"`.
- Lệnh: `TZ=UTC pnpm test` (test không được phụ thuộc múi giờ máy), `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm package`.
- Tài liệu: `docs/01-mo-ta-san-pham.md`, `docs/02-dac-ta.md` (quy tắc mã BR-xx), `docs/03-ke-hoach.md`, `docs/architecture.md`, `docs/adr/`. Test theo mã BR ở `tests/water.test.ts` (khuôn giao hàng, công nợ) và `tests/water-route.test.ts` (tuyến, lịch, chuyến, vỏ).
- Nghiệp vụ nghề nước: `apps/server/src/application/schedules.ts` (lịch giao định kỳ), `trips.ts` (chuyến giao, đối soát), `shells.ts` (sổ vỏ, cọc), `water.ts` (tuyến, điểm giao, phiếu giao, trả hàng, báo cáo). Hàm thuần dùng chung ở `packages/shared/src/water.ts`.
- Sổ vỏ: một bảng `shell_movements` ghi chênh lệch (`held_delta` vỏ khách giữ, `deposit_qty_delta`/`deposit_minor_delta` cọc, `empty_delta`/`broken_delta` kho vỏ); số dư = SUM. Bình đầy là tồn kho thường (`postMovement`).
- Ngày nghiệp vụ dạng `YYYY-MM-DD`, tính bằng `dateToDays` (UTC) nên không phụ thuộc múi giờ; giờ lưu ms UTC, hiển thị theo giờ máy.
- Bất biến: tiền = số nguyên đồng; số lượng = milli; hệ số quy đổi = `factor_milli`; tồn chỉ đổi qua `postMovement`; ghi trong `tx()` + audit; migration chỉ thêm mới; API lỗi dạng `{code,message,details}` (lỗi nhập liệu 422); 428 APPROVAL_REQUIRED ⇒ client hỏi PIN rồi gửi lại với `X-Approval-Token`; thao tác tiền dùng `Idempotency-Key`.
- Mỗi câu `t('...')` mới phải có bản tiếng Anh trong `packages/shared/src/i18n/en/*.ts` (phần riêng ngành ở `en/water.ts`); `tests/i18n-coverage.test.ts` kiểm tra. Tour hướng dẫn dịch ở `apps/web/src/onboarding/i18n.en.ts`.
- `tests/industry-words.test.ts` chặn chữ ngành khác còn sót (khi làm app mới từ khuôn này, sửa danh sách từ cấm cho đúng ngành).
- Không đưa dữ liệu khách/thật vào test; dữ liệu thử ở `.devdata/` (gitignore). Dữ liệu mẫu đánh dấu **(mẫu)**.
- Giữ `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md` và ô đồng ý ở Thiết lập lần đầu.
