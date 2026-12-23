<script setup>
// Chọn kênh YouTube và playlist của kênh đó — dùng cho form phim và tab Xuất bản.
// channelId '' = kênh mặc định của máy; đổi kênh thì bỏ playlist đã chọn (playlist thuộc riêng từng kênh).
import { computed, ref, watch } from 'vue';
import MSelect from './mds/MSelect.vue';
import MCombobox from './mds/MCombobox.vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import { get } from '../lib/api.js';

const props = defineProps({
  channels: { type: Array, default: () => [] }, // kênh đã kết nối trên máy: [{ id, title, playlists: có quyền sửa playlist }]
  defaultId: { type: String, default: '' },
  channelId: { type: String, default: '' },
  channelName: { type: String, default: '' },
  playlists: { type: Array, default: () => [] }, // [{ id, title }]
});
const emit = defineEmits(['update:channelId', 'update:channelName', 'update:playlists']);

const effective = computed(() => props.channelId || props.defaultId || '');
const current = computed(() => props.channels.find((c) => c.id === effective.value) ?? null);
const channelOptions = computed(() => [
  ...props.channels.map((c) => ({ value: c.id, label: c.title })),
  ...(effective.value && !current.value ? [{ value: effective.value, label: `${props.channelName || effective.value} (chưa kết nối trên máy này)` }] : []),
]);

const list = ref([]), loading = ref(false), error = ref('');
let asked = 0;
async function load(fresh = false) {
  const id = effective.value, n = ++asked;
  list.value = []; error.value = ''; loading.value = false;
  if (!current.value) return;
  loading.value = true;
  try {
    const r = await get(`/api/youtube/playlists?channel=${encodeURIComponent(id)}${fresh ? '&fresh=1' : ''}`);
    if (n === asked) list.value = r.playlists;
  } catch (e) { if (n === asked) error.value = e.message; } finally { if (n === asked) loading.value = false; }
}
watch(() => (current.value ? effective.value : ''), () => load(), { immediate: true });

const options = computed(() => {
  const known = new Set(list.value.map((p) => p.id));
  return [...list.value.map((p) => ({ value: p.id, label: `${p.title} (${p.count} video)` })), ...props.playlists.filter((p) => !known.has(p.id)).map((p) => ({ value: p.id, label: p.title }))];
});
const titleOf = (id) => list.value.find((p) => p.id === id)?.title ?? props.playlists.find((p) => p.id === id)?.title ?? id;
const picked = computed({
  get: () => props.playlists.map((p) => p.id),
  set: (ids) => {
    // ghi luôn kênh đang hiện: đổi kênh mặc định của máy sau này không làm playlist lạc sang kênh khác
    emit('update:channelId', effective.value);
    emit('update:channelName', current.value?.title ?? props.channelName);
    emit('update:playlists', (ids ?? []).map((id) => ({ id, title: titleOf(id) })));
  },
});
function choose(id) {
  if (id === effective.value) return;
  emit('update:channelId', id);
  emit('update:channelName', props.channels.find((c) => c.id === id)?.title ?? '');
  emit('update:playlists', []);
}
</script>

<template>
  <div class="grid grid-cols-2 gap-x-6 gap-y-2">
    <div>
      <label class="field-label">Kênh YouTube</label>
      <MSelect :model-value="effective" :options="channelOptions" @update:model-value="choose" />
    </div>
    <div>
      <label class="field-label">Playlist <span class="font-normal text-[var(--mds-text-secondary)]">(chọn được nhiều)</span></label>
      <MCombobox v-model="picked" :options="options" multiple :loading="loading" :disabled="!current" placeholder="Không thêm vào playlist nào" />
    </div>
    <p v-if="effective && !current" class="field-hint col-span-2 !text-[var(--mds-text-warning)]">Kênh đã chọn cho phim chưa được kết nối trên máy này: vào Thiết lập › Kết nối bấm "Thêm kênh", hoặc chọn kênh khác.</p>
    <p v-else-if="current && !current.playlists" class="field-hint col-span-2 !text-[var(--mds-text-warning)]">Kênh này kết nối từ bản cũ, chưa có quyền thêm video vào playlist: vào Thiết lập › Kết nối bấm "Thêm kênh" rồi chọn lại kênh này.</p>
    <p v-if="error" class="col-span-2 text-[var(--mds-text-danger)]" role="alert">{{ error }}</p>
    <div v-if="current" class="col-span-2 flex justify-end">
      <MButton variant="link" :loading="loading" @click="load(true)"><template #icon><MIcon name="refresh" :size="16" /></template>Tải lại danh sách playlist</MButton>
    </div>
  </div>
</template>
