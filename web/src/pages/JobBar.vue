<script setup>
// Dải trạng thái dưới cùng: việc đang chạy (dựng phim, clone giọng…), dòng nhật ký mới nhất, nút Dừng và xem nhật ký đầy đủ.
import { computed, nextTick, ref, watch } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MDrawer from '../components/mds/MDrawer.vue';
import MTag from '../components/mds/MTag.vue';
import { store } from '../lib/store.js';
import { post } from '../lib/api.js';
import { useToast } from '../components/mds/toast.js';

const toast = useToast();
const cur = computed(() => store.job.current);
const lastLine = computed(() => store.job.log.at(-1)?.l ?? '');
const open = ref(false);
const box = ref(null);
const stopping = ref(false);
const elapsed = ref('');
let t = null;
watch(cur, (c) => {
  clearInterval(t);
  if (c?.startedAt) {
    const tick = () => { const s = Math.round((Date.now() - new Date(c.startedAt)) / 1000); elapsed.value = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    tick(); t = setInterval(tick, 1000);
  } else elapsed.value = '';
}, { immediate: true });
watch(() => store.job.log.length, async () => { if (open.value) { await nextTick(); box.value && (box.value.scrollTop = box.value.scrollHeight); } });

async function stop() {
  stopping.value = true;
  try { await post('/api/job/stop', { id: cur.value.id }); toast.info('Đã yêu cầu dừng.'); } catch (e) { toast.error(e.message); }
  finally { stopping.value = false; }
}
const last = computed(() => store.job.last);
</script>

<template>
  <div v-if="cur || store.offline" class="flex h-11 shrink-0 items-center gap-3 border-t border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4">
    <template v-if="store.offline">
      <MIcon name="alert-triangle" :size="16" class="text-[var(--mds-danger)]" />
      <span class="text-[var(--mds-danger)]">Mất kết nối với ứng dụng trên máy. Đang thử lại…</span>
    </template>
    <template v-else>
      <MSpinner :size="16" class="text-[var(--mds-brand-600)]" />
      <span class="shrink-0 font-medium">{{ cur.title }}</span>
      <MTag v-if="cur.step" size="sm" color="brand">{{ cur.step }}</MTag>
      <span class="min-w-0 flex-1 truncate text-[var(--mds-text-muted)]" :title="lastLine">{{ lastLine }}</span>
      <span class="shrink-0 tabular-nums text-[var(--mds-text-muted)]">{{ elapsed }}</span>
      <MTag v-if="store.job.queue.length" size="sm">Chờ: {{ store.job.queue.length }}</MTag>
      <MButton variant="link" @click="open = true">Xem nhật ký</MButton>
      <MButton variant="secondary" :loading="stopping" @click="stop">
        <template #icon><MIcon name="player-stop" :size="16" /></template>
        Dừng
      </MButton>
    </template>
  </div>

  <MDrawer v-model="open" title="Nhật ký xử lý" :width="640">
    <div v-if="!cur && last" class="mb-3 text-[var(--mds-text-muted)]">Việc gần nhất: {{ last.title }} — {{ last.state === 'done' ? 'xong' : last.state === 'error' ? 'lỗi' : last.state }}</div>
    <div ref="box" class="log-box max-h-[calc(100vh-160px)] overflow-y-auto rounded-lg bg-[var(--mds-bg-disabled)] p-3">
      <div v-for="l in store.job.log" :key="l.n">{{ l.l }}</div>
      <div v-if="!store.job.log.length" class="text-[var(--mds-text-muted)]">Chưa có nhật ký.</div>
    </div>
  </MDrawer>
</template>
