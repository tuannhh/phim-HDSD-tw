#!/usr/bin/env node
// Đóng gói bộ cài Windows: dist-installer/PhimHDSD-TW-Setup-<phiên bản>.exe (thư mục đã .gitignore, không đưa lên GitHub).
//   npm run build:installer
// Gồm: mã nguồn ứng dụng (file git theo dõi + file mới chưa bị .gitignore), logo sản phẩm, font, mẫu 25 giọng,
// và kho logo/intro/outro MISA đã tải trên máy này (<dữ liệu>/assets) để máy mới khỏi tải lại.
// KHÔNG gồm: phim đã làm, giọng clone, cấu hình/mã bí mật, node_modules, VieNeu-TTS, model (bộ cài tự cài khi chạy).
// Cần Inno Setup 6 (winget install JRSoftware.InnoSetup).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, which } from '../platform.mjs';
import { assetsDir } from '../config.mjs';

const OUT = path.join(ROOT, 'dist-installer');
const STAGE = path.join(OUT, 'stage');
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

function findIscc() {
  const c = [
    which('ISCC'),
    path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'Programs/Inno Setup 6/ISCC.exe'),
    path.join(process.env['ProgramFiles(x86)'] ?? 'C:/Program Files (x86)', 'Inno Setup 6/ISCC.exe'),
    path.join(process.env.ProgramFiles ?? 'C:/Program Files', 'Inno Setup 6/ISCC.exe'),
  ].filter(Boolean);
  return c.find((p) => fs.existsSync(p)) ?? null;
}

const iscc = findIscc();
if (!iscc) { console.error('Chưa có Inno Setup 6. Cài: winget install JRSoftware.InnoSetup rồi chạy lại.'); process.exit(1); }

// thư mục tạm của bộ cài nằm trong dist-installer (của chính script này) nên xoá làm lại được
fs.rmSync(STAGE, { recursive: true, force: true });
const git = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
if (git.status !== 0) { console.error(`git ls-files lỗi: ${git.stderr}`); process.exit(1); }
let n = 0;
for (const f of git.stdout.split('\0').filter(Boolean)) {
  const src = path.join(ROOT, f);
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue; // file đã xoá nhưng chưa commit
  const dst = path.join(STAGE, 'app', f);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  n++;
}
console.log(`Mã nguồn: ${n} file`);

const assets = assetsDir();
if (fs.existsSync(path.join(assets, 'repo'))) {
  fs.cpSync(assets, path.join(STAGE, 'data', 'assets'), { recursive: true });
  console.log(`Kho logo/intro/outro: ${assets}`);
} else console.log('Máy này chưa tải kho logo/intro/outro: bộ cài sẽ tải khi cài.');

const r = spawnSync(iscc, ['/Qp', `/DAppVersion=${version}`, `/DStage=${STAGE}`, `/DOutDir=${OUT}`, path.join(ROOT, 'installer', 'phim-hdsd-tw.iss')], { stdio: 'inherit' });
if (r.status !== 0) { console.error('ISCC lỗi.'); process.exit(1); }
fs.rmSync(STAGE, { recursive: true, force: true });
const exe = path.join(OUT, `PhimHDSD-TW-Setup-${version}.exe`);
console.log(`Xong: ${exe} (${Math.round(fs.statSync(exe).size / 2 ** 20)} MB)`);
