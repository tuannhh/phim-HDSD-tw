// Nguồn phim: một phim ghép được NHIỀU nguồn theo thứ tự (AI quay màn hình, video tải lên, đường dẫn trên máy / link Drive).
// Dùng chung cho máy chủ, CLI và giao diện (không phụ thuộc thư viện nào). Phim tạo trước khi có danh sách nguồn (chỉ có
// sourceMode/sourcePath) được đọc thành danh sách tương đương nên chạy y như trước.

export const MAX_SOURCES = 10;
/** tên đoạn của phần AI quay trong video ghép (dùng trong phân tích, kế hoạch hình, bản quay thay thế) */
export const AUTO_PART = 'ai-quay.mp4';

/** danh sách nguồn của phim: [{ type: 'auto', part } | { type: 'upload' } | { type: 'path', path, file }] */
export function sourcesOf(film) {
  if (Array.isArray(film?.sources) && film.sources.length) return film.sources;
  if (film?.sourceMode === 'auto') return [{ type: 'auto', part: '' }];
  const path = film?.sourcePath ?? '';
  return [...(path ? [{ type: 'path', path, file: film.sourceFile ?? '' }] : []), { type: 'upload' }];
}

export const autoSource = (film) => sourcesOf(film).find((s) => s.type === 'auto') ?? null;
/** AI quay ghép cùng nguồn khác */
export const isMixed = (film) => !!autoSource(film) && sourcesOf(film).length > 1;

/** khoá so sánh: đổi khoá = phải ghép video lại. Video tải lên đứng cuối được tính riêng theo file nên bỏ qua ở đây
 *  (phim cũ lưu lại bằng form mới không bị coi là đổi nguồn). Phần AI quay (part) đổi thì bước quay tự xử lý. */
export function sourceKey(film) {
  const list = sourcesOf(film).filter((s) => s.type !== 'path' || s.path);
  if (list.at(-1)?.type === 'upload') list.pop();
  return JSON.stringify(list.map((s) => (s.type === 'path' ? ['path', s.path, s.file ?? ''] : [s.type])));
}
