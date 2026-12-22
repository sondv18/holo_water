# HOLO Water

Phần mềm quản lý **đại lý nước uống** (nước bình 19L/20L có vỏ phải thu hồi, nước đóng chai, nước khoáng), dùng theo một trong hai cách:

- **Cài trên một máy Windows** tại cửa hàng: không cần Internet, dữ liệu nằm trên máy của bạn.
- **Cài lên máy chủ (VPS)**: chủ, kế toán, điều phối, tài xế vào bằng trình duyệt từ bất cứ đâu, kể cả điện thoại.

Phần mềm tự do, giấy phép **GPL-3.0-or-later**, dùng miễn phí.

## Tính năng chính (bản 0.1)

- **Lịch giao định kỳ**: mỗi điểm giao một lịch theo chu kỳ ngày (cứ 3 ngày, 7 ngày) hoặc theo thứ (thứ 2 đến thứ 6). Mỗi ngày xem danh sách đến hạn, chọn rồi **xác nhận tạo đơn**; khách vượt hạn mức hoặc có nợ quá hạn được cảnh báo. Khách nghỉ lịch (về quê, nghỉ Tết), bỏ qua một lần kèm lý do; không tạo trùng trong ngày.
- **Tuyến và chuyến giao**: điểm giao xếp vào tuyến theo thứ tự. Lập chuyến cho một tài xế từ các đơn chờ giao, số bình đầy xuất lên xe tự tính, in phiếu chuyến.
- **Vỏ bình và tiền cọc**: đánh dấu bình có vỏ, tiền cọc và giá vỏ. Mỗi lần giao ghi số vỏ rỗng thu về, đổi bình hỏng, cọc thêm. Theo dõi vỏ khách đang giữ, đã cọc, **nợ vỏ** (giữ nhiều hơn số đã cọc); trả cọc, báo mất vỏ (tính tiền vào công nợ), điều chỉnh cần quản lý duyệt. Kho vỏ: vỏ rỗng, vỏ hỏng, mua thêm vỏ, trả nhà cung cấp, hủy vỏ hỏng, kiểm kê vỏ.
- **Thu tiền tại chỗ hoặc ghi nợ tháng**: đơn giao ghi nợ khách, tiền thu khi giao trừ nợ. Văn phòng, công ty trả cuối tháng theo hạn thanh toán.
- **Đối soát cuối chuyến**: đếm bình đầy mang về, vỏ rỗng, vỏ hỏng và tiền tài xế nộp; lệch phải ghi lý do. Tiền vào ca đang mở, vỏ vào kho theo số đếm, bình đầy thiếu trừ tồn.
- **Giao thiếu, khách vắng**: xác nhận số thực giao, phần thiếu chờ lần sau hoặc hủy phần chưa giao; khách vắng thì hủy phiếu giao.
- **Quy đổi đơn vị**: chai, lốc 6, thùng 24; giá theo từng đơn vị bán, tồn quy về đơn vị gốc.
- **Giá theo nhóm khách**: hộ gia đình/khách lẻ, văn phòng/công ty, đại lý; sửa giá tay cần quản lý duyệt PIN.
- **Công nợ khách theo điểm giao**: hạn mức nợ, hạn thanh toán, chặn bán khi vượt hạn mức hoặc có nợ quá hạn, thu nợ từng phần, biên bản đối chiếu công nợ.
- **Công nợ nhà cung cấp**, nhập hàng, giá vốn bình quân, kiểm kê, xuất hủy, thẻ kho. Ca làm việc, đối chiếu két (gồm cọc vỏ, tiền chuyến).
- Vai trò Chủ cửa hàng / Quản lý / Bán hàng-thu ngân / Thủ kho - điều phối / Kế toán; nhật ký ai sửa, hủy, giảm giá, duyệt.
- Báo cáo doanh thu, lãi gộp, nợ đến hạn, theo điểm giao, **theo tuyến**, **đối soát chuyến**, **hao hụt vỏ**, **khách nợ vỏ**; xuất Excel/CSV.
- In hóa đơn 58/80 mm, phiếu giao A4 (có vỏ thu, tiền thu), phiếu chuyến, báo giá, biên bản đối chiếu; sao lưu tự động, mã hóa tùy chọn.

## Cài đặt (người dùng)

Tải tại [trang Releases](https://github.com/sondv18/holo_water/releases): `WaterHoloAI-<phiên bản>-Setup.exe` (cài cho người dùng hiện tại, không cần quyền Administrator) hoặc bản `portable.zip` (giải nén và chạy `WaterHoloAI.exe`). Yêu cầu Windows 10/11 64-bit có Microsoft Edge. Xem [hướng dẫn nhanh](docs/user-guide/HUONG-DAN-NHANH.txt).

## Cài lên máy chủ (VPS)

Một lệnh trên VPS Ubuntu/Debian (Docker + HTTPS tự động):

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_water/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Chi tiết: [Cài HOLO Water lên máy chủ](docs/user-guide/cai-dat-may-chu-vps.md). Image: `ghcr.io/sondv18/holo_water`.

## Phát triển

Mã nguồn: https://github.com/sondv18/holo_water

Yêu cầu: Node.js ≥ 26 (dùng `node:sqlite`), pnpm 10, Windows để build launcher.

```powershell
pnpm install
TZ=UTC pnpm test     # kiểm thử (vitest): nghiệm thu khuôn gốc + quy tắc BR-01…BR-46 (tests/water*.test.ts)
pnpm typecheck
pnpm build           # build web (Vite) + bundle server (esbuild)
pnpm package         # đóng gói release/ (launcher C#, runtime Node, portable zip, Setup.exe nếu có NSIS)
```

Chạy thử khi phát triển: `pnpm --filter @water/server dev` (cổng 48280, dữ liệu theo `WA_DATA_DIR`) và `pnpm --filter @water/web dev` (Vite proxy `/api`).

Cấu trúc:

| Thư mục | Nội dung |
|---|---|
| `apps/server` | Fastify + node:sqlite, nghiệp vụ trong `src/application` (nghề nước: `water.ts`, `schedules.ts`, `trips.ts`, `shells.ts`), HTTP trong `src/http` |
| `apps/web` | React + Vite + Tailwind, màn bán hàng tại `src/pages/pos` |
| `packages/shared` | Tiền tệ số nguyên, VietQR, mã vạch, phân quyền, schema zod, hàm thuần lịch giao, vỏ, đối soát (`water.ts`) |
| `launcher` | Launcher C# .NET Framework 4.8 (khay hệ thống, chạy server ẩn, mở Edge `--app`) |
| `installer` | Script NSIS |
| `docs` | Mô tả sản phẩm, đặc tả (mã BR), kế hoạch, kiến trúc, ADR, hướng dẫn |

## Giấy phép

Copyright © HOLO Water contributors. Phát hành theo [GNU GPL v3 hoặc mới hơn](LICENSE). Phần mềm cung cấp **nguyên trạng**, không bảo hành. Các thành phần bên thứ ba giữ giấy phép riêng (xem `THIRD_PARTY_LICENSES.txt` trong bản phát hành).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Water được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
