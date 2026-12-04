<script setup>
// Thẻ "Phiên bản và cập nhật" (Thiết lập): so bản đang dùng với bản phát hành mới nhất trên GitHub,
// bấm Cập nhật → máy chủ tải gói nhỏ (không tải lại cả bộ cài), thay file rồi tự khởi động lại (App hiện màn chờ).
import { computed, onMounted, ref } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MTag from './mds/MTag.vue';
import MDialog from './mds/MDialog.vue';
import { useToast } from './mds/toast.js';
import { post, fmtDate } from '../lib/api.js';
import { store, loadUpdate } from '../lib/store.js';

const toast = useToast();
const u = computed(() => store.update ?? {});
const checking = ref(false);
async function check(fresh = true) {
  checking.value = true;
  try { await loadUpdate(fresh); if (fresh && u.value.error) toast.error(u.value.error); }
  catch (e) { toast.error(e.message); }
  finally { checking.value = false; }
}
onMounted(() => check(false));

const mb = (n) => (n >= 2 ** 20 ? `${(n / 2 ** 20).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const busy = computed(() => !!store.job.current || (store.job.queue?.length ?? 0) > 0);
const ask = ref(false);
const starting = ref(false);
async function apply() {
  starting.value = true;
  try {
    await post('/api/update/apply');
    store.updating = { from: u.value.current, to: u.value.latest };
    toast.info(`Đang tải bản ${u.value.latest} (xem dải dưới cùng). Xong ứng dụng tự khởi động lại.`);
  } catch (e) { toast.error(e.message); }
  finally { starting.value = false; }
}

// ghi chú phát hành (Markdown đơn giản) → HTML: thoát ký tự trước rồi mới đổi tiêu đề/gạch đầu dòng/đậm/mã
const notesHtml = computed(() => {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = [];
  let list = false;
  for (const raw of String(u.value.notes ?? '').split(/\r?\n/)) {
    const l = raw.trimEnd();
    const li = /^\s*[-*]\s+(.*)$/.exec(l);
    if (!li && list) { out.push('</ul>'); list = false; }
    if (li) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(li[1])}</li>`); }
    else if (/^#{1,6}\s/.test(l)) out.push(`<h3>${inline(l.replace(/^#+\s*/, ''))}</h3>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
});
const last = computed(() => u.value.last);
const openInstaller = () => window.open(u.value.installer.url, '_blank', 'noopener');
</script>

<template>
  <section class="mds-card p-6">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-[16px] font-semibold">Phiên bản ứng dụng</h2>
        <p class="mt-1 text-[var(--mds-text-secondary)]">Ứng dụng tự hỏi GitHub 6 giờ một lần. Có bản mới thì biểu tượng loa trên thanh trên cùng có chấm đỏ.</p>
      </div>
      <MButton variant="secondary" :loading="checking" @click="check(true)"><template #icon><MIcon name="refresh" :size="16" /></template>Kiểm tra bản mới</MButton>
    </div>
    <dl class="mt-4 grid grid-cols-[160px_1fr] gap-y-2">
      <dt class="text-[var(--mds-text-secondary)]">Đang dùng</dt>
      <dd class="font-semibold">{{ u.current || store.meta?.version }}</dd>
      <dt class="text-[var(--mds-text-secondary)]">Bản mới nhất</dt>
      <dd class="flex flex-wrap items-center gap-2">
        <template v-if="u.latest">
          <span class="font-semibold">{{ u.latest }}</span>
          <span v-if="u.publishedAt" class="text-[var(--mds-text-secondary)]">phát hành {{ fmtDate(u.publishedAt) }}</span>
          <MTag v-if="u.available" size="sm" color="brand">Có bản mới</MTag>
          <MTag v-else size="sm" color="success">Đang dùng bản mới nhất</MTag>
        </template>
        <span v-else class="text-[var(--mds-text-muted)]">{{ u.error ? 'Chưa kiểm tra được' : 'Chưa kiểm tra' }}</span>
      </dd>
      <dt class="text-[var(--mds-text-secondary)]">Kiểm tra lúc</dt>
      <dd>{{ u.checkedAt ? fmtDate(u.checkedAt) : '—' }}</dd>
    </dl>
    <p v-if="u.error" class="mt-3 flex items-center gap-2 text-[var(--mds-danger)]"><MIcon name="alert-circle" :size="16" />{{ u.error }}</p>
    <p v-if="last" class="mt-3 flex items-center gap-2" :class="last.ok ? 'text-[var(--mds-success)]' : 'text-[var(--mds-danger)]'">
      <MIcon :name="last.ok ? 'circle-check' : 'alert-circle'" :size="16" />
      {{ last.ok ? `Đã cập nhật từ bản ${last.from} lên ${last.to} lúc ${fmtDate(last.at)}.` : `Lần cập nhật ${fmtDate(last.at)}: ${last.error}` }}
    </p>
  </section>

  <section v-if="u.available" class="mds-card p-6">
    <h2 class="text-[16px] font-semibold">Bản {{ u.latest }} có gì mới</h2>
    <!-- eslint-disable-next-line vue/no-v-html — đã thoát ký tự HTML trong notesHtml -->
    <div v-if="u.notes" class="release-notes mt-3" v-html="notesHtml"></div>
    <p v-else class="mt-2 text-[var(--mds-text-muted)]">Bản phát hành không có ghi chú.</p>
    <div class="mt-5 border-t border-[var(--mds-border-light)] pt-4">
      <template v-if="u.canApply">
        <p class="text-[var(--mds-text-secondary)]">
          Tải khoảng <b>{{ mb(u.size || 0) }}</b>{{ u.needModules ? ' (gồm thư viện dựng phim vì bản mới đổi thư viện)' : '' }}, không phải tải lại cả bộ cài.
          Ứng dụng tắt khoảng 10–30 giây để thay file rồi tự mở lại; phim, giọng clone và thiết lập giữ nguyên. Lỗi thì tự trả về bản đang dùng.
        </p>
        <p v-if="busy" class="mt-2 text-[var(--mds-warning)]">Đang có việc chạy hoặc đang chờ — đợi xong rồi cập nhật.</p>
        <div class="mt-4 flex justify-end">
          <MButton variant="primary" :disabled="busy || !!store.updating" :loading="starting" @click="ask = true">
            <template #icon><MIcon name="download" :size="16" /></template>
            Cập nhật lên {{ u.latest }}
          </MButton>
        </div>
      </template>
      <template v-else>
        <p class="text-[var(--mds-text-secondary)]">{{ u.reason || 'Bản này chưa cập nhật tự động được.' }}</p>
        <div v-if="u.installer" class="mt-4 flex justify-end">
          <MButton variant="primary" @click="openInstaller">
            <template #icon><MIcon name="download" :size="16" /></template>
            Tải bộ cài {{ u.latest }} ({{ mb(u.installer.size) }})
          </MButton>
        </div>
      </template>
    </div>
  </section>

  <MDialog v-model="ask" type="confirm" title="Cập nhật ứng dụng?" :confirm-text="`Cập nhật lên ${u.latest}`" @confirm="apply">
    Ứng dụng sẽ tải bản {{ u.latest }}, tắt khoảng 10–30 giây để thay file rồi tự mở lại. Trong lúc đó không làm phim được. Phim, giọng clone và thiết lập giữ nguyên.
  </MDialog>
</template>

<style scoped>
.release-notes :deep(h3) { margin: 12px 0 4px; font-weight: 600; }
.release-notes :deep(h3:first-child) { margin-top: 0; }
.release-notes :deep(ul) { margin: 4px 0; padding-left: 20px; list-style: disc; }
.release-notes :deep(li) { margin: 2px 0; }
.release-notes :deep(p) { margin: 4px 0; }
.release-notes :deep(code) { padding: 0 4px; border-radius: 4px; background: var(--mds-bg-disabled); font-size: 12px; }
</style>
