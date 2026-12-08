<script setup>
// Lịch sử bản dựng (1.3.0): mỗi lần dựng xong là một bản, mới → cũ. Xem lại bản cũ ngay trên trình phát,
// "Dùng bản này" để bản cũ thành phim chính (file đầu ra + trạng thái lời/kế hoạch hình/giọng quay về bản đó).
import { computed, ref } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MTag from './mds/MTag.vue';
import MTooltip from './mds/MTooltip.vue';
import MDialog from './mds/MDialog.vue';
import { useToast } from './mds/toast.js';
import { post, del, fmtDate, fmtTime } from '../lib/api.js';

const props = defineProps({
  slug: { type: String, required: true },
  detail: { type: Object, required: true },
  busy: { type: Boolean, default: false },
  viewing: { type: String, default: '' }, // bản đang mở trên trình phát ('' = bản đang dùng)
  title: { type: String, default: 'phim' },
});
const emit = defineEmits(['view', 'update:detail']);
const toast = useToast();

const items = computed(() => props.detail.versions ?? []);
const keep = 10;
const fmtSize = (b) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : '');
const dlUrl = (v) => `/api/films/${props.slug}/versions/${v.id}/${encodeURIComponent(props.title)}.mp4?dl=1`;
const download = (v) => window.open(dlUrl(v), '_blank');

const toUse = ref(null);
// trình phát ở trang cha có nút "Dùng bản này" cho bản đang xem: mở cùng hộp xác nhận
defineExpose({ askUse: (v) => { toUse.value = v; } });
const using = ref(false);
async function useIt() {
  const v = toUse.value;
  using.value = true;
  try {
    const r = await post(`/api/films/${props.slug}/versions/${v.id}/use`);
    emit('update:detail', r);
    emit('view', '');
    toast.success(r.restored
      ? `Đã dùng lại bản ${v.n}. Lần sửa sau sẽ làm tiếp từ bản này.`
      : `Đã dùng lại file phim của bản ${v.n}. Lời thoại, kế hoạch hình và giọng vẫn giữ như hiện tại${r.sameSource === false ? ' (bản này dùng bản quay màn hình cũ)' : ''}.`);
  } catch (e) { toast.error(e.message); }
  finally { using.value = false; toUse.value = null; }
}

const toDel = ref(null);
async function delIt() {
  const v = toDel.value;
  try {
    emit('update:detail', await del(`/api/films/${props.slug}/versions/${v.id}`));
    if (props.viewing === v.id) emit('view', '');
    toast.success(`Đã xoá bản ${v.n}.`);
  } catch (e) { toast.error(e.message); }
  finally { toDel.value = null; }
}
</script>

<template>
  <section class="mds-card p-4">
    <div class="mb-1 flex items-center justify-between gap-3">
      <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="history" :size="20" />Các bản đã dựng ({{ items.length }})</h2>
      <span class="text-[var(--mds-text-secondary)]">Mới nhất ở trên cùng · giữ {{ keep }} bản gần nhất</span>
    </div>
    <p class="mb-3 text-[var(--mds-text-secondary)]">Mỗi lần dựng xong (dựng lại, sửa theo góp ý, đổi giọng…) là một bản. Bấm vào một bản để xem lại; "Dùng bản này" để đưa bản đó thành phim chính.</p>

    <div v-if="!items.length" class="text-[var(--mds-text-muted)]">Chưa có bản nào. Dựng phim xong sẽ có bản đầu tiên.</div>
    <div v-else class="flex flex-col">
      <div
        v-for="v in items" :key="v.id"
        class="flex items-start gap-3 rounded-lg border-t border-[var(--mds-border-light)] px-2 py-3 first:border-t-0"
        :class="(viewing ? viewing === v.id : v.current) ? 'bg-[var(--mds-brand-50)]' : ''"
      >
        <MTooltip :content="(viewing ? viewing === v.id : v.current) ? 'Đang hiện trên trình phát' : 'Xem bản này'">
          <MButton variant="icon" :aria-label="`Xem bản ${v.n}`" @click="emit('view', v.current ? '' : v.id)"><MIcon name="player-play" :size="16" /></MButton>
        </MTooltip>
        <div class="min-w-0 flex-1 cursor-pointer" @click="emit('view', v.current ? '' : v.id)">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-semibold">Bản {{ v.n }}</span>
            <MTag v-if="v.current" size="sm" color="success">Đang dùng</MTag>
            <MTag v-else-if="viewing === v.id" size="sm" color="info">Đang xem</MTag>
            <span class="text-[var(--mds-text-secondary)]">{{ fmtDate(v.at) }} · {{ v.label }}</span>
          </div>
          <div class="mt-0.5 text-[12px] text-[var(--mds-text-muted)]">
            {{ fmtTime(v.duration) || '—' }}<template v-if="v.size"> · {{ fmtSize(v.size) }}</template><template v-if="v.renderSeconds"> · render {{ Math.floor(v.renderSeconds / 60) }} phút {{ v.renderSeconds % 60 }} giây</template>
          </div>
          <div v-if="v.note" class="mt-1 line-clamp-2 whitespace-pre-wrap text-[var(--mds-text-secondary)]" :title="v.note">Góp ý: {{ v.note }}</div>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <MButton v-if="!v.current" variant="secondary" :disabled="busy" @click="toUse = v">Dùng bản này</MButton>
          <MTooltip content="Tải file bản này về">
            <MButton variant="icon" :aria-label="`Tải bản ${v.n}`" @click="download(v)"><MIcon name="download" :size="16" /></MButton>
          </MTooltip>
          <MTooltip :content="v.current ? 'Bản đang dùng — chọn bản khác trước rồi mới xoá được' : 'Xoá bản này'">
            <MButton variant="icon" :aria-label="`Xoá bản ${v.n}`" :disabled="v.current || busy" @click="toDel = v"><MIcon name="trash" :size="16" /></MButton>
          </MTooltip>
        </div>
      </div>
    </div>

    <MDialog :model-value="!!toUse" type="confirm" :title="`Dùng bản ${toUse?.n}?`" confirm-text="Dùng bản này" width="520px" @update:model-value="(x) => { if (!x && !using) toUse = null; }" @confirm="useIt">
      <p>Bản {{ toUse?.n }} ({{ fmtDate(toUse?.at) }}) sẽ thành phim chính: trình phát, file trong thư mục đầu ra và bản để đẩy lên Drive/Vimeo/YouTube.</p>
      <p v-if="toUse?.state" class="mt-2">Lời thoại, kế hoạch hình, giọng đọc và cách đọc riêng cũng trở về như lúc dựng bản này, nên lần góp ý hoặc sửa sau sẽ làm tiếp từ bản này.</p>
      <p v-else class="mt-2">Bản này dựng trước khi ứng dụng có lịch sử, nên chỉ lấy lại được file phim; lời thoại và kế hoạch hình giữ như hiện tại.</p>
      <p class="mt-2 text-[var(--mds-text-secondary)]">Các bản khác vẫn giữ nguyên. Bản đã đẩy lên Drive/Vimeo chưa đổi: muốn thay thì đẩy lại ở tab Xuất bản.</p>
    </MDialog>
    <MDialog :model-value="!!toDel" type="danger" :title="`Xoá bản ${toDel?.n}?`" confirm-text="Xoá bản này" @update:model-value="(x) => { if (!x) toDel = null; }" @confirm="delIt">
      File phim của bản {{ toDel?.n }} ({{ fmtDate(toDel?.at) }}) sẽ bị xoá hẳn khỏi máy, không khôi phục được. Các bản khác giữ nguyên.
    </MDialog>
  </section>
</template>
