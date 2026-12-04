<script setup>
// Giọng đọc: danh sách giọng VieNeu có sẵn + giọng clone đã lưu; clone giọng mới từ file audio.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import MDataTable from '../components/mds/MDataTable.vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MInput from '../components/mds/MInput.vue';
import MTag from '../components/mds/MTag.vue';
import MTabs from '../components/mds/MTabs.vue';
import MDialog from '../components/mds/MDialog.vue';
import MRadioGroup from '../components/mds/MRadioGroup.vue';
import MSelect from '../components/mds/MSelect.vue';
import MUpload from '../components/mds/MUpload.vue';
import MTooltip from '../components/mds/MTooltip.vue';
import MDropdownMenu from '../components/mds/MDropdownMenu.vue';
import { useToast } from '../components/mds/toast.js';
import { get, post, put, del, upload, fmtDate } from '../lib/api.js';
import CloneSampleEditor from '../components/CloneSampleEditor.vue';
import { store, loadMeta } from '../lib/store.js';
import { GENDER } from '../lib/labels.js';
import { playSample, stopSample, sample, sampleClock } from '../lib/sample.js';
import SampleHint from '../components/SampleHint.vue';

const toast = useToast();
const data = ref({ voices: [], regions: {} });
const loading = ref(true);
async function load() {
  loading.value = true;
  try { data.value = await get('/api/voices'); } catch (e) { toast.error(e.message); }
  finally { loading.value = false; }
}
onMounted(load);
watch(() => store.jobTick, () => { load(); loadMeta(); });

const filter = ref('all');
const filters = [{ key: 'all', label: 'Tất cả' }, { key: 'clone', label: 'Giọng đã clone' }, { key: 'nu', label: 'Nữ' }, { key: 'nam', label: 'Nam' }];
const q = ref('');
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const rows = computed(() => data.value.voices.filter((v) => (filter.value === 'all' || (filter.value === 'clone' ? v.kind === 'clone' : v.gender === filter.value)) && (!q.value || fold(v.name).includes(fold(q.value)))));
const page = ref(1);
const pageSize = ref(50);
watch([filter, q], () => { page.value = 1; });
const paged = computed(() => rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const columns = [
  { key: 'name', label: 'Tên giọng', width: 'auto' },
  { key: 'gender', label: 'Giới tính', width: 100 },
  { key: 'region', label: 'Vùng miền', width: 130 },
  { key: 'style', label: 'Phong cách', width: 160 },
  { key: 'kind', label: 'Nguồn', width: 150 },
  { key: 'play', label: 'Nghe thử', width: 100, align: 'center' },
];
const defaults = computed(() => store.meta?.defaults ?? {});
const nameOf = (id) => store.meta?.voices?.find((v) => v.id === id)?.name ?? '—';
const stateOf = (id) => (sample.id === id ? sample.state : '');
const listen = (v) => playSample(v.id, toast);
onBeforeUnmount(stopSample);

// ───── clone: tải file lên thành bản nháp → chọn đoạn 3–8 giây + mức khử ồn, nghe thử → clone
const open = ref(false);
const form = reactive({ name: '', gender: 'nu', region: 'bac', note: '' });
const file = ref(null);
const draft = ref(null); // bản nháp trên máy chủ: { token, duration, start, end, peaks, denoiseOptions, min, max }
const pick = ref({ start: 0, end: 0, denoise: 'ai' });
const editor = ref(null);
const errors = reactive({ name: '', file: '' });
const progress = ref(0);
const uploading = ref(false);
const sending = ref(false);
const regionOptions = computed(() => Object.entries(data.value.regions ?? {}).map(([value, label]) => ({ value, label })));
const genderOptions = [{ value: 'nu', label: 'Nữ' }, { value: 'nam', label: 'Nam' }];
function dropDraft() {
  editor.value?.stop();
  if (draft.value) del(`/api/voices/draft/${draft.value.token}`).catch(() => {});
  draft.value = null;
}
function startClone() { Object.assign(form, { name: '', gender: 'nu', region: 'bac', note: '' }); file.value = null; dropDraft(); errors.name = errors.file = ''; progress.value = 0; open.value = true; }
watch(open, (v) => { if (!v && !sending.value) dropDraft(); });
async function chooseFile(f) {
  if (!f) return;
  dropDraft();
  file.value = f; errors.file = ''; progress.value = 0; uploading.value = true;
  try {
    draft.value = await upload(`/api/voices/draft?name=${encodeURIComponent(f.name)}`, f, (p) => { progress.value = p; });
    pick.value = { start: draft.value.start, end: draft.value.end, denoise: 'ai' };
  } catch (e) { errors.file = e.message; file.value = null; }
  finally { uploading.value = false; }
}
function removeFile() { dropDraft(); file.value = null; }
async function submitClone() {
  errors.name = form.name.trim() ? '' : 'Đặt tên cho giọng';
  errors.file = draft.value ? '' : 'Chọn file ghi âm mẫu';
  if (errors.name || errors.file) return;
  editor.value?.stop();
  sending.value = true;
  try {
    const qs = new URLSearchParams({ label: form.name.trim(), gender: form.gender, region: form.region, note: form.note, draft: draft.value.token, start: pick.value.start, end: pick.value.end, denoise: pick.value.denoise });
    await post(`/api/voices?${qs}`);
    draft.value = null; // máy chủ tự xoá nháp khi clone xong
    open.value = false;
    toast.success(`Đang clone giọng "${form.name.trim()}" (khoảng 1–2 phút). Xong sẽ hiện trong danh sách.`);
  } catch (e) { toast.error(e.message); }
  finally { sending.value = false; }
}

// ───── sửa thông tin giọng (giọng có sẵn: chỉ phong cách; giọng clone: tên, giới tính, vùng miền, phong cách) / xoá giọng clone
const editing = ref(null);
const editForm = reactive({ name: '', gender: 'nu', region: 'bac', style: '' });
const editError = ref('');
const editSaving = ref(false);
const nameInput = ref(null);
const styleOf = (v) => (v.kind === 'clone' ? v.note : v.style) || '';
const removing = ref(null);
const menuOf = (v) => [
  { key: 'edit', label: 'Sửa thông tin giọng', icon: 'pencil' },
  { key: 'default', label: `Đặt làm giọng ${GENDER[v.gender]?.toLowerCase() ?? ''} mặc định`, icon: 'star', disabled: defaults.value[v.gender] === v.id },
  ...(v.kind === 'clone' ? [{ key: 'sep', divider: true }, { key: 'delete', label: 'Xoá giọng', icon: 'trash', danger: true }] : []),
];
// MDropdownMenu phát 'select' với key của mục (chuỗi), không phải cả mục
function onMenu(key, v) {
  if (key === 'default') setDefault(v);
  else if (key === 'edit') { editing.value = v; editError.value = ''; Object.assign(editForm, { name: v.name, gender: v.gender, region: v.region, style: styleOf(v) }); }
  else if (key === 'delete' && v.kind === 'clone') removing.value = v;
}
// giọng mặc định nữ/nam: dùng cho phim mới chọn "Giọng nữ/nam" trên form; phim đã có lời đọc giữ giọng cũ
async function setDefault(v) {
  try {
    const r = await put('/api/voices/defaults', { [v.gender]: v.id });
    await loadMeta();
    toast.success(`Giọng ${GENDER[v.gender]?.toLowerCase()} mặc định: ${v.name}.${r.pinned ? ` ${r.pinned} phim đã có lời đọc vẫn giữ giọng cũ.` : ''}`);
  } catch (e) { toast.error(e.message); }
}
async function saveEdit() {
  const v = editing.value;
  const clone = v.kind === 'clone';
  editError.value = clone && !editForm.name.trim() ? 'Tên giọng không được để trống' : '';
  if (editError.value) return nameInput.value?.$el?.querySelector('input')?.focus();
  editSaving.value = true;
  try {
    await put(`/api/voices/${encodeURIComponent(v.id)}`, clone ? { ...editForm, name: editForm.name.trim() } : { style: editForm.style });
    editing.value = null;
    toast.success('Đã lưu thông tin giọng.');
    load(); loadMeta();
  } catch (e) {
    if (e.status === 409 || /tên/i.test(e.message)) { editError.value = e.message; nameInput.value?.$el?.querySelector('input')?.focus(); }
    else toast.error(e.message);
  } finally { editSaving.value = false; }
}
async function confirmRemove() {
  try { await del(`/api/voices/${encodeURIComponent(removing.value.id)}`); toast.success('Đã xoá giọng.'); removing.value = null; load(); loadMeta(); }
  catch (e) { toast.error(e.message); }
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 pt-3">
    <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
      <h1 class="text-[20px] font-semibold leading-7">Giọng đọc</h1>
      <span class="text-[var(--mds-text-secondary)]">Mặc định: nữ <b>{{ nameOf(defaults.nu) }}</b>, nam <b>{{ nameOf(defaults.nam) }}</b>. Đổi bằng nút ⋯ ở dòng giọng.</span>
    </div>
    <div v-if="sample.state === 'playing'" class="mb-3 shrink-0 text-[13px]">
      <span class="font-medium">Đang phát {{ sampleClock() }}</span>
      <SampleHint :voice-id="sample.id" class="!mt-1" />
    </div>
    <MDataTable v-model:page="page" v-model:page-size="pageSize" :columns="columns" :rows="paged" :loading="loading" row-key="id" :total="rows.length" :has-next="page * pageSize < rows.length" :toolbar-icons="false" class="min-h-0 flex-1">
      <template #toolbar-search>
        <div class="w-[240px]"><MInput v-model="q" placeholder="Tìm giọng" clearable /></div>
        <MTabs v-model="filter" :tabs="filters" variant="pill" />
      </template>
      <template #toolbar-actions>
        <MButton variant="primary" @click="startClone">
          <template #icon><MIcon name="microphone-2" :size="16" /></template>
          Clone giọng mới
        </MButton>
      </template>
      <template #cell-name="{ row }">
        <div class="flex items-center gap-2">
          <span class="font-medium">{{ row.name }}</span>
          <MTag v-if="defaults.nu === row.id" size="sm" color="brand">Mặc định nữ</MTag>
          <MTag v-if="defaults.nam === row.id" size="sm" color="brand">Mặc định nam</MTag>
        </div>
      </template>
      <template #cell-gender="{ row }">{{ GENDER[row.gender] }}</template>
      <template #cell-region="{ row }">{{ data.regions[row.region] ?? row.region }}</template>
      <template #cell-style="{ row }">{{ styleOf(row) || '—' }}</template>
      <template #cell-kind="{ row }">
        <MTag v-if="row.kind === 'clone'" size="sm" color="success">Clone · {{ fmtDate(row.createdAt).slice(0, 10) }}</MTag>
        <span v-else class="text-[var(--mds-text-secondary)]">VieNeu có sẵn</span>
      </template>
      <template #cell-play="{ row }">
        <MTooltip :content="stateOf(row.id) === 'playing' ? 'Đang phát, bấm để dừng' : row.sample ? 'Nghe câu mẫu' : 'Lần đầu VieNeu cần đọc câu mẫu (1–2 phút)'">
          <MButton variant="icon" :loading="stateOf(row.id) === 'wait'" :aria-label="`Nghe thử ${row.name}`" @click.stop="listen(row)"><MIcon :name="stateOf(row.id) === 'playing' ? 'player-stop' : 'volume'" :size="16" :class="stateOf(row.id) === 'playing' ? 'text-[var(--mds-brand-600)]' : ''" /></MButton>
        </MTooltip>
      </template>
      <template #row-actions="{ row }">
        <MDropdownMenu :items="menuOf(row)" @select="(it) => onMenu(it, row)" />
      </template>
    </MDataTable>

    <!-- Clone giọng mới -->
    <MDialog v-model="open" title="Clone giọng mới" width="760px">
      <div class="flex flex-col gap-4">
        <div class="rounded-lg bg-[var(--mds-brand-50)] p-3 text-[var(--mds-text)]">
          <div class="mb-1 flex items-center gap-1 font-semibold"><MIcon name="info-circle" :size="16" class="text-[var(--mds-brand-600)]" />Yêu cầu file ghi âm mẫu (theo VieNeu-TTS)</div>
          <ul class="list-disc pl-5 text-[var(--mds-text-secondary)]">
            <li>VieNeu chỉ dùng 3–8 giây giọng nói. Tải file dài bao nhiêu cũng được (tối đa 3 phút): ứng dụng chọn sẵn đoạn tốt nhất, anh/chị kéo chỉnh và nghe thử ngay tại đây, không cần cắt ở phần mềm khác.</li>
            <li>Chỉ MỘT người nói, giọng đọc rõ, đều; không nhạc nền. File có tiếng ồn hiện trường thì chọn "Khử ồn mạnh" và nghe thử.</li>
            <li>Định dạng wav, mp3, m4a hoặc flac. Nên đọc tiếng Việt cùng miền với giọng muốn có.</li>
            <li>Chỉ clone giọng khi đã được người nói đồng ý.</li>
          </ul>
        </div>
        <div>
          <label class="field-label">Tên giọng <span class="req">*</span></label>
          <MInput v-model="form.name" placeholder='Ví dụ: Giọng chị Lan - TW' :error="errors.name" />
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="field-label">Giới tính</label>
            <MRadioGroup v-model="form.gender" :options="genderOptions" />
          </div>
          <div>
            <label class="field-label">Vùng miền</label>
            <MSelect v-model="form.region" :options="regionOptions" />
          </div>
        </div>
        <div>
          <label class="field-label">Phong cách</label>
          <MInput v-model="form.note" placeholder="Ví dụ: nhẹ nhàng, hợp phim kế toán" />
        </div>
        <div>
          <label class="field-label">File ghi âm mẫu <span class="req">*</span></label>
          <MUpload :model-value="file ? [{ id: 'f', name: file.name, size: file.size, status: uploading ? 'uploading' : 'done', progress }] : []" accept=".wav,.mp3,.m4a,.flac,.ogg,.aac" :multiple="false" :maxSizeMB="60" :disabled="uploading || sending" label="Kéo thả file audio mẫu" @select-files="(fs) => chooseFile(fs[0])" @oversized="() => toast.warning('File mẫu tối đa 60 MB.')" @remove="removeFile" />
          <p v-if="errors.file" class="mt-1 text-[12px] text-[var(--mds-danger)]">{{ errors.file }}</p>
        </div>
        <CloneSampleEditor v-if="draft" ref="editor" v-model="pick" :draft="draft" :disabled="sending" />
      </div>
      <template #footer>
        <MButton variant="secondary" :disabled="sending" @click="open = false">Hủy</MButton>
        <MButton variant="primary" :loading="sending" :disabled="uploading" @click="submitClone">
          <template #icon><MIcon name="microphone-2" :size="16" /></template>
          Clone giọng
        </MButton>
      </template>
    </MDialog>

    <MDialog :model-value="!!editing" title="Sửa thông tin giọng" width="520px" @update:model-value="(v) => !v && !editSaving && (editing = null)">
      <div v-if="editing" class="flex flex-col gap-4">
        <p v-if="editing.kind !== 'clone'" class="text-[var(--mds-text-secondary)]">Giọng VieNeu có sẵn: tên, giới tính và vùng miền cố định, chỉ sửa được phong cách.</p>
        <div><label class="field-label">Tên giọng <span v-if="editing.kind === 'clone'" class="req">*</span></label><MInput ref="nameInput" v-model="editForm.name" :disabled="editing.kind !== 'clone'" :error="editError" /></div>
        <div class="grid grid-cols-2 gap-4">
          <div><label class="field-label">Giới tính</label><MRadioGroup v-model="editForm.gender" :options="genderOptions" :disabled="editing.kind !== 'clone'" /></div>
          <div><label class="field-label">Vùng miền</label><MSelect v-model="editForm.region" :options="regionOptions" :disabled="editing.kind !== 'clone'" /></div>
        </div>
        <div>
          <label class="field-label">Phong cách</label>
          <MInput v-model="editForm.style" placeholder="Ví dụ: kể chuyện, tin tức, trẻ trung, nhẹ nhàng hợp phim kế toán" clearable @keydown.enter="saveEdit" />
          <p class="mt-1 text-[12px] text-[var(--mds-text-secondary)]">Chỉ để đội dễ chọn giọng, không làm đổi cách đọc.</p>
        </div>
      </div>
      <template #footer>
        <MButton variant="secondary" :disabled="editSaving" @click="editing = null">Hủy</MButton>
        <MButton variant="primary" :loading="editSaving" @click="saveEdit">Lưu</MButton>
      </template>
    </MDialog>

    <MDialog :model-value="!!removing" type="danger" title="Xoá giọng clone?" confirm-text="Xoá" @update:model-value="(v) => !v && (removing = null)" @confirm="confirmRemove">
      Giọng "{{ removing?.name }}" sẽ bị xoá khỏi máy, không khôi phục được. Phim đang dùng giọng này phải đổi giọng trước.
    </MDialog>
  </div>
</template>
