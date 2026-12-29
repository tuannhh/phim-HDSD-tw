<script setup>
// Ảnh thumbnail của phim cho YouTube và Vimeo. Cách lấy ảnh (publish.thumbMode) dùng chung với form phim:
//   intro (mặc định) — khung tiêu đề phim ở intro · frame — khung hình ở giây cố định · upload — ảnh tải lên · none — không đặt.
// intro/frame tự chụp lại sau mỗi lần render. Máy chủ vẽ lại mọi ảnh thành JPEG 1280×720 ≤ 2 MB (giới hạn YouTube).
// Đổi ảnh sau khi đã đẩy → "Cập nhật ảnh lên video đã đẩy".
import { computed, reactive, ref, watch } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MInput from './mds/MInput.vue';
import MTag from './mds/MTag.vue';
import MUpload from './mds/MUpload.vue';
import { useToast } from './mds/toast.js';
import { kindOf } from '../../../tools/kinds.mjs';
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
const mode = computed(() => props.detail?.thumbMode ?? 'intro');
// phim giới thiệu tính năng mới không có intro: "khung tiêu đề" là thẻ tiêu đề đầu phim (tools/thumb.mjs introAt)
const titleText = computed(() => (kindOf(props.detail?.film).scenes ? 'khung hình đầu phim' : props.detail?.film?.kind === 'tinh-nang' ? 'khung thẻ tiêu đề đầu phim' : 'khung tiêu đề ở intro'));
const at = computed(() => props.detail?.film?.publish?.thumbAt ?? 0);
const modeText = computed(() => ({
  intro: `${titleText.value[0].toUpperCase()}${titleText.value.slice(1)} (giây ${props.detail?.thumbIntroAt ?? 6}), tự chụp lại mỗi lần render.`,
  frame: `Khung hình ở giây ${at.value} của phim, tự chụp lại mỗi lần render.`,
  upload: 'Ảnh đã tải lên, giữ nguyên qua các lần render.',
  none: 'Không đặt thumbnail: YouTube/Vimeo tự chọn một khung hình.',
})[mode.value]);
const src = computed(() => `/api/films/${props.slug}/file?p=thumbnail&v=${props.bust}-${props.detail?.film?.updatedAt ?? ''}`);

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
const sec = ref(String(at.value || 3));
watch(at, (v) => { if (v) sec.value = String(v); });
async function fromFrame() {
  working.value = 'frame';
  try { emit('update:detail', await post(`/api/films/${props.slug}/thumbnail/frame`, { t: +String(sec.value).replace(',', '.') })); toast.success(`Đã lấy khung hình ở giây ${sec.value} làm thumbnail.`); }
  catch (e) { toast.error(e.message); } finally { working.value = ''; }
}
async function useIntro() {
  working.value = 'intro';
  try { emit('update:detail', await post(`/api/films/${props.slug}/thumbnail/frame`, { intro: true })); toast.success(hasVideo.value ? `Đã lấy ${titleText.value} làm thumbnail.` : `Dựng phim xong sẽ tự lấy ${titleText.value}.`); }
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
    <p class="mt-1 text-[var(--mds-text-secondary)]">Ảnh đại diện của video khi đẩy lên YouTube và Vimeo, dùng cả khi phim dựng xong tự đẩy lên. Nên dùng ảnh 16:9 (1280×720); ứng dụng tự chuyển thành JPG dưới 2 MB.</p>
    <p class="mt-2 flex items-center gap-2"><MTag size="sm" color="brand">Đang dùng</MTag>{{ modeText }}</p>
    <div class="mt-4 flex flex-wrap gap-6">
      <div class="grid aspect-video w-[320px] shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--mds-bg-disabled)]">
        <img v-if="has" :src="src" alt="Ảnh thumbnail của phim" class="h-full w-full object-cover" />
        <span v-else class="px-4 text-center text-[var(--mds-text-muted)]">{{ mode === 'none' ? 'Không đặt thumbnail' : 'Dựng phim xong ảnh sẽ hiện ở đây' }}</span>
      </div>
      <div class="flex min-w-[320px] flex-1 flex-col gap-4">
        <div>
          <MButton variant="secondary" :disabled="!!working || mode === 'intro'" :loading="working === 'intro'" @click="useIntro">
            <template #icon><MIcon name="movie" :size="16" /></template>
            Dùng {{ titleText }}
          </MButton>
        </div>
        <MUpload :model-value="items" accept=".jpg,.jpeg,.png,.webp" :multiple="false" :maxSizeMB="10" :disabled="!!working" label="Hoặc tải ảnh lên (JPG, PNG, WebP)" @select-files="pick" @oversized="() => toast.error('Ảnh quá lớn (tối đa 10 MB).')" />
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
        <div class="flex flex-wrap items-center gap-2">
          <MButton v-if="mode !== 'none'" variant="secondary" :disabled="!!working" :loading="working === 'del'" @click="remove">
            <template #icon><MIcon name="trash" :size="16" /></template>
            Không đặt thumbnail
          </MButton>
          <MButton v-if="pushed && has" variant="secondary" :disabled="busy || !!working" @click="emit('push')">
            <template #icon><MIcon name="refresh" :size="16" /></template>
            Cập nhật ảnh lên video đã đẩy
          </MButton>
        </div>
      </div>
    </div>
  </section>
</template>
