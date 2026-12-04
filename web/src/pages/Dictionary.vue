<script setup>
// Từ điển cách đọc dùng chung cho mọi phim — MỘT danh sách: từ có sẵn của ứng dụng + từ TW tự thêm.
// Sửa / thêm / xoá / khôi phục lưu ngay vào từ điển chung (<dữ liệu>/tu-dien.json), không có nút Lưu chung.
// Ưu tiên khi đọc lời: cách đọc riêng của phim › từ điển chung › từ có sẵn. Từ có sẵn có nhiều dạng hoa/thường đọc như nhau
// (Menu/menu) được gộp một dòng: sửa một lần áp dụng cho mọi dạng (cách đọc phân biệt hoa thường, bẫy #37).
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MInput from '../components/mds/MInput.vue';
import MTag from '../components/mds/MTag.vue';
import MTabs from '../components/mds/MTabs.vue';
import MDialog from '../components/mds/MDialog.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MTooltip from '../components/mds/MTooltip.vue';
import { useToast } from '../components/mds/toast.js';
import { get, post, put, fmtDate } from '../lib/api.js';

const toast = useToast();
const loading = ref(true);
const saved = ref({ entries: [], updatedAt: null, max: 2000 }); // từ điển chung đã lưu: [{ src, say }]
const builtin = ref([]); // từ có sẵn: [{ src, say }]

async function load() {
  loading.value = true;
  try { const d = await get('/api/dictionary'); saved.value = d; builtin.value = d.builtin; }
  catch (e) { toast.error(e.message); }
  finally { loading.value = false; }
}
onMounted(load);

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lowFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const isUpper = (s) => !!s && s.charAt(0) !== s.charAt(0).toLowerCase();
/** cách đọc cho một dạng của từ: theo kiểu viết hoa chữ đầu của cách đọc có sẵn (Menu → "Me nu", menu → "me nu") */
const caseLike = (say, def) => (isUpper(def) ? capFirst(say) : lowFirst(say));

// ───── nhóm từ có sẵn: các dạng hoa/thường có cách đọc giống nhau (không kể hoa thường) là một nhóm
const groups = computed(() => {
  const by = new Map();
  for (const e of builtin.value) {
    const k = `${e.src.toLowerCase()}\u0000${e.say.toLowerCase()}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(e);
  }
  return [...by.values()].map((vs) => vs.sort((a, b) => Number(isUpper(a.src)) - Number(isUpper(b.src)))); // dạng thường đứng trước
});
const builtinSrc = computed(() => new Set(builtin.value.map((e) => e.src)));
const groupOf = (src) => groups.value.find((g) => g.some((e) => e.src === src)) ?? null;
const override = computed(() => new Map(saved.value.entries.map((e) => [e.src, e.say])));

// ───── các dòng hiển thị
const rows = computed(() => {
  const out = [];
  saved.value.entries.filter((e) => !builtinSrc.value.has(e.src)).forEach((e) => out.push({ key: `c:${e.src}`, kind: 'custom', srcs: [e.src], say: e.say }));
  for (const g of groups.value) {
    // tách theo cách đọc đang dùng: dạng nào đã sửa khác nhau thì hiện riêng cho đúng sự thật
    const by = new Map();
    for (const e of g) {
      const say = override.value.get(e.src) ?? e.say;
      const k = say.toLowerCase();
      if (!by.has(k)) by.set(k, { say, vs: [] });
      by.get(k).vs.push(e);
    }
    for (const { say, vs } of by.values()) {
      const def = vs[0].say;
      out.push({ key: `b:${vs.map((v) => v.src).join('|')}`, kind: 'builtin', srcs: vs.map((v) => v.src), say, def, changed: say !== def, group: g });
    }
  }
  return out;
});
const touched = (r) => r.kind === 'custom' || r.changed;
const tab = ref('all');
const q = ref('');
const shown = computed(() => {
  const list = rows.value.filter((r) => (tab.value === 'all' || touched(r)) && (!q.value.trim() || r.srcs.some((s) => fold(s).includes(fold(q.value))) || fold(r.say).includes(fold(q.value))));
  return [...list.filter(touched), ...list.filter((r) => !touched(r))]; // từ đã thêm/sửa lên đầu
});
const tabs = computed(() => [
  { key: 'all', label: `Tất cả (${rows.value.length})` },
  { key: 'mine', label: `Đã thêm hoặc sửa (${rows.value.filter(touched).length})` },
]);

// ───── sửa / thêm (một dòng một lúc)
const editing = ref(null); // { key, kind, src, say, group?, isNew }
const errors = ref({ src: '', say: '' });
const saving = ref(false);
const focusEdit = (which = 'say') => nextTick(() => { const el = document.querySelector(`[data-edit="${which}"] input`); el?.focus(); if (which === 'say') el?.select(); });
function startEdit(r) {
  editing.value = { key: r.key, kind: r.kind, src: r.srcs[0], say: r.say, group: r.group };
  errors.value = { src: '', say: '' };
  focusEdit('say');
}
function startAdd(src = '') {
  tab.value = 'all'; q.value = '';
  editing.value = { key: 'new', kind: 'new', src, say: '', isNew: true };
  errors.value = { src: '', say: '' };
  focusEdit(src ? 'say' : 'src');
}
const cancelEdit = () => { editing.value = null; };

/** danh sách từ điển chung sau khi áp một thay đổi; group = mọi dạng hoa/thường của từ có sẵn; say rỗng hoặc trùng mặc định = bỏ sửa */
function apply(list, { src, say, group }) {
  const vs = group ?? [{ src, say: null }];
  const drop = new Set(vs.map((v) => v.src));
  const keep = list.filter((e) => !drop.has(e.src));
  if (!say) return keep;
  const add = vs.map((v) => ({ src: v.src, say: v.say ? caseLike(say, v.say) : say })).filter((e) => e.say !== vs.find((v) => v.src === e.src).say);
  // giữ vị trí cũ nếu từ đã có, từ mới lên đầu
  const at = list.findIndex((e) => drop.has(e.src));
  if (at < 0) return [...add, ...keep];
  const before = list.slice(0, at).filter((e) => !drop.has(e.src));
  return [...before, ...add, ...keep.slice(before.length)];
}
/** kiểm tra dòng đang sửa → thay đổi cần lưu, hoặc null (đặt lỗi) */
function pending(ed, { silent = false } = {}) {
  if (!ed) return null;
  const src = clean(ed.src), say = clean(ed.say);
  const err = { src: '', say: '' };
  if (ed.isNew) {
    if (!src) err.src = 'Nhập từ';
    else if (src.length > 60) err.src = 'Từ tối đa 60 ký tự';
    else if (saved.value.entries.some((e) => e.src === src) && !builtinSrc.value.has(src)) err.src = 'Từ này đã có trong danh sách — bấm Sửa ở dòng đó';
  }
  if (!say) err.say = 'Nhập cách đọc';
  else if (say.length > 120) err.say = 'Cách đọc tối đa 120 ký tự';
  if (!silent) errors.value = err;
  if (err.src || err.say) return null;
  const group = ed.kind === 'builtin' ? ed.group : ed.isNew && builtinSrc.value.has(src) ? groupOf(src) : null;
  return { src, say, group };
}
async function commit(next, msg) {
  saving.value = true;
  try {
    const d = await put('/api/dictionary', { entries: next });
    saved.value = { ...saved.value, ...d };
    toast.success(msg);
    return true;
  } catch (e) { toast.error(e.message); return false; }
  finally { saving.value = false; }
}
async function saveEdit() {
  const p = pending(editing.value);
  if (!p) return focusEdit(errors.value.src ? 'src' : 'say');
  const def = p.group?.[0]?.say;
  const restore = def && p.say.toLowerCase() === def.toLowerCase();
  const ok = await commit(apply(saved.value.entries, restore ? { ...p, say: '' } : p),
    restore ? `"${p.src}" đọc theo mặc định: ${def}.` : `Đã lưu: "${p.src}" đọc là "${p.say}".`);
  if (ok) editing.value = null;
}
const restoreRow = (r) => commit(apply(saved.value.entries, { src: r.srcs[0], say: '', group: r.group }), `"${r.srcs[0]}" đọc theo mặc định: ${r.def}.`);
const removing = ref(null);
async function confirmRemove() {
  const r = removing.value;
  removing.value = null;
  await commit(apply(saved.value.entries, { src: r.srcs[0], say: '' }), `Đã xoá "${r.srcs[0]}" khỏi từ điển.`);
}

// ───── lấy cách đọc riêng đang ghi trong các phim
const collecting = ref(false);
const fromFilm = ref(null); // [{ src, say, films }]
async function fromFilms() {
  collecting.value = true;
  try {
    const { entries } = await get('/api/dictionary/from-films');
    const have = new Set(saved.value.entries.map((e) => e.src));
    const fresh = entries.filter((e) => !have.has(e.src) && (have.add(e.src), true));
    if (!fresh.length) return toast.info('Các phim không có cách đọc riêng nào chưa có trong từ điển.');
    fromFilm.value = fresh;
  } catch (e) { toast.error(e.message); }
  finally { collecting.value = false; }
}
async function addFromFilms() {
  const list = fromFilm.value;
  fromFilm.value = null;
  await commit([...list.map((e) => ({ src: e.src, say: e.say })), ...saved.value.entries], `Đã thêm ${list.length} từ từ các phim vào từ điển.`);
}

// ───── thử câu: theo từ điển đã lưu + dòng đang sửa (chưa cần bấm Lưu)
const testText = ref('');
const testOut = ref(null);
const testing = ref(false);
const previewEntries = computed(() => { const p = pending(editing.value, { silent: true }); return p ? apply(saved.value.entries, p) : saved.value.entries; });
let testTimer = null;
async function runTest() {
  if (!testText.value.trim()) { testOut.value = null; return; }
  testing.value = true;
  try { testOut.value = await post('/api/dictionary/preview', { text: testText.value, entries: previewEntries.value }); }
  catch (e) { testOut.value = { say: '', error: e.message }; }
  finally { testing.value = false; }
}
watch([testText, previewEntries], () => { clearTimeout(testTimer); testTimer = setTimeout(runTest, 400); });
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4">
      <h1 class="text-[20px] font-semibold leading-7">Từ điển cách đọc</h1>
      <span class="text-[var(--mds-text-secondary)]">Dùng chung cho mọi phim</span>
    </div>
    <div v-if="loading" class="grid flex-1 place-items-center"><MSpinner :size="24" /></div>
    <div v-else class="relative min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
        <section class="mds-card p-6">
          <h2 class="text-[16px] font-semibold">Thử cách đọc</h2>
          <p class="mb-3 mt-1 text-[var(--mds-text-secondary)]">Gõ một câu để xem giọng đọc sẽ đọc thế nào (theo từ điển, kể cả dòng đang sửa chưa lưu).</p>
          <MInput v-model="testText" placeholder="Ví dụ: Bấm vào menu popup để gửi email kèm CC và BCC" clearable />
          <div v-if="testOut" class="mt-3 rounded-lg bg-[var(--mds-bg-disabled)] p-3">
            <div class="flex items-center gap-2 text-[var(--mds-text-secondary)]">Máy sẽ đọc <MSpinner v-if="testing" :size="12" /></div>
            <div class="mt-1 font-medium">{{ testOut.error || testOut.say }}</div>
            <div v-if="testOut.warnings?.length" class="mt-2 flex flex-wrap items-center gap-1 text-[var(--mds-text-secondary)]">
              Chưa rõ cách đọc:
              <MTag v-for="w in testOut.warnings.filter((x) => x.src)" :key="w.src" size="sm" color="warning">{{ w.src }}</MTag>
              <MButton v-if="testOut.warnings.some((x) => x.code === 'UNKNOWN_ACRONYM')" variant="link" @click="startAdd(testOut.warnings.find((x) => x.code === 'UNKNOWN_ACRONYM').src)">Thêm vào từ điển</MButton>
            </div>
          </div>
        </section>

        <section class="mds-card p-6">
          <h2 class="text-[16px] font-semibold">Danh sách từ</h2>
          <p class="mt-1 text-[var(--mds-text-secondary)]">Từ, tên tiếng Anh, viết tắt mà giọng đọc hay đọc sai. Gồm các từ có sẵn đã duyệt theo quy chuẩn TW và từ đội tự thêm. Bấm "Sửa", nhập cách đọc rồi "Lưu" (hoặc Enter): lưu ngay, mọi phim đọc theo, sửa lại được nhiều lần. Cách đọc riêng của từng phim (tab Kịch bản) vẫn được ưu tiên hơn.</p>
          <p class="field-hint">{{ saved.entries.length }} từ đã thêm hoặc sửa{{ saved.updatedAt ? ` · lưu lúc ${fmtDate(saved.updatedAt)}` : '' }}. Phim đã dựng cần bấm "Sửa lời/giọng" để sinh lại câu có từ vừa đổi.</p>
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <div class="w-[240px]"><MInput v-model="q" placeholder="Tìm từ hoặc cách đọc" clearable /></div>
            <MTabs v-model="tab" :tabs="tabs" variant="pill" />
            <div class="flex-1" />
            <MTooltip content="Lấy các từ đã ghi ở 'Cách đọc riêng' của từng phim mà từ điển chưa có">
              <MButton variant="secondary" :loading="collecting" @click="fromFilms"><template #icon><MIcon name="file-import" :size="16" /></template>Lấy từ các phim</MButton>
            </MTooltip>
            <MButton variant="primary" :disabled="saving" @click="startAdd()"><template #icon><MIcon name="plus" :size="16" /></template>Thêm từ</MButton>
          </div>

          <div class="mt-4 rounded-lg border border-[var(--mds-border-light)]">
            <!-- dòng thêm từ mới -->
            <div v-if="editing?.isNew" class="flex items-start gap-3 border-b border-[var(--mds-border-light)] bg-[var(--mds-brand-50)] px-3 py-2">
              <div class="w-[200px] shrink-0" data-edit="src"><MInput v-model="editing.src" placeholder="Từ trong lời thoại" :error="errors.src" :disabled="saving" @keydown.enter="saveEdit" @keydown.esc="cancelEdit" /></div>
              <MIcon name="arrow-right" :size="14" class="mt-[11px] shrink-0 text-[var(--mds-text-muted)]" />
              <div class="min-w-0 flex-1" data-edit="say"><MInput v-model="editing.say" placeholder="Đọc là" :error="errors.say" :disabled="saving" @keydown.enter="saveEdit" @keydown.esc="cancelEdit" /></div>
              <MButton variant="secondary" :disabled="saving" @click="cancelEdit">Hủy</MButton>
              <MButton variant="primary" :loading="saving" @click="saveEdit">Lưu</MButton>
            </div>
            <div v-if="!shown.length" class="p-6 text-center text-[var(--mds-text-secondary)]">
              {{ q.trim() ? `Không có từ nào khớp "${q}".` : 'Chưa thêm hoặc sửa từ nào. Bấm "Thêm từ", hoặc "Sửa" ở một từ có sẵn.' }}
            </div>
            <div v-for="r in shown" :key="r.key" class="flex min-h-[48px] items-center gap-3 border-b border-[var(--mds-border-light)] px-3 py-2 last:border-b-0">
              <span class="w-[200px] shrink-0 break-words font-medium">{{ r.srcs.join(' · ') }}</span>
              <MIcon name="arrow-right" :size="14" class="shrink-0 text-[var(--mds-text-muted)]" />
              <template v-if="editing?.key === r.key">
                <div class="min-w-0 flex-1" data-edit="say"><MInput v-model="editing.say" placeholder="Đọc là" :error="errors.say" :disabled="saving" @keydown.enter="saveEdit" @keydown.esc="cancelEdit" /></div>
                <MButton variant="secondary" :disabled="saving" @click="cancelEdit">Hủy</MButton>
                <MButton variant="primary" :loading="saving" @click="saveEdit">Lưu</MButton>
              </template>
              <template v-else>
                <span class="min-w-0 flex-1">
                  {{ r.say }}
                  <span v-if="r.changed" class="ml-1 text-[12px] text-[var(--mds-text-muted)]">(mặc định: {{ r.def }})</span>
                </span>
                <MTag v-if="r.kind === 'custom'" size="sm" color="success">Đã thêm</MTag>
                <MTag v-else-if="r.changed" size="sm" color="brand">Đã sửa</MTag>
                <MButton variant="link" :disabled="saving" @click="startEdit(r)">Sửa</MButton>
                <MButton v-if="r.changed" variant="link" :disabled="saving" @click="restoreRow(r)">Khôi phục</MButton>
                <MButton v-if="r.kind === 'custom'" variant="link" :disabled="saving" class="!text-[var(--mds-danger)]" @click="removing = r">Xoá</MButton>
              </template>
            </div>
          </div>
        </section>
      </div>
    </div>

    <MDialog :model-value="!!removing" type="danger" title="Xoá từ khỏi từ điển?" confirm-text="Xoá" @update:model-value="(v) => !v && (removing = null)" @confirm="confirmRemove">
      Giọng đọc sẽ không còn đọc "{{ removing?.srcs[0] }}" là "{{ removing?.say }}" nữa.
    </MDialog>
    <MDialog :model-value="!!fromFilm" type="confirm" :title="`Thêm ${fromFilm?.length ?? 0} từ từ các phim?`" confirm-text="Thêm vào từ điển" @update:model-value="(v) => !v && (fromFilm = null)" @confirm="addFromFilms">
      <div class="max-h-[300px] overflow-y-auto">
        <div v-for="e in fromFilm ?? []" :key="e.src" class="flex gap-2 py-1">
          <b class="shrink-0">{{ e.src }}</b><span>→ {{ e.say }}</span>
          <span v-if="e.films?.length" class="truncate text-[var(--mds-text-secondary)]">({{ e.films.join(', ') }})</span>
        </div>
      </div>
    </MDialog>
  </div>
</template>
