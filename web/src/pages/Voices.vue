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
import { get, put, del, upload, fmtDate } from '../lib/api.js';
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
const stateOf = (id) => (sample.id === id ? sample.state : '');
const listen = (v) => playSample(v.id, toast);
onBeforeUnmount(stopSample);

// ───── clone
const open = ref(false);
const form = reactive({ name: '', gender: 'nu', region: 'bac', note: '' });
const file = ref(null);
const errors = reactive({ name: '', file: '' });
const progress = ref(0);
const sending = ref(false);
const regionOptions = computed(() => Object.entries(data.value.regions ?? {}).map(([value, label]) => ({ value, label })));
const genderOptions = [{ value: 'nu', label: 'Nữ' }, { value: 'nam', label: 'Nam' }];
function startClone() { Object.assign(form, { name: '', gender: 'nu', region: 'bac', note: '' }); file.value = null; errors.name = errors.file = ''; progress.value = 0; open.value = true; }
async function submitClone() {
  errors.name = form.name.trim() ? '' : 'Đặt tên cho giọng';
  errors.file = file.value ? '' : 'Chọn file ghi âm mẫu';
  if (errors.name || errors.file) return;
  sending.value = true;
  try {
    const qs = new URLSearchParams({ label: form.name.trim(), name: file.value.name, gender: form.gender, region: form.region, note: form.note });
    await upload(`/api/voices?${qs}`, file.value, (p) => { progress.value = p; });
    open.value = false;
    toast.success(`Đang clone giọng "${form.name.trim()}" (khoảng 1–2 phút). Xong sẽ hiện trong danh sách.`);
  } catch (e) { toast.error(e.message); }
  finally { sending.value = false; }
}

// ───── đổi tên / xoá giọng clone
const editing = ref(null);
const editForm = reactive({ name: '', gender: 'nu', region: 'bac' });
const removing = ref(null);
const menu = [{ key: 'edit', label: 'Đổi tên', icon: 'pencil' }, { key: 'delete', label: 'Xoá giọng', icon: 'trash', danger: true, divider: true }];
function onMenu(it, v) {
  if (it.key === 'edit') { editing.value = v; Object.assign(editForm, { name: v.name, gender: v.gender, region: v.region }); }
  else removing.value = v;
}
async function saveEdit() {
  if (!editForm.name.trim()) return toast.warning('Tên giọng không được để trống.');
  try { await put(`/api/voices/${encodeURIComponent(editing.value.id)}`, { ...editForm }); editing.value = null; toast.success('Đã lưu.'); load(); loadMeta(); }
  catch (e) { toast.error(e.message); }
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
      <template #cell-style="{ row }">{{ row.kind === 'clone' ? (row.note || '—') : (row.style || '—') }}</template>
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
        <MDropdownMenu v-if="row.kind === 'clone'" :items="menu" @select="(it) => onMenu(it, row)" />
      </template>
    </MDataTable>

    <!-- Clone giọng mới -->
    <MDialog v-model="open" title="Clone giọng mới" width="560px">
      <div class="flex flex-col gap-4">
        <div class="rounded-lg bg-[var(--mds-brand-50)] p-3 text-[var(--mds-text)]">
          <div class="mb-1 flex items-center gap-1 font-semibold"><MIcon name="info-circle" :size="16" class="text-[var(--mds-brand-600)]" />Yêu cầu file ghi âm mẫu (theo VieNeu-TTS)</div>
          <ul class="list-disc pl-5 text-[var(--mds-text-secondary)]">
            <li>Dài 3–8 giây là đủ (nhận tới 60 giây, ứng dụng tự lấy đoạn đầu tốt nhất, tối đa 8 giây).</li>
            <li>Chỉ MỘT người nói, giọng đọc rõ, đều; không nhạc nền, ít tiếng ồn, không vang.</li>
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
          <label class="field-label">Ghi chú</label>
          <MInput v-model="form.note" placeholder="Ví dụ: giọng nhẹ nhàng, hợp phim kế toán" />
        </div>
        <div>
          <label class="field-label">File ghi âm mẫu <span class="req">*</span></label>
          <MUpload :model-value="file ? [{ id: 'f', name: file.name, size: file.size, status: sending ? 'uploading' : 'done', progress }] : []" accept=".wav,.mp3,.m4a,.flac,.ogg,.aac" :multiple="false" :maxSizeMB="60" label="Kéo thả file audio mẫu" @select-files="(fs) => { file = fs[0]; errors.file = ''; }" @oversized="() => toast.warning('File mẫu tối đa 60 MB.')" @remove="file = null" />
          <p v-if="errors.file" class="mt-1 text-[12px] text-[var(--mds-danger)]">{{ errors.file }}</p>
        </div>
      </div>
      <template #footer>
        <MButton variant="secondary" :disabled="sending" @click="open = false">Hủy</MButton>
        <MButton variant="primary" :loading="sending" @click="submitClone">
          <template #icon><MIcon name="microphone-2" :size="16" /></template>
          Clone giọng
        </MButton>
      </template>
    </MDialog>

    <MDialog :model-value="!!editing" title="Đổi tên giọng" type="confirm" confirm-text="Lưu" @update:model-value="(v) => !v && (editing = null)" @confirm="saveEdit">
      <div class="flex flex-col gap-4">
        <div><label class="field-label">Tên giọng</label><MInput v-model="editForm.name" /></div>
        <div class="grid grid-cols-2 gap-4">
          <div><label class="field-label">Giới tính</label><MRadioGroup v-model="editForm.gender" :options="genderOptions" /></div>
          <div><label class="field-label">Vùng miền</label><MSelect v-model="editForm.region" :options="regionOptions" /></div>
        </div>
      </div>
    </MDialog>

    <MDialog :model-value="!!removing" type="danger" title="Xoá giọng clone?" confirm-text="Xoá" @update:model-value="(v) => !v && (removing = null)" @confirm="confirmRemove">
      Giọng "{{ removing?.name }}" sẽ bị xoá khỏi máy, không khôi phục được. Phim đang dùng giọng này phải đổi giọng trước.
    </MDialog>
  </div>
</template>
