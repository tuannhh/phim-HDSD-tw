// Cấu hình theo MÁY của TW Film Agent (ngoài repo, không commit):
//   ~/.config/phim-hdsd-tw/  (hoặc PHIM_CONFIG_DIR)
//     settings.json  — thư mục dữ liệu/đầu ra, VieNeu, hiệu năng render (không có bí mật)
//     telegram.json · google.json · vimeo.json — token (quyền 600, không bao giờ trả về trình duyệt)
//     chay-nen.json  — cấu hình chạy khi bật máy (tools/autostart.mjs ghi)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, IS_WIN } from './platform.mjs';
import { ID } from './channel.mjs';

// cổng và thư mục cấu hình theo kênh (tools/channel.mjs): bản chính thức 4720 + phim-hdsd-tw, bản Beta 5720 + phim-hdsd-tw-beta
export const PORT = +(process.env.PORT || ID.port);
// cổng cũ của kênh (Beta rc.1: 4725) — máy chủ nghe thêm để chuyển tiếp; đặt PORT riêng (máy thử) thì không nghe
export const LEGACY_PORTS = process.env.PORT ? [] : ID.legacyPorts ?? [];
export const CONF_DIR = process.env.PHIM_CONFIG_DIR || path.join(os.homedir(), '.config', ID.conf);

export function readConf(name, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(path.join(CONF_DIR, name), 'utf8')); } catch { return fallback; }
}
// ghi nguyên tử (tmp + rename), quyền 600 cho file chứa token
export function writeConf(name, value, { secret = false } = {}) {
  fs.mkdirSync(CONF_DIR, { recursive: true, mode: 0o700 });
  const f = path.join(CONF_DIR, name);
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1), secret ? { mode: 0o600 } : undefined);
  fs.renameSync(tmp, f);
  return value;
}

// VieNeu: ưu tiên bản trong thư mục ứng dụng (bộ cài kèm sẵn, hoặc setup cài vào đây), rồi bản cài sẵn của máy gốc, rồi cạnh repo
function guessVieneu() {
  const c = [process.env.VIENEU_DIR, path.join(ROOT, 'VieNeu-TTS'), 'D:/MISA-project/vieneu-tts/VieNeu-TTS', path.join(ROOT, '..', 'VieNeu-TTS')].filter(Boolean);
  return c.find((d) => fs.existsSync(path.join(d, IS_WIN ? '.venv/Scripts/python.exe' : '.venv/bin/python'))) ?? '';
}

export const DEFAULT_SETTINGS = {
  dataDir: path.join(ROOT, 'data'),       // dự án phim, giọng clone, kho logo
  outputDir: path.join(ROOT, 'output'),   // phim thành phẩm
  vieneuDir: '',                           // '' = tự tìm
  modelDir: '',                            // nơi lưu model giọng đọc (HF_HOME); '' = tự chọn, xem hfHome()
  render: { concurrency: 0, gl: 'auto', preset: 'balanced' }, // 0 = tự chọn theo CPU/RAM
  voice: { temperature: 0.5, gapScale: 1.62, tempo: 0.964, lufs: -15 },
  parallel: 'auto', // số phim dựng cùng lúc: 'auto' (đề xuất theo máy, tools/capacity.mjs) | 1 | 2 | 3
};

export function settings() {
  const s = readConf('settings.json');
  const m = { ...DEFAULT_SETTINGS, ...s, render: { ...DEFAULT_SETTINGS.render, ...s.render }, voice: { ...DEFAULT_SETTINGS.voice, ...s.voice } };
  if (process.env.PHIM_DATA_DIR) m.dataDir = process.env.PHIM_DATA_DIR;
  if (process.env.PHIM_OUTPUT_DIR) m.outputDir = process.env.PHIM_OUTPUT_DIR;
  m.vieneuDir = m.vieneuDir || guessVieneu();
  return m;
}

const ABS = (p) => typeof p === 'string' && path.isAbsolute(p);
export function saveSettings(patch) {
  const cur = readConf('settings.json');
  const next = { ...cur };
  for (const k of ['dataDir', 'outputDir', 'vieneuDir', 'modelDir']) {
    if (patch[k] === undefined) continue;
    const v = String(patch[k]).trim();
    if (v && !ABS(v)) throw Object.assign(new Error(`"${k}" phải là đường dẫn đầy đủ (ví dụ E:\\Phim HDSD).`), { status: 400 });
    next[k] = v;
  }
  // giọng mặc định nữ/nam (tools/voices.mjs setDefaults kiểm tra giọng có thật, đúng giới tính)
  if (patch.voiceDefaults) next.voiceDefaults = Object.fromEntries(['nu', 'nam'].filter((g) => typeof patch.voiceDefaults[g] === 'string').map((g) => [g, patch.voiceDefaults[g].slice(0, 120)]));
  if (patch.render) {
    const r = patch.render;
    next.render = {
      concurrency: Math.max(0, Math.min(16, Math.floor(+r.concurrency || 0))),
      gl: ['auto', 'angle', 'swangle', 'swiftshader'].includes(r.gl) ? r.gl : 'auto',
      preset: ['fast', 'balanced', 'quality'].includes(r.preset) ? r.preset : 'balanced',
    };
  }
  // Beta 22/12: "TW của máy này" — form thêm phim tự điền sẵn ô TW thực hiện
  if (patch.tw !== undefined) next.tw = String(patch.tw ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (patch.parallel !== undefined) next.parallel = [1, 2, 3].includes(+patch.parallel) ? +patch.parallel : 'auto';
  writeConf('settings.json', next);
  return settings();
}

export const VIENEU_PY = () => {
  const d = settings().vieneuDir;
  return d ? path.join(d, IS_WIN ? '.venv/Scripts/python.exe' : '.venv/bin/python') : '';
};

/** Thư mục model VieNeu (HF_HOME). Thứ tự: biến HF_HOME › Thiết lập › nơi có model DÙNG ĐƯỢC: <ứng dụng>/hf-cache
 *  (bộ cài chép sẵn), D:\hf-cache của máy gốc, ~/.cache/huggingface › <ứng dụng>/hf-cache (cùng ổ với ứng dụng). */
export const VIENEU_MODEL = 'models--pnnbao-ump--VieNeu-TTS-v3-Turbo';
/** Thư mục `d` (HF_HOME) có model VieNeu v3 Turbo dùng được: có snapshot và MỌI file trong đó mở, đọc được.
 *  Cache tải dở hoặc chép hỏng (file là link Windows không mở được → Python báo Errno 22) thì không tính (bẫy #29). */
export function hasModel(d) {
  const snaps = path.join(d, 'hub', VIENEU_MODEL, 'snapshots');
  let revs;
  try { revs = fs.readdirSync(snaps); } catch { return false; }
  const readable = (dir) => {
    let n = 0;
    const walk = (p) => {
      for (const e of fs.readdirSync(p, { withFileTypes: true })) {
        const f = path.join(p, e.name);
        if (e.isDirectory()) { walk(f); continue; }
        const fd = fs.openSync(f, 'r'); // link hỏng, file không mở được → ném lỗi
        try { fs.readSync(fd, Buffer.alloc(1), 0, 1, 0); } finally { fs.closeSync(fd); }
        n++;
      }
    };
    try { walk(dir); return n > 0; } catch { return false; }
  };
  return revs.some((r) => readable(path.join(snaps, r)));
}
export function hfHome({ create = false } = {}) {
  const dir = process.env.HF_HOME || settings().modelDir
    || [path.join(ROOT, 'hf-cache'), 'D:/hf-cache', path.join(os.homedir(), '.cache', 'huggingface')].find(hasModel) || path.join(ROOT, 'hf-cache');
  if (create) fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/** Biến môi trường cho script Python của VieNeu: model nằm đúng thư mục đã chọn */
export const pyEnv = (extra = {}) => ({
  ...process.env, PYTHONUTF8: '1', HF_HOME: hfHome({ create: true }), HF_HUB_DISABLE_SYMLINKS_WARNING: '1', HF_HUB_DISABLE_TELEMETRY: '1', ...extra,
});

/** Đặt mọi thư mục dữ liệu vào một chỗ (setup.cmd hỏi lúc cài): <gốc>\data, <gốc>\output, <gốc>\hf-cache */
export function setBaseDir(base) {
  const b = String(base ?? '').trim().replace(/^"|"$/g, '');
  if (!ABS(b)) throw Object.assign(new Error('Nhập đường dẫn đầy đủ, ví dụ E:\\PhimHDSD'), { status: 400 });
  const dirs = { dataDir: path.join(b, 'data'), outputDir: path.join(b, 'output'), modelDir: path.join(b, 'hf-cache') };
  // <gốc>\hf-cache đã có model (bộ cài chép sẵn) thì dùng nó; chưa có mà máy có model dùng được ở chỗ khác thì giữ chỗ đó, khỏi tải lại ~1 GB
  if (!hasModel(dirs.modelDir) && hasModel(hfHome())) delete dirs.modelDir;
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  return saveSettings(dirs);
}

export const dataDir = () => settings().dataDir;
export const projectsDir = () => path.join(dataDir(), 'projects');
export const voicesDir = () => path.join(dataDir(), 'voices');
export const assetsDir = () => path.join(dataDir(), 'assets');
