# 01 · Mô tả sản phẩm — HOLO Water

## Đối tượng

Đại lý nước uống quy mô nhỏ và vừa: giao nước bình 19L/20L (bình có vỏ phải thu hồi, khách đặt cọc vỏ), nước đóng chai theo lốc, thùng cho hộ gia đình, văn phòng, công ty, quán ăn và đại lý cấp dưới. Phần lớn khách nhận nước **định kỳ** (mỗi tuần, cứ vài ngày, các ngày trong tuần), tài xế đi giao theo **tuyến**, thu vỏ rỗng và tiền tại chỗ hoặc ghi nợ trả cuối tháng.

## Vấn đề cần giải quyết

| Vấn đề thực tế | Cách HOLO Water xử lý |
|---|---|
| Khách giao định kỳ, nhớ lịch bằng sổ tay, quên giao hoặc giao trùng | Lịch giao theo chu kỳ ngày hoặc theo thứ cho từng điểm giao; mỗi ngày xem danh sách đến hạn, xác nhận rồi mới tạo đơn; mỗi lịch chỉ tạo một đơn mỗi ngày |
| Khách về quê, văn phòng nghỉ Tết, khách còn nước | Khách nghỉ lịch theo khoảng ngày; bỏ qua một lần kèm lý do |
| Tài xế đi nhiều điểm, khó biết chở bao nhiêu bình, thu bao nhiêu tiền | Tuyến và thứ tự điểm giao; chuyến giao gom đơn theo tuyến, tự tính số bình đầy xuất lên xe, in phiếu chuyến |
| Vỏ bình thất lạc, không biết khách nào đang giữ bao nhiêu vỏ | Sổ vỏ theo từng khách và loại bình: giao bình đầy, thu vỏ rỗng, đổi bình hỏng, cọc, trả cọc, mất vỏ; khách nợ vỏ = giữ nhiều hơn số đã cọc |
| Tiền cọc vỏ ghi lẫn với tiền nước | Cọc vỏ ghi riêng (không phải doanh thu), trả cọc theo giá cọc bình quân, tiền cọc tiền mặt tính vào két ca |
| Xe về, tiền và vỏ không khớp | Đối soát cuối chuyến: bình đầy mang về, vỏ rỗng, vỏ hỏng, tiền nộp so với ghi nhận; lệch phải ghi lý do |
| Văn phòng trả tiền cuối tháng | Đơn ghi công nợ, hạn thanh toán theo số ngày, nợ quá hạn, đối chiếu công nợ in cho khách |
| Bán chịu quá tay | Hạn mức nợ, chặn bán khi có nợ quá hạn; danh sách đến hạn cảnh báo, quản lý duyệt PIN mới tạo đơn |

## Phạm vi bản 0.1

- Tuyến giao, điểm giao xếp theo thứ tự trên tuyến.
- Lịch giao định kỳ; tạo đơn theo lịch có xác nhận; nghỉ lịch, bỏ qua một lần.
- Chuyến giao, phân tài xế, xuất bình đầy, đối soát cuối chuyến.
- Phiếu giao: thu vỏ rỗng, đổi bình hỏng, cọc thêm, thu tiền tại chỗ; giao thiếu, khách vắng.
- Vỏ bình: cọc, trả cọc, mất vỏ, điều chỉnh có duyệt; kho vỏ rỗng, vỏ hỏng; mua vỏ, trả vỏ nhà cung cấp, hủy vỏ hỏng, kiểm kê vỏ.
- Quy đổi đơn vị (chai, lốc, thùng), giá theo nhóm khách (hộ gia đình, văn phòng/công ty, đại lý).
- Công nợ khách theo điểm giao; công nợ nhà cung cấp; nhập hàng, kho, ca làm việc.
- Báo cáo doanh thu, nợ đến hạn, theo tuyến, đối soát chuyến, hao hụt vỏ, khách nợ vỏ; xuất Excel.
- Vai trò: Chủ cửa hàng, Quản lý, Bán hàng/thu ngân, Thủ kho - điều phối, Kế toán.

## Ngoài phạm vi 0.1

Ứng dụng riêng cho tài xế (hiện dùng trình duyệt điện thoại ở chế độ máy chủ), định vị xe, tối ưu lộ trình, nhắn tin nhắc khách, nhiều kho/chi nhánh, hóa đơn điện tử (xem ADR 0005), cổng đặt nước cho khách.
