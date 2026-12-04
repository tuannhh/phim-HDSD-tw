// fixWinPath bổ sung PATH đang lưu trong registry (máy + người dùng): phần mềm cài sau khi máy chủ đã chạy vẫn tìm thấy.
// Bẫy #39: khoá registry viết bằng chuỗi thường mất hết dấu \ nên trước đây không đọc được gì.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixWinPath, CLAUDE_HOMES } from '../tools/platform.mjs';

test('fixWinPath đọc được PATH của máy trong registry (có System32)', { skip: process.platform !== 'win32' }, () => {
  const old = process.env.PATH;
  try {
    process.env.PATH = path.join(process.env.SystemRoot ?? 'C:/Windows', 'Temp-khong-co');
    fixWinPath();
    const dirs = process.env.PATH.split(';').map((d) => d.toLowerCase().replace(/[\\/]+$/, ''));
    assert.ok(dirs.includes(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32').toLowerCase()), process.env.PATH);
  } finally { process.env.PATH = old; }
});

test('chỗ Claude Code hay nằm khi cài ngoài ứng dụng: npm -g và bộ cài riêng của Anthropic', () => {
  const homes = CLAUDE_HOMES().map((d) => d.replaceAll('\\', '/'));
  assert.ok(homes.some((d) => d.endsWith('/npm')));
  assert.ok(homes.some((d) => d.endsWith('/.local/bin')));
});
