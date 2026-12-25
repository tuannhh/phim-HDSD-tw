// Máy chủ chạy từ lúc bật máy (phiên ẩn): cửa sổ phải được mở sang phiên người đăng nhập (bẫy #82)
import test from 'node:test';
import assert from 'node:assert/strict';
import { hidden, quoteArg, commandLine, openOnDesktop, hasDesktop, listenerHidden } from '../tools/desktop.mjs';
import { desktopLoginArgs } from '../tools/ai.mjs';

test('chỉ bản chạy từ lúc bật máy trên Windows mới coi là phiên ẩn', () => {
  assert.equal(hidden({}), false);
  assert.equal(hidden({ PHIM_BOOT: '1' }), process.platform === 'win32');
});

test('ghép đối số đúng quy tắc dòng lệnh Windows', () => {
  assert.equal(quoteArg('--no-first-run'), '--no-first-run');
  assert.equal(quoteArg('C:\\Users\\Nguyen Van A\\ho so'), '"C:\\Users\\Nguyen Van A\\ho so"');
  assert.equal(quoteArg('a "b"'), '"a \\"b\\""');
  assert.equal(quoteArg('C:\\thu muc\\'), '"C:\\thu muc\\\\"');
  assert.equal(quoteArg(''), '""');
  assert.equal(commandLine(['--x=1', 'https://a.vn/?q=1&b=2']), '--x=1 https://a.vn/?q=1&b=2');
});

test('mở lên màn hình: truyền giá trị qua biến môi trường, hiểu đúng ba kết quả', async () => {
  let seen;
  const fake = (out) => ({ run: async (script, env) => { seen = { script, env }; return out; } });
  assert.equal(await openOnDesktop('C:\\x y\\chrome.exe', '--a "b c"', fake('OK')), true);
  assert.equal(seen.env.PHIM_W_EXE, 'C:\\x y\\chrome.exe');
  assert.equal(seen.env.PHIM_W_ARGS, '--a "b c"');
  assert.ok(!seen.script.includes('chrome.exe'), 'không ghép giá trị vào câu lệnh');
  assert.ok(!seen.script.includes('"'), 'đoạn PowerShell không dùng ngoặc kép');
  assert.equal(await openOnDesktop('a.exe', '', fake('NOUSER')), false);
  await assert.rejects(openOnDesktop('a.exe', '', fake('ERR Access is denied.')), /Access is denied/);
  assert.equal(await hasDesktop(fake('YES')), true);
  assert.equal(await hasDesktop(fake('')), false);
  assert.equal(await listenerHidden(9222, fake('0')), true);
  assert.equal(await listenerHidden(9222, fake('1')), false);
});

test('cửa sổ đăng nhập Claude giữ nguyên đường dẫn có dấu cách', () => {
  const a = desktopLoginArgs('C:\\Users\\Nguyen Van A\\AppData\\Roaming\\npm\\claude.cmd');
  assert.ok(a.startsWith('/d /k "title Dang nhap Claude Code & "C:\\Users\\Nguyen Van A\\'));
  assert.ok(a.includes('claude.cmd" auth login & '));
  assert.ok(a.endsWith('"'));
});
