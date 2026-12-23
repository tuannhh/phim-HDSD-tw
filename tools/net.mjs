// Node chỉ báo "fetch failed" khi không ra được mạng, không nói vì sao (máy TW 23/12, bẫy #79). Bọc fetch một lần cho cả
// máy chủ: thông báo kèm máy chủ đích + mã lỗi + gợi ý, và ghi một dòng vào nhật ký (mỗi cặp máy chủ/mã một lần).
const HINTS = [
  [/^(ENOTFOUND|EAI_AGAIN)$/, 'không tìm được địa chỉ máy chủ — kiểm tra mạng'],
  [/TIMEOUT|^ETIMEDOUT$/, 'chờ kết nối quá lâu — mạng chậm hoặc bị chặn'],
  [/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/, 'chứng chỉ bảo mật bị thay — thường do phần mềm diệt virus hoặc mạng công ty kiểm tra kết nối'],
  [/^(ECONNRESET|ECONNREFUSED|EACCES|EPERM|ENETUNREACH|EHOSTUNREACH|UND_ERR_SOCKET)$/, 'kết nối bị chặn hoặc ngắt — tường lửa, diệt virus hoặc proxy'],
];
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

/** lỗi "fetch failed" → lỗi đọc được (giữ nguyên cause). Lỗi khác và lỗi gọi trong máy (Chrome quay…) trả nguyên. */
export function netError(e, input) {
  if (!(e instanceof TypeError) || e.message !== 'fetch failed') return e;
  let host = '';
  try { host = new URL(input?.url ?? input).host; } catch { /* địa chỉ lạ */ }
  if (LOCAL.test(host)) return e;
  const c = e.cause;
  const code = c?.code || c?.errors?.find((x) => x?.code)?.code || c?.message || 'không rõ mã';
  const hint = HINTS.find(([re]) => re.test(code))?.[1];
  return new TypeError(`Phần mềm không kết nối được tới ${host || 'Internet'} (${code}${hint ? `: ${hint}` : ''}). Khởi động lại máy rồi thử lại; vẫn lỗi thì chụp màn hình gửi người hỗ trợ.`, { cause: c });
}

export function explainFetchErrors(log = console.warn) {
  if (globalThis.fetch.explained) return;
  const raw = globalThis.fetch;
  const seen = new Set();
  const wrapped = async (input, init) => {
    try { return await raw(input, init); } catch (e) {
      const x = netError(e, input);
      if (x !== e && !seen.has(x.message)) { seen.add(x.message); log(`${new Date().toLocaleString('vi-VN')} [mạng] ${x.message}`); }
      throw x;
    }
  };
  wrapped.explained = true;
  globalThis.fetch = wrapped;
}
