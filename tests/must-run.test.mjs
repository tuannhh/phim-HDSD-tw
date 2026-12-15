// Lỗi chương trình con phải kèm câu lỗi thật (máy NTNANH2 14/12: chỉ thấy "ffmpeg thoát với mã 4294967274", bẫy #64).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mustRun, exitText } from '../tools/lib.mjs';

test('mã thoát Windows của số âm đọc ra -errno', () => {
  assert.equal(exitText(4294967274), '-22, Invalid argument');
  assert.equal(exitText(4294967294), '-2, No such file or directory');
  assert.equal(exitText(1), '1');
  assert.equal(exitText(-22), '-22, Invalid argument');
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('ffmpeg tham số sai: lỗi có mã -22 và câu lỗi của ffmpeg, dòng in ra vẫn tới onLine', { skip: !hasFfmpeg }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-'));
  try {
    const src = path.join(d, 'a.mp4');
    await mustRun('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=1', src], { onLine: () => {} });
    const seen = [];
    await assert.rejects(
      mustRun('ffmpeg', ['-v', 'error', '-y', '-i', src, '-af', 'volume=NaNdB', '-c:a', 'aac', path.join(d, 'b.mp4')], { onLine: (l) => seen.push(l) }),
      (e) => {
        assert.match(e.message, /^ffmpeg thoát với mã -22, Invalid argument: /);
        assert.match(e.message, /Invalid value NaN for volume/);
        return true;
      },
    );
    assert.ok(seen.some((l) => /NaN/.test(l)));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
