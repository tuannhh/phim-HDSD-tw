// Beta 30/12 — giải nén file .zip tư liệu TW đưa (ảnh giao diện, video quay, kịch bản) mà không cần phần mềm ngoài.
// Đọc mục lục ở cuối file rồi giải từng file bằng luồng: zip vài GB vẫn không tốn bộ nhớ. File lạ nên chỉ lấy loại được phép,
// tên file ghi ra đĩa do ứng dụng đặt (không theo đường dẫn trong zip), có trần số file và dung lượng.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const ZIP = /\.zip$/i;
const bad = (m) => new Error(m);
const readAt = (fd, pos, len) => { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, pos); return b.subarray(0, n); };

/** mục lục: [{ name, method, size, packed, offset, locked }] */
export function entries(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    const tail = readAt(fd, Math.max(0, total - 65557), Math.min(total, 65557));
    let i = tail.length - 22;
    while (i >= 0 && tail.readUInt32LE(i) !== 0x06054b50) i--;
    if (i < 0) throw bad('File zip hỏng hoặc chưa tải xong.');
    let count = tail.readUInt16LE(i + 10), size = tail.readUInt32LE(i + 12), start = tail.readUInt32LE(i + 16);
    if (i >= 20 && tail.readUInt32LE(i - 20) === 0x07064b50) { // zip64 (zip lớn hơn 4 GB)
      const z = readAt(fd, Number(tail.readBigUInt64LE(i - 20 + 8)), 56);
      if (z.length === 56 && z.readUInt32LE(0) === 0x06064b50) { count = Number(z.readBigUInt64LE(32)); size = Number(z.readBigUInt64LE(40)); start = Number(z.readBigUInt64LE(48)); }
    }
    if (start + size > total || size > 64 * 1024 ** 2) throw bad('File zip hỏng hoặc chưa tải xong.');
    const dir = readAt(fd, start, size), out = [];
    for (let p = 0, k = 0; k < count && p + 46 <= dir.length && dir.readUInt32LE(p) === 0x02014b50; k++) {
      const flag = dir.readUInt16LE(p + 8), n = dir.readUInt16LE(p + 28), x = dir.readUInt16LE(p + 30), c = dir.readUInt16LE(p + 32);
      const e = { method: dir.readUInt16LE(p + 10), packed: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), offset: dir.readUInt32LE(p + 42), locked: !!(flag & 1) };
      const raw = dir.subarray(p + 46, p + 46 + n);
      e.name = raw.toString('utf8').includes('\ufffd') ? raw.toString('latin1') : raw.toString('utf8'); // zip cũ không ghi UTF-8
      for (let q = p + 46 + n, end = q + x; q + 4 <= end;) { // trường mở rộng zip64
        const id = dir.readUInt16LE(q), len = dir.readUInt16LE(q + 2);
        if (id === 1) { let r = q + 4; for (const f of ['size', 'packed', 'offset']) if (e[f] === 0xffffffff && r + 8 <= q + 4 + len) { e[f] = Number(dir.readBigUInt64LE(r)); r += 8; } }
        q += 4 + len;
      }
      out.push(e);
      p += 46 + n + x + c;
    }
    return out;
  } finally { fs.closeSync(fd); }
}

/** giải các file được phép vào `dir` → [{ file, name }] (name = đường dẫn trong zip, để AI hiểu màn hình thuộc phần nào) */
export async function unzip(file, dir, { accept, signal, maxFiles = 300, maxBytes = 6 * 1024 ** 3, log = () => {} } = {}) {
  const want = entries(file).filter((e) => !/[\\/]$/.test(e.name) && !/(^|[\\/])(__MACOSX|\.)/.test(e.name) && accept(e.name));
  if (want.some((e) => e.locked)) throw bad('File zip có đặt mật khẩu: nén lại không đặt mật khẩu.');
  if (want.length > maxFiles) log(`  ! File zip có ${want.length} file dùng được, chỉ lấy ${maxFiles} file đầu.`);
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  let left = maxBytes;
  for (const [i, e] of want.slice(0, maxFiles).entries()) {
    if (e.method !== 0 && e.method !== 8) { log(`  ! Bỏ qua "${e.name}": kiểu nén lạ, hãy nén lại bằng Windows.`); continue; }
    const fd = fs.openSync(file, 'r');
    let head;
    try { head = readAt(fd, e.offset, 30); } finally { fs.closeSync(fd); }
    if (head.length < 30 || head.readUInt32LE(0) !== 0x04034b50) throw bad('File zip hỏng hoặc chưa tải xong.');
    const start = e.offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const dest = path.join(dir, `${String(i + 1).padStart(3, '0')}${path.extname(e.name).toLowerCase()}`);
    if (!e.packed) { fs.writeFileSync(dest, ''); continue; }
    let n = 0;
    const guard = new Transform({ transform(b, _, cb) { n += b.length; cb(n > left ? bad(`File zip giải ra quá ${Math.round(maxBytes / 1024 ** 3)} GB.`) : null, b); } });
    await pipeline([fs.createReadStream(file, { start, end: start + e.packed - 1 }), ...(e.method === 8 ? [zlib.createInflateRaw()] : []), guard, fs.createWriteStream(dest)], { signal });
    left -= n;
    out.push({ file: dest, name: e.name.replace(/\\/g, '/') });
  }
  return out;
}
