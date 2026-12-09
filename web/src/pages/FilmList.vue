<script setup>
// Danh sách phim: bảng trên nền xám, tìm kiếm trái, nút Thêm phim (Primary) ngoài cùng phải.
import { computed, onMounted, ref, watch } from 'vue';
import MDataTable from '../components/mds/MDataTable.vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MInput from '../components/mds/MInput.vue';
import MTag from '../components/mds/MTag.vue';
import MEmptyState from '../components/mds/MEmptyState.vue';
import MDropdownMenu from '../components/mds/MDropdownMenu.vue';
import MDialog from '../components/mds/MDialog.vue';
import { get, del, post, fmtDate, fmtTime } from '../lib/api.js';
import { store } from '../lib/store.js';
import { useToast } from '../components/mds/toast.js';
import { STATE } from '../lib/labels.js';
import { kindOf } from '../../../tools/kinds.mjs';

const props = defineProps({ search: { type: String, default: '' } });
const emit = defineEmits(['update:search']);
const toast = useToast();
const rows = ref([]);
const loading = ref(true);
const q = ref(props.search);
watch(() => props.search, (v) => { q.value = v; });
watch(q, (v) => emit('update:search', v));
const page = ref(1);
const pageSize = ref(20);

async function load() {
  loading.value = true;
  try { rows.value = await get('/api/films'); } catch (e) { toast.error(e.message); }
  finally { loading.value = false; }
}
onMounted(load);
watch(() => store.jobTick, load);

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
const filtered = computed(() => {
  const k = fold(q.value.trim());
  return k ? rows.value.filter((r) => fold(`${r.title} ${r.product} ${kindOf(r).label}`).includes(k)) : rows.value;
});
const paged = computed(() => filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const runningSlugs = computed(() => new Set(store.job.running.map((j) => j.slug).filter(Boolean)));

const columns = [
  { key: 'title', label: 'Tên phim', width: 'auto' },
  { key: 'kind', label: 'Loại phim', width: 190 },
  { key: 'product', label: 'Sản phẩm', width: 200 },
  { key: 'state', label: 'Trạng thái', width: 170 },
  { key: 'duration', label: 'Thời lượng', width: 100, align: 'right' },
  { key: 'updatedAt', label: 'Cập nhật', width: 150 },
];
const open = (r) => { location.hash = `#/phim/${r.slug}`; };
const menu = [
  { key: 'make', label: 'Dựng phim', icon: 'player-play' },
  { key: 'edit', label: 'Sửa thông tin', icon: 'pencil' },
  { key: 'sep', divider: true },
  { key: 'delete', label: 'Xoá', icon: 'trash', danger: true },
];
const removing = ref(null);
const deleting = ref(false);
async function onMenu(key, r) { // MDropdownMenu phát key của mục
  if (key === 'edit') location.hash = `#/phim/${r.slug}/sua`;
  else if (key === 'delete') removing.value = r;
  else if (key === 'make') {
    try { await post(`/api/films/${r.slug}/run`, { action: 'make' }); toast.success(`Đã thêm vào hàng đợi: dựng "${r.title}".`); load(); }
    catch (e) { toast.error(e.message); }
  }
}
async function confirmDelete() {
  deleting.value = true;
  try { await del(`/api/films/${removing.value.slug}`); toast.success('Đã chuyển phim vào thùng rác của ứng dụng.'); removing.value = null; load(); }
  catch (e) { toast.error(e.message); }
  finally { deleting.value = false; }
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 pt-3">
    <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
      <h1 class="text-[20px] font-semibold leading-7">Danh sách phim</h1>
    </div>

    <div v-if="!loading && !rows.length" class="mds-card grid flex-1 place-items-center p-6">
      <MEmptyState type="initial" title="Chưa có phim nào" description="Thêm phim mới: chọn sản phẩm, đặt tên phim, chỉ đường dẫn bản quay màn hình, rồi bấm Dựng phim.">
        <template #actions>
          <MButton variant="primary" @click="open({ slug: 'moi' })">
            <template #icon><MIcon name="plus" :size="16" /></template>
            Thêm phim
          </MButton>
        </template>
      </MEmptyState>
    </div>

    <MDataTable
      v-else
      v-model:page="page"
      v-model:page-size="pageSize"
      :columns="columns"
      :rows="paged"
      :total="filtered.length"
      :has-next="page * pageSize < filtered.length"
      :loading="loading"
      row-key="slug"
      :toolbar-icons="false"
      class="min-h-0 flex-1"
      @row-click="open"
    >
      <template #toolbar-search>
        <div class="w-[320px]"><MInput v-model="q" placeholder="Tìm theo tên phim, sản phẩm, loại phim" clearable /></div>
      </template>
      <template #toolbar-actions>
        <MButton variant="primary" @click="open({ slug: 'moi' })">
          <template #icon><MIcon name="plus" :size="16" /></template>
          Thêm phim
        </MButton>
      </template>
      <template #cell-title="{ row }">
        <div class="flex min-w-0 items-center gap-2">
          <img v-if="row.product" :src="`/api/films/${row.slug}/file?p=logo`" alt="" class="h-6 w-6 shrink-0 rounded object-contain" @error="(e) => (e.target.style.visibility = 'hidden')" />
          <span class="truncate font-medium text-[var(--mds-brand-600)]">{{ row.title }}</span>
        </div>
      </template>
      <template #cell-kind="{ row }">
        <MTag size="sm" :color="kindOf(row).id === 'tinh-nang' ? 'success' : 'brand'">{{ kindOf(row).label }}</MTag>
      </template>
      <template #cell-state="{ row }">
        <MTag size="sm" :color="(runningSlugs.has(row.slug) ? STATE.running : STATE[row.state] ?? STATE.draft).color">
          {{ (runningSlugs.has(row.slug) ? STATE.running : STATE[row.state] ?? STATE.draft).label }}
        </MTag>
      </template>
      <template #cell-duration="{ row }">{{ fmtTime(row.duration) }}</template>
      <template #cell-updatedAt="{ row }">{{ fmtDate(row.renderedAt || row.updatedAt) }}</template>
      <template #row-actions="{ row }">
        <MDropdownMenu :items="menu" @select="(it) => onMenu(it, row)" />
      </template>
      <template #empty>
        <MEmptyState type="no-result" title="Không tìm thấy phim" description="Thử từ khoá khác." />
      </template>
    </MDataTable>

    <MDialog :model-value="!!removing" type="danger" title="Xoá phim?" confirm-text="Xoá" @update:model-value="(v) => !v && (removing = null)" @confirm="confirmDelete">
      Phim "{{ removing?.title }}" sẽ được chuyển vào thùng rác của ứng dụng (thư mục data/.thung-rac). Phim thành phẩm đã xuất ra thư mục đầu ra, Google Drive, Vimeo vẫn giữ nguyên.
    </MDialog>
  </div>
</template>
