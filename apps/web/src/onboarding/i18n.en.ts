// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/.
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Bấm Xem để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin cửa hàng': 'Fill in store details',
  'Nhập hàng vào kho': 'Receive stock',
  'Bán đơn hàng đầu tiên': 'Make your first sale',
  'In hóa đơn': 'Print a receipt',
  // Tour: Chào mừng
  'Làm quen menu, màn bán hàng và danh sách việc cần làm.': 'Get to know the menu, the sales screen and the to-do list.',
  'Hướng dẫn sẽ đi lần lượt qua các màn chính. Bấm Tiếp để xem, Bỏ qua để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'The guide walks you through the main screens in order. Click "Next" to continue or "Skip" to stop; reopen it and continue any time from the Guide page.',
  'Menu chính': 'Main menu',
  'Màn bán hàng (F1)': 'Sales screen (F1)',
  'Bấm đây hoặc phím F1 ở bất kỳ đâu để vào màn bán hàng.': 'Click here or press F1 anywhere to open the sales screen.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu cửa hàng). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off as you complete them (based on your store data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner runs the guide from the current screen to the end, or for that screen only. The Guide page in the menu lets you replay everything or continue where you left off.',
  // Tour: Bán hàng
  'Bán hàng': 'Sales',
  'Tìm hàng, chọn khách, nhiều đơn cùng lúc, thanh toán và in lại.': 'Find products, pick customers, handle several orders, check out and reprint.',
  'Mở ca trước khi bán': 'Open a shift before selling',
  'Nhập tiền mặt đang có trong két rồi bấm Mở ca. Hướng dẫn sẽ tự đi tiếp khi ca đã mở.':
    'Enter the cash currently in the drawer and click "Open shift". The guide continues once the shift is open.',
  'Tìm hàng (F3)': 'Find products (F3)',
  'Quét mã vạch hoặc gõ tên, mã hàng (không cần dấu) rồi Enter để thêm vào đơn. Phím F3 đưa con trỏ về ô này.':
    'Scan a barcode or type a name or SKU (accents optional), then press Enter to add it. F3 jumps back to this box.',
  'Nhiều đơn cùng lúc (F2)': 'Several orders at once (F2)',
  'Mỗi tab là một đơn đang bán dở. F2 tạo đơn mới, Ctrl+Tab chuyển đơn: khách chưa trả xong vẫn phục vụ được khách khác.':
    'Each tab is an open order. F2 starts a new one and Ctrl+Tab switches between them, so you can serve another customer while one is still paying.',
  'Giỏ hàng': 'Cart',
  'Sửa số lượng (+/-), bấm vào đơn giá để giảm giá hoặc sửa giá dòng. Mũi tên ↑↓ chọn dòng, Delete xóa dòng.':
    'Change quantities (+/-) and click a unit price to discount or change it. ↑↓ select a line, Delete removes it.',
  'Chọn khách (F4)': 'Pick a customer (F4)',
  'Tổng tiền và giảm giá đơn (F8)': 'Total and order discount (F8)',
  'Kiểm tra số tiền khách cần trả. F8 giảm giá cả đơn; vượt hạn mức sẽ cần quản lý nhập PIN.':
    'Check the amount due. F8 discounts the whole order; going over your limit needs a manager PIN.',
  'Thanh toán (F9)': 'Check out (F9)',
  'In lại đơn trước (F10)': 'Reprint last receipt (F10)',
  'Khách cần thêm một bản hóa đơn? Bấm đây hoặc F10.': 'Customer needs another copy? Click here or press F10.',
  'Phím tắt': 'Keyboard shortcuts',
  'Các phím tắt luôn hiện ở đây. Thuộc vài phím là bán nhanh hơn nhiều.': 'Shortcuts are always shown here. Learning a few makes selling much faster.',
  // Tour: Sản phẩm
  'Sản phẩm': 'Products',
  'Thêm sản phẩm, đơn vị quy đổi, mã vạch, nhập từ Excel.': 'Add products, conversion units, barcodes, import from Excel.',
  'Sản phẩm, danh mục, đơn vị': 'Products, categories, units',
  'Tìm và lọc': 'Search and filter',
  'Gõ tên (không dấu), mã hàng hoặc quét mã vạch; lọc theo danh mục, đang bán hoặc ngừng bán.':
    'Type a name (accents optional) or SKU, or scan a barcode; filter by category, active or inactive.',
  'Nhập nhiều sản phẩm từ Excel': 'Import many products from Excel',
  'Tải file mẫu, điền danh sách hàng, xem trước rồi nhập một lần.': 'Download the template, fill in your products, preview and import them in one go.',
  'Thêm sản phẩm': 'Add product',
  'Bấm Thêm sản phẩm để mở form. Hướng dẫn sẽ tự đi tiếp khi form hiện ra.': 'Click "Add product" to open the form. The guide continues once the form appears.',
  'Thông tin sản phẩm': 'Product details',
  // Tour: Kho
  'Nhập hàng và tồn kho': 'Receiving and stock',
  'Tạo phiếu nhập, xác nhận nhập kho, xem tồn và hàng sắp hết.': 'Create goods receipts, confirm them, check stock and items running out.',
  'Tạo phiếu nhập': 'New goods receipt',
  'Danh sách phiếu nhập': 'Goods receipts',
  'Phiếu nháp có thể sửa tiếp; phiếu đã nhập kho không sửa được, chỉ hủy (tồn kho được trả lại).':
    'Drafts can still be edited; confirmed receipts cannot, only cancelled (stock is reversed).',
  'Tồn kho': 'Stock',
  'Số mặt hàng, giá trị tồn theo giá vốn và số hàng đã hết hoặc âm.': 'Number of items, stock value at cost and items that are out or negative.',
  'Hàng sắp hết': 'Running low',
  'Đánh dấu Chỉ hàng hết / âm để biết cần nhập gì. Bấm vào một dòng để xem thẻ kho (lịch sử nhập, xuất).':
    'Tick "Only out / negative" to see what to reorder. Click a row to open its stock card (in/out history).',
  // Tour: Báo cáo
  'Báo cáo': 'Reports',
  'Các loại báo cáo': 'Report types',
  'Khoảng ngày và cách nhóm': 'Date range and grouping',
  'Chọn hôm nay, tuần, tháng hoặc khoảng tùy ý; nhóm theo ngày, sản phẩm, danh mục, thu ngân hoặc hình thức thanh toán.':
    'Choose today, this week, this month or any range; group by day, product, category, cashier or payment method.',
  'Số liệu tổng': 'Totals',
  'Doanh thu thuần, lãi gộp, bán ghi nợ và đơn hủy trong khoảng đã chọn.': 'Net revenue, gross profit, credit sales and voided orders in the selected range.',
  'Xuất Excel / CSV': 'Export to Excel / CSV',
  'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.': 'Download the report to send to your accountant or keep on file.',
  // Tour: Thông tin cửa hàng, In
  'Thông tin cửa hàng': 'Store details',
  'Tên, số điện thoại, địa chỉ in trên hóa đơn.': 'Name, phone and address printed on receipts.',
  'Lưu cài đặt': 'Save settings',
  'Bấm Lưu cài đặt sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click "Save settings" after editing. This task ticks itself off once a phone number or address is saved.',
  'Khổ giấy, in im lặng, in lại hóa đơn đã bán.': 'Paper width, silent printing, reprinting past receipts.',
  'Cài đặt in': 'Print settings',
  'Chọn khổ giấy 80 mm hoặc 58 mm. Bật In im lặng để in thẳng ra máy in mặc định, không hiện hộp thoại.':
    'Choose 80 mm or 58 mm paper. Turn on silent printing to print straight to the default printer without a dialog.',
  'In lại hóa đơn đã bán': 'Reprint past receipts',
  'Bấm vào một đơn để xem chi tiết và in lại. Ở màn bán hàng, F10 in lại đơn vừa bán.': 'Click an order to see it and print it again. On the sales screen, F10 reprints the last sale.',
  // Tour: Có gì mới
  'Có gì mới': "What's new",
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Tổng quan': 'Overview',
  'Cài đặt cửa hàng': 'Store settings',
  'Nhập hàng & kho': 'Receiving & stock',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
  // Nội dung riêng HOLO Water (đại lý nước uống)
  'Chào mừng đến HOLO Water': 'Welcome to HOLO Water',
  'Các màn được chia theo nhóm: Bán hàng, Hàng hóa & kho, Giao nước & vỏ bình, Quản trị. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Screens are grouped into Sales, Products & inventory, Water delivery & bottles and Administration. You only see the screens your account may use.',
  'Điền số điện thoại, địa chỉ, mã số thuế và lời chào cuối hóa đơn. Các thông tin này được in trên hóa đơn, phiếu giao hàng, phiếu chuyến và biên bản đối chiếu công nợ.':
    'Fill in the phone number, address, tax code and receipt footer. They are printed on receipts, delivery notes, trip sheets and debt statements.',
  'Thêm bình, chai, thùng; đánh dấu bình có vỏ, tiền cọc; nhập từ Excel.': 'Add jugs, bottles and cases; mark returnable jugs and deposits; import from Excel.',
  'Ba thẻ để quản lý danh sách sản phẩm, nhóm hàng (danh mục) và đơn vị tính (Bình, Chai, Lốc, Thùng...).':
    'Three tabs for products, categories and units (jug, bottle, pack, case...).',
  'Nhập tên, đơn vị cơ bản và giá lẻ, giá văn phòng, giá đại lý. Thêm đơn vị quy đổi (1 Thùng = 24 Chai). Bình 19L, 20L: bật Bình có vỏ phải thu hồi, nhập tiền cọc và giá vỏ. Bấm Lưu khi xong.':
    'Enter the name, base unit and retail, office and dealer prices. Add conversion units (1 case = 24 bottles). For 19 L or 20 L jugs, tick Returnable jug, then enter the deposit and the jug price. Click Save when done.',
  'Mỗi lần nhập nước từ nhà máy hoặc nhà phân phối tạo một phiếu: chọn hàng, số bình, số thùng, giá nhập rồi Xác nhận nhập kho. Giá vốn tự tính bình quân.':
    'Each delivery from the plant or distributor is one receipt: pick items, jugs or cases and cost, then "Confirm receipt". Average cost is calculated automatically.',
  'Tuyến, xe và tài xế': 'Routes, vehicles and drivers',
  'Tuyến, xe & tài xế': 'Routes, vehicles & drivers',
  'Chia khách theo tuyến giao, khai báo xe và tài xế.': 'Group customers into delivery routes; set up vehicles and drivers.',
  'Tuyến giao': 'Delivery routes',
  'Mỗi tuyến là một vòng giao quen thuộc (vd. Tuyến phường 1 - 3), có tài xế và xe mặc định. Điểm giao xếp vào tuyến theo thứ tự để lập chuyến nhanh.':
    'A route is a regular delivery round (e.g. Wards 1 to 3) with a default driver and vehicle. Sites are ordered along the route so trips are quick to plan.',
  'Xe giao hàng và tài xế': 'Delivery vehicles and drivers',
  'Thêm biển số, tên xe và tài xế. Mỗi chuyến giao gắn một tài xế; cuối chuyến đối soát bình, vỏ và tiền theo tài xế đó.':
    'Add plate numbers, vehicle names and drivers. Each trip has one driver; at the end of the trip jugs, empties and cash are reconciled with that driver.',
  'Khách hàng và công nợ': 'Customers and debts',
  'Khách hàng & công nợ': 'Customers & debts',
  'Nhóm giá, hạn mức nợ, hạn thanh toán, thu nợ, đối chiếu công nợ.': 'Price groups, credit limits, payment terms, collections, debt statements.',
  'Thêm khách': 'Add customer',
  'Chọn nhóm khách (hộ gia đình, văn phòng/công ty, đại lý) để áp giá, đặt hạn mức nợ và số ngày được nợ (văn phòng thường ghi nợ cả tháng).':
    'Pick a customer group (household, office/company, dealer) to apply its prices, and set a credit limit and payment term (offices usually pay monthly).',
  'Tìm khách, lọc khách đang nợ': 'Find customers, filter debtors',
  'Gõ tên, số điện thoại hoặc mã khách. Đánh dấu Chỉ khách đang nợ để xem ai cần thu.':
    'Type a name, phone number or customer code. Tick "Only customers with debt" to see who to collect from.',
  'Mở một khách': 'Open a customer',
  'Bấm vào một khách để xem sổ công nợ, khoản quá hạn và công nợ tách theo từng điểm giao. Hướng dẫn tự đi tiếp khi chi tiết hiện ra.':
    'Click a customer to see the debt ledger, overdue amounts and debt split by site. The guide continues when the details appear.',
  'Đang nợ, quá hạn, hạn mức': 'Owed, overdue, credit limit',
  'Bên dưới chia theo sổ công nợ, khoản chưa trả, điểm giao, vỏ bình (đang giữ, đã cọc, nợ vỏ) và lịch sử mua. Nút Thu nợ thu từng phần, Đối chiếu công nợ in biên bản cho khách ký.':
    'Below are tabs for the ledger, unpaid items, sites, jugs (held, deposited, owed) and purchase history. "Collect" takes partial payments; "Debt statement" prints a statement for the customer to sign.',
  'Điểm giao': 'Sites',
  'Mỗi khách nhiều điểm giao, xếp vào tuyến; doanh thu và công nợ tách riêng.': 'Several sites per customer, placed on routes, with revenue and debt kept separate.',
  'Thêm điểm giao': 'Add site',
  'Gắn điểm giao với khách (nhà riêng, văn phòng, chi nhánh), ghi địa chỉ, chọn tuyến và thứ tự trên tuyến. Lịch giao định kỳ đặt theo từng điểm giao.':
    'Link a site to a customer (home, office, branch), record the address, pick the route and the stop order. Recurring schedules are set per site.',
  'Tìm và lọc điểm giao': 'Find and filter sites',
  'Tìm theo tên, mã, địa chỉ, khách; lọc theo tuyến, điểm giao đang giao hoặc đã đóng.': 'Search by name, code, address or customer; filter by route, active or closed sites.',
  'Doanh thu và công nợ từng điểm giao': 'Revenue and debt per site',
  'Mỗi dòng cho biết đã bán bao nhiêu và còn nợ bao nhiêu ở điểm giao đó; in đối chiếu công nợ riêng cho từng điểm giao.':
    'Each row shows how much was sold and how much is still owed for that site; print a debt statement per site.',
  'Lịch giao định kỳ': 'Recurring schedules',
  'Khách nhận nước theo chu kỳ; mỗi ngày xác nhận rồi tạo đơn giao.': 'Customers get water on a cycle; each day you confirm, then create the delivery orders.',
  'Đến hạn giao và tất cả lịch': 'Due today and all schedules',
  'Thẻ Đến hạn giao liệt kê các điểm giao cần giao trong ngày theo lịch. Thẻ Tất cả lịch để thêm, sửa lịch, đặt khách nghỉ lịch.':
    'The Due tab lists the sites to deliver to on the day. The All schedules tab is for adding and editing schedules and pausing a customer.',
  'Chọn ngày và tuyến': 'Pick the date and route',
  'Đổi ngày để chuẩn bị trước cho ngày mai; lọc theo tuyến. Khách vượt hạn mức hoặc có nợ quá hạn không tự được chọn, cần xem lại.':
    'Change the date to prepare for tomorrow; filter by route. Customers over their credit limit or with overdue debt are not ticked automatically and need a review.',
  'Kiểm tra trước khi tạo đơn': 'Check before creating orders',
  'Bỏ chọn điểm nào không giao, hoặc bấm Bỏ qua lần này kèm lý do (khách còn nước, đi vắng). Mỗi lịch chỉ tạo đơn một lần mỗi ngày.':
    'Untick sites you will not serve, or click Skip this time with a reason (still has water, away). Each schedule creates at most one order per day.',
  'Xác nhận tạo đơn giao': 'Create delivery orders',
  'Tạo đơn giao cho các lịch đã chọn, gộp theo điểm giao, ghi nợ khách. Đơn chờ xếp vào chuyến giao; tiền thu khi giao sẽ trừ nợ.':
    'Creates delivery orders for the ticked schedules, one per site, charged to the customer account. Orders then wait to be put on a trip; cash collected at delivery reduces the debt.',
  'Chuyến giao': 'Trips',
  'Phân tài xế, xuất bình lên xe, đối soát bình, vỏ và tiền cuối chuyến.': 'Assign a driver, load full jugs, reconcile jugs, empties and cash at the end of the trip.',
  'Lập chuyến giao': 'Plan a trip',
  'Chọn tuyến, tài xế, xe rồi chọn các đơn chờ giao. Số bình đầy xuất lên xe tự tính theo đơn; in phiếu chuyến cho tài xế mang theo.':
    'Pick the route, driver and vehicle, then the orders to deliver. Full jugs to load are calculated from the orders; print the trip sheet for the driver.',
  'Chuyến đang chạy và đã đối soát': 'Running and reconciled trips',
  'Chuyến đang chạy là xe chưa về đối soát. Mỗi điểm giao trong chuyến được xác nhận giao, thu vỏ, thu tiền ngay trên phiếu giao.':
    'A running trip is a vehicle not yet back for reconciliation. Each stop is confirmed on its delivery note: delivered, empties collected, cash taken.',
  'Đối soát cuối chuyến': 'End-of-trip reconciliation',
  'Xe về: mở chuyến, thẻ Đối soát cuối chuyến. Đếm bình đầy mang về, vỏ rỗng, vỏ hỏng và tiền tài xế nộp; lệch phải ghi lý do. Tiền vào ca đang mở.':
    'When the vehicle is back, open the trip and its reconciliation tab. Count full jugs returned, empties, broken jugs and the cash handed in; any difference needs a reason. Cash goes into the open shift.',
  'Phiếu giao hàng': 'Delivery notes',
  'Xác nhận đã giao, thu vỏ rỗng, thu tiền tại chỗ, in phiếu cho khách ký.': 'Confirm delivery, collect empties and cash on the spot, print notes for signing.',
  'Theo dõi giao hàng': 'Track deliveries',
  'Đơn chờ giao, phiếu chờ giao, đã giao, đã hủy. Phiếu trong chuyến giao hiện số chuyến; một đơn có thể giao làm nhiều lần.':
    'Orders to deliver, planned notes, delivered, cancelled. Notes on a trip show the trip number; one order can be delivered in several runs.',
  'Tìm phiếu, đơn': 'Find notes and orders',
  'Gõ số phiếu, số đơn, tên khách hoặc địa chỉ điểm giao.': 'Type a note number, order number, customer name or site address.',
  'Lập phiếu giao, xác nhận đã giao': 'Create a delivery note, confirm delivery',
  'Mở phiếu, bấm Xác nhận đã giao: ghi số thực giao, số vỏ rỗng thu về, bình hỏng đổi, cọc thêm và tiền thu tại chỗ (để 0 nếu ghi nợ tháng). In phiếu giao cho khách ký.':
    'Open a note and click "Confirm delivered": record the quantity delivered, empties collected, broken jugs exchanged, extra deposit and cash collected (0 if billed monthly). Print the note for the customer to sign.',
  'Vỏ bình': 'Jugs',
  'Vỏ trong kho, khách đang giữ, đã cọc, khách nợ vỏ; nhập, hủy, kiểm vỏ.': 'Jugs in stock, held by customers, deposited, owed; buy, dispose and count jugs.',
  'Tổng vỏ theo loại bình': 'Jugs by type',
  'Bình đầy và vỏ rỗng trong kho, vỏ hỏng chờ xử lý, vỏ khách đang giữ, đã cọc và số vỏ khách còn nợ (giữ nhiều hơn số đã cọc).':
    'Full jugs and empties in stock, broken jugs waiting, jugs held by customers, deposited, and jugs still owed (held beyond the deposit).',
  'Khách nợ vỏ và sổ vỏ': 'Jugs owed and jug ledger',
  'Danh sách khách đang nợ vỏ để nhắc thu; sổ vỏ ghi mọi lần giao, thu vỏ, đổi bình hỏng, cọc, trả cọc, mất vỏ, kiểm kê, ai làm và lúc nào.':
    'Customers who owe jugs, to remind them; the ledger records every delivery, collection, broken jug exchange, deposit, refund, lost jug and count, with who and when.',
  'Chọn khách là tự áp đúng bảng giá (lẻ, văn phòng, đại lý), gắn điểm giao và cho ghi nợ. Không chọn = khách lẻ.':
    'Picking a customer applies the right price list (retail, office, dealer), links a site and allows selling on credit. None = walk-in customer.',
  'Lấy tại cửa hàng hay giao tận nơi': 'Pick up or deliver',
  'Chọn Giao tận nơi và điểm giao để đơn chờ xếp vào chuyến giao; tồn kho trừ khi xác nhận phiếu giao.':
    'Choose "Deliver" and a site so the order waits for a trip; stock is reduced when the delivery note is confirmed.',
  'Tiền mặt (tự tính tiền thừa), chuyển khoản VietQR, thẻ, kết hợp hoặc ghi nợ theo điểm giao. Thanh toán xong hóa đơn được in.':
    'Cash (change is calculated), VietQR transfer, card, split payment or credit per site. The receipt prints after payment.',
  'Doanh thu, nợ đến hạn, theo tuyến, đối soát chuyến, hao hụt vỏ; xuất Excel.': 'Revenue, debts due, by route, trip reconciliation, jug losses; export to Excel.',
  'Doanh thu và lãi gộp, công nợ khách hàng, nợ đến hạn, doanh thu điểm giao, theo tuyến, đối soát chuyến, hao hụt vỏ, khách nợ vỏ, đơn hủy.':
    'Revenue and gross profit, customer debts, debts due, revenue per site, by route, trip reconciliation, jug losses, jugs owed, voided orders.',
  'Thêm sản phẩm và đơn vị quy đổi': 'Add products and conversion units',
  'Thêm khách và điểm giao': 'Add a customer and a site',
  'Đặt lịch giao định kỳ': 'Set up a recurring schedule',
  'Lập chuyến giao đầu tiên': 'Plan the first trip',
  'Đi lần lượt qua các màn chính, từ chuẩn bị cửa hàng, hàng hóa, khách và điểm giao tới lịch giao, chuyến giao, vỏ bình và báo cáo.':
    'Walk through the main screens: store setup, products, customers and sites, schedules, trips, jugs and reports.',
};

export default en;
