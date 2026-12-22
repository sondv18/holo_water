// SPDX-License-Identifier: GPL-3.0-or-later
// Chạy thử: thiết lập cửa hàng mẫu (có dữ liệu mẫu) trên server đang chạy ở máy này.
// Mật khẩu, PIN chủ cửa hàng lấy từ biến môi trường, không có giá trị mặc định, không in ra.
//   WA_DEV_URL=http://127.0.0.1:48280 WA_DEV_OWNER_USER=chu WA_DEV_OWNER_PASSWORD=... WA_DEV_OWNER_PIN=... node scripts/dev-sample.mjs
const url = (process.env.WA_DEV_URL ?? 'http://127.0.0.1:48280').replace(/\/$/, '');
const user = process.env.WA_DEV_OWNER_USER ?? 'chu';
const password = process.env.WA_DEV_OWNER_PASSWORD;
const pin = process.env.WA_DEV_OWNER_PIN;
if (!password || password.length < 8 || !pin || !/^\d{4,6}$/.test(pin)) {
  console.error('Cần WA_DEV_OWNER_PASSWORD (>= 8 ký tự) và WA_DEV_OWNER_PIN (4-6 số).');
  process.exit(1);
}
const st = await (await fetch(`${url}/api/v1/setup/status`)).json();
if (st.setup) {
  console.log('Cửa hàng đã thiết lập, bỏ qua.');
  process.exit(0);
}
const res = await fetch(`${url}/api/v1/setup`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: url },
  body: JSON.stringify({
    storeName: 'Đại lý nước mẫu',
    storePhone: '0900000000',
    storeAddress: 'Địa chỉ mẫu',
    adminUsername: user,
    adminFullName: 'Chủ cửa hàng mẫu',
    adminPassword: password,
    adminPin: pin,
    sampleData: true,
    setupToken: process.env.WA_SETUP_TOKEN,
  }),
});
if (!res.ok) {
  console.error('Thiết lập lỗi:', res.status, await res.text());
  process.exit(1);
}
console.log(`Đã thiết lập cửa hàng mẫu, tài khoản ${user}.`);
