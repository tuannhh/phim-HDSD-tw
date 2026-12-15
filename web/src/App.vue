<script setup>
// Khung ứng dụng: header Platform MISA (biến thể brand, logo MISA) + sidebar + vùng nội dung.
// Điều hướng bằng hash (#/…) để chạy được khi mở thẳng http://localhost:4720 mà không cần cấu hình máy chủ.
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import MHeaderBar from './components/mds/MHeaderBar.vue';
import MSidebar from './components/mds/MSidebar.vue';
import MToast from './components/mds/MToast.vue';
import MButton from './components/mds/MButton.vue';
import MIcon from './components/mds/MIcon.vue';
import MSpinner from './components/mds/MSpinner.vue';
import MDropdownMenu from './components/mds/MDropdownMenu.vue';
import MDialog from './components/mds/MDialog.vue';
import ReleaseNotes from './components/ReleaseNotes.vue';
import { changesOf } from './lib/notes.js';
import FilmList from './pages/FilmList.vue';
import FilmForm from './pages/FilmForm.vue';
import FilmDetail from './pages/FilmDetail.vue';
import Voices from './pages/Voices.vue';
import Dictionary from './pages/Dictionary.vue';
import Usage from './pages/Usage.vue';
import Settings from './pages/Settings.vue';
import JobBar from './pages/JobBar.vue';
import { store, loadMeta, loadAuth, loadUpdate, startJobPolling } from './lib/store.js';
import { post } from './lib/api.js';
import { useToast } from './components/mds/toast.js';

const toast = useToast();
const hash = ref(location.hash || '#/');
// Trang đang sửa dở (form phim) đặt store.leaveGuard: trả true thì giữ lại — đưa địa chỉ về như cũ, trang tự hỏi Lưu / Không lưu / Ở lại.
// Trước đây bấm nhầm sang mục khác là mất hết phần khai báo chưa lưu (bẫy #68).
const onHash = (e) => {
  const next = location.hash || '#/';
  if (next !== hash.value && store.leaveGuard?.(next)) {
    history.replaceState(null, '', e?.oldURL ? new URL(e.oldURL).hash || '#/' : hash.value);
    return;
  }
  hash.value = next;
};
onMounted(() => window.addEventListener('hashchange', onHash));
onBeforeUnmount(() => window.removeEventListener('hashchange', onHash));

const route = computed(() => {
  const [p, q = ''] = hash.value.replace(/^#/, '').split('?');
  const parts = p.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(q));
  if (parts[0] === 'phim' && parts[1] === 'moi') return { page: 'form', slug: null, query };
  if (parts[0] === 'phim' && parts[1] && parts[2] === 'sua') return { page: 'form', slug: parts[1], query };
  if (parts[0] === 'phim' && parts[1]) return { page: 'detail', slug: parts[1], query };
  if (parts[0] === 'giong') return { page: 'voices', query };
  if (parts[0] === 'tu-dien') return { page: 'dictionary', query };
  if (parts[0] === 'thong-ke') return { page: 'usage', query };
  if (parts[0] === 'settings') return { page: 'settings', query };
  return { page: 'list', query };
});
const nav = computed({
  get: () => ({ list: 'films', form: 'films', detail: 'films', voices: 'voices', dictionary: 'dictionary', usage: 'usage', settings: 'settings' })[route.value.page],
  set: (k) => { location.hash = { films: '#/', voices: '#/giong', dictionary: '#/tu-dien', usage: '#/thong-ke', settings: '#/settings' }[k]; },
});
const sideItems = [
  { key: 'films', label: 'Phim', icon: 'movie' },
  { key: 'voices', label: 'Giọng đọc', icon: 'microphone' },
  { key: 'dictionary', label: 'Từ điển', icon: 'book' },
  { key: 'usage', label: 'Thống kê token', icon: 'chart-bar' },
  { key: 'settings', label: 'Thiết lập', icon: 'settings' },
];
const collapsed = ref(false);
const go = (h) => { location.hash = h; };
const search = ref('');

// tên ứng dụng theo kênh (máy chủ trả trong /api/meta): "TW Film Agent" hoặc "TW Film Agent Beta" (tools/channel.mjs)
const appName = computed(() => store.meta?.appName || 'TW Film Agent');
// Tiêu đề tab trình duyệt: "<màn hình> - <tên ứng dụng>" (quy ước MDS)
watch([route, appName], ([r, name]) => {
  const t = { list: 'Danh sách phim', form: r.slug ? 'Sửa thông tin phim' : 'Thêm phim', detail: 'Chi tiết phim', voices: 'Giọng đọc', dictionary: 'Từ điển cách đọc', usage: 'Thống kê token AI', settings: 'Thiết lập' }[r.page];
  document.title = `${t} - ${name}`;
}, { immediate: true });

const booting = ref(true);
const bootError = ref('');
onMounted(async () => {
  try { await Promise.all([loadMeta(), loadAuth()]); startJobPolling(); } catch (e) { bootError.value = e.message; }
  booting.value = false;
});

const auth = computed(() => store.auth);
const ready = computed(() => auth.value?.installed && auth.value?.loggedIn);
const user = computed(() => (ready.value ? { name: auth.value.email || 'Claude Code' } : null));
const loggingIn = ref(false);
async function login() {
  loggingIn.value = true;
  try {
    await post('/api/auth/login');
    toast.info('Đã mở cửa sổ đăng nhập Claude Code trên máy này. Đăng nhập xong bấm "Kiểm tra lại".');
  } catch (e) { toast.error(e.message); }
  finally { loggingIn.value = false; }
}
const checking = ref(false);
async function recheck() {
  checking.value = true;
  try { await loadAuth(true); if (!ready.value) toast.warning('Claude Code vẫn chưa đăng nhập.'); } catch (e) { toast.error(e.message); }
  finally { checking.value = false; }
}
// máy chưa có Claude Code (setup lỗi giữa chừng): cài ngay trong ứng dụng, xong tự kiểm tra lại
const installingClaude = computed(() => [...store.job.running, ...store.job.queue].some((j) => j?.kind === 'claude'));
const startingInstall = ref(false);
async function installClaude() {
  startingInstall.value = true;
  try { await post('/api/auth/install'); toast.info('Đang cài Claude Code (khoảng 200 MB), xem tiến độ ở dải dưới cùng.'); }
  catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); }
  finally { startingInstall.value = false; }
}
// Việc vừa xong: store.job.last là object MỚI sau mỗi lần thăm dò (1–3 giây) nên không watch thẳng nó — chỉ chạy khi việc xong
// gần nhất đổi (mã việc/trạng thái), bỏ qua lần đọc đầu khi mở trang. Trước đây việc "Cài Claude Code" lỗi mà là việc xong gần nhất
// thì toast lỗi hiện lại sau mỗi lần thăm dò, chồng liên tục (máy LTTLAM 15/12, bẫy #67).
const jobFinished = (fn) => watch(
  () => [store.job.last ? `${store.job.last.id}:${store.job.last.state}` : '', store.job.loaded],
  ([k], [k0, wasLoaded]) => { if (wasLoaded && k && k !== k0) fn(store.job.last); },
);
jobFinished(async (j) => {
  if (j?.kind !== 'claude') return;
  if (j.state === 'done') { await loadAuth(true); toast.success('Đã cài Claude Code. Bấm "Đăng nhập Claude Code".'); }
  else if (j.state === 'error') toast.error(j.hint ? `${j.error} ${j.hint}` : j.error);
});
const userMenu = computed(() => [
  { key: 'who', label: auth.value?.email || 'Tài khoản Claude Code', icon: 'user', disabled: true },
  ...(auth.value?.plan ? [{ key: 'plan', label: `Gói: ${auth.value.plan}`, icon: 'star', disabled: true }] : []),
  { key: 'sep', divider: true },
  { key: 'relogin', label: 'Đăng nhập tài khoản khác', icon: 'login' },
]);
function onUserMenu(key) { if (key === 'relogin') login(); } // MDropdownMenu phát key của mục
function openHelp() { window.open('https://github.com/sdctw-bot/misa-video-assets', '_blank', 'noopener'); }

// ───── cập nhật ứng dụng: chấm đỏ ở nút "Tính năng mới" khi GitHub có bản mới; màn chờ lúc máy chủ khởi động lại
const updateAvailable = computed(() => !!store.update?.available);
// hộp "Có bản mới" kèm ghi chú (tính năng mới, cải tiến, sửa lỗi) — hiện MỘT lần cho mỗi bản mới, nhớ theo kênh trên trình duyệt
const newsKey = () => `tw-film-agent:da-bao-ban-moi:${store.update?.channel ?? 'stable'}`;
const news = ref(false);
const newsChanges = computed(() => changesOf(store.update));
watch(() => store.update, (u) => {
  if (!u?.available || !u.latest || store.updating || route.value.page === 'settings') return;
  try { if (localStorage.getItem(newsKey()) === u.latest) return; } catch { /* trình duyệt chặn localStorage */ }
  news.value = true;
});
watch(news, (open) => { if (!open && store.update?.latest) { try { localStorage.setItem(newsKey(), store.update.latest); } catch { /* bỏ qua */ } } });
const openUpdate = () => { news.value = false; go('#/settings?tab=update'); };
let updTimer = null;
onMounted(() => {
  const poll = () => loadUpdate().catch(() => {});
  setTimeout(poll, 3000);
  updTimer = setInterval(poll, 3 * 3600e3);
});
onBeforeUnmount(() => clearInterval(updTimer));
// mở lại trang khi đang tải bản mới → vẫn hiện màn chờ
watch(() => store.job.running.find((x) => x.kind === 'update'), (j) => { if (j?.kind === 'update' && !store.updating) store.updating = { from: store.meta?.version, to: store.update?.latest }; });
const restart = ref(null); // { phase: 'wait'|'failed'|'timeout', message }
jobFinished((j) => {
  if (!store.updating || j?.kind !== 'update') return;
  if (j.state === 'done') waitRestart();
  else if (['error', 'stopped'].includes(j.state)) { toast.error(j.error || 'Cập nhật không thành công.'); store.updating = null; }
});
// máy chủ tắt trước khi trang kịp thấy việc "xong"
watch(() => store.offline, (off) => { if (off && store.updating) waitRestart(); });
async function waitRestart() {
  if (restart.value) return;
  restart.value = { phase: 'wait' };
  const from = store.updating?.from;
  const t0 = Date.now();
  let down = false;
  while (Date.now() - t0 < 4 * 60e3) {
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const h = await fetch('/api/health', { cache: 'no-store' }).then((r) => r.json());
      if (h.version && h.version !== from) { location.reload(); return; }
      if (down) { // đã tắt rồi mở lại mà vẫn bản cũ: trình thay file đã trả về bản cũ
        const u = await loadUpdate().catch(() => null);
        restart.value = { phase: 'failed', message: u?.last?.error || `Chưa cập nhật được — ứng dụng vẫn dùng bản ${from}.` };
        store.updating = null;
        return;
      }
    } catch { down = true; }
  }
  restart.value = { phase: 'timeout' };
}
function closeRestart() { restart.value = null; store.updating = null; }
const reloadPage = () => location.reload();
</script>

<template>
  <div class="relative flex h-full flex-col overflow-hidden">
    <MHeaderBar
      variant="brand"
      :app-name="appName"
      :show-search="false"
      :user="user"
      :show-whats-new="true"
      :whats-new-dot="updateAvailable"
      :show-assistant="false"
      :show-chat="false"
      :show-notifications="false"
      :show-more="false"
      @settings="go('#/settings')"
      @whats-new="go('#/settings?tab=update')"
      @help="openHelp"
      @logo-click="go('#/')"
    >
      <template #logo>
        <img src="/logo-misa-header.png" alt="MISA" class="h-8 w-auto rounded-md" />
      </template>
      <template #user>
        <MDropdownMenu v-if="user" :items="userMenu" @select="onUserMenu">
          <template #activator>
            <button type="button" class="grid h-8 w-8 place-items-center rounded-full bg-[var(--mds-brand-100)] text-[12px] font-semibold text-[var(--mds-brand-700)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" :title="`Claude Code: ${user.name}`" aria-label="Tài khoản Claude Code">
              {{ (user.name || 'C').slice(0, 1).toUpperCase() }}
            </button>
          </template>
        </MDropdownMenu>
      </template>
    </MHeaderBar>

    <div class="relative flex min-h-0 flex-1">
      <MSidebar v-model="nav" v-model:collapsed="collapsed" :items="sideItems" />
      <main class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--mds-bg-page)]">
        <div v-if="booting" class="grid flex-1 place-items-center text-[var(--mds-text-muted)]"><MSpinner :size="24" /></div>

        <div v-else-if="bootError" class="grid flex-1 place-items-center p-6">
          <div class="mds-card max-w-md p-6 text-center">
            <MIcon name="alert-triangle" :size="32" class="mx-auto text-[var(--mds-danger)]" />
            <h2 class="mt-3 text-[16px] font-semibold">Không tải được ứng dụng</h2>
            <p class="mt-1 text-[var(--mds-text-muted)]">{{ bootError }}</p>
          </div>
        </div>

        <!-- Cổng đăng nhập: ứng dụng dùng tài khoản Claude Code trên máy này để AI viết kịch bản và dựng phim -->
        <div v-else-if="!ready && route.page !== 'settings'" class="relative min-h-0 flex-1 overflow-y-auto">
          <div class="mx-auto mt-16 max-w-lg px-4">
            <div class="mds-card p-8 text-center">
              <img src="/logo-misa.png" alt="MISA" class="mx-auto h-12 w-auto" />
              <h1 class="mt-5 text-[20px] font-semibold leading-7">Đăng nhập Claude Code để bắt đầu</h1>
              <p class="mt-2 text-[var(--mds-text-muted)]">
                <template v-if="!auth?.installed">Máy này chưa cài Claude Code (lần cài trước chưa xong bước này). Bấm <b>Cài Claude Code</b>: ứng dụng tự tải khoảng 200 MB, xong thì đăng nhập. Máy đã có Claude Desktop thì mở tab <b>Code</b> trong Claude Desktop một lần rồi bấm <b>Kiểm tra lại</b>: ứng dụng dùng luôn Claude Code của Claude Desktop.</template>
                <template v-else>Ứng dụng dùng tài khoản Claude Code của anh/chị để AI viết kịch bản, xem video quay màn hình và dựng phim. Bấm Đăng nhập, một cửa sổ sẽ mở trình duyệt để đăng nhập; xong quay lại đây bấm Kiểm tra lại.</template>
              </p>
              <p v-if="auth?.error" class="mt-2 text-[12px] text-[var(--mds-danger)]">{{ auth.error }}</p>
              <div class="mt-6 flex justify-center gap-2">
                <MButton variant="secondary" :loading="checking" @click="recheck">Kiểm tra lại</MButton>
                <MButton v-if="!auth?.installed" variant="primary" :loading="startingInstall || installingClaude" :disabled="installingClaude" @click="installClaude">
                  <template #icon><MIcon name="cloud-download" :size="16" /></template>
                  {{ installingClaude ? 'Đang cài Claude Code…' : 'Cài Claude Code' }}
                </MButton>
                <MButton v-else variant="primary" :loading="loggingIn" @click="login">
                  <template #icon><MIcon name="login" :size="16" /></template>
                  Đăng nhập Claude Code
                </MButton>
              </div>
            </div>
          </div>
        </div>

        <template v-else>
          <FilmList v-if="route.page === 'list'" :search="search" @update:search="search = $event" />
          <FilmForm v-else-if="route.page === 'form'" :key="`f-${route.slug}`" :slug="route.slug" />
          <FilmDetail v-else-if="route.page === 'detail'" :key="`d-${route.slug}`" :slug="route.slug" :tab="route.query.tab" />
          <Voices v-else-if="route.page === 'voices'" />
          <Dictionary v-else-if="route.page === 'dictionary'" />
          <Usage v-else-if="route.page === 'usage'" />
          <Settings v-else-if="route.page === 'settings'" :query="route.query" />
        </template>
        <JobBar v-if="!booting && !bootError" />
      </main>
    </div>
    <MToast />
    <MDialog v-model="news" type="confirm" width="640px" :title="`Có bản mới ${store.update?.latest ?? ''}`" confirm-text="Xem và cập nhật" cancel-text="Để sau" @confirm="openUpdate">
      <p class="mb-3 text-[var(--mds-text-secondary)]">
        {{ store.update?.channel === 'beta' ? 'Bản Beta' : 'Bản chính thức' }} {{ store.update?.latest }} đã có. Có gì mới so với bản {{ store.update?.current }} đang dùng:
      </p>
      <div class="max-h-[50vh] overflow-y-auto pr-1"><ReleaseNotes :changes="newsChanges" /></div>
    </MDialog>

    <!-- màn chờ khi ứng dụng tắt để thay file bản mới -->
    <div v-if="restart" class="absolute inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="restart-title">
      <div class="mds-card w-full max-w-md p-6 text-center shadow-[var(--mds-shadow-dialog,0_8px_24px_rgba(0,0,0,0.16))]">
        <template v-if="restart.phase === 'wait'">
          <MSpinner :size="32" class="mx-auto" />
          <h2 id="restart-title" class="mt-4 text-[16px] font-semibold">Đang cập nhật lên bản {{ store.updating?.to }}</h2>
          <p class="mt-1 text-[var(--mds-text-secondary)]">Ứng dụng đang thay file và khởi động lại (khoảng 10–30 giây). Trang tự tải lại khi xong — đừng đóng trình duyệt.</p>
        </template>
        <template v-else>
          <MIcon name="alert-triangle" :size="32" class="mx-auto text-[var(--mds-danger)]" />
          <h2 id="restart-title" class="mt-4 text-[16px] font-semibold">{{ restart.phase === 'failed' ? 'Chưa cập nhật được' : 'Ứng dụng chưa mở lại' }}</h2>
          <p class="mt-1 text-[var(--mds-text-secondary)]">{{ restart.phase === 'failed' ? restart.message : `Đã quá 4 phút. Mở lại ứng dụng bằng biểu tượng ${appName} trên màn hình nền rồi tải lại trang này.` }}</p>
          <div class="mt-5 flex justify-center gap-2">
            <MButton variant="secondary" @click="closeRestart">Đóng</MButton>
            <MButton v-if="restart.phase === 'timeout'" variant="primary" @click="reloadPage">Tải lại trang</MButton>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
