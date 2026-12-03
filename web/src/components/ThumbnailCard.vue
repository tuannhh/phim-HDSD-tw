<script setup>
// Ảnh thumbnail của phim cho YouTube và Vimeo: tải ảnh lên hoặc lấy một khung hình của phim thành phẩm.
// Máy chủ vẽ lại mọi ảnh thành JPEG 1280×720 ≤ 2 MB (giới hạn YouTube). Đổi ảnh sau khi đã đẩy → "Cập nhật lên Vimeo/YouTube".
import { computed, reactive, ref } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MInput from './mds/MInput.vue';
import MUpload from './mds/MUpload.vue';
import { useToast } from './mds/toast.js';
import { post, del, upload } from '../lib/api.js';

const props = defineProps({
  slug: { type: String, required: true },
  detail: { type: Object, required: true },
  busy: { type: Boolean, default: false },
  bust: { type: [Number, String], default: 0 },
});
const emit = defineEmits(['update:detail', 'push']);
const toast = useToast();

const has = computed(() => !!props.detail?.hasThumbnail);
const hasVideo = computed(() => !!props.detail?.status?.hasVideo);
const pub = computed(() => props.detail?.publish ?? {});
const pushed = computed(() => !!(pub.value.vimeo?.uri || pub.value.youtube?.id));
const src = computed(() => `/api/films/${props.slug}/file?p=thumbnail&v=${props.bust}`);

const items = ref([]);
const working = ref('');
async function pick(files) {
  const f = files[0];
  if (!f) return;
  const item = reactive({ id: 'thumb', name: f.name, size: f.size, status: 'uploading', progress: 0 });
  items.value = [item];
  working.value = 'upload';
  try {
    emit('update:detail', await upload(`/api/films/${props.slug}/thumbnail?name=${encodeURIComponent(f.name)}`, f, (p) => { item.progress = p; }));
    items.value = [];
    toast.success('Đã đặt ảnh thumbnail.');
  } catch (e) { item.status = 'error'; item.errorMessage = e.message; toast.error(e.message); }
  finally { working.value = ''; }
}
const sec = ref('3');
async function fromFrame() {
  working.value = 'frame';
  try { emit('update:detail', await post(`/api/films/${props.slug}/thumbnail/frame`, { t: +String(sec.value).replace(',', '.') })); toast.success(`Đã lấy khung hình ở giây ${sec.value} làm thumbnail.`); }
  catch (e) { toast.error(e.message); } finally { working.value = ''; }
}
async function remove() {
  working.value = 'del';
  try { emit('update:detail', await del(`/api/films/${props.slug}/thumbnail`)); toast.success('Đã bỏ ảnh thumbnail (YouTube/Vimeo tự chọn ảnh).'); }
  catch (e) { toast.error(e.message); } finally { working.value = ''; }
}
</script>

<template>
  <section class="mds-card p-4">
    <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="photo" :size="20" />Ảnh thumbnail (YouTube, Vimeo)</h2>
    <p class="mt-1 text-[var(--mds-text-secondary)]">Ảnh đại diện của video khi đẩy lên YouTube và Vimeo. Nên dùng ảnh 16:9 (1280×720); ứng dụng tự chuyển thành JPG dưới 2 MB. Bỏ trống thì YouTube/Vimeo tự chọn một khung hình.</p>
    <div class="mt-4 flex flex-wrap gap-6">
      <div class="grid aspect-video w-[320px] shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--mds-bg-disabled)]">
        <img v-if="has" :src="src" alt="Ảnh thumbnail của phim" class="h-full w-full object-cover" />
        <span v-else class="text-[var(--mds-text-muted)]">Chưa có ảnh thumbnail</span>
      </div>
      <div class="flex min-w-[320px] flex-1 flex-col gap-4">
        <MUpload :model-value="items" accept=".jpg,.jpeg,.png,.webp" :multiple="false" :maxSizeMB="10" :disabled="!!working" label="Tải ảnh lên (JPG, PNG, WebP)" @select-files="pick" @oversized="() => toast.error('Ảnh quá lớn (tối đa 10 MB).')" />
        <div>
          <label class="field-label">Hoặc lấy một khung hình của phim</label>
          <div class="flex items-center gap-2">
            <div class="w-[120px]"><MInput v-model="sec" type="number" :disabled="!hasVideo" /></div>
            <span class="text-[var(--mds-text-secondary)]">giây</span>
            <MButton variant="secondary" :disabled="!hasVideo || !!working" :loading="working === 'frame'" @click="fromFrame">
              <template #icon><MIcon name="camera" :size="16" /></template>
              Lấy khung hình
            </MButton>
          </div>
          <p v-if="!hasVideo" class="field-hint">Dựng phim xong mới lấy được khung hình.</p>
        </div>
        <div v-if="has" class="flex flex-wrap items-center gap-2">
          <MButton variant="secondary" :disabled="!!working" :loading="working === 'del'" @click="remove">
            <template #icon><MIcon name="trash" :size="16" /></template>
            Bỏ ảnh
          </MButton>
          <MButton v-if="pushed" variant="secondary" :disabled="busy || !!working" @click="emit('push')">
            <template #icon><MIcon name="refresh" :size="16" /></template>
            Cập nhật ảnh lên video đã đẩy
          </MButton>
        </div>
      </div>
    </div>
  </section>
</template>
