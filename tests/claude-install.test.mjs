// Cài Claude Code trên máy TW (LTTLAM 14/12): npm báo EACCES khi tải — Windows chặn node.exe ra mạng (bẫy #60).
// 1.2.9: báo đúng nguyên nhân, và dùng luôn Claude Code đi kèm Claude Desktop nếu máy đã có.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { desktopClaude, npmNetCode, explainNet } from '../tools/ai.mjs';

// đúng log npm trên máy TW
const TW_LOG = `npm error code EACCES
npm error errno EACCES
npm error FetchError: request to https://registry.npmjs.org/@anthropic-ai%2fclaude-code failed, reason:
npm error     at ClientRequest.<anonymous> (E:\\TWFilmAgent\\runtime\\node\\node_modules\\npm\\node_modules\\minipass-fetch\\lib\\index.js:130:14)
npm error   code: 'EACCES',
npm error The operation was rejected by your operating system.`.split('\n');

test('log npm của máy TW → lỗi kết nối EACCES; EACCES do ghi file thì không phải lỗi mạng', () => {
  assert.equal(npmNetCode(TW_LOG), 'EACCES');
  assert.equal(npmNetCode(['npm error code EACCES', 'npm error syscall mkdir', "npm error path E:\\TWFilmAgent\\runtime\\claude"]), null);
  assert.equal(npmNetCode(['npm error code ENOTFOUND', 'npm error FetchError: request to https://registry.npmjs.org/x failed, reason: getaddrinfo ENOTFOUND']), 'ENOTFOUND');
  assert.equal(npmNetCode(['npm error code E404', 'npm error 404 Not Found']), null);
});

test('EACCES được giải thích là Windows chặn chương trình ra mạng, có cách dùng Claude Desktop', () => {
  const x = explainNet('EACCES');
  assert.match(x.message, /Windows chặn chương trình .*node.*kết nối Internet/);
  assert.match(x.message, /không phải do mạng hay quyền ghi file/);
  assert.match(x.hint, /tường lửa\/phần mềm diệt virus/);
  assert.match(x.hint, /Claude Desktop/);
  assert.match(explainNet('ENOTFOUND').message, /mất mạng|DNS/);
  assert.match(explainNet('SELF_SIGNED_CERT_IN_CHAIN').message, /chứng chỉ/);
});

test('tìm Claude Code của Claude Desktop: bản mới nhất, cả bản Store lẫn bản cài kiểu cũ', { skip: process.platform !== 'win32' }, () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-'));
  try {
    const put = (f) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); };
    const env = { LOCALAPPDATA: path.join(t, 'L'), APPDATA: path.join(t, 'A') };
    assert.equal(desktopClaude(env), null);
    put(path.join(t, 'A', 'Claude', 'claude-code', '2.0.9', 'claude.exe'));
    assert.equal(desktopClaude(env), path.join(t, 'A', 'Claude', 'claude-code', '2.0.9', 'claude.exe'));
    for (const v of ['2.1.40', '2.1.345', '2.1.300']) put(path.join(t, 'L', 'Claude-Data', 'claude_abc', 'claude-code', v, 'h1', 'claude.exe'));
    fs.mkdirSync(path.join(t, 'L', 'Claude-Data', 'claude_abc', 'claude-code', '2.9.0', 'dang-tai'), { recursive: true }); // thư mục chưa có claude.exe
    assert.equal(desktopClaude(env), path.join(t, 'L', 'Claude-Data', 'claude_abc', 'claude-code', '2.1.345', 'h1', 'claude.exe'));
  } finally { fs.rmSync(t, { recursive: true, force: true }); }
});
