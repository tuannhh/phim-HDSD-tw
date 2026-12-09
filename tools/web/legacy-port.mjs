// Cổng cũ của kênh (bản Beta 1.3.0-rc.1 chạy cổng 4725, từ rc.2 đổi sang 5720 cho khỏi nhầm với bản chính thức 4720).
// Máy đang chạy rc.1 tự cập nhật bằng apply-update.mjs CỦA rc.1: nó chờ /api/health của bản mới ở cổng cũ
// (plan.port = cổng lúc ghi kế hoạch), không thấy thì sau 2 phút trả về bản cũ; trang web đang mở cũng hỏi /api/health
// ở cổng cũ để biết lúc tải lại. Nên bản mới nghe thêm cổng cũ:
//   GET /api/health    → trả đúng như cổng chính (kèm movedTo) — cập nhật thành công, trang tự tải lại
//   GET/HEAD trang khác → chuyển (307) sang cổng mới, giữ đường dẫn — đường tắt, trang đã lưu dấu vẫn mở được
//   còn lại            → 410 kèm địa chỉ mới
// Chỉ nhận Host localhost/127.0.0.1 đúng cổng cũ (chống DNS rebinding như cổng chính). Cổng cũ bận thì bỏ qua.
// Bỏ khi bản Beta lên chính thức (1.3.0) — xem memory-bank/09 bẫy #51.
import http from 'node:http';

export function legacyHandler({ port, target, health }) {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  return (req, res) => {
    const host = String(req.headers.host ?? '').toLowerCase();
    const json = (status, body, headers = {}) => {
      const data = Buffer.from(JSON.stringify(body));
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length, 'cache-control': 'no-store', ...headers });
      res.end(req.method === 'HEAD' ? undefined : data);
    };
    if (!hosts.has(host)) return json(403, { error: 'Host không hợp lệ.' });
    const name = host.split(':')[0];
    const to = `http://${name}:${target}`;
    const u = new URL(req.url, `http://${host}`);
    if (u.pathname === '/api/health' && ['GET', 'HEAD'].includes(req.method)) return json(200, { ...health(), movedTo: target });
    if (['GET', 'HEAD'].includes(req.method) && !u.pathname.startsWith('/api/')) {
      res.writeHead(307, { location: to + u.pathname + u.search, 'cache-control': 'no-store', 'content-length': 0 });
      return res.end();
    }
    return json(410, { error: `Ứng dụng đã chuyển sang ${to}`, movedTo: target });
  };
}

/** nghe các cổng cũ; cổng bận (ví dụ bản cũ còn chạy) thì ghi log rồi bỏ qua, không dừng máy chủ chính */
export function listenLegacy({ ports = [], target, health, log = console.log }) {
  return ports.filter((p) => +p && +p !== +target).map((port) => {
    const s = http.createServer(legacyHandler({ port, target, health }));
    s.on('error', (e) => log(`Cổng cũ ${port}: ${e.code === 'EADDRINUSE' ? 'đang bận, bỏ qua' : e.message}`));
    s.listen(port, '127.0.0.1', () => log(`Cổng cũ ${port} chuyển sang http://localhost:${target}`));
    return s;
  });
}
