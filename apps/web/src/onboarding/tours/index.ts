// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Water. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. Kiểm thử tours.test.ts tự kiểm tra selector có trong mã nguồn.
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Water',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, màn bán hàng và danh sách việc cần làm.',
  routes: ['/'],
  steps: [
    {
      title: 'Chào mừng đến HOLO Water',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn chính. Bấm Tiếp để xem, Bỏ qua để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Các màn được chia theo nhóm: Bán hàng, Hàng hóa & kho, Giao nước & vỏ bình, Quản trị. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'nav-pos',
      device: 'desktop',
      optional: true, // thủ kho, kế toán không có quyền bán: không có nút này
      title: 'Màn bán hàng (F1)',
      body: 'Bấm đây hoặc phím F1 ở bất kỳ đâu để vào màn bán hàng.',
      side: 'bottom',
    },
    {
      target: 'onb-checklist',
      route: '/',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu cửa hàng). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const storeInfo: TourDef = {
  id: 'store-info',
  title: 'Thông tin cửa hàng',
  screen: 'Cài đặt cửa hàng',
  summary: 'Tên, số điện thoại, địa chỉ in trên hóa đơn.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-store',
      route: '/settings',
      title: 'Thông tin cửa hàng',
      body: 'Điền số điện thoại, địa chỉ, mã số thuế và lời chào cuối hóa đơn. Các thông tin này được in trên hóa đơn, phiếu giao hàng, phiếu chuyến và biên bản đối chiếu công nợ.',
      side: 'bottom',
    },
    {
      target: 'settings-save',
      title: 'Lưu cài đặt',
      body: 'Bấm Lưu cài đặt sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const products: TourDef = {
  id: 'products',
  title: 'Sản phẩm',
  screen: 'Sản phẩm',
  summary: 'Thêm bình, chai, thùng; đánh dấu bình có vỏ, tiền cọc; nhập từ Excel.',
  routes: ['/products'],
  perms: ['products.write'],
  steps: [
    {
      target: 'products-tabs',
      route: '/products',
      title: 'Sản phẩm, danh mục, đơn vị',
      body: 'Ba thẻ để quản lý danh sách sản phẩm, nhóm hàng (danh mục) và đơn vị tính (Bình, Chai, Lốc, Thùng...).',
      side: 'bottom',
    },
    {
      target: 'products-filter',
      title: 'Tìm và lọc',
      body: 'Gõ tên (không dấu), mã hàng hoặc quét mã vạch; lọc theo danh mục, đang bán hoặc ngừng bán.',
      side: 'bottom',
    },
    {
      target: 'products-import',
      title: 'Nhập nhiều sản phẩm từ Excel',
      body: 'Tải file mẫu, điền danh sách hàng, xem trước rồi nhập một lần.',
      side: 'bottom',
    },
    {
      target: 'products-add',
      title: 'Thêm sản phẩm',
      body: 'Bấm Thêm sản phẩm để mở form. Hướng dẫn sẽ tự đi tiếp khi form hiện ra.',
      side: 'bottom',
      advanceWhen: { appear: 'product-form' },
    },
    {
      target: 'product-form',
      optional: true,
      title: 'Thông tin sản phẩm',
      body: 'Nhập tên, đơn vị cơ bản và giá lẻ, giá văn phòng, giá đại lý. Thêm đơn vị quy đổi (1 Thùng = 24 Chai). Bình 19L, 20L: bật Bình có vỏ phải thu hồi, nhập tiền cọc và giá vỏ. Bấm Lưu khi xong.',
      side: 'top',
    },
  ],
};

const inventory: TourDef = {
  id: 'inventory',
  title: 'Nhập hàng và tồn kho',
  screen: 'Nhập hàng & kho',
  summary: 'Tạo phiếu nhập, xác nhận nhập kho, xem tồn và hàng sắp hết.',
  routes: ['/receipts', '/inventory'],
  perms: ['inventory.receive'],
  steps: [
    {
      target: 'receipts-new',
      route: '/receipts',
      title: 'Tạo phiếu nhập',
      body: 'Mỗi lần nhập nước từ nhà máy hoặc nhà phân phối tạo một phiếu: chọn hàng, số bình, số thùng, giá nhập rồi Xác nhận nhập kho. Giá vốn tự tính bình quân.',
      side: 'bottom',
    },
    {
      target: 'receipts-list',
      title: 'Danh sách phiếu nhập',
      body: 'Phiếu nháp có thể sửa tiếp; phiếu đã nhập kho không sửa được, chỉ hủy (tồn kho được trả lại).',
      side: 'top',
    },
    {
      target: 'inventory-stats',
      route: '/inventory',
      title: 'Tồn kho',
      body: 'Số mặt hàng, giá trị tồn theo giá vốn và số hàng đã hết hoặc âm.',
      side: 'bottom',
    },
    {
      target: 'inventory-filter',
      title: 'Hàng sắp hết',
      body: 'Đánh dấu Chỉ hàng hết / âm để biết cần nhập gì. Bấm vào một dòng để xem thẻ kho (lịch sử nhập, xuất).',
      side: 'bottom',
    },
  ],
};

const fleet: TourDef = {
  id: 'fleet',
  title: 'Tuyến, xe và tài xế',
  screen: 'Tuyến, xe & tài xế',
  summary: 'Chia khách theo tuyến giao, khai báo xe và tài xế.',
  routes: ['/fleet'],
  perms: ['fleet.manage'],
  steps: [
    {
      target: 'fleet-route-add',
      route: '/fleet',
      optional: true,
      title: 'Tuyến giao',
      body: 'Mỗi tuyến là một vòng giao quen thuộc (vd. Tuyến phường 1 - 3), có tài xế và xe mặc định. Điểm giao xếp vào tuyến theo thứ tự để lập chuyến nhanh.',
      side: 'bottom',
    },
    {
      target: 'fleet-cards',
      route: '/fleet',
      title: 'Xe giao hàng và tài xế',
      body: 'Thêm biển số, tên xe và tài xế. Mỗi chuyến giao gắn một tài xế; cuối chuyến đối soát bình, vỏ và tiền theo tài xế đó.',
      side: 'bottom',
    },
  ],
};

const customers: TourDef = {
  id: 'customers',
  title: 'Khách hàng và công nợ',
  screen: 'Khách hàng & công nợ',
  summary: 'Nhóm giá, hạn mức nợ, hạn thanh toán, thu nợ, đối chiếu công nợ.',
  routes: ['/customers'],
  perms: ['customers.read'],
  steps: [
    {
      target: 'customers-add',
      route: '/customers',
      optional: true,
      title: 'Thêm khách',
      body: 'Chọn nhóm khách (hộ gia đình, văn phòng/công ty, đại lý) để áp giá, đặt hạn mức nợ và số ngày được nợ (văn phòng thường ghi nợ cả tháng).',
      side: 'bottom',
    },
    {
      target: 'customers-filter',
      route: '/customers',
      title: 'Tìm khách, lọc khách đang nợ',
      body: 'Gõ tên, số điện thoại hoặc mã khách. Đánh dấu Chỉ khách đang nợ để xem ai cần thu.',
      side: 'bottom',
    },
    {
      target: 'customers-list',
      title: 'Mở một khách',
      body: 'Bấm vào một khách để xem sổ công nợ, khoản quá hạn và công nợ tách theo từng điểm giao. Hướng dẫn tự đi tiếp khi chi tiết hiện ra.',
      side: 'top',
      advanceWhen: { appear: 'customer-detail' },
    },
    {
      target: 'customer-detail',
      optional: true,
      title: 'Đang nợ, quá hạn, hạn mức',
      body: 'Bên dưới chia theo sổ công nợ, khoản chưa trả, điểm giao, vỏ bình (đang giữ, đã cọc, nợ vỏ) và lịch sử mua. Nút Thu nợ thu từng phần, Đối chiếu công nợ in biên bản cho khách ký.',
      side: 'bottom',
    },
  ],
};

const sites: TourDef = {
  id: 'sites',
  title: 'Điểm giao',
  screen: 'Điểm giao',
  summary: 'Mỗi khách nhiều điểm giao, xếp vào tuyến; doanh thu và công nợ tách riêng.',
  routes: ['/sites'],
  perms: ['customers.read'],
  steps: [
    {
      target: 'sites-add',
      route: '/sites',
      optional: true,
      title: 'Thêm điểm giao',
      body: 'Gắn điểm giao với khách (nhà riêng, văn phòng, chi nhánh), ghi địa chỉ, chọn tuyến và thứ tự trên tuyến. Lịch giao định kỳ đặt theo từng điểm giao.',
      side: 'bottom',
    },
    {
      target: 'sites-filter',
      route: '/sites',
      title: 'Tìm và lọc điểm giao',
      body: 'Tìm theo tên, mã, địa chỉ, khách; lọc theo tuyến, điểm giao đang giao hoặc đã đóng.',
      side: 'bottom',
    },
    {
      target: 'sites-list',
      title: 'Doanh thu và công nợ từng điểm giao',
      body: 'Mỗi dòng cho biết đã bán bao nhiêu và còn nợ bao nhiêu ở điểm giao đó; in đối chiếu công nợ riêng cho từng điểm giao.',
      side: 'top',
    },
  ],
};

const deliveries: TourDef = {
  id: 'deliveries',
  title: 'Phiếu giao hàng',
  screen: 'Phiếu giao hàng',
  summary: 'Xác nhận đã giao, thu vỏ rỗng, thu tiền tại chỗ, in phiếu cho khách ký.',
  routes: ['/deliveries'],
  perms: ['delivery.read'],
  steps: [
    {
      target: 'deliveries-tabs',
      route: '/deliveries',
      title: 'Theo dõi giao hàng',
      body: 'Đơn chờ giao, phiếu chờ giao, đã giao, đã hủy. Phiếu trong chuyến giao hiện số chuyến; một đơn có thể giao làm nhiều lần.',
      side: 'bottom',
    },
    {
      target: 'deliveries-search',
      title: 'Tìm phiếu, đơn',
      body: 'Gõ số phiếu, số đơn, tên khách hoặc địa chỉ điểm giao.',
      side: 'bottom',
    },
    {
      target: 'deliveries-list',
      title: 'Lập phiếu giao, xác nhận đã giao',
      body: 'Mở phiếu, bấm Xác nhận đã giao: ghi số thực giao, số vỏ rỗng thu về, bình hỏng đổi, cọc thêm và tiền thu tại chỗ (để 0 nếu ghi nợ tháng). In phiếu giao cho khách ký.',
      side: 'top',
    },
  ],
};

const sales: TourDef = {
  id: 'sales',
  title: 'Bán hàng',
  screen: 'Bán hàng',
  summary: 'Tìm hàng, chọn khách, nhiều đơn cùng lúc, thanh toán và in lại.',
  routes: ['/pos'],
  perms: ['sales.create'],
  steps: [
    {
      target: 'pos-open-shift',
      route: '/pos',
      optional: true,
      title: 'Mở ca trước khi bán',
      body: 'Nhập tiền mặt đang có trong két rồi bấm Mở ca. Hướng dẫn sẽ tự đi tiếp khi ca đã mở.',
      advanceWhen: { appear: 'pos-search' },
    },
    {
      target: 'pos-search',
      route: '/pos',
      title: 'Tìm hàng (F3)',
      body: 'Quét mã vạch hoặc gõ tên, mã hàng (không cần dấu) rồi Enter để thêm vào đơn. Phím F3 đưa con trỏ về ô này.',
      side: 'bottom',
    },
    {
      target: 'pos-drafts',
      title: 'Nhiều đơn cùng lúc (F2)',
      body: 'Mỗi tab là một đơn đang bán dở. F2 tạo đơn mới, Ctrl+Tab chuyển đơn: khách chưa trả xong vẫn phục vụ được khách khác.',
      side: 'bottom',
    },
    {
      target: 'pos-cart',
      title: 'Giỏ hàng',
      body: 'Sửa số lượng (+/-), bấm vào đơn giá để giảm giá hoặc sửa giá dòng. Mũi tên ↑↓ chọn dòng, Delete xóa dòng.',
      side: 'top',
    },
    {
      target: 'pos-customer',
      title: 'Chọn khách (F4)',
      body: 'Chọn khách là tự áp đúng bảng giá (lẻ, văn phòng, đại lý), gắn điểm giao và cho ghi nợ. Không chọn = khách lẻ.',
      side: 'left',
    },
    {
      target: 'pos-fulfillment',
      optional: true,
      title: 'Lấy tại cửa hàng hay giao tận nơi',
      body: 'Chọn Giao tận nơi và điểm giao để đơn chờ xếp vào chuyến giao; tồn kho trừ khi xác nhận phiếu giao.',
      side: 'left',
    },
    {
      target: 'pos-totals',
      title: 'Tổng tiền và giảm giá đơn (F8)',
      body: 'Kiểm tra số tiền khách cần trả. F8 giảm giá cả đơn; vượt hạn mức sẽ cần quản lý nhập PIN.',
      side: 'left',
    },
    {
      target: 'pos-pay',
      title: 'Thanh toán (F9)',
      body: 'Tiền mặt (tự tính tiền thừa), chuyển khoản VietQR, thẻ, kết hợp hoặc ghi nợ theo điểm giao. Thanh toán xong hóa đơn được in.',
      side: 'top',
    },
    {
      target: 'pos-reprint',
      title: 'In lại đơn trước (F10)',
      body: 'Khách cần thêm một bản hóa đơn? Bấm đây hoặc F10.',
      side: 'top',
    },
    {
      target: 'pos-shortcuts',
      device: 'desktop',
      title: 'Phím tắt',
      body: 'Các phím tắt luôn hiện ở đây. Thuộc vài phím là bán nhanh hơn nhiều.',
      side: 'top',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Doanh thu, nợ đến hạn, theo tuyến, đối soát chuyến, hao hụt vỏ; xuất Excel.',
  routes: ['/reports'],
  perms: ['reports.view'],
  steps: [
    {
      target: 'reports-tabs',
      route: '/reports',
      title: 'Các loại báo cáo',
      body: 'Doanh thu và lãi gộp, công nợ khách hàng, nợ đến hạn, doanh thu điểm giao, theo tuyến, đối soát chuyến, hao hụt vỏ, khách nợ vỏ, đơn hủy.',
      side: 'bottom',
    },
    {
      target: 'reports-filter',
      optional: true,
      title: 'Khoảng ngày và cách nhóm',
      body: 'Chọn hôm nay, tuần, tháng hoặc khoảng tùy ý; nhóm theo ngày, sản phẩm, danh mục, thu ngân hoặc hình thức thanh toán.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu tổng',
      body: 'Doanh thu thuần, lãi gộp, bán ghi nợ và đơn hủy trong khoảng đã chọn.',
      side: 'bottom',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel / CSV',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const printing: TourDef = {
  id: 'printing',
  title: 'In hóa đơn',
  summary: 'Khổ giấy, in im lặng, in lại hóa đơn đã bán.',
  routes: ['/sales'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-print',
      route: '/settings',
      title: 'Cài đặt in',
      body: 'Chọn khổ giấy 80 mm hoặc 58 mm. Bật In im lặng để in thẳng ra máy in mặc định, không hiện hộp thoại.',
      side: 'top',
    },
    {
      target: 'sales-list',
      route: '/sales',
      title: 'In lại hóa đơn đã bán',
      body: 'Bấm vào một đơn để xem chi tiết và in lại. Ở màn bán hàng, F10 in lại đơn vừa bán.',
      side: 'top',
    },
  ],
};

const schedules: TourDef = {
  id: 'schedules',
  title: 'Lịch giao định kỳ',
  screen: 'Lịch giao định kỳ',
  summary: 'Khách nhận nước theo chu kỳ; mỗi ngày xác nhận rồi tạo đơn giao.',
  routes: ['/schedules'],
  perms: ['delivery.read'],
  steps: [
    {
      target: 'schedules-tabs',
      route: '/schedules',
      title: 'Đến hạn giao và tất cả lịch',
      body: 'Thẻ Đến hạn giao liệt kê các điểm giao cần giao trong ngày theo lịch. Thẻ Tất cả lịch để thêm, sửa lịch, đặt khách nghỉ lịch.',
      side: 'bottom',
    },
    {
      target: 'schedules-due-filter',
      title: 'Chọn ngày và tuyến',
      body: 'Đổi ngày để chuẩn bị trước cho ngày mai; lọc theo tuyến. Khách vượt hạn mức hoặc có nợ quá hạn không tự được chọn, cần xem lại.',
      side: 'bottom',
    },
    {
      target: 'schedules-due-list',
      title: 'Kiểm tra trước khi tạo đơn',
      body: 'Bỏ chọn điểm nào không giao, hoặc bấm Bỏ qua lần này kèm lý do (khách còn nước, đi vắng). Mỗi lịch chỉ tạo đơn một lần mỗi ngày.',
      side: 'top',
    },
    {
      target: 'schedules-generate',
      optional: true,
      title: 'Xác nhận tạo đơn giao',
      body: 'Tạo đơn giao cho các lịch đã chọn, gộp theo điểm giao, ghi nợ khách. Đơn chờ xếp vào chuyến giao; tiền thu khi giao sẽ trừ nợ.',
      side: 'left',
    },
  ],
};

const trips: TourDef = {
  id: 'trips',
  title: 'Chuyến giao',
  screen: 'Chuyến giao',
  summary: 'Phân tài xế, xuất bình lên xe, đối soát bình, vỏ và tiền cuối chuyến.',
  routes: ['/trips'],
  perms: ['delivery.read'],
  steps: [
    {
      target: 'trips-add',
      route: '/trips',
      optional: true,
      title: 'Lập chuyến giao',
      body: 'Chọn tuyến, tài xế, xe rồi chọn các đơn chờ giao. Số bình đầy xuất lên xe tự tính theo đơn; in phiếu chuyến cho tài xế mang theo.',
      side: 'bottom',
    },
    {
      target: 'trips-tabs',
      route: '/trips',
      title: 'Chuyến đang chạy và đã đối soát',
      body: 'Chuyến đang chạy là xe chưa về đối soát. Mỗi điểm giao trong chuyến được xác nhận giao, thu vỏ, thu tiền ngay trên phiếu giao.',
      side: 'bottom',
    },
    {
      target: 'trips-list',
      title: 'Đối soát cuối chuyến',
      body: 'Xe về: mở chuyến, thẻ Đối soát cuối chuyến. Đếm bình đầy mang về, vỏ rỗng, vỏ hỏng và tiền tài xế nộp; lệch phải ghi lý do. Tiền vào ca đang mở.',
      side: 'top',
    },
  ],
};

const shells: TourDef = {
  id: 'shells',
  title: 'Vỏ bình',
  screen: 'Vỏ bình',
  summary: 'Vỏ trong kho, khách đang giữ, đã cọc, khách nợ vỏ; nhập, hủy, kiểm vỏ.',
  routes: ['/shells'],
  perms: ['delivery.read'],
  steps: [
    {
      target: 'shells-overview',
      route: '/shells',
      title: 'Tổng vỏ theo loại bình',
      body: 'Bình đầy và vỏ rỗng trong kho, vỏ hỏng chờ xử lý, vỏ khách đang giữ, đã cọc và số vỏ khách còn nợ (giữ nhiều hơn số đã cọc).',
      side: 'bottom',
    },
    {
      target: 'shells-tabs',
      title: 'Khách nợ vỏ và sổ vỏ',
      body: 'Danh sách khách đang nợ vỏ để nhắc thu; sổ vỏ ghi mọi lần giao, thu vỏ, đổi bình hỏng, cọc, trả cọc, mất vỏ, kiểm kê, ai làm và lúc nào.',
      side: 'bottom',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, storeInfo, products, inventory, fleet, customers, sites, schedules, sales, trips, deliveries, shells, reports, printing];

/**
 * Hành trình đầy đủ theo thứ tự nghiệp vụ đại lý nước: chuẩn bị cửa hàng → hàng hóa, bình có vỏ, giá →
 * nhập kho → tuyến, xe, tài xế → khách và điểm giao → lịch giao định kỳ → bán → chuyến giao → phiếu giao → vỏ bình → báo cáo.
 * Màn người dùng không có quyền thì tự bỏ qua (vd. thủ kho: Tổng quan → Nhập hàng → Tuyến → Khách → Điểm giao → Lịch → Chuyến → Giao → Vỏ).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ chuẩn bị cửa hàng, hàng hóa, khách và điểm giao tới lịch giao, chuyến giao, vỏ bình và báo cáo.',
  tourIds: ['welcome', 'store-info', 'products', 'inventory', 'fleet', 'customers', 'sites', 'schedules', 'sales', 'trips', 'deliveries', 'shells', 'reports'],
  autoStartRoles: ['admin'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ cửa hàng, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'store-info', title: 'Điền thông tin cửa hàng', tourId: 'store-info', fact: 'storeInfo' },
  { id: 'first-product', title: 'Thêm sản phẩm và đơn vị quy đổi', tourId: 'products', fact: 'hasProduct' },
  { id: 'stock', title: 'Nhập hàng vào kho', tourId: 'inventory', fact: 'hasReceipt' },
  { id: 'first-site', title: 'Thêm khách và điểm giao', tourId: 'sites', fact: 'hasSite' },
  { id: 'first-schedule', title: 'Đặt lịch giao định kỳ', tourId: 'schedules', fact: 'hasSchedule' },
  { id: 'first-trip', title: 'Lập chuyến giao đầu tiên', tourId: 'trips', fact: 'hasTrip' },
];

/** Quyền cần có để thấy checklist người mới (chủ cửa hàng). */
export const CHECKLIST_PERM = 'settings.manage';
