<script setup>
// Từ điển cách đọc dùng chung cho mọi phim. Ưu tiên khi đọc: cách đọc riêng của phim › từ điển chung › từ có sẵn của ứng dụng.
// Màn hình sửa: Lưu/Hủy ghim cuối trang, Primary "Lưu" ngoài cùng bên phải (MDS).
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MInput from '../components/mds/MInput.vue';
import MTag from '../components/mds/MTag.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MTooltip from '../components/mds/MTooltip.vue';
import { useToast } from '../components/mds/toast.js';
import { get, post, put, fmtDate } from '../lib/api.js';

const toast = useToast();
const loading = ref(true);
const saved = ref({ entries: [], updatedAt: null, max: 2000 });
const builtin = ref([]);
const rows = ref([]); // [{ src, say, key }]
let seq = 0;
const row = (e = {}) => ({ src: e.src ?? '', say: e.say ?? '', key: ++seq });

async function load() {
  loading.value = true;
  try {
    const d = await get('/api/dictionary');
    saved.value = d;
    builtin.value = d.builtin;
    rows.value = d.entries.map(row);
  } catch (e) { toast.error(e.message); }
  finally { loading.value = false; }
}
onMounted(load);

const pack = (list) => list.filter((r) => r.src.trim() || r.say.trim()).map((r) => ({ src: r.src.trim(), say: r.say.trim() }));
const dirty = computed(() => JSON.stringify(pack(rows.value)) !== JSON.stringify(saved.value.entries));

// tìm trong từ điển chung
const q = ref('');
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const shown = computed(() => (q.value.trim() ? rows.value.filter((r) => fold(r.src).includes(fold(q.value)) || fold(r.say).includes(fold(q.value))) : rows.value));
// lỗi từng dòng: thiếu một vế, hoặc trùng từ (phân biệt hoa thường như khi đọc)
const rowError = computed(() => {
  const count = {};
  for (const r of rows.value) if (r.src.trim()) count[r.src.trim()] = (count[r.src.trim()] ?? 0) + 1;
  return Object.fromEntries(rows.value.map((r) => {
    const s = r.src.trim(), v = r.say.trim();
    return [r.key, !s && !v ? '' : !s ? 'Nhập từ' : !v ? 'Nhập cách đọc' : count[s] > 1 ? 'Từ bị nhập hai lần' : ''];
  }));
});
const hasError = computed(() => Object.values(rowError.value).some(Boolean));
// thiếu một vế chỉ báo đỏ sau khi bấm Lưu (đang gõ dở thì chưa báo); trùng từ báo ngay
const tried = ref(false);
const shownError = (r) => { const e = rowError.value[r.key]; return e === 'Từ bị nhập hai lần' || tried.value ? e : ''; };
const builtinSet = computed(() => new Set(builtin.value.map((e) => e.src)));

function add(e) {
  q.value = '';
  const r = row(e);
  rows.value.unshift(r);
  // nhập ngay vào dòng mới: dòng trống → ô từ; chép từ có sẵn → ô cách đọc
  nextTick(() => document.querySelectorAll(`[data-row="${r.key}"] input`)[e?.src ? 1 : 0]?.focus());
}
const remove = (r) => { rows.value = rows.value.filter((x) => x !== r); };

const saving = ref(false);
async function save() {
  if (hasError.value) {
    tried.value = true;
    // focus ô lỗi đầu tiên (quy chuẩn MDS); dòng lỗi có thể đang bị ô tìm kiếm ẩn đi
    const bad = rows.value.find((r) => rowError.value[r.key]);
    if (bad && !shown.value.includes(bad)) q.value = '';
    nextTick(() => document.querySelectorAll(`[data-row="${bad?.key}"] input`)[rowError.value[bad?.key] === 'Nhập cách đọc' ? 1 : 0]?.focus());
    return toast.warning('Còn dòng chưa hợp lệ (tô đỏ) — sửa hoặc xoá dòng đó rồi lưu.');
  }
  tried.value = false;
  saving.value = true;
  try {
    const d = await put('/api/dictionary', { entries: pack(rows.value) });
    saved.value = { ...saved.value, ...d };
    rows.value = d.entries.map(row);
    toast.success(`Đã lưu từ điển (${d.entries.length} từ). Áp dụng cho các câu được sinh giọng từ giờ.`);
  } catch (e) { toast.error(e.message); }
  finally { saving.value = false; }
}
const cancel = () => { rows.value = saved.value.entries.map(row); };
function onKey(e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (dirty.value && !saving.value) save(); } }
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

// gom cách đọc riêng đang ghi trong các phim
const collecting = ref(false);
async function fromFilms() {
  collecting.value = true;
  try {
    const { entries } = await get('/api/dictionary/from-films');
    const have = new Set(rows.value.map((r) => r.src.trim()));
    const fresh = entries.filter((e) => !have.has(e.src) && (have.add(e.src), true));
    if (!fresh.length) return toast.info('Các phim không có cách đọc riêng nào chưa có trong từ điển.');
    rows.value = [...fresh.map(row), ...rows.value];
    toast.success(`Đã thêm ${fresh.length} từ từ các phim vào danh sách. Xem lại rồi bấm Lưu.`);
  } catch (e) { toast.error(e.message); }
  finally { collecting.value = false; }
}

// thử câu: máy sẽ đọc thế nào (theo từ điển đang soạn, chưa cần lưu)
const testText = ref('');
const testOut = ref(null);
const testing = ref(false);
let testTimer = null;
async function runTest() {
  if (!testText.value.trim()) { testOut.value = null; return; }
  testing.value = true;
  try { testOut.value = await post('/api/dictionary/preview', { text: testText.value, entries: hasError.value ? saved.value.entries : pack(rows.value) }); }
  catch (e) { testOut.value = { say: '', error: e.message }; }
  finally { testing.value = false; }
}
watch([testText, rows], () => { clearTimeout(testTimer); testTimer = setTimeout(runTest, 400); }, { deep: true });

// từ có sẵn của ứng dụng: hiện cách đọc đang dùng (theo từ điển chung trên trang); bấm Sửa → sửa cách đọc ngay tại dòng,
// Lưu là ghi luôn vào từ điển chung (không đợi nút Lưu cuối trang). Sửa được nhiều lần; Khôi phục = bỏ cách đọc riêng.
const showBuiltin = ref(false);
const bq = ref('');
const current = computed(() => new Map(pack(rows.value).filter((r) => r.src && r.say).map((r) => [r.src, r.say])));
const sayOf = (e) => current.value.get(e.src) ?? e.say;
const changed = (e) => sayOf(e) !== e.say;
const builtinShown = computed(() => builtin.value.filter((e) => !bq.value.trim() || fold(e.src).includes(fold(bq.value)) || fold(e.say).includes(fold(bq.value)) || fold(sayOf(e)).includes(fold(bq.value))));
const bEdit = ref(null); // { src, say } dòng đang sửa
const bError = ref('');
const bSaving = ref(false);
const bInput = () => document.querySelector('[data-bedit] input');
function editBuiltin(e) { bEdit.value = { src: e.src, say: sayOf(e) }; bError.value = ''; nextTick(() => { bInput()?.focus(); bInput()?.select(); }); }
/** ghi cách đọc mới của một từ có sẵn vào từ điển chung; say trùng cách đọc mặc định → bỏ khỏi từ điển chung */
async function saveBuiltin(e, say) {
  say = String(say ?? '').replace(/\s+/g, ' ').trim();
  if (!say) { bError.value = 'Nhập cách đọc'; return nextTick(() => bInput()?.focus()); }
  const restore = say === e.say;
  const list = saved.value.entries;
  const next = restore ? list.filter((x) => x.src !== e.src)
    : list.some((x) => x.src === e.src) ? list.map((x) => (x.src === e.src ? { src: e.src, say } : x))
    : [{ src: e.src, say }, ...list];
  const wasClean = !dirty.value;
  bSaving.value = true;
  try {
    const d = await put('/api/dictionary', { entries: next });
    saved.value = { ...saved.value, ...d };
    if (wasClean) rows.value = d.entries.map(row);
    else { // còn sửa dở ở trên: chỉ cập nhật đúng từ này, giữ nguyên các dòng khác đang sửa
      const i = rows.value.findIndex((r) => r.src.trim() === e.src);
      if (restore) rows.value = rows.value.filter((r) => r.src.trim() !== e.src);
      else if (i >= 0) rows.value[i].say = say;
      else rows.value.unshift(row({ src: e.src, say }));
    }
    bEdit.value = null;
    toast.success(restore ? `"${e.src}" đọc lại theo mặc định: ${e.say}.` : `Đã lưu: "${e.src}" đọc là "${say}".`);
  } catch (err) { bError.value = err.message; nextTick(() => bInput()?.focus()); }
  finally { bSaving.value = false; }
}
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
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="text-[16px] font-semibold">Từ điển chung</h2>
              <p class="mt-1 text-[var(--mds-text-secondary)]">Từ, tên tiếng Anh, viết tắt mà giọng đọc hay đọc sai. Ghi một lần, mọi phim đều đọc theo. Phân biệt chữ hoa và chữ thường (ví dụ CC và Cc là hai từ). Cách đọc riêng của từng phim (tab Kịch bản) vẫn được ưu tiên hơn.</p>
              <p class="field-hint">{{ saved.entries.length }} từ{{ saved.updatedAt ? ` · lưu lúc ${fmtDate(saved.updatedAt)}` : '' }}. Đổi từ điển xong, phim đã dựng cần bấm "Sửa lời/giọng" để sinh lại câu có từ đó.</p>
            </div>
          </div>
          <div class="mt-4 flex items-center gap-2">
            <div class="w-[260px]"><MInput v-model="q" placeholder="Tìm từ hoặc cách đọc" clearable /></div>
            <div class="flex-1" />
            <MTooltip content="Lấy các từ đã ghi ở 'Cách đọc riêng' của từng phim mà từ điển chung chưa có">
              <MButton variant="secondary" :loading="collecting" @click="fromFilms"><template #icon><MIcon name="file-import" :size="16" /></template>Lấy từ các phim</MButton>
            </MTooltip>
            <MButton variant="secondary" @click="add()"><template #icon><MIcon name="plus" :size="16" /></template>Thêm từ</MButton>
          </div>
          <div class="mt-4 flex flex-col gap-2">
            <div v-if="!rows.length" class="rounded-lg bg-[var(--mds-bg-disabled)] p-6 text-center text-[var(--mds-text-secondary)]">
              Chưa có từ nào. Bấm "Thêm từ", hoặc "Lấy từ các phim" để gom cách đọc riêng đã ghi trong các phim.
            </div>
            <div v-else-if="!shown.length" class="p-4 text-center text-[var(--mds-text-secondary)]">Không có từ nào khớp "{{ q }}".</div>
            <div v-for="r in shown" :key="r.key" :data-row="r.key" class="flex items-start gap-2">
              <div class="w-[240px]"><MInput v-model="r.src" placeholder="Từ trong lời thoại" :error="['Nhập từ', 'Từ bị nhập hai lần'].includes(shownError(r)) ? shownError(r) : ''" /></div>
              <MIcon name="arrow-right" :size="16" class="mt-[10px] text-[var(--mds-text-muted)]" />
              <div class="w-[320px]"><MInput v-model="r.say" placeholder="Đọc là" :error="shownError(r) === 'Nhập cách đọc' ? shownError(r) : ''" /></div>
              <MTag v-if="builtinSet.has(r.src.trim())" size="sm" color="warning" class="mt-[7px]">Ghi đè từ có sẵn</MTag>
              <MButton variant="icon" aria-label="Xoá từ" title="Xoá từ" @click="remove(r)"><MIcon name="trash" :size="16" /></MButton>
            </div>
          </div>
        </section>

        <section class="mds-card p-6">
          <h2 class="text-[16px] font-semibold">Thử cách đọc</h2>
          <p class="mb-3 mt-1 text-[var(--mds-text-secondary)]">Gõ một câu để xem giọng đọc sẽ đọc thế nào theo từ điển đang soạn (chưa cần lưu).</p>
          <MInput v-model="testText" placeholder="Ví dụ: Gửi email kèm CC và BCC trong MISA AMIS" clearable />
          <div v-if="testOut" class="mt-3 rounded-lg bg-[var(--mds-bg-disabled)] p-3">
            <div class="flex items-center gap-2 text-[var(--mds-text-secondary)]">Máy sẽ đọc <MSpinner v-if="testing" :size="12" /></div>
            <div class="mt-1 font-medium">{{ testOut.error || testOut.say }}</div>
            <div v-if="testOut.warnings?.length" class="mt-2 flex flex-wrap items-center gap-1 text-[var(--mds-text-secondary)]">
              Chưa rõ cách đọc:
              <MTag v-for="w in testOut.warnings.filter((x) => x.src)" :key="w.src" size="sm" color="warning">{{ w.src }}</MTag>
              <MButton v-if="testOut.warnings.some((x) => x.code === 'UNKNOWN_ACRONYM')" variant="link" @click="add({ src: testOut.warnings.find((x) => x.code === 'UNKNOWN_ACRONYM').src })">Thêm vào từ điển</MButton>
            </div>
          </div>
        </section>

        <section class="mds-card p-6">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h2 class="text-[16px] font-semibold">Từ có sẵn của ứng dụng ({{ builtin.length }} từ)</h2>
              <p class="mt-1 text-[var(--mds-text-secondary)]">Cách đọc đã duyệt theo quy chuẩn TW, đi kèm ứng dụng. Muốn đọc khác: bấm "Sửa", nhập cách đọc mới rồi bấm Lưu (lưu ngay, sửa lại được nhiều lần). "Khôi phục" để về cách đọc mặc định.</p>
            </div>
            <MButton variant="secondary" @click="showBuiltin = !showBuiltin">{{ showBuiltin ? 'Ẩn danh sách' : 'Xem danh sách' }}</MButton>
          </div>
          <div v-if="showBuiltin" class="mt-4">
            <div class="mb-2 w-[260px]"><MInput v-model="bq" placeholder="Tìm từ có sẵn" clearable /></div>
            <div class="max-h-[420px] overflow-y-auto rounded-lg border border-[var(--mds-border-light)]">
              <div v-for="e in builtinShown" :key="e.src" class="flex min-h-[48px] items-center gap-3 border-b border-[var(--mds-border-light)] px-3 py-2 last:border-b-0">
                <span class="w-[200px] shrink-0 font-medium">{{ e.src }}</span>
                <MIcon name="arrow-right" :size="14" class="shrink-0 text-[var(--mds-text-muted)]" />
                <template v-if="bEdit?.src === e.src">
                  <div class="min-w-0 flex-1" data-bedit>
                    <MInput v-model="bEdit.say" placeholder="Đọc là" :error="bError" :disabled="bSaving" @keydown.enter="saveBuiltin(e, bEdit.say)" @keydown.esc="bEdit = null" />
                  </div>
                  <MButton variant="secondary" :disabled="bSaving" @click="bEdit = null">Hủy</MButton>
                  <MButton variant="primary" :loading="bSaving" @click="saveBuiltin(e, bEdit.say)">Lưu</MButton>
                </template>
                <template v-else>
                  <span class="min-w-0 flex-1">
                    {{ sayOf(e) }}
                    <span v-if="changed(e)" class="ml-1 text-[12px] text-[var(--mds-text-muted)]">(mặc định: {{ e.say }})</span>
                  </span>
                  <MTag v-if="changed(e)" size="sm" color="brand">Đã sửa</MTag>
                  <MButton variant="link" :disabled="bSaving" @click="editBuiltin(e)">Sửa</MButton>
                  <MButton v-if="changed(e)" variant="link" :disabled="bSaving" @click="saveBuiltin(e, e.say)">Khôi phục</MButton>
                </template>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- Lưu/Hủy ghim cuối trang; Primary ngoài cùng bên phải -->
    <div v-if="!loading" class="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4 py-3">
      <span class="text-[var(--mds-text-secondary)]">{{ dirty ? 'Có thay đổi chưa lưu.' : '' }}</span>
      <div class="flex items-center gap-2">
        <MButton variant="secondary" :disabled="!dirty || saving" @click="cancel">Hủy thay đổi</MButton>
        <MTooltip content="Lưu" shortcut="Ctrl+S">
          <MButton variant="primary" :loading="saving" :disabled="!dirty" @click="save">Lưu</MButton>
        </MTooltip>
      </div>
    </div>
  </div>
</template>
