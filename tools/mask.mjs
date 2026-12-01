// Che thông tin trên phim (vùng `blur` trong storyboard): TW chọn loại cần che trên form phim, AI đặt vùng che đúng lựa chọn.
// Dữ liệu quay phim HDSD là dữ liệu demo, nên chỉ che phần đủ để không đọc được (email: phần tên; số điện thoại: 4 số cuối).
// Dùng chung cho máy chủ (lời dặn AI, kiểm tra form) và giao diện (ô chọn) — không phụ thuộc thư viện nào.

export const MASKS = [
  { key: 'face', label: 'Ảnh mặt người', hint: 'ảnh đại diện, ảnh chân dung, khung camera',
    rule: 'ảnh có mặt người (ảnh đại diện, ảnh chân dung, khung camera): che cả ảnh. Ảnh đại diện chỉ là chữ cái viết tắt hoặc biểu tượng mặc định thì không che.' },
  { key: 'email', label: 'Email', hint: 'chỉ che phần tên trước @',
    rule: 'địa chỉ email: CHỈ che phần tên trước "@" (với nguyenvana@misa.com.vn, ô che phủ đúng chữ "nguyenvana", phần "@misa.com.vn" vẫn đọc được).' },
  { key: 'phone', label: 'Số điện thoại', hint: 'chỉ che 4 số cuối',
    rule: 'số điện thoại: CHỈ che 4 chữ số cuối (ô che phủ đúng 4 số cuối, các số đầu vẫn đọc được).' },
  { key: 'password', label: 'Mật khẩu, mã OTP', hint: 'mật khẩu hiện rõ chữ, mã xác thực',
    rule: 'mật khẩu hiện rõ chữ (kể cả mật khẩu ứng dụng vừa tạo), mã OTP, mã xác thực, khoá bí mật: che cả chuỗi. Ô mật khẩu chỉ hiện dấu chấm thì không cần che.' },
  { key: 'account', label: 'Số tài khoản, số thẻ, CCCD, mã QR', hint: 'chỉ che 4 số cuối; mã QR che cả mã',
    rule: 'số tài khoản ngân hàng, số thẻ, số CCCD: CHỈ che 4 chữ số cuối; mã QR: che cả mã.' },
];

/** mặc định: che mọi loại (theo cách che một phần ở trên) */
export const MASK_DEFAULT = Object.freeze(Object.fromEntries(MASKS.map((m) => [m.key, true])));

/** chuẩn hoá lựa chọn che: { face: bool, … } — khoá lạ bị bỏ, thiếu khoá lấy mặc định */
export const cleanMask = (v) => Object.fromEntries(MASKS.map((m) => [m.key, typeof v?.[m.key] === 'boolean' ? v[m.key] : MASK_DEFAULT[m.key]]));

/** lựa chọn che của một phim (phim cũ chưa có lựa chọn = mặc định) */
export const maskOf = (film) => cleanMask(film?.options?.mask);

/** dấu nhận biết lựa chọn che, để biết vùng che trong storyboard có còn theo đúng lựa chọn hiện tại không */
export const maskKey = (mask) => MASKS.filter((m) => mask[m.key]).map((m) => m.key).join(',') || 'none';

/** lời dặn AI khi lập kế hoạch hình / sửa phim */
export function maskRules(mask) {
  const on = MASKS.filter((m) => mask[m.key]);
  if (!on.length) return 'Che thông tin: TW chọn KHÔNG che gì (dữ liệu quay là dữ liệu demo). Để "blur": [].';
  return [
    'Che thông tin (lựa chọn của TW trên form phim; dữ liệu quay là dữ liệu demo nên chỉ che đúng các loại dưới đây, loại khác KHÔNG che, kể cả tên người):',
    ...on.map((m) => `- ${m.rule}`),
  ].join('\n');
}
