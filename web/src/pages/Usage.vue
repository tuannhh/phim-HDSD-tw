<script setup>
// Thống kê token AI: mỗi lần dựng phim tốn bao nhiêu token Claude, để ước lượng cấp tài khoản Claude cho các TW.
// Số liệu: GET /api/usage?days= (máy chủ tổng hợp từ data/usage.jsonl). "Quy đổi USD" = giá API tương đương,
// gói Claude Pro/Max không trừ tiền theo token — dùng để so sánh giữa các phim/TW.
import { computed, onMounted, ref, watch } from 'vue';
import MDataTable from '../components/mds/MDataTable.vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MTabs from '../components/mds/MTabs.vue';
import MSelect from '../components/mds/MSelect.vue';
import MTooltip from '../components/mds/MTooltip.vue';
import MEmptyState from '../components/mds/MEmptyState.vue';
import { useToast } from '../components/mds/toast.js';
import { get, fmtDate } from '../lib/api.js';

const toast = useToast();
const data = ref(null);
const loading = ref(true);
const days = ref(0);
const periods = [
  { value: 7, label: '7 ngày qua' },
  { value: 30, label: '30 ngày qua' },
  { value: 90, label: '90 ngày qua' },
  { value: 0, label: 'Toàn bộ' },
];
const view = ref('runs');
const views = [{ key: 'runs', label: 'Theo lần dựng phim' }, { key: 'films', label: 'Theo phim' }];
const page = ref(1);
const pageSize = ref(20);

async function load() {
  loading.value = true;
  try { data.value = await get(`/api/usage?days=${days.value}`); }
  catch (e) { toast.error(e.message); }
  finally { loading.value = false; }
}
// % hạn mức gói Claude hiện tại (máy chủ đo bằng một câu Haiku rất ngắn, giữ 2 phút)
const acct = ref(null);
const measuring = ref(false);
async function loadAcct(fresh = false) {
  measuring.value = true;
  try { acct.value = await get(`/api/usage/limits${fresh ? '?fresh=1' : ''}`); }
  catch (e) { if (fresh) toast.error(e.message); }
  finally { measuring.value = false; }
}
onMounted(() => { load(); loadAcct(); });
watch(days, () => { page.value = 1; load(); });
watch(view, () => { page.value = 1; });

const num = (n) => Math.round(n ?? 0).toLocaleString('vi-VN');
// 2.459.384 → "2,46 triệu"
const big = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} triệu` : n >= 1e3 ? `${(n / 1e3).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} nghìn` : num(n));
const usd = (n) => `${(n ?? 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
const dur = (ms) => { const s = Math.round((ms ?? 0) / 1000); return s >= 60 ? `${Math.floor(s / 60)} phút ${s % 60} giây` : `${s} giây`; };
const ROLE_ORDER = ['script', 'plan', 'fix', 'quick'];

const total = computed(() => data.value?.total ?? null);
const per = computed(() => data.value?.perMake ?? null);
const roles = computed(() => [...(data.value?.byRole ?? [])].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)));
const models = computed(() => data.value?.byModel ?? []);
const lim = computed(() => data.value?.limits ?? { measured: [], estimate: null, byRole: [] });
// 0,034 → "3%"; dưới 1% → "<1%"
const pct = (x) => { if (x == null) return '—'; const r = Math.round(x * 100); return x > 0 && r === 0 ? '<1%' : `${r}%`; };
const films = (n) => (n == null ? 'không giới hạn bởi số đo' : `${num(n)} phim`);

const columns = computed(() => (view.value === 'runs'
  ? [
      { key: 'at', label: 'Bắt đầu', width: 150 },
      { key: 'title', label: 'Phim', width: 'auto' },
      { key: 'script', label: 'Viết lời', width: 130, align: 'right' },
      { key: 'plan', label: 'Kế hoạch hình', width: 130, align: 'right' },
      { key: 'tokens', label: 'Tổng token', width: 130, align: 'right' },
      { key: 'out', label: 'Token ra', width: 110, align: 'right' },
      { key: 'cost', label: 'Quy đổi', width: 110, align: 'right' },
      { key: 'ms', label: 'Thời gian AI', width: 130, align: 'right' },
      { key: 'five', label: '% khung 5 giờ', width: 120, align: 'right' },
      { key: 'week', label: '% khung tuần', width: 120, align: 'right' },
    ]
  : [
      { key: 'title', label: 'Phim', width: 'auto' },
      { key: 'runs', label: 'Lần dựng', width: 90, align: 'right' },
      { key: 'calls', label: 'Lần gọi AI', width: 100, align: 'right' },
      { key: 'tokens', label: 'Tổng token', width: 130, align: 'right' },
      { key: 'out', label: 'Token ra', width: 110, align: 'right' },
      { key: 'cost', label: 'Quy đổi', width: 110, align: 'right' },
      { key: 'ms', label: 'Thời gian AI', width: 130, align: 'right' },
      { key: 'last', label: 'Lần gần nhất', width: 150 },
    ]));
const rows = computed(() => (view.value === 'runs' ? data.value?.runs ?? [] : data.value?.films ?? []).map((r) => ({ ...r, key: r.id ?? r.slug })));
const paged = computed(() => rows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value));
const openFilm = (slug) => { if (slug) location.hash = `#/phim/${slug}`; };
const downloadCsv = () => window.open('/api/usage.csv', '_blank');
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 pt-3">
    <div class="mb-3 flex shrink-0 items-center justify-between gap-3">
      <h1 class="text-[20px] font-semibold leading-7">Thống kê token AI</h1>
    </div>

    <MDataTable v-model:page="page" v-model:page-size="pageSize" :columns="columns" :rows="paged" :loading="loading" row-key="key" :total="rows.length" :has-next="page * pageSize < rows.length" :toolbar-icons="false" class="min-h-0 flex-1">
      <template #kpi>
        <div class="grid grid-cols-2 gap-3 pb-1 xl:grid-cols-4">
          <div class="rounded-lg border border-[var(--mds-border-light)] p-3">
            <div class="text-[13px] text-[var(--mds-text-secondary)]">Trung bình mỗi lần dựng phim</div>
            <div class="mt-1 text-[20px] font-semibold leading-7">{{ per ? `${big(per.tokens)} token` : '—' }}</div>
            <div class="text-[12px] text-[var(--mds-text-secondary)]">{{ per ? `≈ ${usd(per.cost)} · AI chạy ${dur(per.ms)}` : 'Chưa có lần dựng phim đầy đủ' }}</div>
          </div>
          <div class="rounded-lg border border-[var(--mds-border-light)] p-3">
            <div class="text-[13px] text-[var(--mds-text-secondary)]">Tổng token</div>
            <div class="mt-1 text-[20px] font-semibold leading-7">{{ total ? big(total.tokens) : '—' }}</div>
            <div class="text-[12px] text-[var(--mds-text-secondary)]">{{ total ? `${num(total.calls)} lần gọi AI · ${num(total.films)} phim · ${num(total.makes)} lần dựng` : '' }}</div>
          </div>
          <div class="rounded-lg border border-[var(--mds-border-light)] p-3">
            <div class="flex items-center gap-1 text-[13px] text-[var(--mds-text-secondary)]">
              Quy đổi theo giá API
              <MTooltip content="Giá API Claude tương đương cho cùng lượng token. Gói Claude Pro/Max không trừ tiền theo token mà giới hạn theo phiên 5 giờ và theo tuần; số này dùng để so sánh mức dùng giữa các phim và các TW.">
                <MIcon name="info-circle" :size="14" />
              </MTooltip>
            </div>
            <div class="mt-1 text-[20px] font-semibold leading-7">{{ total ? usd(total.cost) : '—' }}</div>
            <div class="text-[12px] text-[var(--mds-text-secondary)]">{{ models.map((m) => `${m.model}: ${usd(m.cost)}`).join(' · ') }}</div>
          </div>
          <div class="rounded-lg border border-[var(--mds-border-light)] p-3">
            <div class="text-[13px] text-[var(--mds-text-secondary)]">Trung bình theo bước (mỗi lần gọi)</div>
            <ul class="mt-1 flex flex-col gap-0.5 text-[12px] leading-[18px]">
              <li v-for="r in roles" :key="r.role" class="flex justify-between gap-2">
                <span>{{ r.label }}</span>
                <span class="text-[var(--mds-text-secondary)]">{{ big(r.tokens / r.calls) }} · {{ usd(r.cost / r.calls) }}</span>
              </li>
              <li v-if="!roles.length" class="text-[var(--mds-text-secondary)]">—</li>
            </ul>
          </div>
        </div>
        <div class="mt-3 rounded-lg border border-[var(--mds-border-light)] p-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-[14px] font-semibold">Hạn mức gói Claude</h2>
            <div class="flex items-center gap-2 text-[12px] text-[var(--mds-text-secondary)]">
              <template v-if="acct?.now">Tài khoản trên máy này: gói {{ acct.label }} · đã dùng {{ pct(acct.now.five?.u) }} khung 5 giờ, {{ pct(acct.now.week?.u) }} khung tuần (lúc {{ fmtDate(acct.now.at).slice(-5) }})</template>
              <template v-else-if="acct && !acct.plan">Chưa đăng nhập Claude Code</template>
              <template v-else-if="acct">Gói {{ acct.label }}: không đọc được % hạn mức</template>
              <MButton variant="link" size="sm" :loading="measuring" @click="loadAcct(true)">Đo lại</MButton>
            </div>
          </div>

          <p v-if="!lim.measured.length" class="mt-2 text-[13px] text-[var(--mds-text-secondary)]">
            Chưa có số đo. Từ nay, mỗi lần dựng phim ứng dụng đo % hạn mức ngay trước và ngay sau từng bước AI, rồi tính mỗi phim dùng bao nhiêu phần của khung 5 giờ và khung tuần.
          </p>
          <template v-else>
            <ul class="mt-2 flex flex-col gap-1 text-[13px]">
              <li v-for="m in lim.measured" :key="m.key">
                <span class="font-medium">Đo trên gói {{ m.label }}</span> ({{ m.runs }} lần dựng): mỗi phim ≈ <span class="font-medium">{{ pct(m.five) }}</span> khung 5 giờ, <span class="font-medium">{{ pct(m.week) }}</span> khung tuần → khoảng {{ films(m.per5h) }} mỗi 5 giờ, {{ films(m.perWeek) }} mỗi tuần.
              </li>
            </ul>
            <div v-if="lim.estimate" class="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
              <div v-for="e in lim.estimate" :key="e.key" class="rounded-lg bg-[var(--mds-bg-page)] p-3">
                <div class="text-[13px] font-medium">{{ e.label }}<span v-if="e.measured" class="font-normal text-[var(--mds-text-secondary)]"> · số đo</span><span v-else class="font-normal text-[var(--mds-text-secondary)]"> · quy đổi</span></div>
                <div class="mt-1 text-[18px] font-semibold leading-6">≈ {{ films(e.per5h) }} / 5 giờ</div>
                <div class="text-[12px] text-[var(--mds-text-secondary)]">mỗi phim {{ pct(e.five) }} khung 5 giờ · ≈ {{ films(e.perWeek) }} / tuần (ước lượng)</div>
              </div>
            </div>
            <p v-else class="mt-2 text-[12px] leading-[16px] text-[var(--mds-text-secondary)]">
              Gói {{ lim.measured[0].label }} không có tỉ lệ công bố so với Pro/Max nên chưa quy đổi được. Dựng 1–2 phim trên máy đăng nhập gói Pro hoặc Max, trang sẽ tự quy đổi cho cả 3 gói (Anthropic: Max 5x dùng gấp 5 lần Pro, Max 20x gấp 20 lần Pro).
            </p>
          </template>
          <p class="mt-2 text-[12px] leading-[16px] text-[var(--mds-text-secondary)]">
            % hạn mức tính chung cho mọi việc tài khoản làm cùng lúc (chat trên claude.ai, phiên Claude Code khác) và chỉ chính xác tới 1%: khi đo, để máy chỉ dựng phim. Khung tuần quy đổi theo cùng tỉ lệ nên chỉ là ước lượng.
          </p>
        </div>
        <p class="pb-2 pt-2 text-[12px] leading-[16px] text-[var(--mds-text-secondary)]">
          Tổng token gồm token vào (phần lớn là đọc lại bộ nhớ đệm — cache, rẻ hơn nhiều) và token ra. Số liệu ghi từ mỗi lần ứng dụng gọi Claude Code; lần dựng phim trước ngày có thống kê được nhập lại từ lịch sử của Claude Code.
        </p>
      </template>

      <template #toolbar-search>
        <MTabs v-model="view" :tabs="views" variant="pill" />
        <div class="w-[160px]"><MSelect v-model="days" :options="periods" /></div>
      </template>
      <template #toolbar-actions>
        <MButton variant="secondary" :disabled="!total?.calls" @click="downloadCsv">
          <template #icon><MIcon name="download" :size="16" /></template>
          Tải CSV
        </MButton>
      </template>

      <template #cell-at="{ row }">{{ fmtDate(row.at) }}</template>
      <template #cell-last="{ row }">{{ fmtDate(row.last) }}</template>
      <template #cell-title="{ row }">
        <button type="button" class="block max-w-full truncate text-left font-medium text-[var(--mds-brand-600)] hover:underline" @click="openFilm(row.film ?? row.slug)">{{ row.title ?? row.film ?? row.slug }}</button>
        <div v-if="row.product" class="truncate text-[12px] text-[var(--mds-text-secondary)]">{{ row.product }}</div>
      </template>
      <template #cell-script="{ row }">{{ row.roles?.script ? big(row.roles.script.tokens) : '—' }}</template>
      <template #cell-plan="{ row }">{{ row.roles?.plan ? big(row.roles.plan.tokens) : '—' }}</template>
      <template #cell-tokens="{ row }"><span class="font-medium">{{ num(row.tokens) }}</span></template>
      <template #cell-out="{ row }">{{ num(row.out) }}</template>
      <template #cell-cost="{ row }">{{ usd(row.cost) }}</template>
      <template #cell-ms="{ row }">{{ dur(row.ms) }}</template>
      <template #cell-five="{ row }">{{ row.limit ? pct(row.limit.five) : '—' }}</template>
      <template #cell-week="{ row }">{{ row.limit ? pct(row.limit.week) : '—' }}</template>
      <template #cell-runs="{ row }">{{ row.runs }}</template>
      <template #cell-calls="{ row }">{{ row.calls }}</template>

      <template #empty>
        <MEmptyState type="initial" title="Chưa có số liệu" :description="days ? 'Không có lần gọi AI nào trong khoảng thời gian này. Chọn Toàn bộ để xem hết.' : 'Dựng một phim để ứng dụng ghi lại lượng token AI.'" />
      </template>
    </MDataTable>
  </div>
</template>
