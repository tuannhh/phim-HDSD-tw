// Ghi chú phát hành (Markdown đơn giản của GitHub Release) → HTML an toàn: thoát ký tự trước rồi mới đổi tiêu đề/gạch đầu dòng/đậm/mã.
// Tiêu đề nhóm theo quy ước ghi chú (memory-bank/07): "Tính năng mới", "Cải tiến", "Sửa lỗi" → thêm lớp để tô màu nhãn.
const KIND = [
  [/tính năng/i, 'feature'],
  [/cải tiến|thay đổi/i, 'improve'],
  [/sửa lỗi|lỗi/i, 'fix'],
  [/lưu ý|chú ý|cần biết/i, 'note'],
];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');

export function notesHtml(md) {
  const out = [];
  let list = false;
  for (const raw of String(md ?? '').split(/\r?\n/)) {
    const l = raw.trimEnd();
    const li = /^\s*[-*]\s+(.*)$/.exec(l);
    if (!li && list) { out.push('</ul>'); list = false; }
    if (li) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(li[1])}</li>`); }
    else if (/^#{1,6}\s/.test(l)) {
      const t = l.replace(/^#+\s*/, '');
      const kind = KIND.find(([re]) => re.test(t))?.[1];
      out.push(`<h3${kind ? ` class="kind-${kind}"` : ''}>${inline(t)}</h3>`);
    } else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}

/** các bản mới hơn bản đang dùng (máy chủ trả `changes`, mới → cũ); máy chủ cũ chỉ có `notes` của bản mới nhất */
export const changesOf = (u) => (u?.changes?.length ? u.changes : u?.latest ? [{ version: u.latest, notes: u.notes ?? '', publishedAt: u.publishedAt }] : []);
