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
import FilmList from './pages/FilmList.vue';
import FilmForm from './pages/FilmForm.vue';
import FilmDetail from './pages/FilmDetail.vue';
import Voices from './pages/Voices.vue';
import Usage from './pages/Usage.vue';
import Settings from './pages/Settings.vue';
import JobBar from './pages/JobBar.vue';
import { store, loadMeta, loadAuth, startJobPolling } from './lib/store.js';
import { post } from './lib/api.js';
import { useToast } from './components/mds/toast.js';

const toast = useToast();
const hash = ref(location.hash || '#/');
const onHash = () => { hash.value = location.hash || '#/'; };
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
  if (parts[0] === 'thong-ke') return { page: 'usage', query };
  if (parts[0] === 'settings') return { page: 'settings', query };
  return { page: 'list', query };
});
const nav = computed({
  get: () => ({ list: 'films', form: 'films', detail: 'films', voices: 'voices', usage: 'usage', settings: 'settings' })[route.value.page],
  set: (k) => { location.hash = { films: '#/', voices: '#/giong', usage: '#/thong-ke', settings: '#/settings' }[k]; },
});
const sideItems = [
  { key: 'films', label: 'Phim', icon: 'movie' },
  { key: 'voices', label: 'Giọng đọc', icon: 'microphone' },
  { key: 'usage', label: 'Thống kê token', icon: 'chart-bar' },
  { key: 'settings', label: 'Thiết lập', icon: 'settings' },
];
const collapsed = ref(false);
const go = (h) => { location.hash = h; };
const search = ref('');

// Tiêu đề tab trình duyệt: "<màn hình> - Phim HDSD TW" (quy ước MDS)
watch(route, (r) => {
  const t = { list: 'Danh sách phim', form: r.slug ? 'Sửa thông tin phim' : 'Thêm phim', detail: 'Chi tiết phim', voices: 'Giọng đọc', usage: 'Thống kê token AI', settings: 'Thiết lập' }[r.page];
  document.title = `${t} - Phim HDSD TW`;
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
const userMenu = computed(() => [
  { key: 'who', label: auth.value?.email || 'Tài khoản Claude Code', icon: 'user', disabled: true },
  ...(auth.value?.plan ? [{ key: 'plan', label: `Gói: ${auth.value.plan}`, icon: 'star', disabled: true }] : []),
  { key: 'relogin', label: 'Đăng nhập tài khoản khác', icon: 'login', divider: true },
]);
function onUserMenu(item) { if (item.key === 'relogin') login(); }
function openHelp() { window.open('https://github.com/sdctw-bot/misa-video-assets', '_blank', 'noopener'); }
</script>

<template>
  <div class="relative flex h-full flex-col overflow-hidden">
    <MHeaderBar
      variant="brand"
      app-name="Phim HDSD TW"
      search-placeholder="Tìm phim theo tên hoặc sản phẩm (Ctrl+K)"
      :user="user"
      :show-whats-new="false"
      :show-assistant="false"
      :show-chat="false"
      :show-notifications="false"
      :show-more="false"
      @search="(q) => { search = q; go('#/'); }"
      @settings="go('#/settings')"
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
                <template v-if="!auth?.installed">Máy này chưa cài Claude Code. Chạy <b>setup.cmd</b> trong thư mục ứng dụng (hoặc <code>npm install -g @anthropic-ai/claude-code</code>) rồi bấm Kiểm tra lại.</template>
                <template v-else>Ứng dụng dùng tài khoản Claude Code của anh/chị để AI viết kịch bản, xem video quay màn hình và dựng phim. Bấm Đăng nhập, một cửa sổ sẽ mở trình duyệt để đăng nhập; xong quay lại đây bấm Kiểm tra lại.</template>
              </p>
              <p v-if="auth?.error" class="mt-2 text-[12px] text-[var(--mds-danger)]">{{ auth.error }}</p>
              <div class="mt-6 flex justify-center gap-2">
                <MButton variant="secondary" :loading="checking" @click="recheck">Kiểm tra lại</MButton>
                <MButton v-if="auth?.installed" variant="primary" :loading="loggingIn" @click="login">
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
          <Usage v-else-if="route.page === 'usage'" />
          <Settings v-else-if="route.page === 'settings'" :query="route.query" />
        </template>
        <JobBar v-if="!booting && !bootError" />
      </main>
    </div>
    <MToast />
  </div>
</template>
