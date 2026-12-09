// Kênh phát hành của bản đang chạy (1.3.0):
//   stable — bản chính thức (vX.Y.Z, GitHub Release thường, "Latest")
//   beta   — bản thử nghiệm, số bản có hậu tố RC (vX.Y.Z-rc.N, GitHub Pre-release)
// Kênh suy ra từ số bản trong package.json (PHIM_CHANNEL ghi đè khi thử). Hai kênh cài SONG SONG trên một máy:
// mỗi kênh một tên, thư mục cài, cổng, thư mục cấu hình, tác vụ tự mở, khoá gỡ cài đặt — và chỉ cập nhật trong kênh của mình.
// File này không import file nào khác của ứng dụng (boot-tw.mjs, start.cmd dùng được ngay).
// CLI: node tools/channel.mjs [port|name|channel|version]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

/** số bản có hậu tố (1.3.0-rc.1) = bản thử nghiệm */
export const isPrerelease = (v) => String(v ?? '').replace(/^v/i, '').includes('-');

export const CHANNEL = ['stable', 'beta'].includes(process.env.PHIM_CHANNEL) ? process.env.PHIM_CHANNEL : isPrerelease(VERSION) ? 'beta' : 'stable';
export const IS_BETA = CHANNEL === 'beta';

// stable GIỮ NGUYÊN định danh cũ (máy đã cài chạy tiếp) — xem memory-bank/07
// Beta: cổng 5720 từ rc.2 (rc.1 dùng 4725, sát 4720 dễ nhầm). legacyPorts = cổng cũ máy chủ nghe thêm để máy rc.1
// tự cập nhật lên được và đường tắt/trang cũ vẫn mở (tools/web/legacy-port.mjs, bẫy #51)
const IDS = {
  stable: { name: 'TW Film Agent', port: 4720, legacyPorts: [], conf: 'phim-hdsd-tw', task: 'Phim HDSD TW', startup: 'phim-hdsd-tw', guid: '94115128-44C9-498C-9A61-E7A392A68EC9', dir: 'TWFilmAgent', setup: 'TWFilmAgent-Setup-' },
  beta: { name: 'TW Film Agent Beta', port: 5720, legacyPorts: [4725], conf: 'phim-hdsd-tw-beta', task: 'TW Film Agent Beta', startup: 'tw-film-agent-beta', guid: '6F1D0C52-6A4B-4C1E-9E0B-2B7E5B1C8B21', dir: 'TWFilmAgentBeta', setup: 'TWFilmAgent-Beta-Setup-' },
};
export const ID = IDS[CHANNEL];
export const idOf = (channel) => IDS[channel] ?? IDS.stable;
export const APP_NAME = ID.name;
export const REG_KEY = `Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{${ID.guid}}_is1`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const what = process.argv[2] ?? 'channel';
  const v = { port: process.env.PORT || ID.port, name: ID.name, channel: CHANNEL, version: VERSION }[what];
  if (v === undefined) { console.error('Dùng: node tools/channel.mjs port|name|channel|version'); process.exit(1); }
  console.log(String(v));
}
