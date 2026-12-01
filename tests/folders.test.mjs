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

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
