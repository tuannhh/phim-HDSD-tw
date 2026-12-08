<script setup>
// Đính kèm file khi góp ý cho AI (1.3.0): ảnh (mascot, logo, sơ đồ… để AI xem và chèn vào phim)
// hoặc video quay màn hình mới (thay cho một file quay cũ, hoặc chỉ để AI xem tham khảo).
// File tải lên nằm ở "nháp" của phim cho tới khi bấm Gửi AI sửa. v-model: { <tên file video>: <tên file quay cũ được thay> | '' }
import { computed, reactive, ref, watch } from 'vue';
import MUpload from './mds/MUpload.vue';
import MSelect from './mds/MSelect.vue';
import MIcon from './mds/MIcon.vue';
import { useToast } from './mds/toast.js';
import { upload, del } from '../lib/api.js';

const props = defineProps({
  slug: { type: String, required: true },
  detail: { type: Object, required: true },
  busy: { type: Boolean, default: false },
  modelValue: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:modelValue', 'update:draft']);
const toast = useToast();

const draft = computed(() => props.detail.attachDraft ?? []);
const uploading = ref([]);
const items = computed(() => [
  ...draft.value.map((x) => ({ id: x.name, name: x.name, size: x.size, status: 'done' })),
  ...uploading.value,
]);
const videos = computed(() => draft.value.filter((x) => x.kind === 'video'));
const replaceOptions = computed(() => [
  { value: '', label: 'Để AI xem tham khảo (không thay)' },
  ...(props.detail.recordings ?? []).map((n) => ({ value: n, label: `Thay cho bản quay: ${n}` })),
]);
// bỏ lựa chọn của file đã xoá; video mới mặc định "thay cho" khi phim chỉ có một file quay
watch(draft, (list) => {
  const next = {};
  for (const v of list.filter((x) => x.kind === 'video')) {
    next[v.name] = props.modelValue[v.name] ?? ((props.detail.recordings ?? []).length === 1 ? props.detail.recordings[0] : '');
  }
  emit('update:modelValue', next);
}, { immediate: true });
const setReplace = (name, v) => emit('update:modelValue', { ...props.modelValue, [name]: v });

async function pick(files) {
  for (const f of files) {
    const item = reactive({ id: `up-${f.name}`, name: f.name, size: f.size, status: 'uploading', progress: 0 });
    uploading.value = [...uploading.value, item];
    try {
      const r = await upload(`/api/films/${props.slug}/attach?name=${encodeURIComponent(f.name)}`, f, (p) => { item.progress = p; });
      emit('update:draft', r.attachDraft);
      uploading.value = uploading.value.filter((x) => x !== item);
    } catch (e) { item.status = 'error'; item.errorMessage = e.message; toast.error(e.message); }
  }
}
// MUpload phát "remove" kèm id (file nháp: id = tên file; đang tải: id = "up-<tên>")
async function remove(id) {
  const item = items.value.find((x) => x.id === id);
  if (!item) return;
  if (item.status !== 'done') { uploading.value = uploading.value.filter((x) => x.id !== id); return; }
  try { emit('update:draft', (await del(`/api/films/${props.slug}/attach?name=${encodeURIComponent(item.name)}`)).attachDraft); }
  catch (e) { toast.error(e.message); }
}
const tooBig = (files) => toast.error(`Quá 8 GB: ${files.map((f) => `"${f.name}"`).join(', ')}.`);
const busyUpload = computed(() => uploading.value.some((x) => x.status === 'uploading'));
defineExpose({ busyUpload });
</script>

<template>
  <div class="flex flex-col gap-3">
    <MUpload :model-value="items" accept="image/png,image/jpeg,image/webp,image/svg+xml,video/*,.mkv,.mov,.avi" :maxSizeMB="8192" limit-text="Ảnh tối đa 20 MB · video tối đa 8 GB" :disabled="busy"
      label="Đính kèm ảnh hoặc video (không bắt buộc)" @select-files="pick" @remove="remove" @oversized="tooBig" />
    <p class="field-hint">
      Ảnh (PNG, JPG, WebP, SVG, tối đa 20 MB): ví dụ avatar mascot, logo, sơ đồ — ghi rõ trong góp ý muốn hiện ở câu/giây nào.
      Video: bản quay màn hình làm lại để thay cho file quay bị sai.
    </p>
    <div v-for="v in videos" :key="v.name" class="flex flex-wrap items-center gap-3 rounded-lg bg-[var(--mds-bg-disabled)] px-3 py-2">
      <MIcon name="video" :size="16" class="shrink-0 text-[var(--mds-icon-neutral)]" />
      <span class="min-w-0 flex-1 truncate font-medium" :title="v.name">{{ v.name }}</span>
      <div class="w-[360px]"><MSelect :model-value="modelValue[v.name] ?? ''" :options="replaceOptions" @update:model-value="(x) => setReplace(v.name, x)" /></div>
    </div>
    <p v-if="Object.values(modelValue).some(Boolean)" class="field-hint">
      Thay bản quay: ứng dụng ghép lại video nguồn với bản mới, phân tích lại rồi AI đặt lại hình cho các câu dùng đoạn đó (lâu hơn sửa thường vài phút).
    </p>
  </div>
</template>
