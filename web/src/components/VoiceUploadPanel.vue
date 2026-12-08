<script setup>
// Voice thu sẵn của TW (giọng vùng miền riêng / đồng nhất cả series): tải file thu → ứng dụng tự cắt thành từng câu theo
// kịch bản → TW nghe thử từng đoạn, chỉnh điểm cắt nếu lệch → áp dụng (dựng lại tiếng, không gọi VieNeu).
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MInput from './mds/MInput.vue';
import MTag from './mds/MTag.vue';
import MTooltip from './mds/MTooltip.vue';
import MUpload from './mds/MUpload.vue';
import MDialog from './mds/MDialog.vue';
import { useToast } from './mds/toast.js';
import { put, del, upload, fmtBytes, fmtTime } from '../lib/api.js';
import { stopSample } from '../lib/sample.js';

const props = defineProps({
  slug: { type: String, required: true },
  detail: { type: Object, required: true },
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['update:detail', 'apply']);
const toast = useToast();

const vu = computed(() => props.detail?.voiceUpload ?? null);
const using = computed(() => props.detail?.film?.voiceSource === 'upload');

// ───── tải file thu
const items = ref([]);
const uploading = ref(false);
async function pick(files) {
  const f = files[0];
  if (!f) return;
  const item = reactive({ id: 'rec', name: f.name, size: f.size, status: 'uploading', progress: 0 });
  items.value = [item];
  uploading.value = true;
  try {
    const r = await upload(`/api/films/${props.slug}/voice-upload?name=${encodeURIComponent(f.name)}`, f, (p) => { item.progress = p; });
    emit('update:detail', r);
    items.value = [];
    if (r.warning) toast.warning(r.warning);
    else if (r.voiceUpload?.cuts?.length) toast.success(`Đã cắt voice thành ${r.voiceUpload.cuts.length} câu. Nghe lại từng câu bên dưới.`);
    else toast.success('Đã tải voice. Khi có kịch bản, ứng dụng sẽ cắt theo từng câu.');
  } catch (e) {
    item.status = 'error';
    item.errorMessage = e.message;
    toast.error(e.message);
  } finally { uploading.value = false; }
}
const tooBig = () => toast.error('File voice quá lớn (tối đa 500 MB). Xuất lại dạng mp3 hoặc m4a.');

// ───── điểm cắt (giây, 2 chữ số thập phân trên trang)
const cuts = ref([]); // nạp từ vu ở cuối phần script (watch cần stop() khai báo trước)
const dirty = computed(() => cuts.value.some((c) => c.s !== c.start.toFixed(2) || c.e !== c.end.toFixed(2)));
const lenOf = (c) => Math.max(0, +c.e - +c.s);
const saving = ref('');
async function saveCuts(quiet = false) {
  saving.value = 'save';
  try {
    emit('update:detail', await put(`/api/films/${props.slug}/voice-upload`, { cuts: cuts.value.map((c) => ({ id: c.id, start: +c.s, end: +c.e })) }));
    if (!quiet) toast.success('Đã lưu điểm cắt.');
    return true;
  } catch (e) { toast.error(e.message); return false; } finally { saving.value = ''; }
}
async function autoSplit() {
  saving.value = 'auto';
  try { emit('update:detail', await put(`/api/films/${props.slug}/voice-upload`, { auto: true })); toast.success('Đã cắt lại tự động theo kịch bản hiện tại.'); }
  catch (e) { toast.error(e.message); } finally { saving.value = ''; }
}
const confirmDel = ref(false);
async function remove() {
  confirmDel.value = false;
  try { emit('update:detail', await del(`/api/films/${props.slug}/voice-upload`)); toast.success('Đã xoá file thu. Phim dùng lại giọng VieNeu.'); }
  catch (e) { toast.error(e.message); }
}
async function apply() {
  if (dirty.value && !(await saveCuts(true))) return;
  saving.value = 'apply';
  try {
    if (!using.value) emit('update:detail', await put(`/api/films/${props.slug}`, { voiceSource: 'upload' }));
    emit('apply');
  } catch (e) { toast.error(e.message); } finally { saving.value = ''; }
}

// ───── nghe thử một đoạn: phát file thu từ điểm bắt đầu, tự dừng ở điểm kết thúc
const audio = new Audio();
audio.preload = 'none';
const playing = ref('');
let raf = 0;
function stop() { cancelAnimationFrame(raf); audio.pause(); playing.value = ''; }
async function play(c) {
  stopSample();
  if (playing.value === c.id) return stop();
  stop();
  const src = `/api/films/${props.slug}/file?p=voice-upload&v=${encodeURIComponent(vu.value?.uploadedAt ?? '')}`;
  if (!audio.src.endsWith(src)) { audio.src = src; audio.load(); }
  playing.value = c.id;
  try {
    if (audio.readyState < 1) await new Promise((ok, no) => { audio.addEventListener('loadedmetadata', ok, { once: true }); audio.addEventListener('error', no, { once: true }); });
    audio.currentTime = +c.s;
    await audio.play();
  } catch { playing.value = ''; toast.error('Không phát được file thu.'); return; }
  const end = +c.e;
  const tick = () => { if (audio.paused || audio.currentTime >= end) { stop(); return; } raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
}
onBeforeUnmount(() => { stop(); audio.removeAttribute('src'); });
// trang cha hỏi "còn điểm cắt chưa lưu?" trước khi dựng, và lưu hộ khi TW chọn "Lưu tất cả"
defineExpose({ dirty, saveCuts });
watch(vu, (v) => { cuts.value = (v?.cuts ?? []).map((c) => ({ ...c, s: c.start.toFixed(2), e: c.end.toFixed(2) })); stop(); }, { immediate: true });
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-[var(--mds-text-secondary)]">
      Đọc lần lượt từng câu đúng theo kịch bản bên dưới, <b>nghỉ khoảng 1 giây giữa hai câu</b>. Ứng dụng tự cắt file thành từng câu
      (không dùng VieNeu cho phim này); nghe lại và chỉnh điểm cắt nếu lệch.
    </p>
    <MUpload :model-value="items" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aac" :multiple="false" :maxSizeMB="500" :disabled="uploading || busy"
      :label="vu ? 'Tải file thu khác (thay file hiện tại)' : 'Tải file voice đã thu (wav, mp3, m4a…)'" @select-files="pick" @oversized="tooBig" />

    <template v-if="vu">
      <div class="flex flex-wrap items-center gap-2">
        <MIcon name="file-music" :size="16" class="text-[var(--mds-icon-neutral)]" />
        <span class="font-medium">{{ vu.name }}</span>
        <span class="text-[var(--mds-text-secondary)]">{{ fmtTime(vu.duration) }} · {{ fmtBytes(vu.size) }} · cắt thành {{ vu.cuts.length }} câu{{ vu.manual ? ' (đã chỉnh tay)' : '' }}</span>
        <MTag v-if="using" size="sm" color="success">Phim đang dùng voice này</MTag>
        <span class="flex-1" />
        <MButton variant="secondary" :loading="saving === 'auto'" :disabled="!!saving || busy" @click="autoSplit">
          <template #icon><MIcon name="scissors" :size="16" /></template>
          Cắt lại tự động
        </MButton>
        <MButton variant="secondary" :disabled="!!saving || busy" @click="confirmDel = true">
          <template #icon><MIcon name="trash" :size="16" /></template>
          Xoá file thu
        </MButton>
      </div>
      <div v-if="vu.stale" class="flex items-center gap-2 rounded-lg bg-[var(--mds-warning-soft)] px-3 py-2">
        <MIcon name="alert-triangle" :size="16" class="shrink-0 text-[var(--mds-warning)]" />
        <span>Kịch bản đã thêm/bớt câu sau lần cắt — bấm <b>Cắt lại tự động</b> (khi dựng, ứng dụng cũng tự cắt lại).</span>
      </div>
      <p v-else-if="!vu.cuts.length" class="text-[var(--mds-text-secondary)]">Chưa cắt: phim chưa có kịch bản, hoặc file thu chưa đủ chỗ nghỉ giữa các câu.</p>

      <div v-if="cuts.length" class="flex flex-col">
        <div class="flex items-center gap-3 border-b border-[var(--mds-border-light)] pb-2 text-[12px] font-medium text-[var(--mds-text-secondary)]">
          <span class="w-12 shrink-0">Câu</span><span class="min-w-0 flex-1">Lời thoại</span>
          <span class="w-[100px] shrink-0">Bắt đầu (giây)</span><span class="w-[100px] shrink-0">Kết thúc (giây)</span>
          <span class="w-12 shrink-0 text-right">Dài</span><span class="w-8 shrink-0" />
        </div>
        <div class="max-h-[420px] overflow-y-auto">
          <div v-for="c in cuts" :key="c.id" class="flex items-center gap-3 border-b border-[var(--mds-border-light)] py-1.5 last:border-b-0" :class="playing === c.id ? 'bg-[var(--mds-brand-50)]' : ''">
            <span class="w-12 shrink-0 font-medium text-[var(--mds-text-secondary)]">{{ c.id }}</span>
            <span class="min-w-0 flex-1 truncate" :title="c.text">{{ c.text }}</span>
            <div class="w-[100px] shrink-0"><MInput v-model="c.s" type="number" :aria-label="`Bắt đầu câu ${c.id}`" /></div>
            <div class="w-[100px] shrink-0"><MInput v-model="c.e" type="number" :aria-label="`Kết thúc câu ${c.id}`" /></div>
            <span class="w-12 shrink-0 text-right tabular-nums text-[var(--mds-text-secondary)]">{{ lenOf(c).toFixed(1) }}s</span>
            <MTooltip content="Nghe đoạn này">
              <MButton variant="icon" :aria-label="`Nghe đoạn câu ${c.id}`" @click="play(c)"><MIcon :name="playing === c.id ? 'player-stop' : 'player-play'" :size="16" /></MButton>
            </MTooltip>
          </div>
        </div>
      </div>

      <div v-if="cuts.length" class="flex items-center justify-end gap-2">
        <MButton variant="secondary" :disabled="!dirty || !!saving" :loading="saving === 'save'" @click="saveCuts()">Lưu điểm cắt</MButton>
        <MButton variant="primary" :disabled="!!saving || busy || vu.stale || (using && !dirty)" :loading="saving === 'apply'" @click="apply">
          <template #icon><MIcon name="device-floppy" :size="16" /></template>
          {{ using ? 'Lưu' : 'Lưu: dùng voice này cho phim' }}
        </MButton>
      </div>
    </template>

    <MDialog v-model="confirmDel" type="danger" title="Xoá file voice thu sẵn?" confirm-text="Xoá" @confirm="remove">
      <p>File thu và các điểm cắt của phim này sẽ bị xoá. Phim dùng lại giọng VieNeu ở lần dựng tiếp theo.</p>
    </MDialog>
  </div>
</template>
