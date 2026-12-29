<script setup>
// Thiết lập: AI (Claude Code) · Kết nối (Telegram, Google Drive, Vimeo, YouTube) · Tự khởi động · Máy và hiệu năng · Thư mục.
import { computed, onMounted, reactive, ref, watch } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MInput from '../components/mds/MInput.vue';
import MTextarea from '../components/mds/MTextarea.vue';
import MSelect from '../components/mds/MSelect.vue';
import MSwitch from '../components/mds/MSwitch.vue';
import MTabs from '../components/mds/MTabs.vue';
import MCombobox from '../components/mds/MCombobox.vue';
import MTag from '../components/mds/MTag.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MDialog from '../components/mds/MDialog.vue';
import UpdatePanel from '../components/UpdatePanel.vue';
import { useToast } from '../components/mds/toast.js';
import { get, post, put, fmtDate } from '../lib/api.js';
import { store, loadAuth, loadMeta } from '../lib/store.js';

const props = defineProps({ query: { type: Object, default: () => ({}) } });
const toast = useToast();
const s = ref(null);
const loading = ref(true);
const tab = ref('ai');
const tabs = [
  { key: 'ai', label: 'AI (Claude Code)' },
  { key: 'connect', label: 'Kết nối' },
  { key: 'auto', label: 'Tự khởi động' },
  { key: 'machine', label: 'Máy và hiệu năng' },
  { key: 'folders', label: 'Thư mục và kho logo' },
  { key: 'update', label: 'Phiên bản và cập nhật' },
];
async function load() {
  try { s.value = await get('/api/settings'); fillForms(); } catch (e) { toast.error(e.message); }
  finally { loading.value = false; }
}
onMounted(() => {
  if (props.query.loi) { toast.error(/^YouTube:/.test(props.query.loi) ? props.query.loi : `Google Drive: ${props.query.loi}`); tab.value = 'connect'; }
  else if (props.query.tab) tab.value = props.query.tab;
  load();
});
watch(() => props.query.tab, (t) => { if (t) tab.value = t; });
const busy = ref('');
async function act(key, fn, ok) {
  busy.value = key;
  try { const r = await fn(); if (ok) toast.success(ok); await load(); loadMeta(); return r; }
  catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); return null; }
  finally { busy.value = ''; }
}

// ───── AI
const auth = computed(() => store.auth ?? {});
const aiForm = ref({});
const modelOptions = computed(() => (s.value?.models ?? []).map((m) => ({ value: m, label: { opus: 'Opus (mạnh nhất)', sonnet: 'Sonnet (cân bằng)', haiku: 'Haiku (nhanh)' }[m] ?? m })));
const effortOptions = computed(() => (s.value?.efforts ?? []).map((e) => ({ value: e, label: { low: 'Thấp', medium: 'Vừa', high: 'Cao', xhigh: 'Rất cao', max: 'Tối đa' }[e] ?? e })));
const saveAi = () => act('ai', () => put('/api/settings/ai', aiForm.value), 'Đã lưu thiết lập AI.');
async function relogin() { try { await post('/api/auth/login'); toast.info('Đã mở cửa sổ đăng nhập Claude Code trên máy này.'); } catch (e) { toast.error(e.message); } }
async function recheck() { busy.value = 'auth'; try { await loadAuth(true); } finally { busy.value = ''; } }

// ───── Telegram
const tgToken = ref('');
const tg = computed(() => s.value?.telegram ?? {});
const saveTg = () => act('tg', () => post('/api/telegram/token', { token: tgToken.value }), 'Đã lưu bot Telegram.').then((r) => r && (tgToken.value = ''));
const setNotify = (k, v) => act(`n-${k}`, () => post('/api/telegram/notify', { [k]: v }));
const askForget = ref(false);

// ───── Drive
const dv = computed(() => s.value?.drive ?? {});
const driveJson = ref('');
const driveClient = reactive({ clientId: '', clientSecret: '' });
const ownClient = ref(false); // đang dùng OAuth client có sẵn của ứng dụng mà TW muốn dán client riêng
const saveClient = () => act('dc', () => post('/api/drive/client', driveJson.value.trim() ? { json: driveJson.value } : { ...driveClient }), 'Đã lưu thông tin ứng dụng Google.').then((r) => r && (driveJson.value = '', driveClient.clientId = '', driveClient.clientSecret = '', ownClient.value = false));
async function connectDrive(read = false) {
  busy.value = 'dconn';
  try { const { url } = await post('/api/drive/connect', { read }); location.href = url; }
  catch (e) { toast.error(e.message); busy.value = ''; }
}

// ───── Vimeo
const vm = computed(() => s.value?.vimeo ?? {});
const vimeoToken = ref('');
// Beta 29/12: Figma — lấy màn hình thiết kế cho phim Sự kiện, PR (tools/web/figma.mjs)
const fg = computed(() => s.value?.figma ?? {});
const figmaToken = ref('');
const saveFigma = () => act('fg', () => post('/api/figma/token', { token: figmaToken.value }), 'Đã kết nối Figma.').then((r) => r && (figmaToken.value = ''));
const vimeoDef = reactive({ privacy: 'anybody', folder: '' });
const privacyOptions = computed(() => Object.entries(store.meta?.privacy ?? {}).map(([value, label]) => ({ value, label })));
const saveVimeo = () => act('vt', () => post('/api/vimeo/token', { token: vimeoToken.value }), 'Đã kết nối Vimeo.').then((r) => r && (vimeoToken.value = ''));
const saveVimeoDef = () => act('vd', () => put('/api/vimeo/defaults', { ...vimeoDef }), 'Đã lưu mặc định Vimeo.');

// ───── YouTube (OAuth dùng chung client Google của Drive, token riêng)
const yt = computed(() => s.value?.youtube ?? {});
const ytDef = reactive({ privacy: 'unlisted' });
const ytGuide = ref(false); // đã kết nối thì gập hướng dẫn lại cho gọn
const ytPrivacyOptions = computed(() => Object.entries(store.meta?.ytPrivacy ?? {}).map(([value, label]) => ({ value, label })));
const saveYtDef = () => act('yd', () => put('/api/youtube/defaults', { ...ytDef }), 'Đã lưu mặc định YouTube.');
async function connectYoutube() {
  busy.value = 'yconn';
  try { const { url } = await post('/api/youtube/connect'); location.href = url; }
  catch (e) { toast.error(e.message); busy.value = ''; }
}

// ───── tự khởi động
const au = computed(() => s.value?.autostart ?? {});
const setAuto = (on) => act('auto', () => post('/api/autostart', { on }), on ? 'Đã bật: ứng dụng tự mở khi đăng nhập Windows.' : 'Đã tắt tự mở khi đăng nhập.');
const setBoot = (boot) => act('boot', () => post('/api/autostart', { boot }), boot ? 'Đã bật chạy khi bật máy.' : 'Đã tắt chạy khi bật máy.');

// ───── máy + thư mục
const m = computed(() => s.value?.machine ?? {});
const renderForm = reactive({ concurrency: 0, gl: 'auto', preset: 'balanced' });
const folders = reactive({ dataDir: '', outputDir: '', modelDir: '', vieneuDir: '' });
const concurrencyOptions = [{ value: 0, label: 'Tự chọn theo máy (khuyên dùng)' }, ...[1, 2, 3, 4, 6, 8].map((n) => ({ value: n, label: `${n} luồng` }))];
const glOptions = [{ value: 'auto', label: 'Tự chọn' }, { value: 'angle', label: 'ANGLE (dùng GPU)' }, { value: 'swangle', label: 'SwANGLE (CPU, ổn định)' }, { value: 'swiftshader', label: 'SwiftShader (CPU)' }];
const presetOptions = [{ value: 'fast', label: 'Nhanh (máy yếu)' }, { value: 'balanced', label: 'Cân bằng' }, { value: 'quality', label: 'Chất lượng cao' }];
const saveRender = () => act('render', () => put('/api/settings', { render: { ...renderForm } }), 'Đã lưu thiết lập render.');
// Beta — dựng nhiều phim cùng lúc (tools/capacity.mjs, tools/jobs.mjs)
const parallel = ref('auto');
const cap = computed(() => s.value?.capacity ?? null);
const parallelOptions = computed(() => [
  { value: 'auto', label: `Tự động theo máy (đề xuất: ${cap.value?.recommend?.n ?? '?'} phim)` },
  ...[1, 2, 3].map((n) => ({ value: n, label: n === 1 ? '1 phim (lần lượt từng phim)' : `${n} phim` })),
]);
const saveParallel = () => act('parallel', () => put('/api/settings', { parallel: parallel.value }), 'Đã lưu số phim dựng cùng lúc.');
const saveFolders = () => act('folders', () => put('/api/settings', { ...folders }), 'Đã lưu thư mục. Khởi động lại ứng dụng để áp dụng thư mục dữ liệu mới.');
// Beta 22/12 — Drive chung của đội TW: TW của máy này (form tự điền), danh sách TW + link Sheet tổng hợp, thư mục chung
const team = ref({ names: [], me: '' });
const myTw = ref('');
const twOptions = computed(() => [...new Set([...(team.value.names ?? []), ...(myTw.value ? [myTw.value] : [])])].map((n) => ({ value: n, label: n })));
async function loadTeam() {
  try { team.value = await get('/api/team?cache=1'); myTw.value = team.value.me ?? ''; } catch { /* bỏ qua */ }
  try { const t = await get('/api/team'); team.value = t; } catch { /* bỏ qua */ }
}
onMounted(loadTeam);
const saveMyTw = () => act('tw', () => put('/api/settings', { tw: myTw.value ?? '' }), myTw.value ? `Máy này: form thêm phim tự điền TW "${myTw.value}".` : 'Đã bỏ TW của máy này.');
const syncAssets = () => act('assets', () => post('/api/assets/sync'), 'Đang cập nhật kho logo/intro/outro (xem dải dưới cùng).');

function fillForms() {
  const v = s.value;
  aiForm.value = JSON.parse(JSON.stringify(v.ai));
  Object.assign(vimeoDef, { privacy: v.vimeo.privacy ?? 'anybody', folder: v.vimeo.folder ?? '' });
  Object.assign(ytDef, { privacy: v.youtube?.privacy ?? 'unlisted' });
  Object.assign(renderForm, v.settings.render);
  parallel.value = [1, 2, 3].includes(+v.settings.parallel) ? +v.settings.parallel : 'auto';
  Object.assign(folders, { dataDir: v.settings.dataDir, outputDir: v.settings.outputDir, modelDir: v.settings.modelDir ?? '', vieneuDir: v.settings.vieneuDir });
}
const recommend = computed(() => {
  const r = m.value.render;
  if (!r) return '';
  return `Đang dùng ${r.concurrency ?? '?'} luồng render, ${m.value.gpu ? `GPU ${m.value.gpu}` : 'không có GPU rời (render bằng CPU)'}.`;
});
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex h-14 shrink-0 items-center border-b border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4">
      <h1 class="text-[20px] font-semibold leading-7">Thiết lập</h1>
    </div>
    <div class="shrink-0 bg-[var(--mds-bg)] px-4"><MTabs v-model="tab" :tabs="tabs" /></div>
    <div v-if="loading" class="grid flex-1 place-items-center"><MSpinner :size="24" /></div>
    <div v-else-if="s" class="relative min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
        <!-- ═════ AI -->
        <template v-if="tab === 'ai'">
          <section class="mds-card p-6">
            <h2 class="mb-3 text-[16px] font-semibold">Tài khoản Claude Code</h2>
            <div class="flex items-center justify-between gap-3">
              <div>
                <div v-if="!auth.installed" class="text-[var(--mds-danger)]">Máy chưa cài Claude Code (chạy setup.cmd).</div>
                <template v-else-if="auth.loggedIn">
                  <div class="flex items-center gap-2"><MIcon name="circle-check" :size="16" class="text-[var(--mds-success)]" /><b>{{ auth.email || 'Đã đăng nhập' }}</b></div>
                  <div class="mt-1 text-[var(--mds-text-secondary)]">{{ [auth.org, auth.plan && `gói ${auth.plan}`].filter(Boolean).join(' · ') }}</div>
                </template>
                <div v-else class="text-[var(--mds-warning)]">Chưa đăng nhập.</div>
              </div>
              <div class="flex gap-2">
                <MButton variant="secondary" :loading="busy === 'auth'" @click="recheck">Kiểm tra lại</MButton>
                <MButton v-if="auth.installed" variant="secondary" @click="relogin"><template #icon><MIcon name="login" :size="16" /></template>{{ auth.loggedIn ? 'Đăng nhập tài khoản khác' : 'Đăng nhập' }}</MButton>
              </div>
            </div>
          </section>
          <section class="mds-card p-6">
            <h2 class="text-[16px] font-semibold">Mô hình AI cho từng việc</h2>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Việc khó (lập kế hoạch hình) nên dùng Opus; việc đơn giản dùng mô hình nhanh để tiết kiệm hạn mức.</p>
            <div class="flex flex-col gap-3">
              <div v-for="(r, k) in s.roles" :key="k" class="grid grid-cols-[1fr_200px_160px] items-center gap-3">
                <span>{{ r.label }}</span>
                <MSelect v-model="aiForm[k].model" :options="modelOptions" />
                <MSelect v-model="aiForm[k].effort" :options="effortOptions" />
              </div>
            </div>
            <div class="mt-4 flex justify-end"><MButton variant="primary" :loading="busy === 'ai'" @click="saveAi">Lưu</MButton></div>
          </section>
        </template>

        <!-- ═════ KẾT NỐI -->
        <template v-else-if="tab === 'connect'">
          <section class="mds-card p-6">
            <div class="mb-1 flex items-center gap-2">
              <MIcon name="brand-telegram" :size="20" class="text-[var(--mds-brand-600)]" />
              <h2 class="text-[16px] font-semibold">Điều khiển từ xa qua Telegram</h2>
              <MTag v-if="tg.linked" size="sm" color="success">Đã liên kết</MTag>
              <MTag v-else-if="tg.configured" size="sm" color="warning">Chờ liên kết</MTag>
            </div>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Tạo phim, dựng, xem tiến độ, nhận phim, góp ý sửa và đổi giọng ngay trên điện thoại.</p>
            <div v-if="!tg.configured" class="flex flex-col gap-3">
              <ol class="list-decimal pl-5 text-[var(--mds-text-secondary)]">
                <li>Mở Telegram, tìm <b>@BotFather</b>, gửi <b>/newbot</b>, đặt tên cho bot.</li>
                <li>BotFather gửi lại mã bot dạng 123456789:ABC… — dán vào ô dưới.</li>
              </ol>
              <div class="flex gap-2">
                <div class="flex-1"><MInput v-model="tgToken" type="password" placeholder="Mã bot từ @BotFather" /></div>
                <MButton variant="primary" :loading="busy === 'tg'" :disabled="!tgToken.trim()" @click="saveTg">Lưu bot</MButton>
              </div>
            </div>
            <div v-else class="flex flex-col gap-4">
              <div class="flex items-center justify-between gap-3">
                <div>
                  Bot: <a :href="`https://t.me/${tg.bot}`" target="_blank" rel="noopener" class="font-medium text-[var(--mds-brand-600)] hover:underline">@{{ tg.bot }}</a>
                  <span v-if="tg.linked"> · liên kết với <b>{{ tg.chatName }}</b></span>
                  <div v-if="tg.error" class="mt-1 text-[var(--mds-danger)]">{{ tg.error }}</div>
                </div>
                <div class="flex gap-2">
                  <MButton v-if="tg.linked" variant="secondary" :loading="busy === 'tgt'" @click="act('tgt', () => post('/api/telegram/test'), 'Đã gửi tin thử.')">Gửi tin thử</MButton>
                  <MButton v-if="tg.linked" variant="secondary" :loading="busy === 'tgu'" @click="act('tgu', () => post('/api/telegram/unlink'), 'Đã huỷ liên kết.')">Huỷ liên kết</MButton>
                  <MButton variant="secondary" @click="askForget = true">Đổi bot</MButton>
                </div>
              </div>
              <div v-if="!tg.linked" class="rounded-lg bg-[var(--mds-brand-50)] p-4">
                Mở bot <b>@{{ tg.bot }}</b> trên điện thoại và gửi: <span class="ml-1 rounded bg-[var(--mds-bg)] px-2 py-1 font-mono text-[16px] font-semibold tracking-widest">/start {{ tg.code }}</span>
                <div class="mt-1 text-[var(--mds-text-secondary)]">Chỉ chat gửi đúng mã này điều khiển được ứng dụng. <MButton variant="link" @click="load">Kiểm tra lại</MButton></div>
              </div>
              <div v-else class="flex flex-col gap-2">
                <span class="field-label">Báo qua Telegram khi</span>
                <MSwitch :model-value="tg.notify.done" label="Dựng phim xong (kèm file phim)" @update:model-value="(v) => setNotify('done', v)" />
                <MSwitch :model-value="tg.notify.error" label="Có lỗi" @update:model-value="(v) => setNotify('error', v)" />
                <MSwitch :model-value="tg.notify.boot" label="Máy vừa bật và ứng dụng đã sẵn sàng" @update:model-value="(v) => setNotify('boot', v)" />
              </div>
            </div>
          </section>

          <section class="mds-card p-6">
            <div class="mb-1 flex items-center gap-2">
              <MIcon name="brand-google-drive" :size="20" class="text-[var(--mds-success)]" />
              <h2 class="text-[16px] font-semibold">Google Drive</h2>
              <MTag v-if="dv.connected" size="sm" color="success">Đã kết nối</MTag>
            </div>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Cả đội TW kết nối CHUNG một tài khoản Google. Phim dựng xong được đẩy lên thư mục "{{ dv.root }} / tên TW / tên phim" và ghi vào Sheet tổng hợp; chưa kết nối thì chưa dựng được phim. Ứng dụng cũng tải nguồn quay từ link Drive.</p>
            <div class="mb-4 grid grid-cols-[1fr_auto] items-end gap-3">
              <div>
                <label class="field-label">TW của máy này</label>
                <MCombobox v-model="myTw" :options="twOptions" allow-create create-on-blur placeholder="Chọn tên của bạn trong danh sách TW, hoặc gõ tên" @create="(v) => (myTw = v)" />
              </div>
              <MButton variant="secondary" :loading="busy === 'tw'" @click="saveMyTw">Lưu</MButton>
            </div>
            <div v-if="team.sourceLink || team.sourceError" class="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1" data-section="team-source">
              <a v-if="team.sourceLink" :href="team.sourceLink" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[var(--mds-text-link-brand)] hover:underline"><MIcon name="users" :size="16" />Mở Sheet danh sách TW ({{ team.sourceCount || 0 }} TW)</a>
              <span v-if="team.sourceError" class="text-[var(--mds-text-warning)]">{{ team.sourceError }}</span>
            </div>
            <div v-if="dv.connected" class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
              <a v-if="team.sheetLink" :href="team.sheetLink" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[var(--mds-text-link-brand)] hover:underline"><MIcon name="chart-bar" :size="16" />Mở Sheet tổng hợp phim</a>
              <a v-if="team.folderLink" :href="team.folderLink" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[var(--mds-text-link-brand)] hover:underline"><MIcon name="folder" :size="16" />Mở thư mục Drive chung</a>
              <span v-if="team.error" class="text-[var(--mds-text-warning)]">Chưa mở được Sheet tổng hợp: {{ team.error }}</span>
              <span v-else-if="!team.sheetLink" class="text-[var(--mds-text-secondary)]">Đang tìm Sheet tổng hợp…</span>
            </div>
            <div v-if="!dv.configured || ownClient" class="flex flex-col gap-3">
              <p class="text-[var(--mds-text-secondary)]">Cần một OAuth client (loại Desktop app) trên Google Cloud Console, bật Google Drive API. Dán nguyên nội dung file JSON tải về, hoặc nhập Client ID và Client secret.</p>
              <MTextarea v-model="driveJson" :rows="3" placeholder='{"installed":{"client_id":"…","client_secret":"…"}}' />
              <div class="grid grid-cols-2 gap-3">
                <MInput v-model="driveClient.clientId" placeholder="Client ID" />
                <MInput v-model="driveClient.clientSecret" type="password" placeholder="Client secret" />
              </div>
              <div class="flex justify-end gap-2">
                <MButton v-if="ownClient" variant="secondary" @click="ownClient = false">Hủy</MButton>
                <MButton variant="primary" :loading="busy === 'dc'" @click="saveClient">Lưu</MButton>
              </div>
            </div>
            <div v-else class="flex items-center justify-between gap-3">
              <div>
                <template v-if="dv.connected">Tài khoản: <b>{{ dv.account?.email || dv.account?.name || 'Google' }}</b><span v-if="!dv.canRead" class="text-[var(--mds-text-secondary)]"> · chưa cấp quyền đọc file nguồn trên Drive</span></template>
                <template v-else-if="dv.builtin">Ứng dụng có sẵn OAuth client. Bấm Kết nối để đăng nhập Google.</template>
                <template v-else>Đã có OAuth client. Bấm Kết nối để đăng nhập Google.</template>
              </div>
              <div class="flex shrink-0 gap-2">
                <MButton v-if="dv.connected && !dv.canRead" variant="secondary" :loading="busy === 'dconn'" @click="connectDrive(true)">Cho phép đọc nguồn từ Drive</MButton>
                <MButton v-if="dv.connected" variant="secondary" :loading="busy === 'dd'" @click="act('dd', () => post('/api/drive/disconnect'), 'Đã ngắt kết nối Drive.')">Ngắt kết nối</MButton>
                <!-- đang dùng client có sẵn: mở ô dán client riêng; đang dùng client riêng: bỏ client riêng (về client có sẵn nếu có) -->
                <MButton v-else-if="dv.builtin" variant="secondary" @click="ownClient = true">Dùng OAuth client khác</MButton>
                <MButton v-else variant="secondary" :loading="busy === 'df'" @click="act('df', () => post('/api/drive/forget'))">Đổi OAuth client</MButton>
                <MButton v-if="!dv.connected" variant="primary" :loading="busy === 'dconn'" @click="connectDrive(true)">Kết nối Google Drive</MButton>
              </div>
            </div>
          </section>

          <section class="mds-card p-6" data-section="figma">
            <div class="mb-1 flex items-center gap-2">
              <MIcon name="layout-grid" :size="20" class="text-[var(--mds-brand-600)]" />
              <h2 class="text-[16px] font-semibold">Figma</h2>
              <MTag v-if="fg.connected" size="sm" color="success">Đã kết nối</MTag>
            </div>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Lấy màn hình thiết kế từ link Figma trong kịch bản cho phim Sự kiện và phim PR.</p>
            <div v-if="!fg.connected" class="flex flex-col gap-3">
              <ol class="list-decimal pl-5 text-[var(--mds-text-secondary)]">
                <li>Mở Figma bằng tài khoản xem được file thiết kế, vào Settings › Security › Personal access tokens.</li>
                <li>Bấm Generate new token, chọn quyền File content: Read-only.</li>
                <li>Dán token vào ô dưới.</li>
              </ol>
              <div class="flex gap-2">
                <div class="flex-1"><MInput v-model="figmaToken" type="password" placeholder="Access token Figma (figd_…)" /></div>
                <MButton variant="primary" :loading="busy === 'fg'" :disabled="!figmaToken.trim()" @click="saveFigma">Kết nối</MButton>
              </div>
            </div>
            <div v-else class="flex items-center justify-between gap-3">
              <div>Tài khoản: <span class="font-medium">{{ fg.account || 'Figma' }}</span></div>
              <MButton variant="secondary" :loading="busy === 'fgx'" @click="act('fgx', () => post('/api/figma/disconnect'), 'Đã ngắt kết nối Figma.')">Ngắt kết nối</MButton>
            </div>
          </section>

          <section class="mds-card p-6">
            <div class="mb-1 flex items-center gap-2">
              <MIcon name="brand-vimeo" :size="20" class="text-[var(--mds-brand-600)]" />
              <h2 class="text-[16px] font-semibold">Vimeo</h2>
              <MTag v-if="vm.connected" size="sm" color="success">Đã kết nối</MTag>
            </div>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Đẩy phim lên Vimeo với tiêu đề, mô tả đặt ở trang phim. Đẩy lại sẽ thay video, giữ nguyên link.</p>
            <div v-if="!vm.connected" class="flex flex-col gap-3">
              <ol class="list-decimal pl-5 text-[var(--mds-text-secondary)]">
                <li>Vào developer.vimeo.com › My Apps, tạo ứng dụng (nếu chưa có).</li>
                <li>Mục Authentication › Generate access token: chọn Authenticated (you), tích quyền Upload, Edit, Video Files.</li>
                <li>Dán access token vào ô dưới.</li>
              </ol>
              <div class="flex gap-2">
                <div class="flex-1"><MInput v-model="vimeoToken" type="password" placeholder="Access token Vimeo" /></div>
                <MButton variant="primary" :loading="busy === 'vt'" :disabled="!vimeoToken.trim()" @click="saveVimeo">Kết nối</MButton>
              </div>
            </div>
            <div v-else class="flex flex-col gap-4">
              <div class="flex items-center justify-between gap-3">
                <div>Tài khoản: <a :href="vm.link" target="_blank" rel="noopener" class="font-medium text-[var(--mds-brand-600)] hover:underline">{{ vm.account }}</a></div>
                <MButton variant="secondary" :loading="busy === 'vx'" @click="act('vx', () => post('/api/vimeo/disconnect'), 'Đã ngắt kết nối Vimeo.')">Ngắt kết nối</MButton>
              </div>
              <div class="grid grid-cols-2 gap-x-6 gap-y-4">
                <div><label class="field-label">Quyền xem mặc định</label><MSelect v-model="vimeoDef.privacy" :options="privacyOptions" /></div>
                <div>
                  <label class="field-label">Thư mục Vimeo (tuỳ chọn)</label>
                  <MInput v-model="vimeoDef.folder" placeholder="Link thư mục …/folder/123456" clearable />
                  <p v-if="vm.folderName" class="field-hint">Đang dùng: {{ vm.folderName }}</p>
                </div>
              </div>
              <div class="flex justify-end"><MButton variant="primary" :loading="busy === 'vd'" @click="saveVimeoDef">Lưu</MButton></div>
            </div>
          </section>

          <section class="mds-card p-6">
            <div class="mb-1 flex items-center gap-2">
              <MIcon name="brand-youtube" :size="20" class="text-[var(--mds-danger)]" />
              <h2 class="text-[16px] font-semibold">YouTube</h2>
              <MTag v-if="yt.connected" size="sm" color="success">Đã kết nối</MTag>
            </div>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Đẩy phim lên kênh YouTube với tiêu đề, mô tả, ảnh thumbnail và quyền xem đặt ở trang phim. YouTube không cho thay file video: mỗi lần đẩy là một video mới (link mới).</p>
            <div v-if="yt.configured" class="mb-4 rounded-lg bg-[var(--mds-bg-disabled)] p-4">
              <div class="flex items-center justify-between gap-3">
                <b>Cách kết nối kênh</b>
                <MButton v-if="yt.connected" variant="link" @click="ytGuide = !ytGuide">{{ ytGuide ? 'Ẩn hướng dẫn' : 'Xem hướng dẫn' }}</MButton>
              </div>
              <ol v-if="!yt.connected || ytGuide" class="mt-2 list-decimal pl-5 text-[var(--mds-text-secondary)]">
                <li>Chuẩn bị tài khoản Google đang <b>quản lý kênh</b> (chủ kênh, hoặc người quản lý tài khoản thương hiệu của kênh). Tài khoản chỉ được mời vào kênh trong YouTube Studio (<b>Người quản lý</b> hoặc <b>Người chỉnh sửa</b>) thì không kết nối được kênh đó, vì Google không cho ứng dụng dùng quyền được mời.</li>
                <li>Bấm <b>{{ yt.connected ? 'Thêm kênh' : 'Kết nối YouTube' }}</b>. Trình duyệt chuyển sang trang của Google: chọn tài khoản, rồi chọn đúng <b>kênh</b> trong danh sách.</li>
                <li>Nếu Google báo ứng dụng chưa được xác minh: bấm <b>Nâng cao</b> (Advanced) rồi <b>Đi tới ứng dụng</b>. Nếu Google báo không có quyền truy cập (access_denied): nhờ người quản lý ứng dụng thêm email đó vào "Test users".</li>
                <li><b>Tích đủ các ô quyền</b> rồi bấm Tiếp tục. Trang tự quay về đây, kênh hiện trong danh sách.</li>
                <li>Mỗi lần chỉ thêm được một kênh: còn kênh khác thì bấm <b>Thêm kênh</b> và làm lại. Kênh ghi "Chưa có quyền playlist" cũng làm lại bước này.</li>
                <li>Khi tạo phim: bật <b>YouTube</b> ở cuối form, chọn kênh và playlist. Dựng xong ứng dụng tự đăng và thêm vào playlist.</li>
              </ol>
            </div>
            <div v-if="!yt.configured" class="text-[var(--mds-text-secondary)]">YouTube dùng chung OAuth client Google với mục <b>Google Drive</b> ở trên — dán OAuth client ở đó trước.</div>
            <div v-else-if="!yt.connected" class="flex flex-col gap-3">
              <div class="flex items-start gap-2 rounded-lg bg-[var(--mds-warning-soft)] px-3 py-2">
                <MIcon name="alert-triangle" :size="16" class="mt-0.5 shrink-0 text-[var(--mds-warning)]" />
                <span>Dự án Google Cloud chưa được YouTube kiểm duyệt (audit) thì video tải lên bằng API có thể bị khoá ở chế độ <b>Riêng tư</b>. Muốn công khai: xin kiểm duyệt cho dự án (biểu mẫu YouTube API Services), hoặc tải video lên YouTube Studio thủ công. Ảnh thumbnail riêng cần kênh đã xác minh số điện thoại.</span>
              </div>
              <div class="flex justify-end"><MButton variant="primary" :loading="busy === 'yconn'" @click="connectYoutube">Kết nối YouTube</MButton></div>
            </div>
            <div v-else class="flex flex-col gap-4">
              <div class="flex flex-col">
                <div v-for="c in yt.channels ?? []" :key="c.id" class="flex items-center justify-between gap-3 border-b border-[var(--mds-border-light)] py-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <a :href="`https://www.youtube.com/channel/${c.id}`" target="_blank" rel="noopener" class="font-medium text-[var(--mds-brand-600)] hover:underline">{{ c.title }}</a>
                    <MTag v-if="c.id === yt.channelId" size="sm" color="info">Mặc định</MTag>
                    <MTag v-if="!c.playlists" size="sm" color="warning">Chưa có quyền playlist</MTag>
                  </div>
                  <div class="flex items-center gap-2">
                    <MButton v-if="c.id !== yt.channelId" variant="link" :loading="busy === `yd-${c.id}`" @click="act(`yd-${c.id}`, () => put('/api/youtube/defaults', { channelId: c.id }), `Kênh mặc định: ${c.title}.`)">Đặt làm mặc định</MButton>
                    <MButton variant="secondary" :loading="busy === `yx-${c.id}`" @click="act(`yx-${c.id}`, () => post('/api/youtube/disconnect', { channelId: c.id }), `Đã ngắt kênh ${c.title}.`)">Ngắt</MButton>
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-3">
                <p class="field-hint">Mỗi lần "Thêm kênh" chọn một kênh trên màn hình Google. Chọn lại kênh đã có thì cấp lại quyền cho kênh đó. Khi chuyển tài khoản trên YouTube, kênh ghi "Bạn là người quản lý" hoặc "Bạn là người chỉnh sửa" không kết nối được: tải phim xuống rồi đăng trong YouTube Studio.</p>
                <MButton variant="secondary" :loading="busy === 'yconn'" @click="connectYoutube"><template #icon><MIcon name="plus" :size="16" /></template>Thêm kênh</MButton>
              </div>
              <div class="grid grid-cols-2 gap-x-6 gap-y-4">
                <div><label class="field-label">Quyền xem mặc định</label><MSelect v-model="ytDef.privacy" :options="ytPrivacyOptions" /></div>
              </div>
              <div class="flex justify-end"><MButton variant="primary" :loading="busy === 'yd'" @click="saveYtDef">Lưu</MButton></div>
            </div>
          </section>
        </template>

        <!-- ═════ TỰ KHỞI ĐỘNG -->
        <template v-else-if="tab === 'auto'">
          <section class="mds-card p-6">
            <h2 class="text-[16px] font-semibold">Địa chỉ cố định của ứng dụng</h2>
            <p class="mt-1 text-[var(--mds-text-secondary)]">Luôn mở tại <b>{{ s.url }}</b> (chỉ máy này truy cập được). Điều khiển từ xa qua Telegram.</p>
          </section>
          <section class="mds-card flex flex-col gap-5 p-6">
            <div class="flex items-start justify-between gap-4">
              <div>
                <div class="font-semibold">Chạy ngay khi bật máy (không cần đăng nhập Windows)</div>
                <p class="mt-1 text-[var(--mds-text-secondary)]">Bật nguồn máy là ứng dụng chạy nền: điều khiển được từ Telegram mà không cần vào profile, mở Claude hay trình duyệt. Windows sẽ hỏi quyền quản trị một lần.</p>
                <p v-if="au.boot?.on" class="field-hint">Tác vụ "Phim HDSD TW": {{ au.boot.state }} · {{ au.boot.logon }}{{ au.boot.here ? '' : ' · trỏ tới bản ứng dụng khác' }}</p>
              </div>
              <MSwitch :model-value="!!au.boot?.on" :disabled="!au.boot?.supported || busy === 'boot'" @update:model-value="setBoot" />
            </div>
            <div class="flex items-start justify-between gap-4 border-t border-[var(--mds-border-light)] pt-5">
              <div>
                <div class="font-semibold">Tự mở khi đăng nhập Windows</div>
                <p class="mt-1 text-[var(--mds-text-secondary)]">Dự phòng khi không bật được chế độ trên: ứng dụng chạy nền mỗi khi đăng nhập.</p>
              </div>
              <MSwitch :model-value="!!au.on" :disabled="!au.supported || busy === 'auto'" @update:model-value="setAuto" />
            </div>
            <p v-if="!au.supported" class="text-[var(--mds-warning)]">{{ au.why }}</p>
          </section>
        </template>

        <!-- ═════ MÁY -->
        <template v-else-if="tab === 'machine'">
          <section class="mds-card p-6">
            <h2 class="mb-3 text-[16px] font-semibold">Máy này</h2>
            <dl class="grid grid-cols-[140px_1fr] gap-y-2">
              <dt class="text-[var(--mds-text-secondary)]">CPU</dt><dd>{{ m.cpu }} ({{ m.cores }} luồng)</dd>
              <dt class="text-[var(--mds-text-secondary)]">RAM</dt><dd>{{ m.ramGB }} GB</dd>
              <dt class="text-[var(--mds-text-secondary)]">GPU rời</dt><dd>{{ m.gpu || 'Không có (dùng CPU)' }}</dd>
              <dt class="text-[var(--mds-text-secondary)]">Ổ dữ liệu còn trống</dt><dd :class="m.freeGB != null && m.freeGB < 10 ? 'text-[var(--mds-danger)]' : ''">{{ m.freeGB != null ? `${m.freeGB} GB` : '—' }}</dd>
              <dt class="text-[var(--mds-text-secondary)]">Công cụ</dt>
              <dd class="flex flex-wrap gap-2">
                <MTag size="sm" :color="s.tools.ffmpeg ? 'success' : 'danger'">ffmpeg</MTag>
                <MTag size="sm" :color="s.tools.claude ? 'success' : 'danger'">Claude Code</MTag>
                <MTag size="sm" :color="s.vieneu.ok ? 'success' : 'danger'">VieNeu-TTS</MTag>
                <MTag size="sm" :color="s.tools.git ? 'success' : 'warning'">git</MTag>
              </dd>
            </dl>
            <p class="field-hint mt-3">{{ recommend }}</p>
          </section>
          <section class="mds-card p-6" data-section="parallel">
            <h2 class="text-[16px] font-semibold">Số phim dựng cùng lúc</h2>
            <p class="mb-4 text-[var(--mds-text-secondary)]">
              Bấm dựng nhiều phim thì ứng dụng chạy song song tối đa số phim này, phim sau xếp hàng chờ. Phần AI (viết lời, dò đường, lập kế hoạch hình) của các phim chạy cùng lúc;
              sinh giọng, render và quay màn hình vẫn làm lần lượt từng phim để máy không bị nghẽn. Máy còn ít RAM hoặc ổ trống thì chưa mở thêm phim. Phim AI quay tự động dừng chờ bạn duyệt bản quay và không chiếm chỗ trong lúc chờ.
            </p>
            <div class="grid grid-cols-[1fr_2fr] items-start gap-4">
              <div><label class="field-label">Tối đa</label><MSelect v-model="parallel" :options="parallelOptions" /></div>
              <div v-if="cap" class="field-hint mt-6">Đề xuất theo máy này: <b>{{ cap.recommend.n }} phim</b> ({{ cap.recommend.reasons.join(' · ') }}). Đang áp dụng: {{ cap.limit }} phim.</div>
            </div>
            <div class="mt-4 flex justify-end"><MButton variant="primary" :loading="busy === 'parallel'" @click="saveParallel">Lưu</MButton></div>
          </section>
          <section class="mds-card p-6">
            <h2 class="text-[16px] font-semibold">Render</h2>
            <p class="mb-4 text-[var(--mds-text-secondary)]">Máy cấu hình vừa (i5, 16 GB RAM, không GPU rời) nên để Tự chọn + Nhanh. Lời đọc VieNeu chỉ sinh lại câu đã đổi; đổi lời không đổi hình thì chỉ render lại tiếng.</p>
            <div class="grid grid-cols-3 gap-4">
              <div><label class="field-label">Số luồng render</label><MSelect v-model="renderForm.concurrency" :options="concurrencyOptions" /></div>
              <div><label class="field-label">Đồ hoạ</label><MSelect v-model="renderForm.gl" :options="glOptions" /></div>
              <div><label class="field-label">Mức nén video</label><MSelect v-model="renderForm.preset" :options="presetOptions" /></div>
            </div>
            <div class="mt-4 flex justify-end"><MButton variant="primary" :loading="busy === 'render'" @click="saveRender">Lưu</MButton></div>
          </section>
        </template>

        <!-- ═════ THƯ MỤC -->
        <template v-else-if="tab === 'folders'">
          <section class="mds-card p-6">
            <h2 class="mb-4 text-[16px] font-semibold">Thư mục</h2>
            <div class="flex flex-col gap-4">
              <div><label class="field-label">Thư mục phim thành phẩm</label><MInput v-model="folders.outputDir" placeholder="Ví dụ E:\Phim HDSD" /><p class="field-hint">Mỗi sản phẩm một thư mục con.</p></div>
              <div><label class="field-label">Thư mục dữ liệu làm việc</label><MInput v-model="folders.dataDir" /><p class="field-hint">Dự án phim, giọng clone, kho logo. Nên để ở ổ còn nhiều chỗ trống, tránh ổ C nếu ổ C hay đầy.</p></div>
              <div><label class="field-label">Thư mục model giọng đọc</label><MInput v-model="folders.modelDir" :placeholder="`Để trống: ${s?.hfHome ?? 'tự chọn'}`" /><p class="field-hint">Model VieNeu khoảng 1 GB. Đổi thư mục thì model được tải lại ở lần sinh giọng tiếp theo.</p></div>
              <div><label class="field-label">Thư mục VieNeu-TTS</label><MInput v-model="folders.vieneuDir" placeholder="Để trống: tự tìm" /></div>
            </div>
            <div class="mt-4 flex justify-end"><MButton variant="primary" :loading="busy === 'folders'" @click="saveFolders">Lưu</MButton></div>
          </section>
          <section class="mds-card p-6">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h2 class="text-[16px] font-semibold">Kho logo, intro, outro MISA</h2>
                <p class="mt-1 text-[var(--mds-text-secondary)]">Lấy từ {{ s.assets.repo }}. Chọn sản phẩm trên form là tự lấy logo tương ứng.</p>
                <p class="mt-2 flex flex-wrap items-center gap-2">
                  {{ s.assets.synced ? `${s.assets.products} logo sản phẩm · cập nhật ${fmtDate(s.assets.at) || '—'}` : 'Chưa tải kho.' }}
                  <MTag v-if="s.assets.behind" size="sm" color="warning">Kho trên GitHub có bản mới</MTag>
                </p>
                <p class="field-hint">Ứng dụng tự hỏi GitHub 6 giờ một lần và tự lấy bản mới trước mỗi lần dựng phim.</p>
              </div>
              <MButton variant="secondary" :loading="busy === 'assets'" @click="syncAssets"><template #icon><MIcon name="cloud-download" :size="16" /></template>Cập nhật kho</MButton>
            </div>
          </section>
        </template>

        <!-- ═════ PHIÊN BẢN -->
        <template v-else-if="tab === 'update'">
          <UpdatePanel />
        </template>
      </div>
    </div>

    <MDialog v-model="askForget" type="danger" title="Đổi bot Telegram?" confirm-text="Xoá bot" @confirm="act('tgf', () => post('/api/telegram/forget'), 'Đã xoá bot. Nhập mã bot mới.')">
      Ứng dụng sẽ quên mã bot và liên kết hiện tại. Bot trên Telegram vẫn còn (xoá bằng @BotFather nếu muốn).
    </MDialog>
  </div>
</template>
