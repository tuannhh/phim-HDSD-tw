// Gọi API máy chủ cục bộ. Mọi yêu cầu ghi đều kèm header x-phim: 1 (máy chủ chặn yêu cầu thiếu header này).
export class ApiError extends Error {
  constructor(message, { status = 0, hint = '' } = {}) { super(message); this.status = status; this.hint = hint; }
}

async function parse(r) {
  const text = await r.text();
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch { /* không phải JSON */ }
  if (!r.ok) throw new ApiError(j?.error || `Máy chủ trả lỗi ${r.status}`, { status: r.status, hint: j?.hint || '' });
  return j;
}

export async function api(method, url, body) {
  let r;
  try {
    r = await fetch(url, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { 'x-phim': '1' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Không kết nối được ứng dụng trên máy. Ứng dụng có đang chạy không?');
  }
  return parse(r);
}
export const get = (u) => api('GET', u);
export const post = (u, b = {}) => api('POST', u, b);
export const put = (u, b = {}) => api('PUT', u, b);
export const del = (u) => api('DELETE', u);

/** tải file lên (gửi thẳng nội dung file), có tiến độ. onProgress(0–100) */
export function upload(url, file, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.setRequestHeader('x-phim', '1');
    x.setRequestHeader('content-type', 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => {
      let j = null;
      try { j = JSON.parse(x.responseText); } catch { /* bỏ qua */ }
      if (x.status >= 200 && x.status < 300) resolve(j);
      else reject(new ApiError(j?.error || `Tải lên lỗi ${x.status}`, { status: x.status, hint: j?.hint || '' }));
    };
    x.onerror = () => reject(new ApiError('Mất kết nối khi tải file lên.'));
    x.send(file);
  });
}

export const fmtBytes = (n) => (n >= 2 ** 30 ? `${(n / 2 ** 30).toFixed(1)} GB` : n >= 2 ** 20 ? `${(n / 2 ** 20).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const fmtTime = (s) => {
  if (s == null || !Number.isFinite(+s)) return '';
  const m = Math.floor(s / 60), x = Math.round(s % 60);
  return `${m}:${String(x).padStart(2, '0')}`;
};
export const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(+d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
