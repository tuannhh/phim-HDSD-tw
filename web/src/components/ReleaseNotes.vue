<script setup>
// Ghi chú "có gì mới" của các bản mới hơn bản đang dùng (mới → cũ), mỗi bản chia nhóm Tính năng mới / Cải tiến / Sửa lỗi.
// Dùng ở Thiết lập › Phiên bản và hộp "Có bản mới" (App.vue).
import { computed } from 'vue';
import { fmtDate } from '../lib/api.js';
import { notesHtml } from '../lib/notes.js';

const props = defineProps({
  changes: { type: Array, default: () => [] }, // [{ version, notes, publishedAt }]
});
const list = computed(() => props.changes.map((c) => ({ ...c, html: notesHtml(c.notes) })));
</script>

<template>
  <div class="flex flex-col gap-4">
    <article v-for="c in list" :key="c.version" class="release-notes">
      <div class="flex flex-wrap items-baseline gap-2">
        <h4 class="text-[14px] font-semibold">Bản {{ c.version }}</h4>
        <span v-if="c.publishedAt" class="text-[12px] text-[var(--mds-text-secondary)]">phát hành {{ fmtDate(c.publishedAt) }}</span>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html — notesHtml đã thoát ký tự HTML -->
      <div v-if="c.notes" class="mt-1" v-html="c.html"></div>
      <p v-else class="mt-1 text-[var(--mds-text-muted)]">Bản này không có ghi chú.</p>
    </article>
  </div>
</template>

<style scoped>
.release-notes + .release-notes { padding-top: 16px; border-top: 1px solid var(--mds-border-light); }
.release-notes :deep(h3) { margin: 10px 0 2px; font-weight: 600; }
.release-notes :deep(h3.kind-feature) { color: var(--mds-brand-600); }
.release-notes :deep(h3.kind-improve) { color: var(--mds-success); }
.release-notes :deep(h3.kind-fix) { color: var(--mds-danger); }
.release-notes :deep(h3.kind-note) { color: var(--mds-warning); }
.release-notes :deep(ul) { margin: 4px 0; padding-left: 20px; list-style: disc; }
.release-notes :deep(li) { margin: 2px 0; }
.release-notes :deep(p) { margin: 4px 0; }
.release-notes :deep(code) { padding: 0 4px; border-radius: 4px; background: var(--mds-bg-disabled); font-size: 12px; }
</style>
