<script setup>
// Màn hình Chi tiết phim: nút thao tác ghim góc trên phải (MDS). Tab: Phim · Kịch bản và giọng · Góp ý cho AI · Xuất bản.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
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
import { store, voiceLabel, runningOf, filmBusy } from '../lib/store.js';
import { STATE, GENDER } from '../lib/labels.js';
import SampleButton from '../components/SampleButton.vue';
import SampleHint from '../components/SampleHint.vue';
import VoiceUploadPanel from '../components/VoiceUploadPanel.vue';
import ThumbnailCard from '../components/ThumbnailCard.vue';
import VersionHistory from '../components/VersionHistory.vue';
import FixAttachments from '../components/FixAttachments.vue';
import FeedbackHistory from '../components/FeedbackHistory.vue';
import QuayReview from '../components/QuayReview.vue';
import SceneBoard from '../components/SceneBoard.vue';
import MRadioGroup from '../components/mds/MRadioGroup.vue';
import { stopSample } from '../lib/sample.js';
import { kindOf, publishTitles } from '../../../tools/kinds.mjs';
import { sourcesOf } from '../../../tools/sources.mjs';
import YoutubeTarget from '../components/YoutubeTarget.vue';
import { scan as adScan, TYPE_LABEL as AD_LABEL } from '../../../tools/ad-rules.mjs';

const props = defineProps({ slug: { type: String, required: true }, tab: { type: String, default: '' } });
const toast = useToast();
const d = ref(null);
const loading = ref(true);
const tab = ref(props.tab || 'film');
const tabs = computed(() => [
  { key: 'film', label: 'Phim' },
  ...(scenes.value ? [{ key: 'scenes', label: d.value?.sceneGate && !busy.value ? 'Phân cảnh (chờ duyệt)' : 'Phân cảnh' }] : []), // Beta 29/12: Sự kiện, PR
  { key: 'script', label: 'Kịch bản và giọng' },
  { key: 'fix', label: 'Góp ý cho AI' },
  { key: 'publish', label: 'Xuất bản' },
]);
const bust = ref(Date.now());

// tải lại khi một việc chạy xong: phần nào TW đang sửa dở (chưa lưu) thì giữ nguyên, không ghi đè
async function load(quiet = false) {
  if (!quiet) loading.value = true;
  try {
    const keep = { lines: linesDirty.value, pron: pronDirty.value, voice: voiceDirty.value };
    setDetail(await get(`/api/films/${props.slug}`), keep);
  } catch (e) { toast.error(e.message); if (e.status === 404) location.hash = '#/'; }
  finally { loading.value = false; }
}
function setDetail(x, keep = {}) {
  d.value = x;
  bust.value = Date.now();
  if (!keep.lines) resetLines();
  if (!keep.pron) resetPron();
  if (!keep.voice) resetVoice();
  if (viewing.value && !(x.versions ?? []).some((v) => v.id === viewing.value && !v.current)) viewing.value = '';
}
onMounted(() => load().then(() => { if (!props.tab && scenes.value && !st.value.hasVideo) tab.value = 'scenes'; })); // phim theo phân cảnh chưa dựng xong: mở thẳng bảng phân cảnh
watch(() => store.jobTick, () => load(true));

const film = computed(() => d.value?.film);
const kind = computed(() => kindOf(film.value));
const feature = computed(() => kind.value.id === 'tinh-nang');
const adStrict = computed(() => kind.value.adBlock === true);
const scenes = computed(() => kind.value.scenes === true); // Sự kiện, PR: dựng theo bảng phân cảnh, hai chốt duyệt
const board = ref(null);
// phim tính năng mới: chỗ cần xem lại theo quy định quảng cáo — kiểm ngay trên chữ đang sửa (tools/ad-rules.mjs)
const adOf = (text) => (adStrict.value ? adScan(text) : []);
// chữ trên hình (thẻ chữ, nhãn) do máy chủ kiểm từ storyboard; ghi chú AI cũ về từ quảng cáo bỏ đi vì danh sách này luôn mới
const adRows = computed(() => (adStrict.value ? d.value?.adWarnings ?? [] : [])); // chỗ vi phạm → máy chủ từ chối dựng/đẩy lên
const aiNotes = computed(() => (d.value?.scriptNotes ?? []).filter((n) => !adStrict.value || !n.startsWith('Từ ngữ quảng cáo — ')));
const pubTitles = computed(() => (film.value ? publishTitles(film.value) : { vimeo: '', youtube: '' }));
const st = computed(() => d.value?.status ?? {});
// đường dẫn video kết thúc bằng "<tên phim>.mp4": nút tải của trình phát video / Lưu thành… đặt đúng tên phim (không ra "file")
const videoUrl = (dl = false) => `/api/films/${props.slug}/video/${encodeURIComponent(String(film.value?.title ?? 'phim').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'phim')}.mp4?${dl ? 'dl=1' : `v=${bust.value}`}`;
const fmtNum = (n) => Math.round(n ?? 0).toLocaleString('vi-VN');
const busy = computed(() => filmBusy(props.slug));
const stateTag = computed(() => (runningOf(props.slug) ? STATE.running : store.job.queue.some((q) => q.slug === props.slug) ? STATE.queued : STATE[st.value.state] ?? STATE.draft));

// ───── thao tác chính
const running = ref('');
// việc dựng/sửa phim: còn phần chưa lưu thì hỏi trước (dựng luôn sẽ dùng bản đã lưu, phần đang sửa dở bị bỏ qua)
const askUnsaved = ref(null); // { action, extra }
function guarded(action, extra = {}) {
  if (unsaved.value.length) { askUnsaved.value = { action, extra }; return Promise.resolve(false); }
  return run(action, extra);
}
const savingAll = ref(false);
async function saveAllAndRun() {
  const a = askUnsaved.value;
  savingAll.value = true;
  try {
    if (voiceDirty.value && !(await saveVoice(true))) return;
    if (uploadPanel.value?.dirty && !(await uploadPanel.value.saveCuts(true))) return;
    if (linesDirty.value && !(await saveLines(true))) return;
    if (pronDirty.value && !(await savePron(true))) return;
    askUnsaved.value = null;
    const ok = await run(a.action, a.extra);
    if (ok && a.action === 'fix') note.value = '';
  } finally { savingAll.value = false; }
}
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
  { key: 'render', label: scenes.value ? 'Render lại (giữ các cảnh)' : 'Render lại (giữ kế hoạch hình)', icon: 'refresh', disabled: !d.value?.hasStoryboard || !!d.value?.sceneGate },
  { key: 'replan', label: scenes.value ? 'AI lập lại bảng phân cảnh' : 'AI lập lại kế hoạch hình và dựng', icon: 'sparkles', disabled: !d.value?.hasStoryboard },
  { key: 'reveal', label: 'Mở thư mục chứa phim', icon: 'folder-open', disabled: !st.value.output },
  { key: 'download', label: 'Tải file phim về', icon: 'download', disabled: !st.value.hasVideo },
  { key: 'sep', divider: true },
  { key: 'delete', label: 'Xoá phim', icon: 'trash', danger: true },
]);
const confirmDel = ref(false);
async function onMore(key) { // MDropdownMenu phát key của mục
  if (key === 'render' || key === 'replan') guarded(key);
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

// ───── kịch bản và giọng: mỗi phần (giọng đọc · lời thoại · cách đọc riêng) có nút Lưu riêng, chỉ lưu phần đó.
// Lưu xong phim chưa đổi: dải "Đã lưu nhưng phim chưa cập nhật" có nút Áp dụng vào phim (hoặc bấm Dựng lại).
const draft = ref([]);
const pron = ref([]);
function resetLines() { draft.value = (d.value?.lines ?? []).map((l) => ({ ...l, sayEdit: l.manual ? l.say : '', open: l.manual })); }
function resetPron() { pron.value = Object.entries(d.value?.film?.pronounce ?? {}).map(([k, v]) => ({ k, v })); }
const linesDirty = computed(() => {
  const a = d.value?.lines ?? [];
  if (a.length !== draft.value.length) return true;
  return draft.value.some((l, i) => l.id !== a[i].id || l.text !== a[i].text || (l.sayEdit || '') !== (a[i].manual ? a[i].say : ''));
});
const pronValue = () => Object.fromEntries(pron.value.filter((x) => x.k.trim() && x.v.trim()).map((x) => [x.k.trim(), x.v.trim()]));
const pronDirty = computed(() => JSON.stringify(pronValue()) !== JSON.stringify(d.value?.film?.pronounce ?? {}));
const structural = computed(() => {
  const a = (d.value?.lines ?? []).map((l) => l.id).join(',');
  return d.value?.hasStoryboard && draft.value.map((l) => l.id).join(',') !== a;
});
const newId = () => `n${Date.now().toString(36).slice(-6)}`;
// từng câu: đã sửa mà chưa lưu (câu mới thêm cũng tính) — nút Lưu/Hủy hiện ngay dưới câu đó
const savedById = computed(() => new Map((d.value?.lines ?? []).map((l) => [l.id, l])));
const lineFrom = (l, open = l.manual) => ({ ...l, sayEdit: l.manual ? l.say : '', open });
function lineDirty(l) {
  const a = savedById.value.get(l.id);
  return !a || l.text !== a.text || (l.sayEdit || '') !== (a.manual ? a.say : '');
}
const dirtyLines = computed(() => draft.value.filter(lineDirty).length);
// cùng danh sách câu như đã lưu (không thêm/bớt/đổi thứ tự) thì lưu được riêng một câu
const sameOrder = computed(() => draft.value.map((l) => l.id).join(',') === (d.value?.lines ?? []).map((l) => l.id).join(','));
function resetLine(i) {
  const a = savedById.value.get(draft.value[i].id);
  if (a) draft.value[i] = lineFrom(a, draft.value[i].open && a.manual);
  else draft.value.splice(i, 1); // câu mới thêm: Hủy = bỏ câu
}
async function saveLine(i) {
  const l = draft.value[i];
  if (!l.text.trim()) { toast.error(`Câu ${l.id} đang trống: nhập lời thoại hoặc bấm Xoá câu.`); return; }
  if (!sameOrder.value) { await saveLines(); return; } // đã thêm/xoá câu: lưu cả lời thoại cho khớp thứ tự
  savingScript.value = `line:${l.id}`;
  try {
    const lines = d.value.lines.map((a) => {
      const text = a.id === l.id ? l.text : a.text;
      const say = (a.id === l.id ? l.sayEdit?.trim() : (a.manual ? a.say : '')) || '';
      return say ? { id: a.id, text, say } : { id: a.id, text };
    });
    const x = await put(`/api/films/${props.slug}/script`, { lines });
    setDetail(x, { lines: true, pron: pronDirty.value, voice: voiceDirty.value });
    const fresh = (x.lines ?? []).find((a) => a.id === l.id);
    const j = draft.value.findIndex((a) => a.id === l.id);
    if (fresh && j >= 0) draft.value[j] = lineFrom(fresh, l.open && fresh.manual);
    toast.success(`Đã lưu câu ${l.id}.${savedHint()}`);
  } catch (e) { toast.error(e.message); }
  finally { savingScript.value = ''; }
}
function addAfter(i) { draft.value.splice(i + 1, 0, { id: newId(), text: '', sayEdit: '', open: false, warnings: [], isNew: true }); }
function removeLine(i) { draft.value.splice(i, 1); }
const savingScript = ref('');
const savedHint = () => (d.value?.hasStoryboard && d.value?.pending ?' Phim chưa đổi: bấm "Áp dụng vào phim" khi đã lưu xong các phần.' : '');
async function saveLines(quiet = false) {
  savingScript.value = 'lines';
  try {
    const lines = draft.value.filter((l) => l.text.trim()).map((l) => (l.sayEdit?.trim() ? { id: l.id, text: l.text, say: l.sayEdit } : { id: l.id, text: l.text }));
    setDetail(await put(`/api/films/${props.slug}/script`, { lines }), { pron: pronDirty.value, voice: voiceDirty.value });
    if (!quiet) toast.success(`Đã lưu lời thoại.${savedHint()}`);
    return true;
  } catch (e) { toast.error(e.message); return false; }
  finally { savingScript.value = ''; }
}
async function savePron(quiet = false) {
  savingScript.value = 'pron';
  try {
    setDetail(await put(`/api/films/${props.slug}`, { pronounce: pronValue() }), { lines: linesDirty.value, voice: voiceDirty.value });
    if (!quiet) toast.success(`Đã lưu cách đọc riêng.${savedHint()}`);
    return true;
  } catch (e) { toast.error(e.message); return false; }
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
const voicePick = ref('nu');
// nguồn lời đọc: VieNeu (mặc định) hoặc voice TW thu sẵn — chỉ là lựa chọn trên trang; phim đổi nguồn khi bấm Lưu
// nguồn phim (một hay nhiều, ghép theo thứ tự); nguồn "tải lên" không có file thì không hiện
const sourceLines = computed(() => {
  const f = film.value;
  if (!f) return [];
  const videos = (d.value?.uploads ?? []).filter((n) => !/\.(xlsx|docx|txt|md|csv|srt|pdf)$/i.test(n)).length;
  const out = sourcesOf(f).map((x) => (x.type === 'auto' ? `AI quay tự động · ${f.appUrl || 'chưa nhập link phần mềm'}${x.part ? ` · ${x.part}` : ''}`
    : x.type === 'upload' ? (videos ? `${videos} file tải lên` : '')
      : x.path ? `${x.path} · ${x.file || 'tất cả video'}` : '')).filter(Boolean);
  if (videos && !sourcesOf(f).some((x) => x.type === 'upload')) out.push(`${videos} file tải lên`);
  return out.length ? out : ['—'];
});
// Giọng AMIS OneAI chọn ở form Sửa thông tin phim (cần danh sách giọng của tài khoản); ở đây chỉ hiện khi phim đang dùng
const srcOptions = computed(() => [
  { value: 'vieneu', label: 'Giọng máy VieNeu' }, { value: 'upload', label: 'Voice thu sẵn (tải file lên)' },
  ...(film.value?.voiceSource === 'oneai' ? [{ value: 'oneai', label: 'Giọng AMIS OneAI' }] : []),
]);
const srcPick = ref('vieneu');
function resetVoice() {
  voicePick.value = d.value?.film?.voice ?? 'nu';
  const s = d.value?.film?.voiceSource;
  srcPick.value = s === 'upload' || s === 'oneai' ? s : 'vieneu';
}
// chọn giọng VieNeu khác giọng đã lưu (hoặc chuyển từ voice thu sẵn về VieNeu) mà chưa bấm Lưu
const voiceDirty = computed(() => !!film.value && srcPick.value === 'vieneu' && (voicePick.value !== (film.value.voice ?? 'nu') || (film.value.voiceSource ?? 'vieneu') !== 'vieneu'));
const savingVoice = ref(false);
async function saveVoice(quiet = false) {
  savingVoice.value = true;
  try {
    setDetail(await put(`/api/films/${props.slug}`, { voice: voicePick.value, voiceSource: 'vieneu' }), { lines: linesDirty.value, pron: pronDirty.value });
    if (!quiet) toast.success(`Đã lưu giọng đọc.${savedHint()}`);
    return true;
  } catch (e) { toast.error(e.message); return false; }
  finally { savingVoice.value = false; }
}
const sampleId = computed(() => store.meta?.defaults?.[voicePick.value] ?? voicePick.value);
const uploadPanel = ref(null);
function savedUpload() { toast.success(`Đã lưu: phim dùng voice thu sẵn.${savedHint()}`); }
// phần đang sửa dở, chưa lưu (hỏi trước khi dựng, cảnh báo khi rời trang)
const unsaved = computed(() => [
  voiceDirty.value && 'Giọng đọc', uploadPanel.value?.dirty && 'Điểm cắt voice thu sẵn',
  linesDirty.value && 'Lời thoại', pronDirty.value && 'Cách đọc riêng', board.value?.dirty && 'Lời đọc ở tab Phân cảnh',
].filter(Boolean));
const onLeave = (e) => { if (unsaved.value.length) { e.preventDefault(); e.returnValue = ''; } };
onMounted(() => window.addEventListener('beforeunload', onLeave));
onBeforeUnmount(() => window.removeEventListener('beforeunload', onLeave));

// ───── lịch sử bản dựng: xem lại bản cũ ngay trên trình phát
const viewing = ref(''); // '' = bản đang dùng
const versions = computed(() => d.value?.versions ?? []);
const viewingRec = computed(() => versions.value.find((v) => v.id === viewing.value) ?? null);
const currentRec = computed(() => versions.value.find((v) => v.current) ?? null);
const safeTitle = computed(() => String(film.value?.title ?? 'phim').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'phim');
const playerUrl = computed(() => (viewingRec.value ? `/api/films/${props.slug}/versions/${viewingRec.value.id}/${encodeURIComponent(safeTitle.value)}.mp4?v=${bust.value}` : videoUrl()));
const historyBox = ref(null);
function viewVersion(id) {
  viewing.value = id;
  document.querySelector('#film-player')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ───── góp ý cho AI
const note = ref('');
const replaces = ref({}); // video đính kèm → tên file quay cũ được thay ('' = chỉ để AI xem)
const attachBox = ref(null);
// lịch sử góp ý: xem bản dựng ra từ một lần góp ý (về tab Phim) / chép góp ý cũ lên ô nhập để gửi lại
function viewFromFeedback(v) {
  tab.value = 'film';
  viewing.value = v.current ? '' : v.id;
  setTimeout(() => document.querySelector('#film-player')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
}
function reuseNote(text) {
  note.value = text;
  document.querySelector('#fix-note')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast.info('Đã chép góp ý lên ô nhập. Sửa nếu cần rồi bấm "Gửi AI sửa và dựng lại".');
}
async function sendFix() {
  const attachments = (d.value?.attachDraft ?? []).map((x) => ({ name: x.name, replace: replaces.value[x.name] || null }));
  if (await guarded('fix', { note: note.value, attachments })) note.value = '';
}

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
const ytForm = ref({ title: '', description: '', privacy: '', channelId: '', channel: '', playlists: [] });
watch(film, (f) => { if (f) ytForm.value = { title: f.publish?.youtubeTitle ?? '', description: f.publish?.youtubeDescription ?? '', privacy: f.publish?.youtubePrivacy ?? '', channelId: f.publish?.youtubeChannelId ?? '', channel: f.publish?.youtubeChannel ?? '', playlists: f.publish?.youtubePlaylists ?? [] }; }, { immediate: true });
const ytPrivacyOptions = computed(() => [{ value: '', label: 'Theo thiết lập chung' }, ...Object.entries(store.meta?.ytPrivacy ?? {}).map(([value, label]) => ({ value, label }))]);
const ytSuggesting = ref(false);
async function suggestYt() {
  ytSuggesting.value = true;
  try { ytForm.value.description = (await post(`/api/films/${props.slug}/suggest`)).description; }
  catch (e) { toast.error(e.message); } finally { ytSuggesting.value = false; }
}
async function pushYoutube() {
  try {
    await put(`/api/films/${props.slug}`, { publish: { ...film.value.publish, youtubeTitle: ytForm.value.title, youtubeDescription: ytForm.value.description, youtubePrivacy: ytForm.value.privacy, youtubeChannelId: ytForm.value.channelId, youtubeChannel: ytForm.value.channel, youtubePlaylists: ytForm.value.playlists } });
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
      <MTag v-if="film" size="sm" :color="kind.color ?? 'brand'">{{ kind.label }}</MTag>
      <MTag v-if="film?.product" size="sm">{{ film.product }}</MTag>
      <MTag v-if="film" size="sm" :color="stateTag.color">{{ stateTag.label }}</MTag>
      <div class="ml-auto flex shrink-0 items-center gap-2">
        <MButton variant="secondary" @click="goEdit">
          <template #icon><MIcon name="pencil" :size="16" /></template>
          Sửa thông tin
        </MButton>
        <MButton :variant="d?.sceneGate ? 'secondary' : 'primary'" :loading="running === 'make'" :disabled="busy" @click="guarded('make')">
          <template #icon><MIcon name="player-play" :size="16" /></template>
          {{ d?.sceneGate ? 'Chạy lại bước này' : st.state === 'done' ? 'Dựng lại' : 'Dựng phim' }}
        </MButton>
        <MDropdownMenu :items="moreItems" @select="onMore" />
      </div>
    </div>

    <div v-if="loading" class="grid flex-1 place-items-center"><MSpinner :size="24" /></div>
    <template v-else-if="d">
      <div class="shrink-0 bg-[var(--mds-bg)] px-4"><MTabs v-model="tab" :tabs="tabs" /></div>

      <div class="relative min-h-0 flex-1 overflow-y-auto">
        <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4">
          <!-- đã lưu thay đổi (giọng, lời, cách đọc, tuỳ chọn hiển thị) nhưng phim đang dùng chưa có -->
          <div v-if="d.pending && !busy && (tab === 'film' || tab === 'script')" class="mds-card flex items-start gap-3 bg-[var(--mds-warning-soft)] p-4">
            <MIcon name="alert-triangle" :size="20" class="shrink-0 text-[var(--mds-warning)]" />
            <div class="min-w-0 flex-1">
              <div class="font-semibold">Đã lưu nhưng phim chưa cập nhật</div>
              <div class="mt-1 text-[var(--mds-text-secondary)]">
                Phim đang dùng vẫn theo {{ d.pending.labels.join(', ') }} cũ.
                {{ d.pending.action === 'replan' ? 'Lời thoại đã thêm/bớt câu nên AI sẽ lập lại kế hoạch hình rồi dựng.' : 'Ứng dụng chỉ sinh lại câu đã đổi; nếu hình không đổi thì chỉ render lại phần tiếng.' }}
                Lưu xong hết các phần rồi hãy áp dụng.
              </div>
            </div>
            <MButton variant="primary" :loading="running === d.pending.action" :disabled="!!running" @click="guarded(d.pending.action)">
              <template #icon><MIcon name="player-play" :size="16" /></template>
              Áp dụng vào phim
            </MButton>
          </div>

          <!-- ═════ PHIM -->
          <template v-if="tab === 'film'">
            <!-- Beta 22/12: Drive chung của TW là bắt buộc — chưa kết nối thì máy chủ từ chối Dựng phim; báo sẵn ở đây thay vì chỉ toast -->
            <div v-if="store.meta && !conn.drive" class="mds-card flex items-start gap-3 bg-[var(--mds-warning-soft)] p-4" data-section="drive-required">
              <MIcon name="alert-triangle" :size="20" class="text-[var(--mds-warning)]" />
              <p class="min-w-0 flex-1">Chưa kết nối Google Drive chung của TW nên {{ st.hasVideo ? 'phim chưa được đẩy lên Drive và chưa ghi vào Sheet tổng hợp' : 'chưa dựng được phim' }}. <a href="#/settings?tab=connect" class="text-[var(--mds-text-link-brand)] hover:underline">Vào Thiết lập › Kết nối</a> để kết nối{{ st.hasVideo ? ', rồi bấm "Đẩy lên Drive" ở tab Xuất bản' : ', rồi bấm Dựng phim' }}.</p>
            </div>
            <!-- phim tính năng: còn chỗ vi phạm quy định quảng cáo thì máy chủ TỪ CHỐI dựng phim và đẩy lên (tools/ad-gate.mjs) -->
            <div v-if="adRows.length" class="mds-card flex items-start gap-3 bg-[var(--mds-danger-soft)] p-4" data-section="ad-rules">
              <MIcon name="alert-circle" :size="20" class="text-[var(--mds-danger)]" />
              <div class="min-w-0 flex-1">
                <div class="font-semibold">Từ chối dựng phim: còn {{ adRows.length }} chỗ vi phạm quy định quảng cáo</div>
                <p class="mt-1 text-[var(--mds-text-secondary)]">Phim {{ kind.label }} phải tuân thủ Luật Quảng cáo: không dùng từ tuyệt đối, số liệu chưa có nguồn, lời kêu gọi mua hàng. Chỉ một chỗ vi phạm là ứng dụng không dựng phim, không đẩy lên Drive/Vimeo/YouTube. Sửa lời ở tab Kịch bản và giọng, tên phim ở Sửa thông tin, tiêu đề/mô tả ở tab Xuất bản. Chữ trên hình do AI đặt: bấm Dựng phim là AI lập lại kế hoạch hình và bắt buộc sửa, hoặc góp ý cho AI sửa.</p>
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

            <!-- Beta — phim AI quay tự động: bản quay mới dừng chờ TW duyệt (đặt lên đầu); đã duyệt thì để sau lịch sử bản dựng -->
            <QuayReview v-if="d.quay?.video && (st.state === 'review' || d.quay.review)" :slug="slug" :quay="d.quay" :review="true" :busy="busy" @changed="load(true)" />

            <div class="grid grid-cols-[minmax(0,1fr)_300px] gap-4">
              <section id="film-player" class="mds-card overflow-hidden">
                <div v-if="viewingRec" class="flex items-center gap-2 bg-[var(--mds-info-soft)] px-4 py-2">
                  <MIcon name="history" :size="16" class="shrink-0 text-[var(--mds-info)]" />
                  <span class="min-w-0 flex-1">Đang xem <b>bản {{ viewingRec.n }}</b> ({{ fmtDate(viewingRec.at) }} · {{ viewingRec.label }}) — chưa phải phim chính.</span>
                  <MButton variant="link" @click="viewing = ''">Về bản đang dùng</MButton>
                  <MButton variant="secondary" :disabled="busy" @click="historyBox?.askUse(viewingRec)">Dùng bản này</MButton>
                </div>
                <div v-else-if="currentRec" class="flex items-center gap-2 px-4 py-2 text-[var(--mds-text-secondary)]">
                  <MIcon name="circle-check" :size="16" class="shrink-0 text-[var(--mds-success)]" />
                  <span class="min-w-0 flex-1 truncate">Đang dùng <b class="text-[var(--mds-text)]">bản {{ currentRec.n }}</b> · dựng {{ fmtDate(currentRec.at) }} · {{ currentRec.label }}<template v-if="currentRec.note">: "{{ currentRec.note }}"</template></span>
                </div>
                <div v-if="st.hasVideo || viewingRec" class="bg-black">
                  <video :key="`${bust}-${viewing}`" :src="playerUrl" controls preload="metadata" class="aspect-video w-full" />
                </div>
                <div v-else class="p-10">
                  <MEmptyState type="initial" :title="busy ? 'Đang dựng phim…' : 'Chưa có phim thành phẩm'" :description="busy ? 'Theo dõi tiến độ ở dải dưới cùng màn hình. Có thể tắt trang, việc vẫn chạy.' : d.sceneGate ? 'Phim đang chờ bạn duyệt ở tab Phân cảnh.' : scenes ? 'Bấm Dựng phim: AI lập bảng phân cảnh cho bạn duyệt, rồi tạo ảnh, video và dựng phim.' : 'Bấm Dựng phim: ứng dụng nhận nguồn, xem video, viết/tách lời thoại, sinh giọng, lập kế hoạch hình và render.'" />
                </div>
              </section>
              <section class="mds-card flex flex-col gap-3 p-4">
                <h2 class="text-[16px] font-semibold">Thông tin</h2>
                <dl class="grid grid-cols-[120px_1fr] gap-x-2 gap-y-2">
                  <template v-if="currentRec"><dt class="text-[var(--mds-text-secondary)]">Bản đang dùng</dt><dd>Bản {{ currentRec.n }} / {{ versions.length }} bản</dd></template>
                  <dt class="text-[var(--mds-text-secondary)]">Thời lượng</dt><dd>{{ fmtTime(st.duration) || '—' }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Dựng lúc</dt><dd>{{ fmtDate(st.renderedAt) || '—' }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Thời gian render</dt><dd>{{ st.renderSeconds ? `${Math.floor(st.renderSeconds / 60)} phút ${st.renderSeconds % 60} giây` : '—' }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Giọng đọc</dt><dd>{{ film.voiceSource === 'upload' ? `Voice thu sẵn${d.voiceUpload ? ` (${d.voiceUpload.name})` : ''}` : film.voiceSource === 'oneai' ? `OneAI – ${film.oneaiVoice?.name ?? 'chưa chọn giọng'}` : voiceLabel(film.voice) }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Kích thước</dt><dd>{{ store.meta?.sizes?.[film.size] ?? film.size }}</dd>
                  <dt class="text-[var(--mds-text-secondary)]">Nguồn</dt><dd class="break-all"><div v-for="(x, i) in sourceLines" :key="i">{{ sourceLines.length > 1 ? `${i + 1}. ` : '' }}{{ x }}</div></dd>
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

            <VersionHistory v-if="versions.length" ref="historyBox" :slug="slug" :detail="d" :busy="busy" :viewing="viewing" :title="safeTitle"
              @view="viewVersion" @update:detail="(x) => setDetail(x, { lines: linesDirty, pron: pronDirty, voice: voiceDirty })" />

            <QuayReview v-if="d.quay?.video && !(st.state === 'review' || d.quay.review)" :slug="slug" :quay="d.quay" :busy="busy" @changed="load(true)" />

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

          <!-- ═════ PHÂN CẢNH (Sự kiện, PR) -->
          <SceneBoard v-else-if="tab === 'scenes'" ref="board" :slug="slug" :busy="busy" :bust="bust" @changed="load(true)" />

          <!-- ═════ KỊCH BẢN VÀ GIỌNG -->
          <template v-else-if="tab === 'script'">
            <section class="mds-card p-4">
              <div class="mb-2 flex items-center justify-between gap-3">
                <h2 class="text-[16px] font-semibold">Giọng đọc của phim</h2>
                <MTag v-if="voiceDirty" size="sm" color="warning">Chưa lưu</MTag>
              </div>
              <MRadioGroup v-model="srcPick" :options="srcOptions" class="mb-3" />
              <div v-if="srcPick === 'oneai'" data-section="oneai-voice">
                <p>Phim đang dùng giọng AMIS OneAI: <b>{{ film.oneaiVoice?.name ?? 'chưa chọn giọng' }}</b>. Đổi sang giọng OneAI khác ở <a :href="`#/phim/${slug}/sua`" class="text-[var(--mds-text-link-brand)] hover:underline">Sửa thông tin phim › Giọng đọc</a>.</p>
                <div v-if="film.oneaiVoice" class="mt-2">
                  <SampleButton :voice-id="`oneai:${film.oneaiVoice.id}`" />
                  <SampleHint :voice-id="`oneai:${film.oneaiVoice.id}`" />
                </div>
                <p class="mt-1 text-[var(--mds-text-secondary)]">Sửa lời rồi dựng lại thì ứng dụng chuyển đổi lại cả kịch bản (tính credit OneAI); kịch bản không đổi thì dùng lại bản đã tạo. Muốn chuyển về giọng máy: chọn "Giọng máy VieNeu" ở trên rồi bấm Lưu.</p>
              </div>
              <template v-else-if="srcPick === 'vieneu'">
                <div class="flex flex-wrap items-end gap-3">
                  <div class="w-[420px]">
                    <label class="field-label">Giọng VieNeu</label>
                    <MCombobox v-model="voicePick" :options="voiceOptions" />
                  </div>
                  <SampleButton :voice-id="sampleId" />
                  <span class="flex-1" />
                  <MButton v-if="voiceDirty" variant="secondary" :disabled="savingVoice" @click="resetVoice">Hủy</MButton>
                  <MButton variant="primary" :disabled="!voiceDirty || busy" :loading="savingVoice" @click="saveVoice()">
                    <template #icon><MIcon name="device-floppy" :size="16" /></template>
                    Lưu
                  </MButton>
                </div>
                <SampleHint :voice-id="sampleId" />
                <p v-if="film.voiceSource === 'upload'" class="mt-2 text-[var(--mds-text-secondary)]">Phim đang dùng voice thu sẵn. Chọn giọng VieNeu rồi bấm Lưu để chuyển lại; file thu vẫn được giữ.</p>
                <p v-else-if="film.voiceSource === 'oneai'" class="mt-2 text-[var(--mds-text-secondary)]">Phim đang dùng giọng AMIS OneAI ({{ film.oneaiVoice?.name ?? 'chưa chọn giọng' }}). Bấm Lưu để chuyển phim về giọng VieNeu đang chọn; bấm Hủy để giữ giọng OneAI.</p>
              </template>
              <VoiceUploadPanel v-else ref="uploadPanel" :slug="slug" :detail="d" :busy="busy" @update:detail="(x) => setDetail(x, { lines: linesDirty, pron: pronDirty })" @apply="savedUpload" />
            </section>

            <section class="mds-card p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h2 class="text-[16px] font-semibold">Lời thoại ({{ draft.length }} câu)</h2>
                  <p class="text-[var(--mds-text-secondary)]">Sửa chữ từng câu; "Cách đọc" dùng khi giọng đọc sai một từ trong riêng câu đó.</p>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <MButton v-if="!scenes" variant="ai" :disabled="busy || linesDirty" :loading="running === 'script'" @click="genScript(film.helpUrl || (feature && film.featureNote) ? 'help' : 'auto')">
                    <template #icon><MIcon name="sparkles" :size="16" /></template>
                    {{ draft.length ? 'AI viết lại kịch bản' : 'AI viết kịch bản' }}
                  </MButton>
                  <template v-if="linesDirty">
                    <MButton variant="secondary" :disabled="!!savingScript" @click="resetLines">Hủy tất cả</MButton>
                    <MButton variant="primary" :loading="savingScript === 'lines'" :disabled="!!savingScript" @click="saveLines()">
                      <template #icon><MIcon name="device-floppy" :size="16" /></template>
                      Lưu tất cả
                    </MButton>
                  </template>
                </div>
              </div>
              <div v-if="linesDirty" class="mb-3 flex items-center gap-2 rounded-lg bg-[var(--mds-warning-soft)] px-3 py-2">
                <MIcon name="alert-triangle" :size="16" class="shrink-0 text-[var(--mds-warning)]" />
                <span>{{ dirtyLines ? `${dirtyLines} câu đã sửa chưa lưu: bấm Lưu ngay dưới câu đó, hoặc Lưu tất cả.` : 'Đã xoá câu, chưa lưu: bấm Lưu tất cả.' }}{{ structural ? ' Đã thêm/bớt câu: sau khi lưu, AI cần lập lại kế hoạch hình cho khớp.' : '' }}</span>
              </div>

              <MEmptyState v-if="!draft.length" type="initial" title="Chưa có kịch bản" :description="scenes ? 'Lời đọc có cùng lúc với bảng phân cảnh: bấm Dựng phim.' : 'Bấm AI viết kịch bản (dùng kịch bản TW đã dán/tải lên, trang help và video), hoặc bấm Dựng phim để làm cả quy trình.'" />

              <div v-else class="flex flex-col">
                <div v-for="(l, i) in draft" :key="l.id" class="group flex gap-3 border-t border-[var(--mds-border-light)] py-3 first:border-t-0" :class="lineDirty(l) && 'line-dirty'">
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
                    <div v-if="lineDirty(l)" class="mt-2 flex items-center justify-end gap-2">
                      <MTag size="sm" color="warning">{{ savedById.has(l.id) ? 'Chưa lưu' : 'Câu mới, chưa lưu' }}</MTag>
                      <MButton variant="secondary" :disabled="!!savingScript" @click="resetLine(i)">Hủy</MButton>
                      <MButton variant="primary" :loading="savingScript === `line:${l.id}`" :disabled="!!savingScript" @click="saveLine(i)">
                        <template #icon><MIcon name="device-floppy" :size="16" /></template>
                        Lưu
                      </MButton>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-start gap-1 pt-1">
                    <MTooltip :content="l.duration ? `Nghe câu này (${l.duration.toFixed(1)} giây)` : 'Chưa có lời đọc'">
                      <MButton variant="icon" :disabled="!l.duration" :aria-label="`Nghe câu ${l.id}`" @click="playLine(l)"><MIcon :name="playing === l.id ? 'player-pause' : 'player-play'" :size="16" /></MButton>
                    </MTooltip>
                    <MTooltip v-if="!scenes" content="Thêm câu phía dưới"><MButton variant="icon" aria-label="Thêm câu" @click="addAfter(i)"><MIcon name="plus" :size="16" /></MButton></MTooltip>
                    <MTooltip v-if="!scenes" content="Xoá câu"><MButton variant="icon" aria-label="Xoá câu" @click="removeLine(i)"><MIcon name="trash" :size="16" /></MButton></MTooltip>
                  </div>
                </div>
              </div>
            </section>

            <section class="mds-card p-4">
              <div class="flex items-center justify-between gap-3">
                <h2 class="text-[16px] font-semibold">Cách đọc riêng của phim</h2>
                <div v-if="pronDirty" class="flex shrink-0 items-center gap-2">
                  <MTag size="sm" color="warning">Chưa lưu</MTag>
                  <MButton variant="secondary" :disabled="!!savingScript" @click="resetPron">Hủy</MButton>
                  <MButton variant="primary" :loading="savingScript === 'pron'" :disabled="!!savingScript" @click="savePron()">
                    <template #icon><MIcon name="device-floppy" :size="16" /></template>
                    Lưu
                  </MButton>
                </div>
              </div>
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
              <p v-if="scenes" class="mb-3 text-[var(--mds-text-secondary)]">Góp ý cho cả phim hoặc nhiều cảnh: "Cả phim tông ấm hơn", "Cảnh c4 và c5 đổi sang quay cận", "Dùng mascot đính kèm cho mọi cảnh có trợ lý". Chỉ một cảnh thì bấm "Góp ý cảnh này" ở tab Phân cảnh. Cảnh không nhắc tới được giữ nguyên.</p>
              <p v-else class="mb-3 text-[var(--mds-text-secondary)]">Viết như góp ý cho người dựng: "Câu s4 zoom to quá", "Che thêm email ở giây 1:12", "Đổi câu mở đầu thành …", "Hiện ảnh mascot đính kèm ở góc phải khi đọc câu s2". AI sửa kế hoạch hình/lời thoại rồi dựng lại; bản mới hiện ở tab Phim (bản cũ vẫn giữ trong danh sách bản đã dựng).</p>
              <MTextarea id="fix-note" v-model="note" :rows="5" :maxlength="4000" placeholder="Nhập góp ý…" />
              <FixAttachments v-if="d.hasStoryboard" ref="attachBox" v-model="replaces" class="mt-3" :slug="slug" :detail="d" :busy="busy" @update:draft="(x) => { d.attachDraft = x; }" />
              <div class="mt-3 flex justify-end">
                <MButton variant="ai" :disabled="!note.trim() || busy || !d.hasStoryboard || attachBox?.busyUpload" :loading="running === 'fix'" @click="sendFix">
                  <template #icon><MIcon name="wand" :size="16" /></template>
                  Gửi AI sửa và dựng lại
                </MButton>
              </div>
              <p v-if="!d.hasStoryboard" class="field-hint">Phim cần dựng xong một lần trước khi góp ý.</p>
            </section>
            <FeedbackHistory v-if="d.feedback?.length" :items="d.feedback" @view-version="viewFromFeedback" @reuse="reuseNote" />
          </template>

          <!-- ═════ XUẤT BẢN -->
          <template v-else-if="tab === 'publish'">
            <section class="mds-card p-4">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h2 class="flex items-center gap-2 text-[16px] font-semibold"><MIcon name="brand-google-drive" :size="20" />Google Drive</h2>
                  <p class="mt-1 text-[var(--mds-text-secondary)]">Dựng xong ứng dụng tự đẩy file phim (và phụ đề nếu có) lên Drive chung của TW, thư mục TW Film Agent / {{ film.tw || 'Chưa ghi TW' }} / {{ film.title }}, rồi ghi vào Sheet tổng hợp. Đẩy lại sẽ thay file cũ, giữ nguyên link.</p>
                  <p v-if="pub.drive" class="mt-2">
                    Đã đẩy {{ fmtDate(pub.drive.uploadedAt) }} ·
                    <a :href="pub.drive.link || pub.drive.mp4?.link" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">Mở trên Drive</a>
                    <MTag v-if="pub.drive.stale" size="sm" color="warning" class="ml-2">Phim đã dựng lại, chưa đẩy bản mới</MTag>
                  </p>
                  <p v-if="pub.sheet?.ok" class="mt-1">
                    Sheet tổng hợp: {{ pub.sheet.times > 1 ? `đã cập nhật (lần đăng thứ ${pub.sheet.times})` : 'đã ghi' }} ·
                    <a :href="pub.sheet.link" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">Mở Sheet</a>
                  </p>
                  <p v-else-if="pub.sheet" class="mt-1 text-[var(--mds-warning)]">Chưa ghi được Sheet tổng hợp: {{ pub.sheet.error }} Bấm "Đẩy lại" để thử lại.</p>
                  <p v-if="!conn.drive" class="mt-2 text-[var(--mds-danger)]">Chưa kết nối Google Drive chung của TW (Thiết lập › Kết nối): chưa dựng và chưa đẩy được phim.</p>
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
                <p class="mt-2">Đã đẩy {{ fmtDate(pub.youtube.uploadedAt) }}<template v-if="pub.youtube.channel"> lên kênh {{ pub.youtube.channel }}</template><template v-if="pub.youtube.playlists?.length"> · playlist: {{ pub.youtube.playlists.map((p) => p.title).join(', ') }}</template> · <a :href="pub.youtube.link" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">{{ pub.youtube.link }}</a>
                  <MTag size="sm" class="ml-2">{{ store.meta?.ytPrivacy?.[pub.youtube.privacy] ?? pub.youtube.privacy }}</MTag>
                </p>
                <p v-if="pub.youtube.warning" class="mt-1 text-[var(--mds-warning)]">{{ pub.youtube.warning }}</p>
                <p v-if="pub.youtube.previous?.length" class="mt-1 text-[var(--mds-text-secondary)]">Bản đẩy trước:
                  <template v-for="(p, i) in pub.youtube.previous" :key="p.id"><span v-if="i">, </span><a :href="p.link" target="_blank" rel="noopener" class="hover:underline">{{ p.link }}</a></template>
                </p>
              </template>
              <div class="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                <div v-if="store.meta?.ytChannels?.length || ytForm.channelId" class="col-span-2">
                  <YoutubeTarget v-model:channel-id="ytForm.channelId" v-model:channel-name="ytForm.channel" v-model:playlists="ytForm.playlists" :channels="store.meta?.ytChannels ?? []" :default-id="store.meta?.ytDefault ?? ''" />
                </div>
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

    </template>

    <MDialog :model-value="!!askUnsaved" type="confirm" title="Còn thay đổi chưa lưu" confirm-text="Lưu tất cả rồi dựng" width="520px"
      @update:model-value="(x) => { if (!x && !savingAll) askUnsaved = null; }" @confirm="saveAllAndRun">
      <p>Các phần sau đang sửa dở, chưa lưu: <b>{{ unsaved.join(', ') }}</b>.</p>
      <p class="mt-2">Phim chỉ dựng theo những gì đã lưu. Bấm "Lưu tất cả rồi dựng" để lưu các phần này rồi chạy, hoặc Hủy để xem lại trước.</p>
    </MDialog>

    <MDialog v-model="confirmDel" type="danger" title="Xoá phim?" confirm-text="Xoá" @confirm="removeFilm">
      Phim "{{ film?.title }}" sẽ được chuyển vào thùng rác của ứng dụng. File phim đã xuất, bản trên Drive/Vimeo vẫn giữ nguyên.
    </MDialog>
  </div>
</template>

<style scoped>
/* câu đã sửa chưa lưu: vạch cam bên trái để TW nhìn ra ngay câu nào còn dở */
.line-dirty { box-shadow: inset 3px 0 0 var(--mds-warning); padding-left: 10px; }
</style>
