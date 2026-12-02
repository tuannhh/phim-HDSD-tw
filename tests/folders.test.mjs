// Thư mục dữ liệu chọn được (không gắn cứng ổ D): setBaseDir, hfHome, pyEnv
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'phim-folders-'));
process.env.PHIM_CONFIG_DIR = path.join(tmp, 'conf');
delete process.env.PHIM_DATA_DIR;
delete process.env.PHIM_OUTPUT_DIR;
const savedHf = process.env.HF_HOME;
const cfg = await import('../tools/config.mjs');

test('setBaseDir: đặt data, output vào thư mục gốc đã chọn và tạo thư mục', () => {
  const base = path.join(tmp, 'E-PhimHDSD');
  const s = cfg.setBaseDir(`"${base}"`); // TW dán đường dẫn có ngoặc kép
  assert.equal(s.dataDir, path.join(base, 'data'));
  assert.equal(s.outputDir, path.join(base, 'output'));
  assert.ok(fs.existsSync(path.join(base, 'data')) && fs.existsSync(path.join(base, 'output')));
  assert.equal(cfg.readConf('settings.json').dataDir, path.join(base, 'data'));
});

test('setBaseDir: từ chối đường dẫn tương đối', () => {
  assert.throws(() => cfg.setBaseDir('PhimHDSD'), /đường dẫn đầy đủ/);
});

test('hfHome: biến HF_HOME › Thiết lập modelDir', () => {
  const mine = path.join(tmp, 'model-cua-toi');
  cfg.saveSettings({ modelDir: mine });
  delete process.env.HF_HOME;
  assert.equal(cfg.hfHome(), mine);
  process.env.HF_HOME = path.join(tmp, 'tu-bien');
  assert.equal(cfg.hfHome(), path.join(tmp, 'tu-bien'));
  if (savedHf === undefined) delete process.env.HF_HOME; else process.env.HF_HOME = savedHf;
});

test('pyEnv: script Python nhận đúng HF_HOME đã chọn', () => {
  delete process.env.HF_HOME;
  const mine = path.join(tmp, 'model-2');
  cfg.saveSettings({ modelDir: mine });
  const env = cfg.pyEnv();
  assert.equal(env.HF_HOME, mine);
  assert.equal(env.PYTHONUTF8, '1');
  assert.ok(fs.existsSync(mine));
  if (savedHf !== undefined) process.env.HF_HOME = savedHf;
});

/** HF_HOME giả có model VieNeu: files = { 'đường/dẫn': 'nội dung' } trong snapshots/<rev> */
function fakeModel(home, files = { 'config.json': '{}', 'onnx_update/config.json': '{}' }) {
  const snap = path.join(home, 'hub', cfg.VIENEU_MODEL, 'snapshots', 'abc123');
  for (const [f, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(snap, f)), { recursive: true });
    fs.writeFileSync(path.join(snap, f), body);
  }
  return snap;
}

test('hasModel: có snapshot và đọc được mọi file', () => {
  const home = path.join(tmp, 'hf-tot');
  fakeModel(home);
  assert.equal(cfg.hasModel(home), true);
  assert.equal(cfg.hasModel(path.join(tmp, 'khong-co')), false);
  const empty = path.join(tmp, 'hf-rong');
  fs.mkdirSync(path.join(empty, 'hub', cfg.VIENEU_MODEL, 'snapshots', 'abc123'), { recursive: true });
  assert.equal(cfg.hasModel(empty), false, 'snapshot rỗng (tải dở) không tính');
});

test('hasModel: cache hỏng (file trong snapshot không mở được) thì không tính', (t) => {
  const home = path.join(tmp, 'hf-hong');
  const snap = fakeModel(home, { 'config.json': '{}' });
  const target = path.join(home, 'blobs', 'khong-ton-tai');
  try { fs.symlinkSync(target, path.join(snap, 'onnx_update.json')); }
  catch { // Windows chưa bật Developer Mode: junction (không cần quyền) trỏ chỗ không tồn tại cũng là "link không mở được"
    try { fs.symlinkSync(target, path.join(snap, 'onnx_update'), 'junction'); } catch { t.skip('máy không cho tạo link'); return; }
  }
  assert.equal(cfg.hasModel(home), false);
});

test('setBaseDir: <gốc>\\hf-cache có model (bộ cài chép sẵn) thì dùng nó, kể cả khi chỗ khác đã có model', () => {
  delete process.env.HF_HOME;
  const other = path.join(tmp, 'model-cho-khac');
  fakeModel(other);
  cfg.saveSettings({ modelDir: other }); // hfHome() đang trỏ chỗ khác có model dùng được
  const base = path.join(tmp, 'E-co-model');
  fakeModel(path.join(base, 'hf-cache'));
  assert.equal(cfg.setBaseDir(base).modelDir, path.join(base, 'hf-cache'));
  // <gốc> chưa có model: giữ chỗ khác đang có model, khỏi tải lại
  cfg.saveSettings({ modelDir: other });
  assert.equal(cfg.setBaseDir(path.join(tmp, 'E-chua-co')).modelDir, other);
  if (savedHf !== undefined) process.env.HF_HOME = savedHf;
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
