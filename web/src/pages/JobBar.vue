<script setup>
// Dải trạng thái dưới cùng: các việc đang chạy (Beta: dựng nhiều phim cùng lúc — mỗi việc một dòng), dòng nhật ký mới nhất,
// lý do đang chờ (chờ lượt render/sinh giọng…), nút Dừng từng việc, xem nhật ký đầy đủ của từng việc.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MDrawer from '../components/mds/MDrawer.vue';
import MTag from '../components/mds/MTag.vue';
import MTabs from '../components/mds/MTabs.vue';
import { store } from '../lib/store.js';
import { post } from '../lib/api.js';
import { useToast } from '../components/mds/toast.js';

const toast = useToast();
const LIGHT = ['drive', 'vimeo', 'youtube', 'thumb', 'sample', 'claude']; // như tools/jobs.mjs LIGHT
const runs = computed(() => store.job.running ?? []);
const lastLine = (j) => store.job.logs[j.id]?.at(-1)?.l ?? '';
const open = ref(false);
const pick = ref(''); // việc đang xem nhật ký
const box = ref(null);
const stopping = ref('');
const nowTs = ref(Date.now());
const clock = setInterval(() => { nowTs.value = Date.now(); }, 1000);
onBeforeUnmount(() => clearInterval(clock));
const elapsed = (j) => {
  if (!j.startedAt) return '';
  const s = Math.max(0, Math.round((nowTs.value - new Date(j.startedAt)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const last = computed(() => store.job.last);
// nhật ký trong ngăn kéo: các việc đang chạy + việc vừa xong; chọn bằng tab
const logTabs = computed(() => {
  const list = [...runs.value];
  if (last.value && !list.some((j) => j.id === last.value.id)) list.push(last.value);
  return list.map((j) => ({ key: j.id, label: String(j.title).slice(0, 40) }));
});
const shownLog = computed(() => store.job.logs[pick.value] ?? []);
function showLog(id) { pick.value = id ?? runs.value[0]?.id ?? last.value?.id ?? ''; open.value = true; }
watch(logTabs, (t) => { if (open.value && !t.some((x) => x.key === pick.value)) pick.value = t[0]?.key ?? ''; });
watch(() => shownLog.value.length, async () => { if (open.value) { await nextTick(); box.value && (box.value.scrollTop = box.value.scrollHeight); } });

async function stop(j) {
  stopping.value = j.id;
  try { await post('/api/job/stop', { id: j.id }); toast.info(`Đã yêu cầu dừng: ${j.title}.`); } catch (e) { toast.error(e.message); }
  finally { stopping.value = ''; }
}

// Báo kết quả khi một việc vừa kết thúc: trước đây dải này chỉ biến mất, việc lỗi (vd clone giọng hỏng) không để lại dấu vết.
// Lần đọc đầu chỉ ghi nhận việc cũ (không báo lại việc đã xong trước khi mở trang). Việc lỗi giữ dải đỏ tới khi người dùng đóng.
let seen;
const dismissed = ref(null);
const failed = computed(() => (last.value?.state === 'error' && dismissed.value !== last.value.id ? last.value : null));
watch([() => last.value?.id, () => store.job.loaded], ([id, loaded]) => {
  if (!loaded) return;
  if (seen === undefined) { seen = id ?? null; dismissed.value = id ?? null; return; }
  if (!id || id === seen) return;
  seen = id;
  const j = last.value;
  if (j.state === 'error') toast.error(`${j.title}: ${j.error || 'không thành công'}`);
  else if (j.state === 'done' && j.kind === 'clone') toast.success(`${j.title}: xong, giọng đã có trong danh sách.`);
  else if (j.state === 'done' && j.result?.review) toast.info(`${j.title}: AI đã quay xong, mời xem bản quay và duyệt ở trang phim.`);
}, { immediate: true });
const limit = computed(() => store.job.limit?.limit ?? 1);
const heavyCount = computed(() => runs.value.filter((j) => !LIGHT.includes(j.kind)).length);
</script>

<template>
  <div v-if="failed && !store.offline" class="flex h-11 shrink-0 items-center gap-3 border-t border-[var(--mds-border-light)] bg-[var(--mds-danger-soft)] px-4">
    <MIcon name="alert-circle" :size="16" class="shrink-0 text-[var(--mds-danger)]" />
    <span class="shrink-0 font-medium">{{ failed.title }}</span>
    <span class="min-w-0 flex-1 truncate text-[var(--mds-danger)]" :title="failed.error">{{ failed.error || 'Không thành công' }}<template v-if="failed.hint"> — {{ failed.hint }}</template></span>
    <MButton variant="link" @click="showLog(failed.id)">Xem nhật ký</MButton>
    <MButton variant="secondary" @click="dismissed = failed.id">Đóng</MButton>
  </div>
  <div v-if="store.offline" class="flex h-11 shrink-0 items-center gap-3 border-t border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4">
    <MIcon name="alert-triangle" :size="16" class="text-[var(--mds-danger)]" />
    <span class="text-[var(--mds-danger)]">Mất kết nối với ứng dụng trên máy. Đang thử lại…</span>
  </div>
  <div v-else-if="runs.length" class="flex shrink-0 flex-col border-t border-[var(--mds-border-light)] bg-[var(--mds-bg)]" data-section="job-bar">
    <div v-for="(j, i) in runs" :key="j.id" class="flex h-11 items-center gap-3 px-4" :class="i ? 'border-t border-[var(--mds-border-light)]' : ''">
      <MSpinner v-if="!j.waiting" :size="16" class="shrink-0 text-[var(--mds-brand-600)]" />
      <MIcon v-else name="clock" :size="16" class="shrink-0 text-[var(--mds-warning)]" />
      <span class="max-w-[360px] shrink-0 truncate font-medium" :title="j.title">{{ j.title }}</span>
      <MTag v-if="j.waiting" size="sm" color="warning">{{ j.waiting }}</MTag>
      <MTag v-else-if="j.step" size="sm" color="brand">{{ j.step }}</MTag>
      <span class="min-w-0 flex-1 truncate text-[var(--mds-text-muted)]" :title="lastLine(j)">{{ lastLine(j) }}</span>
      <span class="shrink-0 tabular-nums text-[var(--mds-text-muted)]">{{ elapsed(j) }}</span>
      <template v-if="i === 0">
        <MTag v-if="limit > 1" size="sm" title="Số phim dựng cùng lúc / tối đa (chỉnh ở Thiết lập)">{{ heavyCount }}/{{ limit }} phim</MTag>
        <MTag v-if="store.job.queue.length" size="sm" :title="store.job.queue.map((q) => `${q.title}${q.waiting ? ` — ${q.waiting}` : ''}`).join('\n')">Chờ: {{ store.job.queue.length }}</MTag>
      </template>
      <MButton variant="link" @click="showLog(j.id)">Xem nhật ký</MButton>
      <MButton variant="secondary" :loading="stopping === j.id" @click="stop(j)">
        <template #icon><MIcon name="player-stop" :size="16" /></template>
        Dừng
      </MButton>
    </div>
  </div>

  <MDrawer v-model="open" title="Nhật ký xử lý" :width="640">
    <MTabs v-if="logTabs.length > 1" v-model="pick" :tabs="logTabs" variant="pill" class="mb-3" />
    <div v-if="!runs.length && last" class="mb-3 text-[var(--mds-text-muted)]">Việc gần nhất: {{ last.title }} — {{ last.state === 'done' ? 'xong' : last.state === 'error' ? 'lỗi' : last.state }}</div>
    <div ref="box" class="log-box max-h-[calc(100vh-200px)] overflow-y-auto rounded-lg bg-[var(--mds-bg-disabled)] p-3">
      <div v-for="l in shownLog" :key="l.n">{{ l.l }}</div>
      <div v-if="!shownLog.length" class="text-[var(--mds-text-muted)]">Chưa có nhật ký.</div>
    </div>
  </MDrawer>
</template>
