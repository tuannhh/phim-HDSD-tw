// Che thông tin trên phim (vùng `blur` trong storyboard): TW chọn loại cần che trên form phim, AI đặt vùng che đúng lựa chọn.
// Dữ liệu quay phim HDSD là dữ liệu demo, nên chỉ che phần đủ để không đọc được (email: phần tên; số điện thoại: 4 số cuối).
// Phim giới thiệu tính năng mới (quy tắc truyền thông): che MỌI thông tin định danh cá nhân/tổ chức, kể cả dữ liệu giả lập
// → thêm loại "identity", mặc định bật cho phim tính năng, tắt cho phim HDSD (phim HDSD cũ không bị nhắc che lại).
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
  { key: 'identity', label: 'Tên khách hàng, MST, địa chỉ, biển số xe', hint: 'thông tin định danh cá nhân, tổ chức',
    rule: 'thông tin định danh khách hàng/đối tác: tên khách hàng (cá nhân hoặc công ty, tổ chức) trong dữ liệu, mã số thuế, địa chỉ, biển số xe: che cả chuỗi. Không che tên tính năng, menu, nút, tiêu đề cột.' },
];

/** loại che chỉ bật sẵn ở phim giới thiệu tính năng mới */
const OFF_FOR_HDSD = new Set(['identity']);

/** mặc định theo loại phim: phim tính năng che mọi loại; phim HDSD che mọi loại trừ thông tin định danh khác (theo cách che một phần ở trên) */
export const maskDefault = (kind = 'hdsd') => Object.freeze(Object.fromEntries(MASKS.map((m) => [m.key, kind === 'tinh-nang' || !OFF_FOR_HDSD.has(m.key)])));
export const MASK_DEFAULT = maskDefault('hdsd');

/** chuẩn hoá lựa chọn che: { face: bool, … } — khoá lạ bị bỏ, thiếu khoá lấy mặc định của loại phim */
export const cleanMask = (v, kind = 'hdsd') => { const d = maskDefault(kind); return Object.fromEntries(MASKS.map((m) => [m.key, typeof v?.[m.key] === 'boolean' ? v[m.key] : d[m.key]])); };

/** lựa chọn che của một phim (phim cũ chưa có lựa chọn = mặc định) */
export const maskOf = (film) => cleanMask(film?.options?.mask, film?.kind);

/** dấu nhận biết lựa chọn che, để biết vùng che trong storyboard có còn theo đúng lựa chọn hiện tại không */
export const maskKey = (mask) => MASKS.filter((m) => mask[m.key]).map((m) => m.key).join(',') || 'none';

/** lời dặn AI khi lập kế hoạch hình / sửa phim */
export function maskRules(mask) {
  const on = MASKS.filter((m) => mask[m.key]);
  if (!on.length) return 'Che thông tin: TW chọn KHÔNG che gì (dữ liệu quay là dữ liệu demo). Để "blur": [].';
  return [
    mask.identity
      ? 'Che thông tin (lựa chọn của TW trên form phim; che cả dữ liệu giả lập, chỉ che đúng các loại dưới đây, loại khác KHÔNG che):'
      : 'Che thông tin (lựa chọn của TW trên form phim; dữ liệu quay là dữ liệu demo nên chỉ che đúng các loại dưới đây, loại khác KHÔNG che, kể cả tên người):',
    ...on.map((m) => `- ${m.rule}`),
  ].join('\n');
}
