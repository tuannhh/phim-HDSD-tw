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
  { key: 'identity', label: 'Tên cá nhân, MST, biển số xe', hint: 'tên khách hàng/đối tác là cá nhân, mã số thuế, biển số xe',
    rule: 'thông tin định danh cá nhân trong dữ liệu: tên khách hàng/đối tác là cá nhân, mã số thuế, biển số xe: che cả chuỗi. Không che tên tính năng, menu, nút, tiêu đề cột.' },
  // Beta 22/12 (quản lý TW): sản phẩm MISA có dữ liệu chi tiết tới tên đơn vị, tên bản ghi, địa chỉ → tách thành loại riêng
  { key: 'org', label: 'Tên đơn vị', hint: 'tên công ty, khách hàng, nhà cung cấp, cửa hàng',
    rule: 'tên đơn vị trong dữ liệu: tên công ty, tổ chức, khách hàng là doanh nghiệp, nhà cung cấp, cửa hàng, chi nhánh: che cả chuỗi tên. Không che tên MISA, tên sản phẩm, menu, nút, tiêu đề cột.' },
  { key: 'dataName', label: 'Tên dữ liệu', hint: 'tên hàng hoá, dự án, hợp đồng, công việc… do người dùng nhập',
    rule: 'tên dữ liệu: tên mọi bản ghi do người dùng nhập (hàng hoá, dịch vụ, vật tư, dự án, hợp đồng, công việc, tài liệu, chứng từ, nhóm…) trong danh sách, ô nhập và trang chi tiết: che cả chuỗi tên. KHÔNG che tên menu, nút, tab, tiêu đề cột, tên trường, tên tính năng hay chữ có sẵn của phần mềm.' },
  { key: 'address', label: 'Địa chỉ', hint: 'che số nhà, ngõ, đường; giữ phường, quận, tỉnh',
    rule: 'địa chỉ: CHỈ che phần số nhà, ngõ/ngách/hẻm và tên đường (với "Số 12 ngõ 34 Trần Duy Hưng, Trung Hoà, Cầu Giấy, Hà Nội", ô che phủ đúng "Số 12 ngõ 34 Trần Duy Hưng"); GIỮ phường/xã, quận/huyện, tỉnh/thành. Địa chỉ không có số nhà, ngõ, đường thì không che.' },
];

/** loại che thêm ở Beta 22/12 — phim tạo trước đó không có khoá này (xem cleanMask) */
const NEW_KEYS = ['org', 'dataName', 'address'];

/** loại che chỉ bật sẵn ở phim giới thiệu tính năng mới */
const OFF_FOR_HDSD = new Set(['identity', ...NEW_KEYS]);

/** mặc định theo loại phim: phim tính năng che mọi loại; phim HDSD che mọi loại trừ thông tin định danh khác (theo cách che một phần ở trên) */
export const maskDefault = (kind = 'hdsd') => Object.freeze(Object.fromEntries(MASKS.map((m) => [m.key, kind === 'tinh-nang' || !OFF_FOR_HDSD.has(m.key)])));
export const MASK_DEFAULT = maskDefault('hdsd');

/** lựa chọn che lưu trước khi có loại org/dataName/address: "identity" cũ gồm cả tên tổ chức và địa chỉ → giữ nguyên ý,
 *  "tên dữ liệu" là loại mới hẳn → tắt (phim cũ không bị nhắc che lại) */
export const isLegacy = (v) => !!v && typeof v === 'object' && !NEW_KEYS.some((k) => typeof v[k] === 'boolean');
const legacyFill = (v, d) => ({ org: typeof v.identity === 'boolean' ? v.identity : d.identity, address: typeof v.identity === 'boolean' ? v.identity : d.identity, dataName: false });

/** chuẩn hoá lựa chọn che: { face: bool, … } — khoá lạ bị bỏ, thiếu khoá lấy mặc định của loại phim.
 *  legacy: true = lựa chọn lưu trước bản có loại mới (lưu form phim cũ / film.json cũ) */
export const cleanMask = (v, kind = 'hdsd', { legacy = false } = {}) => {
  const d = maskDefault(kind);
  const fill = legacy || isLegacy(v) ? legacyFill(v ?? {}, d) : {};
  return Object.fromEntries(MASKS.map((m) => [m.key, typeof v?.[m.key] === 'boolean' ? v[m.key] : m.key in fill ? fill[m.key] : d[m.key]]));
};

/** lựa chọn che của một phim (phim rất cũ chưa có lựa chọn = mặc định lúc đó: chưa có loại mới) */
export const maskOf = (film) => cleanMask(film?.options?.mask, film?.kind, { legacy: !film?.options?.mask });

/** dấu nhận biết lựa chọn che, để biết vùng che trong storyboard có còn theo đúng lựa chọn hiện tại không */
export const maskKey = (mask) => MASKS.filter((m) => mask[m.key]).map((m) => m.key).join(',') || 'none';

/** dấu che ghi TRƯỚC khi có loại mới (mask.json chưa có v: 2): "identity" lúc đó = identity + org + address */
export function legacyKey(key) {
  const on = new Set(String(key ?? '').split(',').filter((k) => k && k !== 'none'));
  if (on.has('identity')) { on.add('org'); on.add('address'); }
  return MASKS.filter((m) => on.has(m.key)).map((m) => m.key).join(',') || 'none';
}

/** lời dặn AI khi lập kế hoạch hình / sửa phim */
export function maskRules(mask) {
  const on = MASKS.filter((m) => mask[m.key]);
  if (!on.length) return 'Che thông tin: TW chọn KHÔNG che gì (dữ liệu quay là dữ liệu demo). Để "blur": [].';
  return [
    ['identity', ...NEW_KEYS].some((k) => mask[k])
      ? 'Che thông tin (lựa chọn của TW trên form phim; che cả dữ liệu giả lập, chỉ che đúng các loại dưới đây, loại khác KHÔNG che):'
      : 'Che thông tin (lựa chọn của TW trên form phim; dữ liệu quay là dữ liệu demo nên chỉ che đúng các loại dưới đây, loại khác KHÔNG che, kể cả tên người):',
    ...on.map((m) => `- ${m.rule}`),
  ].join('\n');
}
