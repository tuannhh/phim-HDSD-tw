<script setup>
// Beta — phim "AI quay tự động": TW xem bản quay của AI trước khi dựng (TW góp ý 09/12: demo mẫu có lúc làm sai,
// ví dụ gõ lời chào vào sau chữ ký). Chọn tốc độ thao tác (xem thử ngay trên trình phát), rồi:
//  - Duyệt, dựng phim → video được tua theo tốc độ đã chọn rồi dựng tiếp (tools/steps/quay.mjs approve, ingest);
//  - Góp ý, AI quay lại → AI dò đường lại theo góp ý (giữ kịch bản thao tác cũ làm tham khảo), quay xong lại chờ duyệt.
import { computed, ref, watch } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MTag from './mds/MTag.vue';
import MTextarea from './mds/MTextarea.vue';
import MRadioGroup from './mds/MRadioGroup.vue';
import { useToast } from './mds/toast.js';
import { post } from '../lib/api.js';

const props = defineProps({
  slug: { type: String, required: true },
  quay: { type: Object, required: true }, // filmDetail.quay (tools/steps/quay.mjs info)
  review: { type: Boolean, default: false }, // phim đang dừng chờ duyệt bản quay
  busy: { type: Boolean, default: false },
});
const emit = defineEmits(['changed']);
const toast = useToast();

const speed = ref(props.quay.speed ?? 1);
watch(() => props.quay.speed, (v) => { speed.value = v ?? 1; });
const speedOptions = computed(() => (props.quay.speeds ?? [1]).map((v) => ({ value: v, label: v === 1 ? '×1 (như lúc quay)' : `×${String(v).replace('.', ',')}${v < 1 ? ' (chậm hơn)' : ''}` })));

const player = ref(null);
const now = ref(0);
watch([speed, player], () => { if (player.value) player.value.playbackRate = speed.value; });
const onMeta = () => { if (player.value) player.value.playbackRate = speed.value; };
const onTime = () => { now.value = player.value?.currentTime ?? 0; };
function seek(t) {
  if (!player.value) return;
  player.value.currentTime = Math.max(0, t - 0.3);
  player.value.play().catch(() => {});
}
const steps = computed(() => props.quay.steps ?? []);
const active = computed(() => {
  let k = -1;
  steps.value.forEach((s, i) => { if (s.t <= now.value + 0.05) k = i; });
  return k;
});
const ACT = { click: 'Bấm', hover: 'Chỉ vào', type: 'Gõ', key: 'Nhấn phím', wait: 'Chờ', expect: 'Chờ hiện', goto: 'Mở trang' };
const what = (s) => [ACT[s.do] ?? s.do, s.label && `"${s.label}"`, s.text && `"${s.text}"`, s.key].filter(Boolean).join(' ');
const at = (t) => (t == null ? '' : `${(t / speed.value).toFixed(1).replace('.', ',')}s`);
const videoSrc = computed(() => `/api/films/${props.slug}/quay/video?v=${encodeURIComponent(props.quay.video?.at ?? '')}`);

const note = ref('');
const working = ref('');
async function approve() {
  working.value = 'approve';
  try {
    const r = await post(`/api/films/${props.slug}/quay/approve`, { speed: speed.value });
    toast.success(r.replan ? 'Đã duyệt bản quay. AI lập lại kế hoạch hình theo tốc độ mới rồi dựng phim.' : 'Đã duyệt bản quay. Ứng dụng dựng tiếp phim.');
    emit('changed');
  } catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); }
  finally { working.value = ''; }
}
async function redo() {
  if (!note.value.trim()) { toast.error('Ghi góp ý: bước nào sai, cần làm thế nào (ví dụ: gõ lời chào ở đầu nội dung thư, trước chữ ký).'); return; }
  working.value = 'redo';
  try {
    await post(`/api/films/${props.slug}/quay/redo`, { note: note.value });
    note.value = '';
    toast.success('Đã gửi góp ý. AI dò đường lại theo góp ý, quay xong sẽ chờ bạn duyệt lần nữa.');
    emit('changed');
  } catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); }
  finally { working.value = ''; }
}
const speedChanged = computed(() => speed.value !== (props.quay.speed ?? 1));
</script>

<template>
  <section class="mds-card p-4" data-section="quay-review" :class="review ? 'ring-2 ring-[var(--mds-warning)]' : ''">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <MIcon name="video" :size="20" class="text-[var(--mds-brand-600)]" />
      <h2 class="text-[16px] font-semibold">Bản quay của AI</h2>
      <MTag v-if="review" size="sm" color="warning">Chờ bạn duyệt</MTag>
      <MTag v-else-if="quay.approved" size="sm" color="success">Đã duyệt · tốc độ ×{{ String(quay.speed).replace('.', ',') }}</MTag>
      <span class="text-[var(--mds-text-secondary)]">{{ quay.video?.duration ? `${Math.round(quay.video.duration)} giây lúc quay` : '' }}</span>
    </div>
    <p v-if="review" class="mb-3 text-[var(--mds-text-secondary)]">
      Xem AI thao tác có đúng kịch bản không (đúng ô, đúng chỗ gõ, đủ bước). Đúng thì chọn tốc độ thao tác (trình phát chạy thử ngay ở tốc độ đó) rồi bấm Duyệt. Sai thì ghi góp ý để AI quay lại.
    </p>
    <div class="grid grid-cols-[minmax(0,1fr)_320px] gap-4">
      <div class="flex min-w-0 flex-col gap-3">
        <div class="overflow-hidden rounded bg-black">
          <video ref="player" :src="videoSrc" controls preload="metadata" class="aspect-video w-full" @loadedmetadata="onMeta" @timeupdate="onTime" />
        </div>
        <div>
          <label class="field-label">Tốc độ thao tác khi dựng</label>
          <MRadioGroup v-model="speed" :options="speedOptions" :disabled="busy" />
          <p class="field-hint mt-1">Tua đều cả bản quay (con trỏ, gõ chữ, chuyển màn hình). Lời đọc không đổi tốc độ; câu dài hơn đoạn hình thì phim tự giữ hình chờ lời.</p>
        </div>
      </div>
      <div class="flex min-h-0 flex-col">
        <div class="mb-1 font-semibold">Các bước AI đã làm</div>
        <ol class="max-h-[360px] overflow-y-auto rounded border border-[var(--mds-border-light)]">
          <li v-for="(s, i) in steps" :key="s.i">
            <button type="button" class="flex w-full items-start gap-2 px-2 py-1.5 text-left hover:bg-[var(--mds-bg-hover)]" :class="i === active ? 'bg-[var(--mds-brand-50)]' : ''" @click="seek(s.t)">
              <span class="w-12 shrink-0 tabular-nums text-[var(--mds-text-secondary)]">{{ at(s.t) }}</span>
              <span class="min-w-0 flex-1">
                <span class="break-words">{{ what(s) }}</span>
                <span v-if="s.line" class="ml-1 text-[var(--mds-text-secondary)]">· câu {{ s.line }}</span>
                <span v-if="s.note" class="block text-[var(--mds-text-secondary)]">{{ s.note }}</span>
              </span>
            </button>
          </li>
        </ol>
        <div v-if="quay.actions?.notes?.length" class="mt-2 flex flex-col gap-1">
          <span v-for="n in quay.actions.notes" :key="n" class="field-hint">! {{ n }}</span>
        </div>
      </div>
    </div>
    <div class="mt-4 flex flex-col gap-3 border-t border-[var(--mds-border-light)] pt-4">
      <div class="flex flex-wrap items-center gap-2">
        <MButton v-if="review" variant="primary" :loading="working === 'approve'" :disabled="busy || !!working" @click="approve">
          <template #icon><MIcon name="circle-check" :size="16" /></template>
          Bản quay đúng: duyệt và dựng phim
        </MButton>
        <MButton v-else variant="secondary" :loading="working === 'approve'" :disabled="busy || !!working || !speedChanged" @click="approve">
          <template #icon><MIcon name="player-play" :size="16" /></template>
          Đổi tốc độ và dựng lại
        </MButton>
        <span v-if="!review && !speedChanged" class="field-hint">Chọn tốc độ khác để dựng lại theo tốc độ mới.</span>
      </div>
      <div>
        <label class="field-label">Bản quay chưa đúng? Góp ý cho AI quay lại</label>
        <MTextarea v-model="note" :rows="3" :maxlength="4000" :disabled="busy" placeholder="Ví dụ: Bước gõ nội dung thư đang gõ vào sau chữ ký. Lời chào phải nằm ở đầu nội dung thư, trước chữ ký." />
        <div class="mt-2 flex items-center gap-2">
          <MButton variant="secondary" :loading="working === 'redo'" :disabled="busy || !!working" @click="redo">
            <template #icon><MIcon name="refresh" :size="16" /></template>
            Gửi góp ý, AI quay lại
          </MButton>
          <span class="field-hint">AI thao tác thử lại theo góp ý (giữ các bước đúng), quay xong sẽ chờ bạn duyệt lần nữa.</span>
        </div>
      </div>
    </div>
  </section>
</template>
