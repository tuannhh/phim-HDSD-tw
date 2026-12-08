<script setup>
// Màn hình Chi tiết phim: nút thao tác ghim góc trên phải (MDS). Tab: Phim · Kịch bản và giọng · Góp ý cho AI · Xuất bản.
import { computed, onMounted, ref, watch } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MTabs from '../components/mds/MTabs.vue';
import MTag from '../components/mds/MTag.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MTextarea from '../components/mds/MTextarea.vue';
import MInput from '../components/mds/MInput.vue';
import MSelect from '../components/mds/MSelect.vue';
import MCombobox from '../components/mds/MCombobox.vue';
import MDropdownMenu from '../components/mds/MDropdownMenu.vue';
import MDialog from '../components/mds/MDialog.vue';
import MEmptyState from '../components/mds/MEmptyState.vue';
import MTooltip from '../components/mds/MTooltip.vue';
import MImageViewer from '../components/mds/MImageViewer.vue';
import { useToast } from '../components/mds/toast.js';
import { get, post, put, del, fmtDate, fmtTime } from '../lib/api.js';
import { store, voiceLabel } from '../lib/store.js';
import { STATE, GENDER } from '../lib/labels.js';
import SampleButton from '../components/SampleButton.vue';
import SampleHint from '../components/SampleHint.vue';
import VoiceUploadPanel from '../components/VoiceUploadPanel.vue';
import ThumbnailCard from '../components/ThumbnailCard.vue';
import MRadioGroup from '../components/mds/MRadioGroup.vue';
import { stopSample } from '../lib/sample.js';
import { kindOf, publishTitles } from '../../../tools/kinds.mjs';
import { scan as adScan, TYPE_LABEL as AD_LABEL } from '../../../tools/ad-rules.mjs';

const props = defineProps({ slug: { type: String, required: true }, tab: { type: String, default: '' } });
const toast = useToast();
const d = ref(null);
const loading = ref(true);
const tab = ref(props.tab || 'film');
const tabs = [
  { key: 'film', label: 'Phim' },
  { key: 'script', label: 'Kịch bản và giọng' },
  { key: 'fix', label: 'Góp ý cho AI' },
  { key: 'publish', label: 'Xuất bản' },
];
const bust = ref(Date.now());

async function load(quiet = false) {
  if (!quiet) loading.value = true;
  try { d.value = await get(`/api/films/${props.slug}`); bust.value = Date.now(); resetDraft(); }
  catch (e) { toast.error(e.message); if (e.status === 404) location.hash = '#/'; }
  finally { loading.value = false; }
}
onMounted(() => load());
watch(() => store.jobTick, () => load(true));

const film = computed(() => d.value?.film);
const kind = computed(() => kindOf(film.value));
const feature = computed(() => kind.value.id === 'tinh-nang');
// phim tính năng mới: chỗ cần xem lại theo quy định quảng cáo — kiểm ngay trên chữ đang sửa (tools/ad-rules.mjs)
const adOf = (text) => (feature.value ? adScan(text) : []);
// chữ trên hình (thẻ chữ, nhãn) do máy chủ kiểm từ storyboard; ghi chú AI cũ về từ quảng cáo bỏ đi vì danh sách này luôn mới
const adRows = computed(() => (feature.value ? d.value?.adWarnings ?? [] : [])); // chỗ vi phạm → máy chủ từ chối dựng/đẩy lên
const aiNotes = computed(() => (d.value?.scriptNotes ?? []).filter((n) => !feature.value || !n.startsWith('Từ ngữ quảng cáo — ')));
const pubTitles = computed(() => (film.value ? publishTitles(film.value) : { vimeo: '', youtube: '' }));
const st = computed(() => d.value?.status ?? {});
// đường dẫn video kết thúc bằng "<tên phim>.mp4": nút tải của trình phát video / Lưu thành… đặt đúng tên phim (không ra "file")
const videoUrl = (dl = false) => `/api/films/${props.slug}/video/${encodeURIComponent(String(film.value?.title ?? 'phim').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'phim')}.mp4?${dl ? 'dl=1' : `v=${bust.value}`}`;
const fmtNum = (n) => Math.round(n ?? 0).toLocaleString('vi-VN');
const busy = computed(() => store.job.current?.slug === props.slug || store.job.queue.some((q) => q.slug === props.slug));
const stateTag = computed(() => (store.job.current?.slug === props.slug ? STATE.running : STATE[st.value.state] ?? STATE.draft));

// ───── thao tác chính
const running = ref('');
async function run(action, extra = {}) {
  running.value = action;
  try {
    await post(`/api/films/${props.slug}/run`, { action, ...extra });
    toast.success('Đã thêm vào hàng đợi. Theo dõi tiến độ ở dải dưới cùng.');
    load(true);
    return true;
  } catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); return false; }
  finally { running.value = ''; }
}
const moreItems = computed(() => [
  { key: 'render', label: 'Render lại (giữ kế hoạch hình)', icon: 'refresh', disabled: !d.value?.hasStoryboard },
  { key: 'replan', label: 'AI lập lại kế hoạch hình và dựng', icon: 'sparkles', disabled: !d.value?.hasStoryboard },
  { key: 'reveal', label: 'Mở thư mục chứa phim', icon: 'folder-open', disabled: !st.value.output },
  { key: 'download', label: 'Tải file phim về', icon: 'download', disabled: !st.value.hasVideo },
  { key: 'sep', divider: true },
  { key: 'delete', label: 'Xoá phim', icon: 'trash', danger: true },
]);
const confirmDel = ref(false);
async function onMore(key) { // MDropdownMenu phát key của mục
  if (key === 'render' || key === 'replan') run(key);
  else if (key === 'reveal') { try { await post(`/api/films/${props.slug}/reveal`); } catch (e) { toast.error(e.message); } }
  else if (key === 'download') window.open(videoUrl(true), '_blank');
  else if (key === 'delete') confirmDel.value = true;
}
async function removeFilm() {
  try { await del(`/api/films/${props.slug}`); toast.success('Đã chuyển phim vào thùng rác của ứng dụng.'); location.hash = '#/'; }
  catch (e) { toast.error(e.message); }
}
const goEdit = () => { location.hash = `#/phim/${props.slug}/sua`; };
const goBack = () => { location.hash = '#/'; };

// ───── ảnh duyệt nhanh
const viewer = ref(false);
const viewerIndex = ref(0);
const stillImages = computed(() => (d.value?.stills ?? []).map((s) => ({ src: `/api/films/${props.slug}/file?p=stills/${s}&v=${bust.value}`, name: `Giây ${parseFloat(s.slice(2))}` })));

// ───── kịch bản
const draft = ref([]);
const pron = ref([]);
function resetDraft() {
  draft.value = (d.value?.lines ?? []).map((l) => ({ ...l, sayEdit: l.manual ? l.say : '', open: l.manual }));
  pron.value = Object.entries(d.value?.film?.pronounce ?? {}).map(([k, v]) => ({ k, v }));
}
const dirty = computed(() => {
  const a = d.value?.lines ?? [];
  if (a.length !== draft.value.length) return true;
  if (draft.value.some((l, i) => l.id !== a[i].id || l.text !== a[i].text || (l.sayEdit || '') !== (a[i].manual ? a[i].say : ''))) return true;
  const p0 = JSON.stringify(d.value?.film?.pronounce ?? {});
  return JSON.stringify(Object.fromEntries(pron.value.filter((x) => x.k.trim() && x.v.trim()).map((x) => [x.k.trim(), x.v.trim()]))) !== p0;
});
const structural = computed(() => {
  const a = (d.value?.lines ?? []).map((l) => l.id).join(',');
  return d.value?.hasStoryboard && draft.value.map((l) => l.id).join(',') !== a;
});
const newId = () => `n${Date.now().toString(36).slice(-6)}`;
function addAfter(i) { draft.value.splice(i + 1, 0, { id: newId(), text: '', sayEdit: '', open: false, warnings: [], isNew: true }); }
function removeLine(i) { draft.value.splice(i, 1); }
const savingScript = ref('');
async function saveScript(then = '') {
  savingScript.value = then || 'save';
  try {
    const lines = draft.value.filter((l) => l.text.trim()).map((l) => (l.sayEdit?.trim() ? { id: l.id, text: l.text, say: l.sayEdit } : { id: l.id, text: l.text }));
    const pronounce = Object.fromEntries(pron.value.filter((x) => x.k.trim() && x.v.trim()).map((x) => [x.k.trim(), x.v.trim()]));
    d.value = await put(`/api/films/${props.slug}/script`, { lines, pronounce });
    resetDraft();
    if (then === 'voice') await run('voice');
    else if (then === 'replan') await run('replan');
    else toast.success('Đã lưu kịch bản.');
  } catch (e) { toast.error(e.message); }
  finally { savingScript.value = ''; }
}
let audio = null;
const playing = ref('');
function playLine(l) {
  stopSample();
  if (audio) { audio.pause(); audio = null; }
  if (playing.value === l.id) { playing.value = ''; return; }
  audio = new Audio(`/api/films/${props.slug}/file?p=voice/${l.id}&v=${bust.value}`);
  playing.value = l.id;
  audio.onended = () => { playing.value = ''; };
  audio.play().catch(() => { playing.value = ''; toast.error('Câu này chưa có lời đọc — bấm "Lưu và sinh lại giọng".'); });
}
// chuyển một từ của phim sang từ điển chung, rồi bỏ khỏi cách đọc riêng (lưu kịch bản để bỏ hẳn)
async function toDictionary(i) {
  const p = pron.value[i];
  try {
    await post('/api/dictionary/merge', { entries: [{ src: p.k, say: p.v }] });
    pron.value.splice(i, 1);
    toast.success(`Đã đưa "${p.k.trim()}" vào từ điển chung. Bấm Lưu để bỏ khỏi cách đọc riêng của phim.`);
  } catch (e) { toast.error(e.message); }
}
function genScript(mode) { run('script', { mode }).then((ok) => ok && toast.info('Khi AI viết xong, kịch bản mới hiện ở đây.')); }

// đổi giọng
const voiceOptions = computed(() => [
  { value: 'nu', label: voiceLabel('nu') }, { value: 'nam', label: voiceLabel('nam') },
  ...(store.meta?.voices ?? []).map((v) => ({ value: v.id, label: `${v.kind === 'clone' ? '★ ' : ''}${v.name} — ${GENDER[v.gender] ?? ''}, ${store.meta.regions?.[v.region] ?? ''}${v.kind === 'clone' ? ' (clone)' : ''}` })),
]);
const voicePick = ref(null);
watch(film, (f) => { voicePick.value = f?.voice ?? 'nu'; }, { immediate: true });
const changingVoice = ref(false);
async function changeVoice() {
  changingVoice.value = true;
  try {
    await put(`/api/films/${props.slug}`, { voice: voicePick.value, voiceSource: 'vieneu' });
    if (d.value?.hasStoryboard) await run('voice'); else { toast.success('Đã đổi giọng. Bấm Dựng phim để áp dụng.'); load(true); }
  } catch (e) { toast.error(e.message); }
  finally { changingVoice.value = false; }
}
const sampleId = computed(() => store.meta?.defaults?.[voicePick.value] ?? voicePick.value);
// nguồn lời đọc: VieNeu (mặc định) hoặc voice TW thu sẵn — chỉ là lựa chọn hiển thị; phim đổi nguồn khi bấm nút áp dụng
const srcOptions = [{ value: 'vieneu', label: 'Giọng máy VieNeu' }, { value: 'upload', label: 'Voice thu sẵn (tải file lên)' }];
const srcPick = ref('vieneu');
watch(() => film.value?.voiceSource, (v) => { srcPick.value = v === 'upload' ? 'upload' : 'vieneu'; }, { immediate: true });
async function applyUpload() {
  if (d.value?.hasStoryboard) await run('voice');
  else { toast.success('Phim sẽ dùng voice thu sẵn. Bấm Dựng phim để dựng.'); load(true); }
}

// ───── góp ý cho AI
const note = ref('');
async function sendFix() { if (await run('fix', { note: note.value })) note.value = ''; }

// ───── xuất bản
const pub = computed(() => d.value?.publish ?? {});
const vimeoForm = ref({ title: '', description: '', privacy: '' });
watch(film, (f) => { if (f) vimeoForm.value = { title: f.publish?.vimeoTitle ?? '', description: f.publish?.vimeoDescription ?? '', privacy: f.publish?.vimeoPrivacy ?? '' }; }, { immediate: true });
const privacyOptions = computed(() => [{ value: '', label: 'Theo thiết lập chung' }, ...Object.entries(store.meta?.privacy ?? {}).map(([value, label]) => ({ value, label }))]);
const suggesting = ref(false);
async function suggest() {
  suggesting.value = true;
  try { vimeoForm.value.description = (await post(`/api/films/${props.slug}/suggest`)).description; }
  catch (e) { toast.error(e.message); } finally { suggesting.value = false; }
}
async function pushVimeo() {
  try {
    await put(`/api/films/${props.slug}`, { publish: { ...film.value.publish, vimeoTitle: vimeoForm.value.title, vimeoDescription: vimeoForm.value.description, vimeoPrivacy: vimeoForm.value.privacy } });
    await run('vimeo');
  } catch (e) { toast.error(e.message); }
}
const conn = computed(() => store.meta?.connections ?? {});
// YouTube: tiêu đề/mô tả riêng; để trống thì dùng của Vimeo
const ytForm = ref({ title: '', description: '', privacy: '' });
watch(film, (f) => { if (f) ytForm.value = { title: f.publish?.youtubeTitle ?? '', description: f.publish?.youtubeDescription ?? '', privacy: f.publish?.youtubePrivacy ?? '' }; }, { immediate: true });
const ytPrivacyOptions = computed(() => [{ value: '', label: 'Theo thiết lập chung' }, ...Object.entries(store.meta?.ytPrivacy ?? {}).map(([value, label]) => ({ value, label }))]);
const ytSuggesting = ref(false);
async function suggestYt() {
  ytSuggesting.value = true;
  try { ytForm.value.description = (await post(`/api/films/${props.slug}/suggest`)).description; }
  catch (e) { toast.error(e.message); } finally { ytSuggesting.value = false; }
}
async function pushYoutube() {
  try {
    await put(`/api/films/${props.slug}`, { publish: { ...film.value.publish, youtubeTitle: ytForm.value.title, youtubeDescription: ytForm.value.description, youtubePrivacy: ytForm.value.privacy } });
    await run('youtube');
  } catch (e) { toast.error(e.message); }
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
    <!-- Page header: thao tác với bản ghi ghim góc trên phải; Primary + More ngoài cùng -->
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4">
      <MButton variant="icon" title="Danh sách phim" aria-label="Danh sách phim" @click="goBack"><MIcon name="arrow-left" :size="20" /></MButton>
      <img v-if="film?.hasLogo" :src="`/api/films/${slug}/file?p=logo&v=${bust}`" alt="" class="h-7 w-7 rounded object-contain" />
      <div class="min-w-0">
        <h1 class="truncate text-[20px] font-semibold leading-7">{{ film?.title ?? '…' }}</h1>
      </div>
      <MTag v-if="film" size="sm" :color="feature ? 'success' : 'brand'">{{ kind.label }}</MTag>
      <MTag v-if="film?.product" size="sm">{{ film.product }}</MTag>
      <MTag v-if="film" size="sm" :color="stateTag.color">{{ stateTag.label }}</MTag>
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <MButton variant="secondary" @click="goEdit">
          <template #icon><MIcon name="pencil" :size="16" /></template>
          Sửa thông tin
        </MButton>
        <MButton variant="primary" :loading="running === 'make'" :disabled="busy" @click="run('make')">
          <template #icon><MIcon name="player-play" :size="16" /></template>
          {{ st.state === 'done' ? 'Dựng lại' : 'Dựng phim' }}
        </MButton>
        <MDropdownMenu :items="moreItems" @select="onMore" />
      </div>
    </div>

    <div v-if="loading" class="grid flex-1 place-items-center"><MSpinner :size="24" /></div>
    <template v-else-if="d">
      <div class="shrink-0 bg-[var(--mds-bg)] px-4"><MTabs v-model="tab" :tabs="tabs" /></div>

      <div class="relative min-h-0 flex-1 overflow-y-auto">
        <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4">
          <!-- ═════ PHIM -->
          <template v-if="tab === 'film'">
            <!-- phim tính năng: còn chỗ vi phạm quy định quảng cáo thì máy chủ TỪ CHỐI dựng phim và đẩy lên (tools/ad-gate.mjs) -->
            <div v-if="adRows.length" class="mds-card flex items-start gap-3 bg-[var(--mds-danger-soft)] p-4" data-section="ad-rules">
              <MIcon name="alert-circle" :size="20" class="text-[var(--mds-danger)]" />
              <div class="min-w-0 flex-1">
                <div class="font-semibold">Từ chối dựng phim: còn {{ adRows.length }} chỗ vi phạm quy định quảng cáo</div>
                <p class="mt-1 text-[var(--mds-text-secondary)]">Phim giới thiệu tính năng phải tuân thủ Luật Quảng cáo: không dùng từ tuyệt đối, số liệu chưa có nguồn, lời kêu gọi mua hàng. Chỉ một chỗ vi phạm là ứng dụng không dựng phim, không đẩy lên Drive/Vimeo/YouTube. Sửa lời ở tab Kịch bản và giọng, tên phim ở Sửa thông tin, tiêu đề/mô tả ở tab Xuất bản. Chữ trên hình do AI đặt: bấm Dựng phim là AI lập lại kế hoạch hình và bắt buộc sửa, hoặc góp ý cho AI sửa.</p>
                <ul class="mt-2 list-disc pl-5">
                  <li v-for="r in adRows" :key="r.id + r.text">
                    <b>{{ r.where }}:</b>
                    <MTooltip v-for="i in r.issues" :key="i.term" :content="i.hint"><MTag size="sm" color="danger" class="ml-1">{{ AD_LABEL[i.type] }}: {{ i.term }}</MTag></MTooltip>
                    <span class="ml-1 text-[var(--mds-text-secondary)]">{{ r.text }}</span>
                  </li>
                </ul>
              </div>
            </div>
            <div v-if="d.maskStale && !busy" class="mds-card flex items-start gap-3 p-4">
              <MIcon name="eye-off" :size="20" class="text-[var(--mds-warning)]" />
              <div class="min-w-0 flex-1">
                <div class="font-semibold">Lựa chọn che thông tin đã đổi</div>
                <div class="mt-1 text-[var(--mds-text-secondary)]">Vùng che trong phim vẫn theo lựa chọn cũ. AI sẽ che lại theo lựa chọn mới (chỉ sửa vùng che) rồi dựng lại phim.</div>
              </div>
              <MButton variant="secondary" :loading="running === 'remask'" :disabled="!!running" @click="run('remask')">
                <template #icon><MIcon name="sparkles" :size="16" /></template>
                AI che lại thông tin
              </MButton>
            </div>
            <div v-if="st.state === 'error' || st.state === 'stopped'" class="mds-card flex items-start gap-3 p-4" :class="st.state === 'error' ? 'bg-[var(--mds-danger-soft)]' : ''">
              <MIcon :name="st.state === 'error' ? 'alert-circle' : 'player-stop'" :size="20" :class="st.state === 'error' ? 'text-[var(--mds-danger)]' : 'text-[var(--mds-warning)]'" />
              <div class="min-w-0">
                <div class="font-semibold">{{ st.state === 'error' ? 'Lần dựng gần nhất bị lỗi' : 'Đã dừng giữa chừng' }}</div>
                <div class="mt-1 whitespace-pre-wrap text-[var(--mds-text-secondary)]">{{ st.error }}</div>
                <div v-if="st.hint" class="mt-1 whitespace-pre-wrap text-[var(--mds-text-secondary)]">{{ st.hint }}</div>
              </div>
            </div>

            <div class="grid grid-cols-[minmax(0,1fr)_300px] gap-4">
              <section class="mds-card overflow-hidden">
                <div v-if="st.hasVideo" class="bg-black">
                  <video :key="bust" :src="videoUrl()" controls preload="metadata" class="aspect-video w-full" />
                </div>
                <div v-else class="p-10">
                  <MEmptyState type="initial" :title="busy ? 'Đang dựng phim…' : 'Chưa có phim thành phẩm'" :description="busy ? 'Theo dõi tiến độ ở dải dưới cùng màn hình. Có thể tắt trang, việc vẫn chạy.' : 'Bấm Dựng phim: ứng dụng nhận nguồn, xem video, viết/tách lời thoại, sinh giọng, lập kế hoạch hình và render.'" />
                </div>
              </section>
              <section class="mds-card flex flex-col gap-3 p-4">
                <h2 class="text-[16px] font-semibold">Thông tin</h2>
                <dl class="grid grid-cols-[120px_1fr] gap-x-2 gap-y-2">
                  <dt class="text-[var(--mds-text-secondary)]">Thời lượng</dt><dd>{{ fmtTime(st.duration) || '—' }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Dựng lúc</dt><dd>{{ fmtDate(st.renderedAt) || '—' }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Thời gian render</dt><dd>{{ st.renderSeconds ? `${Math.floor(st.renderSeconds / 60)} phút ${st.renderSeconds % 60} giây` : '—' }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Giọng đọc</dt><dd>{{ film.voiceSource === 'upload' ? `Voice thu sẵn${d.voiceUpload ? ` (${d.voiceUpload.name})` : ''}` : voiceLabel(film.voice) }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Kích thước</dt><dd>{{ store.meta?.sizes?.[film.size] ?? film.size }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Nguồn</dt><dd class="break-all">{{ film.sourcePath || (d.uploads.length ? `${d.uploads.length} file tải lên` : '—') }}<template v-if="film.sourcePath"> · {{ film.sourceFile || 'tất cả video' }}</template></dd>
                  <template v-if="film.video?.parts"><dt class="text-[var(--mds-text-secondary)]">Video ghép</dt><dd class="break-all">{{ film.video.parts.map((x) => x.name).join(' → ') }}</dd></template>
                  <template v-if="film.scriptPath"><dt class="text-[var(--mds-text-secondary)]">Kịch bản</dt><dd class="break-all">{{ film.scriptPath }}<template v-if="film.scriptFile"> · {{ film.scriptFile }}</template></dd></template>
                  <template v-if="film.scriptSheet"><dt class="text-[var(--mds-text-secondary)]">Sheet kịch bản</dt><dd class="break-all">{{ film.scriptSheet }}</dd></template>
                  <dt class="text-[var(--mds-text-secondary)]">File phim</dt><dd class="break-all">{{ st.output || '—' }}</dd>
                  <template v-if="d.usage"><dt class="text-[var(--mds-text-secondary)]">Token AI</dt><dd>{{ fmtNum(d.usage.tokens) }} token · {{ d.usage.calls }} lần gọi · quy đổi ≈ {{ d.usage.cost.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }} USD · <a href="#/thong-ke" class="text-[var(--mds-brand-600)] hover:underline">Xem thống kê</a></dd></template>
                </dl>
                <div v-if="pub.drive?.link || pub.vimeo?.link" class="flex flex-col gap-1 border-t border-[var(--mds-border-light)] pt-3">
                  <a v-if="pub.drive?.link" :href="pub.drive.link" target="_blank" rel="noopener" class="flex items-center gap-1 text-[var(--mds-brand-600)] hover:underline"><MIcon name="brand-google-drive" :size="16" />Xem trên Google Drive</a>
                  <a v-if="pub.vimeo?.link" :href="pub.vimeo.link" target="_blank" rel="noopener" class="flex items-center gap-1 text-[var(--mds-brand-600)] hover:underline"><MIcon name="brand-vimeo" :size="16" />Xem trên Vimeo</a>
                </div>
              </section>
            </div>

            <section v-if="stillImages.length" class="mds-card p-4">
              <div class="mb-3 flex items-center justify-between">
                <h2 class="text-[16px] font-semibold">Ảnh duyệt nhanh</h2>
                <span class="text-[var(--mds-text-secondary)]">Ảnh khung hình thật của phim (AI dùng để tự kiểm tra)</span>
              </div>
              <div class="grid grid-cols-4 gap-3">
                <button v-for="(im, i) in stillImages.slice(0, 12)" :key="im.src" type="button" class="overflow-hidden rounded-lg bg-[var(--mds-bg-disabled)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mds-brand-600)]" :title="im.name" @click="viewerIndex = i; viewer = true">
                  <img :src="im.src" :alt="im.name" class="aspect-video w-full object-cover" loading="lazy" />
                </button>
              </div>
              <MImageViewer v-model="viewer" :initial-index="viewerIndex" :images="stillImages" />
            </section>

            <section v-if="d.planNotes || aiNotes.length" class="mds-card p-4">
              <h2 class="mb-2 text-[16px] font-semibold">Ghi chú của AI cho TW</h2>
              <ul v-if="aiNotes.length" class="mb-2 list-disc pl-5 text-[var(--mds-text-secondary)]">
                <li v-for="(n, i) in aiNotes" :key="i">{{ n }}</li>
              </ul>
              <p v-if="d.planNotes" class="whitespace-pre-wrap text-[var(--mds-text-secondary)]">{{ d.planNotes }}</p>
            </section>
          </template>

          <!-- ═════ KỊCH BẢN VÀ GIỌNG -->
          <template v-else-if="tab === 'script'">
            <section class="mds-card p-4">
              <h2 class="mb-2 text-[16px] font-semibold">Giọng đọc của phim</h2>
              <MRadioGroup v-model="srcPick" :options="srcOptions" class="mb-3" />
              <template v-if="srcPick === 'vieneu'">
                <div class="flex flex-wrap items-end gap-3">
                  <div class="w-[420px]">
                    <label class="field-label">Giọng VieNeu</label>
                    <MCombobox v-model="voicePick" :options="voiceOptions" />
                  </div>
                  <SampleButton :voice-id="sampleId" />
                  <MButton variant="secondary" :disabled="(voicePick === film.voice && film.voiceSource !== 'upload') || busy" :loading="changingVoice" @click="changeVoice">
                    <template #icon><MIcon name="refresh" :size="16" /></template>
                    {{ film.voiceSource === 'upload' ? 'Dùng giọng VieNeu này' : 'Đổi giọng' }} {{ d.hasStoryboard ? 'và dựng lại tiếng' : '' }}
                  </MButton>
                </div>
                <SampleHint :voice-id="sampleId" />
                <p v-if="film.voiceSource === 'upload'" class="mt-2 text-[var(--mds-text-secondary)]">Phim đang dùng voice thu sẵn. File thu vẫn được giữ, chuyển lại lúc nào cũng được.</p>
              </template>
              <VoiceUploadPanel v-else :slug="slug" :detail="d" :busy="busy" @update:detail="(x) => { d = x; bust = Date.now(); }" @apply="applyUpload" />
            </section>

            <section class="mds-card p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 class="text-[16px] font-semibold">Lời thoại ({{ draft.length }} câu)</h2>
                  <p class="text-[var(--mds-text-secondary)]">Sửa chữ từng câu; "Cách đọc" dùng khi giọng đọc sai một từ trong riêng câu đó.</p>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <MButton variant="ai" :disabled="busy" :loading="running === 'script'" @click="genScript(film.helpUrl || (feature && film.featureNote) ? 'help' : 'auto')">
                    <template #icon><MIcon name="sparkles" :size="16" /></template>
                    {{ draft.length ? 'AI viết lại kịch bản' : 'AI viết kịch bản' }}
                  </MButton>
                </div>
              </div>

              <MEmptyState v-if="!draft.length" type="initial" title="Chưa có kịch bản" description="Bấm AI viết kịch bản (dùng kịch bản TW đã dán/tải lên, trang help và video), hoặc bấm Dựng phim để làm cả quy trình." />

              <div v-else class="flex flex-col">
                <div v-for="(l, i) in draft" :key="l.id" class="group flex gap-3 border-t border-[var(--mds-border-light)] py-3 first:border-t-0">
                  <div class="flex w-14 shrink-0 flex-col items-start gap-1 pt-1">
                    <span class="font-medium text-[var(--mds-text-secondary)]">{{ l.id }}</span>
                    <span v-if="l.at != null" class="text-[12px] text-[var(--mds-text-muted)]">{{ fmtTime(l.at) }}</span>
                  </div>
                  <div class="min-w-0 flex-1">
                    <MTextarea v-model="l.text" :rows="2" placeholder="Lời thoại của câu này" />
                    <div class="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[var(--mds-text-muted)]">
                      <span v-if="!l.open && l.say && l.say !== l.text">Đọc là: {{ l.say }}</span>
                      <MTag v-for="w in l.warnings" :key="w" size="sm" color="warning">{{ w }}</MTag>
                      <MTooltip v-for="a in adOf(l.text)" :key="`ad-${a.term}`" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip>
                      <MButton variant="link" @click="l.open = !l.open">{{ l.open ? 'Ẩn cách đọc' : 'Sửa cách đọc' }}</MButton>
                    </div>
                    <div v-if="l.open" class="mt-2">
                      <MInput v-model="l.sayEdit" :placeholder="`Cách đọc riêng cho câu này (để trống: tự chuẩn hoá). Hiện: ${l.say ?? ''}`" clearable />
                    </div>
                  </div>
                  <div class="flex shrink-0 items-start gap-1 pt-1">
                    <MTooltip :content="l.duration ? `Nghe câu này (${l.duration.toFixed(1)} giây)` : 'Chưa có lời đọc'">
                      <MButton variant="icon" :disabled="!l.duration" :aria-label="`Nghe câu ${l.id}`" @click="playLine(l)"><MIcon :name="playing === l.id ? 'player-pause' : 'player-play'" :size="16" /></MButton>
                    </MTooltip>
                    <MTooltip content="Thêm câu phía dưới"><MButton variant="icon" aria-label="Thêm câu" @click="addAfter(i)"><MIcon name="plus" :size="16" /></MButton></MTooltip>
                    <MTooltip content="Xoá câu"><MButton variant="icon" aria-label="Xoá câu" @click="removeLine(i)"><MIcon name="trash" :size="16" /></MButton></MTooltip>
                  </div>
                </div>
              </div>
            </section>

            <section class="mds-card p-4">
              <h2 class="text-[16px] font-semibold">Cách đọc riêng của phim</h2>
              <p class="mb-3 text-[var(--mds-text-secondary)]">Từ/tên tiếng Anh giọng đọc sai: ghi cách đọc, áp dụng cho mọi câu của phim (ví dụ Zimbra → Dim bra). Từ dùng cho nhiều phim thì ghi ở <a href="#/tu-dien" class="text-[var(--mds-text-link-brand)] hover:underline">Từ điển</a> (dùng chung); cách đọc ở đây được ưu tiên hơn từ điển chung.</p>
              <div class="flex flex-col gap-2">
                <div v-for="(p, i) in pron" :key="i" class="flex items-center gap-2">
                  <div class="w-[240px]"><MInput v-model="p.k" placeholder="Từ trong lời thoại" /></div>
                  <MIcon name="arrow-right" :size="16" class="text-[var(--mds-text-muted)]" />
                  <div class="w-[320px]"><MInput v-model="p.v" placeholder="Đọc là" /></div>
                  <MTooltip content="Đưa vào từ điển chung (mọi phim đọc theo)">
                    <MButton variant="icon" aria-label="Đưa vào từ điển chung" :disabled="!p.k.trim() || !p.v.trim()" @click="toDictionary(i)"><MIcon name="book" :size="16" /></MButton>
                  </MTooltip>
                  <MButton variant="icon" aria-label="Bỏ dòng" @click="pron.splice(i, 1)"><MIcon name="x" :size="16" /></MButton>
                </div>
                <div><MButton variant="link" @click="pron.push({ k: '', v: '' })"><template #icon><MIcon name="plus" :size="16" /></template>Thêm từ</MButton></div>
              </div>
            </section>
          </template>

          <!-- ═════ GÓP Ý CHO AI -->
          <template v-else-if="tab === 'fix'">
            <section class="mds-card p-4">
              <h2 class="text-[16px] font-semibold">Góp ý sửa phim</h2>
              <p class="mb-3 text-[var(--mds-text-secondary)]">Viết như góp ý cho người dựng: "Câu s4 zoom to quá", "Che thêm email ở giây 1:12", "Đổi câu mở đầu thành …". AI sửa kế hoạch hình/lời thoại rồi dựng lại.</p>
              <MTextarea v-model="note" :rows="5" :maxlength="4000" placeholder="Nhập góp ý…" />
              <div class="mt-3 flex justify-end">
                <MButton variant="ai" :disabled="!note.trim() || busy || !d.hasStoryboard" :loading="running === 'fix'" @click="sendFix">
                  <template #icon><MIcon name="wand" :size="16" /></template>
                  Gửi AI sửa và dựng lại
                </MButton>
              </div>
              <p v-if="!d.hasStoryboard" class="field-hint">Phim cần dựng xong một lần trước khi góp ý.</p>
            </section>
            <section v-if="d.feedback" class="mds-card p-4">
              <h2 class="mb-2 text-[16px] font-semibold">Các góp ý trước</h2>
              <div class="log-box rounded-lg bg-[var(--mds-bg-disabled)] p-3">{{ d.feedback }}</div>
            </section>
          </template>

          <!-- ═════ XUẤT BẢN -->
          <template v-else-if="tab === 'publish'">
            <section class="mds-card p-4">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="brand-google-drive" :size="20" />Google Drive</h2>
                  <p class="mt-1 text-[var(--mds-text-secondary)]">Đẩy file phim (và phụ đề nếu có) vào thư mục Phim HDSD TW / {{ film.product || 'Khác' }}. Đẩy lại sẽ thay file cũ, giữ nguyên link.</p>
                  <p v-if="pub.drive" class="mt-2">
                    Đã đẩy {{ fmtDate(pub.drive.uploadedAt) }} ·
                    <a :href="pub.drive.link" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">Mở trên Drive</a>
                    <MTag v-if="pub.drive.stale" size="sm" color="warning" class="ml-2">Phim đã dựng lại, chưa đẩy bản mới</MTag>
                  </p>
                  <p v-if="!conn.drive" class="mt-2 text-[var(--mds-warning)]">Chưa kết nối Google Drive (Thiết lập › Google Drive).</p>
                </div>
                <MButton variant="primary" :disabled="!st.hasVideo || !conn.drive || busy" :loading="running === 'drive'" @click="run('drive')">
                  <template #icon><MIcon name="cloud-upload" :size="16" /></template>
                  {{ pub.drive ? 'Đẩy lại' : 'Đẩy lên Drive' }}
                </MButton>
              </div>
            </section>

            <ThumbnailCard :slug="slug" :detail="d" :busy="busy" :bust="bust" @update:detail="(x) => { d = x; bust = Date.now(); }" @push="run('thumb')" />

            <section class="mds-card p-4">
              <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="brand-vimeo" :size="20" />Vimeo</h2>
              <p class="mt-1 text-[var(--mds-text-secondary)]">Đặt tiêu đề, mô tả rồi đẩy. Đẩy lại sẽ thay video trên Vimeo, giữ nguyên link. Ảnh thumbnail ở trên được đặt kèm.</p>
              <p v-if="pub.vimeo" class="mt-2">Đã đẩy {{ fmtDate(pub.vimeo.uploadedAt) }} · <a :href="pub.vimeo.link" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">{{ pub.vimeo.link }}</a></p>
              <p v-if="pub.vimeo?.warning" class="mt-1 text-[var(--mds-warning)]">{{ pub.vimeo.warning }}</p>
              <div class="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                <div>
                  <label class="field-label">Tiêu đề</label>
                  <MInput v-model="vimeoForm.title" :placeholder="pubTitles.vimeo" />
                  <div v-if="adOf(vimeoForm.title).length" class="mt-1 flex flex-wrap gap-1"><MTooltip v-for="a in adOf(vimeoForm.title)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip></div>
                </div>
                <div>
                  <label class="field-label">Quyền xem</label>
                  <MSelect v-model="vimeoForm.privacy" :options="privacyOptions" />
                </div>
                <div class="col-span-2">
                  <div class="mb-1 flex items-center justify-between">
                    <label class="field-label mb-0">Mô tả</label>
                    <MButton variant="link" :loading="suggesting" :disabled="!draft.length" @click="suggest"><template #icon><MIcon name="sparkles" :size="16" /></template>AI gợi ý mô tả</MButton>
                  </div>
                  <MTextarea v-model="vimeoForm.description" :rows="4" :maxlength="5000" />
                  <div v-if="adOf(vimeoForm.description).length" class="mt-1 flex flex-wrap gap-1"><MTooltip v-for="a in adOf(vimeoForm.description)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip></div>
                </div>
              </div>
              <div class="mt-4 flex items-center justify-end gap-3">
                <span v-if="!conn.vimeo" class="text-[var(--mds-warning)]">Chưa kết nối Vimeo (Thiết lập › Vimeo).</span>
                <MButton variant="primary" :disabled="!st.hasVideo || !conn.vimeo || busy" :loading="running === 'vimeo'" @click="pushVimeo">
                  <template #icon><MIcon name="cloud-upload" :size="16" /></template>
                  {{ pub.vimeo ? 'Đẩy lại lên Vimeo' : 'Đẩy lên Vimeo' }}
                </MButton>
              </div>
            </section>

            <section class="mds-card p-4">
              <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="brand-youtube" :size="20" />YouTube</h2>
              <p class="mt-1 text-[var(--mds-text-secondary)]">Đặt tên, mô tả rồi đẩy; ảnh thumbnail ở trên được đặt kèm. YouTube không cho thay file video: mỗi lần đẩy là một video mới, link mới.</p>
              <template v-if="pub.youtube">
                <p class="mt-2">Đã đẩy {{ fmtDate(pub.youtube.uploadedAt) }} · <a :href="pub.youtube.link" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">{{ pub.youtube.link }}</a>
                  <MTag size="sm" class="ml-2">{{ store.meta?.ytPrivacy?.[pub.youtube.privacy] ?? pub.youtube.privacy }}</MTag>
                </p>
                <p v-if="pub.youtube.warning" class="mt-1 text-[var(--mds-warning)]">{{ pub.youtube.warning }}</p>
                <p v-if="pub.youtube.previous?.length" class="mt-1 text-[var(--mds-text-secondary)]">Bản đẩy trước:
                  <template v-for="(p, i) in pub.youtube.previous" :key="p.id"><span v-if="i">, </span><a :href="p.link" target="_blank" rel="noopener" class="hover:underline">{{ p.link }}</a></template>
                </p>
              </template>
              <div class="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                <div>
                  <label class="field-label">Tên video</label>
                  <MInput v-model="ytForm.title" :maxlength="100" :placeholder="feature ? pubTitles.youtube : vimeoForm.title || pubTitles.youtube" />
                  <div v-if="adOf(ytForm.title).length" class="mt-1 flex flex-wrap gap-1"><MTooltip v-for="a in adOf(ytForm.title)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip></div>
                </div>
                <div>
                  <label class="field-label">Chế độ hiển thị</label>
                  <MSelect v-model="ytForm.privacy" :options="ytPrivacyOptions" />
                </div>
                <div class="col-span-2">
                  <div class="mb-1 flex items-center justify-between">
                    <label class="field-label mb-0">Mô tả</label>
                    <MButton variant="link" :loading="ytSuggesting" :disabled="!draft.length" @click="suggestYt"><template #icon><MIcon name="sparkles" :size="16" /></template>AI gợi ý mô tả</MButton>
                  </div>
                  <MTextarea v-model="ytForm.description" :rows="4" :maxlength="5000" :placeholder="vimeoForm.description ? 'Để trống: dùng mô tả của Vimeo' : ''" />
                  <div v-if="adOf(ytForm.description).length" class="mt-1 flex flex-wrap gap-1"><MTooltip v-for="a in adOf(ytForm.description)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip></div>
                </div>
              </div>
              <div class="mt-4 flex items-center justify-end gap-3">
                <span v-if="!conn.youtube" class="text-[var(--mds-warning)]">Chưa kết nối YouTube (Thiết lập › YouTube).</span>
                <MButton variant="primary" :disabled="!st.hasVideo || !conn.youtube || busy" :loading="running === 'youtube'" @click="pushYoutube">
                  <template #icon><MIcon name="brand-youtube" :size="16" /></template>
                  {{ pub.youtube ? 'Đẩy bản mới lên YouTube' : 'Đẩy lên YouTube' }}
                </MButton>
              </div>
            </section>
          </template>
        </div>
      </div>

      <!-- Lưu kịch bản: ghim cuối khi có thay đổi -->
      <div v-if="tab === 'script' && dirty" class="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4 py-3">
        <span class="text-[var(--mds-text-secondary)]">{{ structural ? 'Đã thêm/bớt câu: cần AI lập lại kế hoạch hình cho khớp.' : 'Có thay đổi chưa lưu.' }}</span>
        <div class="flex items-center gap-2">
          <MButton variant="secondary" :disabled="!!savingScript" @click="resetDraft">Hủy</MButton>
          <MButton variant="secondary" :loading="savingScript === 'save'" :disabled="!!savingScript" @click="saveScript()">Lưu</MButton>
          <MButton v-if="d.hasStoryboard" variant="primary" :loading="savingScript === 'voice' || savingScript === 'replan'" :disabled="!!savingScript || busy" @click="saveScript(structural ? 'replan' : 'voice')">
            <template #icon><MIcon name="microphone" :size="16" /></template>
            {{ structural ? 'Lưu và dựng lại' : 'Lưu và sinh lại giọng' }}
          </MButton>
        </div>
      </div>
    </template>

    <MDialog v-model="confirmDel" type="danger" title="Xoá phim?" confirm-text="Xoá" @confirm="removeFilm">
      Phim "{{ film?.title }}" sẽ được chuyển vào thùng rác của ứng dụng. File phim đã xuất, bản trên Drive/Vimeo vẫn giữ nguyên.
    </MDialog>
  </div>
</template>
