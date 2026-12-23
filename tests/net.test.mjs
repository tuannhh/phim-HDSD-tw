// "fetch failed" phải kèm máy chủ đích và mã lỗi (bẫy #79)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { netError, explainFetchErrors } from '../tools/net.mjs';

const failed = (cause) => new TypeError('fetch failed', { cause });

test('lỗi mạng: thông báo có máy chủ đích, mã lỗi và gợi ý; giữ cause', () => {
  const cause = Object.assign(new Error('x'), { code: 'SELF_SIGNED_CERT_IN_CHAIN' });
  const e = netError(failed(cause), 'https://api.github.com/repos/a/b');
  assert.match(e.message, /api\.github\.com \(SELF_SIGNED_CERT_IN_CHAIN: chứng chỉ/);
  assert.equal(e.cause, cause);
  // nhiều địa chỉ cùng hỏng (AggregateError): lấy mã của lần thử đầu có mã
  assert.match(netError(failed({ errors: [{}, { code: 'ETIMEDOUT' }] }), new URL('https://www.googleapis.com/x')).message, /googleapis\.com \(ETIMEDOUT: chờ kết nối/);
});

test('lỗi khác và lỗi gọi trong máy giữ nguyên', () => {
  const other = new Error('fetch failed');
  assert.equal(netError(other, 'https://a.vn'), other);
  const local = failed({ code: 'ECONNREFUSED' });
  assert.equal(netError(local, 'http://127.0.0.1:9222/json'), local);
});

test('bọc fetch: ném lỗi đã giải thích, ghi nhật ký một lần', async () => {
  const raw = globalThis.fetch;
  const lines = [];
  try {
    globalThis.fetch = async () => { throw failed({ code: 'ENOTFOUND' }); };
    explainFetchErrors((l) => lines.push(l));
    explainFetchErrors((l) => lines.push(l)); // gọi lại không bọc hai lớp
    for (let i = 0; i < 2; i++) await assert.rejects(fetch('https://oauth2.googleapis.com/token'), /oauth2\.googleapis\.com \(ENOTFOUND/);
    assert.equal(lines.length, 1);
  } finally { globalThis.fetch = raw; }
});
