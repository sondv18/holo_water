# 03 · Kế hoạch xây dựng — HOLO Water

Nguyên tắc:
- **Dựng từ khuôn HOLO Building** (`holo_building`): giữ đăng nhập, phân quyền, ca, kho, in ấn, sao lưu, i18n, giao diện, hướng dẫn, launcher Windows, bộ cài, Docker, CI, quy đổi đơn vị, giá nhóm khách, giao hàng, công nợ theo điểm giao, công nợ nhà cung cấp. Bổ sung tuyến, lịch giao định kỳ, chuyến giao, vỏ bình và tiền cọc.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.** Quy tắc theo mã trong `02-dac-ta.md`, test đặt tên theo mã.
- Giấy phép & miễn trừ bắt buộc: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý ở Thiết lập lần đầu.
- Là khuôn cho HOLO Gas (bình gas có vỏ, cọc vỏ, giao định kỳ): phần lõi để ở `packages/shared/src/water.ts` và `money.ts`.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Water |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `WaterHoloAI` |
| Repo | GitHub `sondv18/holo_water` (thư mục máy `D:/ai_code/holo_water`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\WaterHoloAI\data` |
| Tiền tố biến môi trường | `WA_` (`WA_DATA_DIR`, `WA_WEB_DIR`, `WA_PORT`, `WA_MODE`…) |
| Khóa localStorage | `wa.` |
| Cookie phiên | `wasid` |
| Gói | `@water/shared`, `@water/web`, `@water/server` |
| Cổng mặc định | 48280 |
| Ảnh Docker | `ghcr.io/sondv18/holo_water` |

> Đã phát hành thì **không đổi tên kỹ thuật**.

## Giai đoạn 0 — Dựng khung ✔

- Sao chép khuôn, đổi tên theo bảng; icon giọt nước; màu chủ đạo xanh nước.
- Đơn vị mẫu ngành (Bình, Chai, Lốc, Thùng, Túi, Cái, Lít…), nhóm khách Hộ gia đình / Văn phòng / Đại lý, dữ liệu mẫu nước uống.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Lõi ngành → bản 0.1 ✔

| STT | Hạng mục | Mã |
|---|---|---|
| 1 | Quy đổi đơn vị, giá theo nhóm khách | BR-01…BR-04 |
| 2 | Giao hàng, trả hàng, công nợ, nhà cung cấp, ca (kế thừa khuôn) | BR-05…BR-22 |
| 3 | Xóa sản phẩm, chống gửi trùng, nhật ký, báo cáo | BR-23…BR-25, BR-28 |
| 4 | Thu tiền tại chỗ, giao thiếu, khách vắng | BR-26, BR-27 |
| 5 | Tuyến, điểm giao theo tuyến | BR-29 |
| 6 | Lịch giao định kỳ, tạo đơn có xác nhận, nghỉ lịch, bỏ qua | BR-30…BR-33 |
| 7 | Vỏ bình, cọc, trả cọc, đổi bình hỏng, mất vỏ, kho vỏ | BR-34…BR-40, BR-46 |
| 8 | Chuyến giao, đối soát cuối chuyến | BR-41…BR-45 |
| 9 | Báo cáo theo tuyến, đối soát chuyến, hao hụt vỏ, khách nợ vỏ; Tổng quan | BR-28 |

**Xong khi:** test BR qua với `TZ=UTC`, kiểm trên trình duyệt cổng 48280 với dữ liệu mẫu (sáng/tối, tiếng Anh).

## Giai đoạn 2 — Mở rộng (sau 0.1)

- Màn riêng cho tài xế trên điện thoại (danh sách điểm giao của chuyến, xác nhận nhanh từng điểm).
- Nhắc khách qua tin nhắn khi đến lịch; khách tự đặt nước.
- Tự gợi ý chu kỳ theo lượng dùng thực tế; dự báo số bình cần nhập.
- Nhiều kho, chi nhánh; giá riêng theo hợp đồng văn phòng.
- Thu cọc theo hợp đồng cho mượn máy nóng lạnh, cây nước.
