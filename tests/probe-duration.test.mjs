// Thời lượng video = thời lượng PHẦN HÌNH, không phải cả file (tiếng có thể dài hơn hình).
// Máy TW 15/12: file 107,2 s, hình 107,17 s → bước phân tích trích ảnh sau khung cuối → "[mjpeg] Non full-range YUV…" mã -22 (bẫy #65).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { probe, mustRun } from '../tools/lib.mjs';

test('probe trả thời lượng phần hình khi tiếng dài hơn hình; trích ảnh ở mốc cuối hợp lệ thì được', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
  try {
    const f = path.join(d, 'quay.mp4');
    await mustRun('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=2', '-f', 'lavfi', '-i', 'sine=f=440:d=2.6', '-map', '0:v', '-map', '1:a', '-vf', 'format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', f], { onLine() {} });
    const v = await probe(f);
    assert.ok(Math.abs(v.duration - 2) < 0.05, `thời lượng hình ≈ 2 s, nhận ${v.duration}`);
    assert.equal(Math.round(v.fps), 30);
    // mốc cuối như analyze: trước khung cuối
    const last = Math.floor((v.duration - 1.5 / v.fps) * 100) / 100;
    await mustRun('ffmpeg', ['-v', 'error', '-y', '-ss', String(last), '-i', f, '-frames:v', '1', '-vf', 'scale=160:-2', '-q:v', '4', path.join(d, 'a.jpg')], { onLine() {} });
    assert.ok(fs.existsSync(path.join(d, 'a.jpg')));
    // mốc theo thời lượng cả file (cách cũ) rơi sau khung cuối → đúng lỗi máy TW
    await assert.rejects(mustRun('ffmpeg', ['-v', 'error', '-y', '-ss', '2.55', '-i', f, '-frames:v', '1', '-vf', 'scale=160:-2', '-q:v', '4', path.join(d, 'b.jpg')], { onLine() {} }), /-22/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
