// Nhãn hiển thị dùng chung.
export const STATE = {
  draft: { label: 'Nháp', color: 'neutral' },
  queued: { label: 'Đang chờ', color: 'info' },
  running: { label: 'Đang xử lý', color: 'brand' },
  done: { label: 'Đã dựng xong', color: 'success' },
  error: { label: 'Lỗi', color: 'danger' },
  stopped: { label: 'Đã dừng', color: 'warning' },
  review: { label: 'Chờ duyệt', color: 'warning' }, // Beta — bản AI tự quay, bảng phân cảnh, ảnh từng cảnh: chờ TW xem + duyệt
};
export const GENDER = { nu: 'Nữ', nam: 'Nam' };
