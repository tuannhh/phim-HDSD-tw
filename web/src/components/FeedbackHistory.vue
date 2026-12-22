<script setup>
// Lịch sử góp ý cho AI (1.2.7): mỗi lần góp ý một dòng, mới → cũ. Bấm vào một lần để xem AI đã sửa gì:
// từ 1.2.7 AI trả kết quả theo TỪNG Ý TW nêu (đã sửa / một phần / chưa làm được); lần cũ hơn hiện nguyên văn câu trả lời.
// Mỗi lần gắn với bản dựng ra từ nó (bấm để xem bản đó ở tab Phim); "Gửi lại" chép góp ý lên ô nhập để gửi lại.
import { computed, ref, watch } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MTag from './mds/MTag.vue';
import MTooltip from './mds/MTooltip.vue';
import { fmtDate } from '../lib/api.js';

const props = defineProps({
  items: { type: Array, default: () => [] }, // detail.feedback: mới → cũ
});
const emit = defineEmits(['view-version', 'reuse']);

const total = computed(() => props.items.length);
const open = ref(new Set());
// mặc định mở lần mới nhất (đang chạy thì chưa có gì để xem)
watch(() => props.items[0]?.id, (id) => { if (id && props.items[0].state !== 'running') open.value = new Set([id]); }, { immediate: true });
const isOpen = (e) => open.value.has(e.id);
function toggle(e) {
  const s = new Set(open.value);
  if (s.has(e.id)) s.delete(e.id); else s.add(e.id);
  open.value = s;
}

const STATE = {
  done: { label: 'Đã sửa', color: 'success' },
  partial: { label: 'Sửa một phần', color: 'warning' },
  running: { label: 'Đang sửa', color: 'info' },
  // Beta 22/12: yêu cầu TW ghi ngay khi tạo phim (film.aiNote) — lần cũ nhất trong danh sách
  initial: { label: 'Yêu cầu khi tạo phim', color: 'info', tip: 'TW ghi ở form phim. AI áp dụng mỗi lần viết kịch bản, lập kế hoạch hình, quay và sửa phim.' },
  failed: { label: 'Chưa xong', color: 'neutral', tip: 'Lần này bị lỗi hoặc đã dừng giữa chừng: phim không đổi. Bấm "Gửi lại" để thử lại.' },
};
const ITEM = {
  done: { icon: 'circle-check', cls: 'text-[var(--mds-success)]', tip: 'Đã sửa' },
  partial: { icon: 'alert-circle', cls: 'text-[var(--mds-warning)]', tip: 'Mới sửa được một phần' },
  not: { icon: 'circle-x', cls: 'text-[var(--mds-danger)]', tip: 'Chưa làm được' },
};

/** các ý trong góp ý: gạch đầu dòng hoặc dòng bắt đầu bằng mốc giây; không tách được thì cả đoạn là một ý */
function points(note) {
  const lines = String(note ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (const l of lines) {
    if (/^([-*•]|\d+[.)])\s+/.test(l) || /^\d{1,2}:\d{2}\b/.test(l) || !out.length) out.push(l.replace(/^([-*•]|\d+[.)])\s+/, ''));
    else out[out.length - 1] += ` ${l}`;
  }
  return out;
}
const preview = (e) => points(e.note);
/** câu trả lời cũ (trước 1.2.7) có markdown: bỏ dấu ** và `` cho dễ đọc */
const plain = (s) => String(s ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
const hasInitial = computed(() => props.items.some((e) => e.state === 'initial'));
const nth = (i) => total.value - i - (hasInitial.value ? 1 : 0); // lần góp ý thứ mấy (cũ nhất = 1; không tính yêu cầu khi tạo phim)
</script>

<template>
  <section class="mds-card p-4">
    <div class="mb-1 flex items-center justify-between gap-3">
      <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="history" :size="20" />Các lần góp ý ({{ total }})</h2>
      <span class="text-[var(--mds-text-secondary)]">Mới nhất ở trên cùng</span>
    </div>
    <p class="mb-3 text-[var(--mds-text-secondary)]">Bấm vào một lần góp ý để xem AI đã sửa gì theo từng ý.</p>

    <div class="flex flex-col">
      <div v-for="(e, i) in items" :key="e.id" class="fb-row border-t border-[var(--mds-border-light)] first:border-t-0">
        <!-- dòng gọn: bấm để mở -->
        <button type="button" class="fb-head flex w-full items-start gap-3 rounded-lg px-2 py-3 text-left" :aria-expanded="isOpen(e)" @click="toggle(e)">
          <MIcon name="chevron-right" :size="16" class="mt-[3px] shrink-0 text-[var(--mds-text-muted)] transition-transform" :class="isOpen(e) ? 'rotate-90' : ''" />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-semibold">{{ e.state === 'initial' ? 'Khi tạo phim' : `Lần ${nth(i)}` }}</span>
              <MTooltip v-if="STATE[e.state].tip" :content="STATE[e.state].tip"><MTag size="sm" :color="STATE[e.state].color">{{ STATE[e.state].label }}</MTag></MTooltip>
              <MTag v-else size="sm" :color="STATE[e.state].color">{{ STATE[e.state].label }}</MTag>
              <span class="text-[var(--mds-text-secondary)]">{{ e.at ? fmtDate(e.at) : e.stamp }}</span>
              <span v-if="e.version" class="text-[var(--mds-text-secondary)]">· ra bản {{ e.version.n }}<template v-if="e.version.current"> (đang dùng)</template></span>
              <span v-if="e.attachments.length" class="inline-flex items-center gap-1 text-[var(--mds-text-secondary)]"><MIcon name="paperclip" :size="14" />{{ e.attachments.length }} file</span>
            </div>
            <div v-if="!isOpen(e)" class="mt-1 line-clamp-2 text-[var(--mds-text-secondary)]">
              <template v-if="preview(e).length > 1">{{ preview(e).length }} ý: </template>{{ preview(e).join(' · ') }}
            </div>
          </div>
        </button>

        <!-- mở ra: từng ý TW nêu → AI đã làm gì -->
        <div v-if="isOpen(e)" class="pb-4 pl-9 pr-2">
          <template v-if="e.items">
            <ul class="flex flex-col gap-2">
              <li v-for="(it, k) in e.items" :key="k" class="flex gap-2 rounded-lg bg-[var(--mds-bg-disabled)] px-3 py-2">
                <MTooltip :content="ITEM[it.status].tip"><MIcon :name="ITEM[it.status].icon" :size="18" class="mt-[1px] shrink-0" :class="ITEM[it.status].cls" /></MTooltip>
                <div class="min-w-0">
                  <div class="font-semibold">{{ it.ask }}</div>
                  <div class="mt-0.5 text-[var(--mds-text-secondary)]">{{ it.done }}</div>
                </div>
              </li>
            </ul>
            <div v-if="e.kept" class="mt-2 flex gap-2 text-[var(--mds-text-secondary)]">
              <MIcon name="lock" :size="16" class="mt-[2px] shrink-0" />
              <div>Giữ nguyên {{ e.kept }} chỗ AI định đổi ngoài góp ý (phần không yêu cầu sửa thì không đổi).</div>
            </div>
            <div v-if="e.confirm" class="mt-2 flex gap-2 rounded-lg bg-[var(--mds-warning-soft)] px-3 py-2">
              <MIcon name="alert-triangle" :size="18" class="mt-[1px] shrink-0 text-[var(--mds-warning)]" />
              <div><b>Cần TW xác nhận:</b> {{ e.confirm }}</div>
            </div>
            <details class="mt-2">
              <summary class="cursor-pointer text-[var(--mds-text-link-brand)]">Xem nguyên văn góp ý</summary>
              <div class="mt-1 whitespace-pre-wrap text-[var(--mds-text-secondary)]">{{ e.note }}</div>
            </details>
          </template>
          <template v-else>
            <div class="text-[12px] font-semibold uppercase text-[var(--mds-text-muted)]">TW góp ý</div>
            <ul class="mt-1 list-disc pl-5">
              <li v-for="(pt, k) in preview(e)" :key="k" class="whitespace-pre-wrap">{{ pt }}</li>
            </ul>
            <template v-if="e.ai">
              <div class="mt-3 text-[12px] font-semibold uppercase text-[var(--mds-text-muted)]">AI đã sửa</div>
              <div class="mt-1 max-h-[320px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-[var(--mds-bg-disabled)] px-3 py-2 text-[var(--mds-text-secondary)]">{{ plain(e.ai) }}</div>
            </template>
            <p v-else-if="e.state === 'initial'" class="mt-3 text-[var(--mds-text-secondary)]">AI áp dụng yêu cầu này cho mọi lần làm phim. Sửa yêu cầu ở "Sửa thông tin phim".</p>
            <p v-else-if="e.state === 'running'" class="mt-3 text-[var(--mds-text-secondary)]">AI đang sửa, xong sẽ hiện kết quả ở đây.</p>
            <p v-else class="mt-3 text-[var(--mds-text-secondary)]">Lần này chưa xong (lỗi hoặc đã dừng), phim không đổi.</p>
          </template>
          <div class="mt-3 flex flex-wrap gap-2">
            <MButton v-if="e.version" variant="secondary" @click="emit('view-version', e.version)">
              <template #icon><MIcon name="player-play" :size="16" /></template>
              Xem bản {{ e.version.n }}
            </MButton>
            <MTooltip v-if="e.state !== 'initial'" content="Chép góp ý này lên ô nhập để sửa rồi gửi lại">
              <MButton variant="secondary" @click="emit('reuse', e.note)">
                <template #icon><MIcon name="refresh" :size="16" /></template>
                Gửi lại
              </MButton>
            </MTooltip>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.fb-head:hover { background: var(--mds-bg-hover-soft); }
.fb-head:focus-visible { outline: 2px solid var(--mds-brand-600); outline-offset: -2px; }
</style>
