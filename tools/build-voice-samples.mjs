#!/usr/bin/env node
// Sinh file "Nghe thử" của mọi giọng VieNeu có sẵn rồi đóng gói vào repo: assets/voice-samples/<giọng>.mp3
// (mp3 mono 96 kbps, ~50 KB/giọng). Chạy lại khi đổi câu mẫu (voices.SAMPLE_TEXT) hoặc thêm giọng:
//   node tools/build-voice-samples.mjs [--force]
// --force: xoá bản mẫu cũ trên máy và trong repo, đọc lại toàn bộ.
import fs from 'node:fs';
import path from 'node:path';
import { isMain } from './platform.mjs';
import { voicesDir } from './config.mjs';
import { mustRun, exists, slugify } from './lib.mjs';
import * as voices from './voices.mjs';

export async function buildVoiceSamples({ force = false, log = console.log } = {}) {
  if (force) {
    fs.rmSync(voices.REPO_SAMPLES, { recursive: true, force: true });
    fs.rmSync(path.join(voicesDir(), '.mau'), { recursive: true, force: true });
  }
  fs.mkdirSync(voices.REPO_SAMPLES, { recursive: true });
  const need = voices.PRESETS.filter((v) => !exists(voices.repoSamplePath(v.id)));
  if (!need.length) { log('Đã đủ file mẫu trong repo.'); return { made: 0 }; }
  await voices.makePresetSamples({ log });
  let made = 0;
  for (const v of need) {
    const wav = path.join(voicesDir(), '.mau', slugify(v.name), 'final', 'sample.wav');
    if (!exists(wav)) { log(`  ! thiếu mẫu ${v.name}`); continue; }
    await mustRun('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '96k', voices.repoSamplePath(v.id)], { onLine: () => {} });
    made++;
  }
  log(`Đã ghi ${made} file mẫu vào ${path.relative(process.cwd(), voices.REPO_SAMPLES)}.`);
  return { made };
}

if (isMain(import.meta.url)) buildVoiceSamples({ force: process.argv.includes('--force') }).catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
