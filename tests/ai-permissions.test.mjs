// Quyền lệnh của AI (claude -p): máy không có Git Bash thì Claude Code chạy lệnh bằng PowerShell (bẫy #43),
// nên mỗi luật Bash(…) phải có luật PowerShell(…) tương ứng, và không mở cả công cụ Bash/PowerShell.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-ai-perm-'));
process.env.PHIM_DATA_DIR = tmp;
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
const ai = await import('../tools/ai.mjs');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function allowed(args) {
  const i = args.indexOf('--allowedTools');
  const out = [];
  for (let j = i + 1; j < args.length && !args[j].startsWith('--'); j++) out.push(args[j]);
  return out;
}

test('mỗi lệnh Bash được phép đều có luật PowerShell tương ứng', () => {
  const a = allowed(ai.claudeArgs('x', 'plan'));
  const bash = a.filter((t) => t.startsWith('Bash('));
  const ps = a.filter((t) => t.startsWith('PowerShell('));
  assert.ok(bash.length > 0);
  const cmd = (t) => t.replace(/^\w+\((.*)\)$/, '$1').replace(/:\*$/, ' *');
  assert.deepEqual(ps.map(cmd).sort(), bash.map(cmd).sort());
  assert.ok(ps.includes('PowerShell(node tools/phim.mjs *)'));
});

test('không mở cả công cụ Bash hay PowerShell (chỉ đúng lệnh của ứng dụng)', () => {
  const a = allowed(ai.claudeArgs('x', 'plan', { web: true }));
  assert.ok(!a.includes('Bash') && !a.includes('PowerShell'));
  assert.ok(!a.some((t) => /^(Bash|PowerShell)\((node|\*)[: ]?\*?\)$/.test(t)), 'không cho chạy node tuỳ ý');
});
