<script setup>
// Màn hình Thêm/Sửa phim. Lưu/Hủy ghim cuối form, nút Primary "Lưu và dựng phim" ngoài cùng bên phải (MDS).
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch, nextTick } from 'vue';
import MButton from '../components/mds/MButton.vue';
import MIcon from '../components/mds/MIcon.vue';
import MInput from '../components/mds/MInput.vue';
import MTextarea from '../components/mds/MTextarea.vue';
import MCombobox from '../components/mds/MCombobox.vue';
import MSelect from '../components/mds/MSelect.vue';
import MRadioGroup from '../components/mds/MRadioGroup.vue';
import MSwitch from '../components/mds/MSwitch.vue';
import MTabs from '../components/mds/MTabs.vue';
import MUpload from '../components/mds/MUpload.vue';
import MTag from '../components/mds/MTag.vue';
import MSpinner from '../components/mds/MSpinner.vue';
import MTooltip from '../components/mds/MTooltip.vue';
import { useFormValidation, rules } from '../components/mds/useFormValidation.js';
import { useToast } from '../components/mds/toast.js';
import { get, post, put, del, upload, fmtBytes, fmtDate } from '../lib/api.js';
import { store, loadMeta } from '../lib/store.js';
import { GENDER } from '../lib/labels.js';
import SampleButton from '../components/SampleButton.vue';
import SampleHint from '../components/SampleHint.vue';
import { sheetNames, sheetKey, splitSheets } from '../../../tools/xlsx.mjs';
import { MASKS, maskDefault, maskOf } from '../../../tools/mask.mjs';
import { KINDS, kindOf, publishTitles } from '../../../tools/kinds.mjs';
import { MAX_SOURCES, sourcesOf } from '../../../tools/sources.mjs';
import YoutubeTarget from '../components/YoutubeTarget.vue';
import { scan as adScan, TYPE_LABEL as AD_LABEL } from '../../../tools/ad-rules.mjs';
import MCheckbox from '../components/mds/MCheckbox.vue';
import MDialog from '../components/mds/MDialog.vue';

const props = defineProps({ slug: { type: String, default: null } });
const toast = useToast();
const createdSlug = ref(null); // phim mới vừa được lưu khi bấm "Sinh kịch bản" — vẫn ở lại form
const slugNow = computed(() => props.slug || createdSlug.value);
const isNew = computed(() => !slugNow.value);
const loading = ref(!isNew.value);
const saving = ref('');
// thumbMode: intro (khung tiêu đề ở intro) | frame (giây thumbAt) | upload | none — xem tools/thumb.mjs
const PUBLISH0 = { drive: false, vimeo: false, vimeoTitle: '', vimeoDescription: '', vimeoPrivacy: '', youtube: false, youtubeTitle: '', youtubeDescription: '', youtubePrivacy: '', youtubeChannelId: '', youtubeChannel: '', youtubePlaylists: [], thumbMode: 'intro', thumbAt: 3, autoDescribe: true };

const CREATIVE0 = { style: '', links: '', music: 'oneai', cap: 2000, aiLabel: false };

const form = reactive({
  kind: 'hdsd', // loại phim: chọn khi tạo, không đổi sau đó (tools/kinds.mjs) — mỗi loại một nhánh pipeline
  featureNote: '', // phim tính năng mới: release note / mô tả tính năng cho AI viết lời
  tw: '', // Beta 22/12: TW thực hiện (bắt buộc) — thư mục Drive chung + dòng Sheet tổng hợp
  voiceSource: 'vieneu', // Beta 22/12: 'vieneu' | 'upload' (voice thu sẵn, tải ngay trên form) | 'oneai' (AMIS OneAI)
  oneaiVoice: null, // { id, name, group: oneai|google|clone, type }
  aiNote: '', // Beta 22/12: yêu cầu/góp ý cho AI ngay từ lần dựng đầu (tools/feedback.mjs aiNotePrompt)
  appUrl: '', // trang bắt đầu cho nguồn "AI quay" (tools/steps/quay.mjs)
  sources: [{ id: 1, tab: 'upload', path: '', file: '', part: '' }], // nguồn phim, ghép theo thứ tự (tools/sources.mjs)
  product: '', title: '', scriptPath: '', scriptFile: '', scriptSheet: '', helpUrl: '', size: 'fhd', scriptText: '', logoUrl: '', voice: 'nu',
  options: { dataTag: true, subtitles: 'none', music: false, musicVolume: 0.08, backdrop: 'light', mask: { ...maskDefault('hdsd') } },
  creative: { ...CREATIVE0 }, // Beta 29/12: phim Sự kiện, PR — phong cách, link tư liệu, nhạc, trần credit OneAI (tools/films.mjs)
  publish: { ...PUBLISH0 },
});
const K = computed(() => kindOf(form));
const aiNoteHint = computed(() => (scenes.value
  ? 'Ví dụ:\n- Nhân vật chính là một kế toán nữ trẻ, xuất hiện từ đầu tới cuối phim\n- Cảnh mở đầu theo kiểu phim khoa học viễn tưởng, tông xanh đậm\n- Cảnh 5 dùng đúng màn hình trong link Figma'
  : feature.value
  ? 'Ví dụ:\n- Nhấn mạnh lợi ích tiết kiệm thời gian cho kế toán\n- Giọng gần gũi, câu ngắn; cả phim khoảng 2 phút\n- Thẻ tiêu đề dùng đúng tên tính năng trong release note'
  : 'Ví dụ:\n- Câu ngắn, thân thiện; cả phim khoảng 2 phút\n- Bước chọn kỳ báo cáo cần phóng to và tô sáng rõ\n- Không nhắc tới menu Thiết lập')); // gợi ý theo loại phim
const feature = computed(() => K.value.id === 'tinh-nang');
const scenes = computed(() => K.value.scenes === true); // Sự kiện, PR: dựng theo bảng phân cảnh, tư liệu không bắt buộc
const adStrict = computed(() => K.value.adBlock === true); // vi phạm quy định quảng cáo thì không dựng
const styleOptions = computed(() => (K.value.styles ?? []).map((s) => ({ value: s.id, label: `${s.label}: ${s.desc}` })));
const musicOptions = [{ value: 'oneai', label: 'OneAI tạo theo không khí phim' }, { value: 'file', label: 'File nhạc của TW' }, { value: 'none', label: 'Không nhạc nền' }];
const kindOptions = Object.values(KINDS).map((k) => ({ value: k.id, label: `${k.label} — ${k.desc}` }));
// phim mới đổi loại: lấy mặc định của loại đó (che thông tin, nhạc nền); tab kịch bản "help" đổi tên theo loại
watch(() => form.kind, (k, old) => {
  if (!isNew.value || k === old) return;
  form.options.mask = { ...maskDefault(k) };
  if (!KINDS[k].music || KINDS[k].scenes) form.options.music = false;
  form.creative = { ...CREATIVE0, style: KINDS[k].styles?.[0]?.id ?? '' };
});
const detail = ref(null);
const isLink = (v) => /^https?:/i.test(String(v ?? '').trim());
// link Drive phải trỏ tới một thư mục hoặc một file (giống tools/web/drive.mjs parseLink)
const driveIdLink = (v) => /\/folders\/[\w-]{10,}|\/file\/d\/[\w-]{10,}|\/(document|presentation|spreadsheets)\/d\/[\w-]{10,}|[?&]id=[\w-]{10,}/.test(v);
const pathRule = (v) => {
  if (!v) return '';
  if (/^https?:\/\/(drive|docs)\.google\.com\//i.test(v)) return driveIdLink(v) ? '' : 'Link Google Drive chưa đúng: dán link thư mục (…/drive/folders/…) hoặc link file (…/file/d/…) lấy từ nút Chia sẻ › Sao chép đường liên kết';
  return /^[a-zA-Z]:[\\/]|^\\\\|^\//.test(v) ? '' : 'Nhập đường dẫn đầy đủ (ví dụ D:\\Quay\\Phim1) hoặc link Google Drive';
};
// tên file: chỉ tên (có thể nhiều, cách nhau bằng ;), không ghi ổ đĩa hay ".."
const namesRule = (v) => (String(v ?? '').split(/[;\n]+/).some((n) => /^[a-zA-Z]:|^[\\/]|(^|[\\/])\.\.([\\/]|$)/.test(n.trim())) ? 'Chỉ ghi tên file (ví dụ buoc1.mp4); đường dẫn thư mục nhập ở ô bên cạnh' : '');
const { errors, validate, validateField } = useFormValidation({
  title: [rules.required('Nhập tên phim'), rules.maxLength(150)],
  tw: [rules.required('Chọn hoặc gõ tên TW thực hiện phim'), rules.maxLength(80)],
  scriptPath: [pathRule],
  scriptFile: [namesRule],
  helpUrl: [(v) => (!v || /^https?:\/\/\S+$/i.test(v) ? '' : 'Link trang help phải bắt đầu bằng http:// hoặc https://')],
  appUrl: [(v) => (!auto.value ? '' : !v ? 'Nhập link phần mềm để AI mở và quay' : /^https?:\/\/\S+$/i.test(v) ? '' : 'Link phần mềm phải bắt đầu bằng http:// hoặc https://')],
  featureNote: [rules.maxLength(20000)],
  aiNote: [rules.maxLength(20000)],
});

const meta = computed(() => store.meta);
const productOptions = computed(() => (meta.value?.products ?? []).map((p) => ({ label: p.name, value: p.name })));
const productFile = computed(() => meta.value?.products?.find((p) => p.name === form.product)?.file ?? null);
const sizeOptions = computed(() => Object.entries(meta.value?.sizes ?? {}).map(([value, label]) => ({ value, label })));
const privacyOptions = computed(() => [{ value: '', label: 'Theo thiết lập chung' }, ...Object.entries(meta.value?.privacy ?? {}).map(([value, label]) => ({ value, label }))]);
const ytPrivacyOptions = computed(() => [{ value: '', label: 'Theo thiết lập chung' }, ...Object.entries(meta.value?.ytPrivacy ?? {}).map(([value, label]) => ({ value, label }))]);
const subtitleOptions = [
  { value: 'none', label: 'Không có phụ đề' },
  { value: 'srt', label: 'Xuất file phụ đề .srt kèm phim' },
  { value: 'burn', label: 'In phụ đề lên hình' },
];
// nền phía sau thẻ tóm tắt / các bước / lưu ý (khớp BACKDROP trong remotion/Tutorial.tsx và BACKDROPS trong tools/films.mjs)
const backdropOptions = [
  { value: 'light', label: 'Phủ trắng nhẹ, vẫn thấy rõ giao diện (mặc định)' },
  { value: 'none', label: 'Không phủ, giữ nguyên giao diện' },
  { value: 'strong', label: 'Phủ đậm và làm nhoè giao diện' },
];
const volumeOptions = [0.04, 0.06, 0.08, 0.12, 0.18, 0.25].map((v) => ({ value: v, label: `${Math.round(v * 100)}%${v === 0.08 ? ' (mặc định)' : ''}` }));

// giọng: Nữ/Nam mặc định hoặc chọn giọng cụ thể (giọng VieNeu có sẵn + giọng đã clone)
const voiceMode = ref('nu');
const voicePick = ref(null);
watch(voiceMode, (m) => { if (m !== 'other') form.voice = m; else if (voicePick.value) form.voice = voicePick.value; });
watch(voicePick, (v) => { if (voiceMode.value === 'other' && v) form.voice = v; });
const voiceOptions = computed(() => (meta.value?.voices ?? []).map((v) => ({
  value: v.id,
  label: `${v.kind === 'clone' ? '★ ' : ''}${v.name} — ${GENDER[v.gender] ?? ''}, ${meta.value.regions?.[v.region] ?? ''}${v.style ? `, ${v.style}` : ''}${v.kind === 'clone' ? ' (giọng clone)' : ''}`,
})));
const defaultName = (g) => meta.value?.voices?.find((v) => v.id === meta.value?.defaults?.[g])?.name ?? '';
const voiceModes = computed(() => [
  { value: 'nu', label: `Giọng nữ (${defaultName('nu')})` },
  { value: 'nam', label: `Giọng nam (${defaultName('nam')})` },
  { value: 'other', label: 'Chọn giọng khác' },
]);
const sampleId = computed(() => meta.value?.defaults?.[form.voice] ?? form.voice);

// Beta 22/12 — nguồn lời đọc ngay trên form: VieNeu (máy đọc) hoặc voice TW thu sẵn (cắt theo câu kịch bản, steps/voice-upload.mjs)
const voiceSources = [
  { value: 'vieneu', label: 'Máy đọc (VieNeu)' },
  { value: 'upload', label: 'Voice thu sẵn (tải file lên)' },
  { value: 'oneai', label: 'Giọng AMIS OneAI (đăng nhập tài khoản MISA)' },
];
// Beta 22/12 — giọng OneAI: 3 nhóm như trang OneAI (giọng OneAI / Google / giọng clone của tài khoản)
const oneai = ref({ voices: [], groups: {}, at: null });
const oneaiGroup = ref('all');
const oneaiBusy = ref('');
// cùng thứ tự tab như bảng "Chọn giọng đọc" của OneAI: Tất cả · Giọng của tôi (clone) · Giọng Google · Giọng OneAI
const ONEAI_TABS = { all: 'Tất cả', clone: 'Giọng của tôi', google: 'Giọng Google', oneai: 'Giọng OneAI' };
const oneaiTabs = computed(() => Object.entries(ONEAI_TABS).map(([k, label]) => ({ key: k, label: `${label} (${k === 'all' ? oneai.value.voices.length : oneai.value.voices.filter((v) => v.group === k).length})` })));
const oneaiOptions = computed(() => oneai.value.voices.filter((v) => oneaiGroup.value === 'all' || v.group === oneaiGroup.value).map((v) => ({ value: v.id, disabled: !!v.pending, label: [oneaiGroup.value === 'all' ? `[${ONEAI_TABS[v.group]}]` : '', v.name, v.desc ? `— ${v.desc}` : ''].filter(Boolean).join(' ') })));
const oneaiPick = computed({
  get: () => form.oneaiVoice?.id ?? null,
  set: (id) => { const v = oneai.value.voices.find((x) => x.id === id); form.oneaiVoice = v ? { id: v.id, name: v.name, group: v.group, type: v.type } : null; },
});
async function loadOneai(fresh = false) {
  if (fresh) oneaiBusy.value = 'list';
  try {
    oneai.value = await get(`/api/oneai/voices${fresh ? '?fresh=1' : ''}`);
    if (fresh) toast.success(`Đã lấy ${oneai.value.voices.length} giọng từ OneAI.`);
  } catch (e) { if (fresh) toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); } finally { oneaiBusy.value = ''; }
}
async function openOneai() {
  oneaiBusy.value = 'login';
  try {
    const r = await post('/api/oneai/login', {});
    toast.success(r.reused ? 'Chrome OneAI đang mở sẵn trên máy chạy ứng dụng: xem cửa sổ Chrome OneAI (trang tạo voice). Đăng nhập xong thì bấm "Lấy danh sách giọng".'
      : 'Đã mở trang tạo voice OneAI trong cửa sổ Chrome OneAI. Đăng nhập tài khoản MISA ở cửa sổ đó, rồi bấm "Lấy danh sách giọng".');
  }
  catch (e) { toast.error(e.message); } finally { oneaiBusy.value = ''; }
}
watch(() => form.voiceSource, (s) => { if (s === 'oneai' && !oneai.value.at) loadOneai(); });
// file voice thu sẵn chọn trên form, gửi sau khi lưu (POST /voice-upload). Khai báo TRƯỚC watch bên dưới: watch đọc biến này ngay khi tạo
const pendingVoice = ref(null);
const uploadingList = ref([]); // file đang gửi lên: [{id, kind, name, size, status, progress, errorMessage}]
const voiceErr = ref('');
// file đang gửi / gửi lỗi hiện đúng trạng thái (không hiện dấu tích xanh cho file máy chủ đã từ chối)
const voiceItems = computed(() => (uploadingList.value.some((x) => x.kind === 'voice') ? uploadingList.value.filter((x) => x.kind === 'voice')
  : pendingVoice.value ? [{ id: 'v', name: pendingVoice.value.name, size: pendingVoice.value.size, status: 'done' }]
  : detail.value?.voiceUpload ? [{ id: 'v0', name: detail.value.voiceUpload.name, size: detail.value.voiceUpload.size ?? 0, status: 'done' }] : []));
/** voice thu sẵn cắt theo câu kịch bản → cần kịch bản TW (đúng lời đã thu) hoặc phim đã có kịch bản */
// File kịch bản để chung thư mục / link Drive với bản quay cũng tính (form hướng dẫn cách này), nên có đường dẫn nguồn là cho qua
const hasTwScript = () => !!(form.scriptText.trim() || form.scriptPath.trim() || form.scriptFile.trim() || pendingScripts.value.length || uploadedScripts.value.length || detail.value?.lines?.length
  || firstPath.value);
function voiceError() {
  voiceErr.value = '';
  if (form.voiceSource === 'oneai') { if (!form.oneaiVoice) voiceErr.value = 'Chọn giọng OneAI (bấm "Lấy danh sách giọng" nếu danh sách trống).'; return !!voiceErr.value; }
  if (form.voiceSource !== 'upload') return false;
  if (!pendingVoice.value && !detail.value?.voiceUpload) voiceErr.value = 'Chọn file voice thu sẵn (mp3, wav, m4a…), hoặc chuyển về Máy đọc (VieNeu).';
  else if (!hasTwScript()) voiceErr.value = 'Voice thu sẵn cần kịch bản đúng như lời đã thu: dán kịch bản, tải file hoặc nhập đường dẫn ở mục Kịch bản (hoặc để file kịch bản chung thư mục với bản quay).';
  return !!voiceErr.value;
}
watch(() => [form.voiceSource, pendingVoice.value], () => { if (voiceErr.value) voiceError(); });
const pickVoice = (files) => { pendingVoice.value = files[0]; voiceErr.value = ''; uploadingList.value = uploadingList.value.filter((x) => x.kind !== 'voice'); };
// bỏ file vừa chọn; file đã tải lên từ trước thì giữ (thay bằng cách chọn file khác, hoặc đổi nguồn lời đọc rồi Lưu)
function removeVoice() {
  if (pendingVoice.value) { pendingVoice.value = null; uploadingList.value = uploadingList.value.filter((x) => x.kind !== 'voice'); }
  else toast.info('File voice này đã tải lên phim. Muốn thay: chọn file khác. Muốn bỏ: chuyển "Lời đọc lấy từ" sang Máy đọc (VieNeu) hoặc giọng OneAI rồi Lưu.');
}

// ───── nguồn phim: một hay nhiều thẻ nguồn, ghép từ trên xuống. Mỗi thẻ: AI quay | tải video lên | đường dẫn | link Drive
// (đường dẫn máy và link Drive cùng ghi vào ô path của thẻ). Mỗi phim tối đa một thẻ AI quay và một thẻ tải lên.
const card = (tab, more = {}) => ({ id: 1 + Math.max(0, ...form.sources.map((c) => c.id)), tab, path: '', file: '', part: '', ...more });
const auto = computed(() => form.sources.some((c) => c.tab === 'auto'));
const mixed = computed(() => auto.value && form.sources.length > 1);
const isPathCard = (c) => c.tab === 'path' || c.tab === 'drive';
const firstPath = computed(() => form.sources.find((c) => isPathCard(c) && c.path.trim())?.path.trim() ?? '');
const hasUploadCard = computed(() => form.sources.some((c) => c.tab === 'upload'));
const uploadLabel = computed(() => (K.value.images ? 'Tải video, ảnh lên' : 'Tải video lên'));
const tabsOf = (c) => [
  { key: 'upload', label: uploadLabel.value }, { key: 'path', label: 'Đường dẫn trên máy' }, { key: 'drive', label: 'Link Google Drive' }, { key: 'auto', label: 'AI quay trên phần mềm (thử nghiệm)' },
].filter((t) => t.key === c.tab || !['auto', 'upload'].includes(t.key) || !form.sources.some((x) => x.tab === t.key));
function addSource() {
  form.sources.push(card(hasUploadCard.value ? 'path' : 'upload'));
  nextTick(() => document.querySelector(`[data-source="${form.sources.at(-1).id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
function moveSource(i, d) {
  const [c] = form.sources.splice(i, 1);
  form.sources.splice(i + d, 0, c);
}
const videoCount = computed(() => uploadedVideos.value.length + pendingSources.value.length);
// thẻ đang giữ video tải lên: xoá video trước rồi mới xoá thẻ (không xoá ngầm file của TW)
const keepCard = (c) => c.tab === 'upload' && videoCount.value > 0;
const removeSource = (i) => { if (form.sources.length > 1 && !keepCard(form.sources[i])) form.sources.splice(i, 1); };
// dán nhầm link vào ô đường dẫn (hoặc ngược lại): chuyển sang đúng tab, giữ con trỏ trong ô.
// Chỉ chuyển khi đã rõ loại (https:// hoặc D:\…), để gõ tay từng ký tự không bị nhảy tab.
function setPath(c, v) {
  c.path = v ?? '';
  const to = c.tab === 'path' && /^https?:\/\//i.test(c.path) ? 'drive' : c.tab === 'drive' && /^[a-zA-Z]:[\\/]|^\\\\/.test(c.path) ? 'path' : null;
  if (!to) return;
  c.tab = to;
  nextTick(() => { const i = document.querySelector(`[data-source="${c.id}"] [data-field="sourcePath"] input`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } });
}
const shownPath = (c) => (isLink(c.path) === (c.tab === 'drive') ? c.path : '');
const driveFileLink = (c) => c.tab === 'drive' && isLink(c.path) && /\/file\/d\/|\/(document|presentation|spreadsheets)\/d\/|[?&]id=/.test(c.path);
const sourceErrors = ref({}); // { [id]: { path, file, part } }
function sourceError() {
  const out = {};
  for (const c of form.sources) {
    const e = {};
    if (isPathCard(c)) {
      e.path = pathRule(c.path.trim()) || (!c.path.trim() && form.sources.length > 1 ? 'Nhập đường dẫn hoặc link, hoặc xoá nguồn này' : '');
      e.file = namesRule(c.file);
    }
    if (c.tab === 'upload' && form.sources.length > 1 && !videoCount.value) e.upload = 'Tải video vào nguồn này, hoặc xoá nguồn này';
    if (c.tab === 'auto' && mixed.value && !c.part.trim()) e.part = 'Ghi phần AI cần quay, để AI không quay lại đoạn đã có video';
    if (Object.values(e).some(Boolean)) out[c.id] = e;
  }
  sourceErrors.value = out;
  return Object.keys(out).length > 0;
}
const toSource = (c) => (c.tab === 'auto' ? { type: 'auto', part: c.part } : c.tab === 'upload' ? { type: 'upload' } : { type: 'path', path: c.path.trim(), file: driveFileLink(c) ? '' : c.file });
/** phim đã lưu → thẻ nguồn (phim cũ một nguồn đọc qua sourcesOf); thẻ tải lên rỗng cạnh nguồn khác thì bỏ cho gọn */
function cardsOf(f, uploaded) {
  let list = sourcesOf(f);
  if (list.length > 1 && !uploaded) list = list.filter((x) => x.type !== 'upload');
  return list.map((x, i) => ({ id: i + 1, tab: x.type === 'path' ? (isLink(x.path) ? 'drive' : 'path') : x.type, path: x.path ?? '', file: x.file ?? '', part: x.part ?? '' }));
}

// kịch bản
const scriptTab = ref('paste');
const scriptTabs = computed(() => [{ key: 'paste', label: 'Dán kịch bản' }, { key: 'file', label: 'Tải file kịch bản' }, { key: 'path', label: 'Đường dẫn trên máy' }, { key: 'help', label: feature.value ? 'AI viết từ release note, trang help' : 'Sinh từ trang help' }].filter((t) => t.key !== 'help' || !scenes.value));
const pendingScripts = ref([]); // File chờ tải lên (phim mới)
const pendingSources = ref([]);
const pendingLogo = ref(null);
const pendingMusic = ref(null);

const uploads = computed(() => detail.value?.uploads ?? []);
const isScriptFile = (n) => /\.(xlsx|docx|txt|md|csv|srt|pdf)$/i.test(n);
// phim tính năng mới: nguồn hình nhận cả ảnh chụp màn hình (kể cả ảnh xuất từ Figma), ghép thành đoạn hình tĩnh
const sourceAccept = computed(() => (K.value.images ? `video/*,.mp4,.mov,.mkv,.webm,.png,.jpg,.jpeg,.webp${scenes.value ? ',.zip' : ''}` : 'video/*,.mp4,.mov,.mkv,.webm'));
const uploadedScripts = computed(() => uploads.value.filter(isScriptFile));
const uploadedVideos = computed(() => uploads.value.filter((n) => !isScriptFile(n)));
const scriptItems = computed(() => [
  ...uploadedScripts.value.map((n) => ({ id: `u:${n}`, name: n, size: 0, status: 'done' })),
  ...pendingScripts.value.map((f, i) => ({ id: `p:${i}`, name: f.name, size: f.size, status: 'done' })),
  ...uploadingList.value.filter((x) => x.kind === 'script'),
]);
const videoItems = computed(() => [
  ...uploadedVideos.value.map((n) => ({ id: `u:${n}`, name: n, size: 0, status: 'done' })),
  ...pendingSources.value.map((f, i) => ({ id: `p:${i}`, name: f.name, size: f.size, status: 'done' })),
  ...uploadingList.value.filter((x) => x.kind === 'source'),
]);

// khai báo sau pendingSources/uploads: watch đọc nguồn ngay khi tạo
watch(() => [JSON.stringify(form.sources), pendingSources.value.length, uploads.value.length], () => { if (Object.keys(sourceErrors.value).length) sourceError(); });

// sheet trong file Excel kịch bản: chọn từ danh sách đọc được trong file, hoặc gõ tên. Bỏ trống = AI đọc mọi sheet.
// Danh sách lấy theo đúng chỗ bước dựng phim tìm kịch bản (máy chủ /api/script-sheets: đường dẫn kịch bản, thư mục nguồn quay,
// file đã tải lên); file vừa chọn để tải lên mà chưa lưu thì đọc ngay trên trình duyệt. Không gọi AI.
const sheetFiles = ref(null); // null = chưa đọc; [{ name, sheets: [{name, hidden}] | null, error? }]
const sheetsLoading = ref(false);
const sheetsError = ref('');
let sheetsKey = '';
const sheetSel = computed({
  get: () => splitSheets(form.scriptSheet),
  set: (v) => { form.scriptSheet = [...new Set(v.map((x) => String(x).trim()).filter(Boolean))].join('; '); },
});
const addSheet = (name) => { if (!sheetSel.value.some((x) => sheetKey(x) === sheetKey(name))) sheetSel.value = [...sheetSel.value, name.trim()]; };
const sheetOptions = computed(() => {
  const many = (sheetFiles.value ?? []).filter((f) => f.sheets).length > 1;
  const out = new Map();
  for (const f of sheetFiles.value ?? []) for (const s of f.sheets ?? []) {
    const label = `${s.name}${s.hidden ? ' (sheet ẩn)' : ''}${many ? ` — ${f.name}` : ''}`;
    if (!out.has(s.name)) out.set(s.name, { value: s.name, label });
  }
  return [...out.values()];
});
// sheet đã chọn mà file không có (sau khi đã đọc được file)
const sheetMissing = computed(() => {
  const known = sheetOptions.value.map((o) => sheetKey(o.value));
  return known.length ? sheetSel.value.filter((n) => !known.includes(sheetKey(n))) : [];
});
const sheetMissingMsg = computed(() => (sheetMissing.value.length ? `File kịch bản không có sheet ${sheetMissing.value.map((n) => `"${n}"`).join(', ')}.` : ''));
const sheetInputs = () => JSON.stringify([form.scriptPath.trim(), form.scriptFile.trim(), firstPath.value, uploadedScripts.value, pendingScripts.value.map((f) => `${f.name}:${f.size}`)]);
async function loadSheets(force = false) {
  const key = sheetInputs();
  if (sheetsLoading.value || (!force && key === sheetsKey)) return;
  sheetsLoading.value = true;
  sheetsError.value = '';
  try {
    const local = await Promise.all(pendingScripts.value.filter((f) => /\.xlsx$/i.test(f.name)).map(async (f) => {
      try { return { name: f.name, sheets: sheetNames(await f.arrayBuffer()) }; } catch { return { name: f.name, sheets: null, error: 'Không đọc được file Excel này.' }; }
    }));
    const okPath = (v) => !pathRule(v);
    const ask = (form.scriptPath.trim() || firstPath.value || slugNow.value) && okPath(form.scriptPath) && okPath(firstPath.value);
    const remote = ask ? (await post('/api/script-sheets', { slug: slugNow.value, sourcePath: firstPath.value, scriptPath: form.scriptPath, scriptFile: form.scriptFile })).files : [];
    sheetFiles.value = [...remote, ...local];
    sheetsKey = key;
  } catch (e) {
    sheetsError.value = e.hint ? `${e.message} ${e.hint}` : e.message;
    sheetFiles.value = null;
    sheetsKey = '';
  } finally { sheetsLoading.value = false; }
}
const fromDrive = computed(() => /^https?:/i.test(form.scriptPath.trim() || firstPath.value));

function fill(d) {
  const f = d.film;
  Object.assign(form, {
    tw: f.tw ?? '', kind: f.kind ?? 'hdsd', featureNote: f.featureNote ?? '', aiNote: f.aiNote ?? '', appUrl: f.appUrl ?? '',
    sources: cardsOf(f, (d.uploads ?? []).some((n) => !isScriptFile(n))),
    product: f.product ?? '', title: f.title ?? '', scriptPath: f.scriptPath ?? '', scriptFile: f.scriptFile ?? '', scriptSheet: f.scriptSheet ?? '', helpUrl: f.helpUrl ?? '', size: f.size ?? 'fhd',
    scriptText: f.scriptText ?? '', logoUrl: f.logoUrl ?? '', voice: f.voice ?? 'nu', voiceSource: ['upload', 'oneai'].includes(f.voiceSource) ? f.voiceSource : 'vieneu', oneaiVoice: f.oneaiVoice ?? null,
    creative: { ...CREATIVE0, ...f.creative },
    options: { dataTag: true, subtitles: 'none', music: false, musicVolume: 0.08, backdrop: 'light', ...f.options, mask: maskOf(f) }, // phim cũ: loại che mới lấy theo lựa chọn cũ (tools/mask.mjs cleanMask)
    publish: { ...PUBLISH0, ...f.publish, thumbMode: d.thumbMode || 'intro', thumbAt: f.publish?.thumbAt || 3 },
  });
  wantOwnLogo.value = false; resetLogo.value = false;
  if (['nu', 'nam'].includes(form.voice)) voiceMode.value = form.voice;
  else { voicePick.value = form.voice; voiceMode.value = 'other'; }
  if (form.scriptPath) scriptTab.value = 'path';
  else if (!form.scriptText && uploadedScripts.value.length) scriptTab.value = 'file';
  else if (!form.scriptText && d.scriptSource === 'help') scriptTab.value = 'help';
}

// Beta 22/12 — danh sách TW lấy từ tab "Danh sách TW" của Sheet tổng hợp (bản nhớ trên máy trước, rồi hỏi lại Sheet)
const team = ref({ names: [], me: '' });
const twOptions = computed(() => [...new Set([...(team.value.names ?? []), ...(form.tw ? [form.tw] : [])])].map((n) => ({ value: n, label: n })));
async function loadTeam() {
  try { team.value = await get('/api/team?cache=1'); } catch { /* chưa có danh sách: vẫn gõ tên được */ }
  if (isNew.value && !form.tw && team.value.me) form.tw = team.value.me; // "TW của máy này" (Thiết lập)
  get('/api/team').then((t) => { team.value = t; }).catch(() => {});
}
onMounted(async () => {
  if (!meta.value) await loadMeta();
  await loadTeam();
  if (!isNew.value) {
    try { detail.value = await get(`/api/films/${slugNow.value}`); fill(detail.value); loadHelpDraft(detail.value); }
    catch (e) { toast.error(e.message); }
    finally { loading.value = false; }
  }
  markClean();
});

// logo: hai cách — chọn sản phẩm có trong kho logo (tự lấy logo), hoặc gõ tên sản phẩm mới rồi tải logo lên.
// Server giữ cùng quy tắc (films.update): đổi sang sản phẩm có trong kho → lấy logo kho; logo riêng chỉ bị thay khi vậy hoặc khi bấm "Dùng logo trong kho".
const logoBust = ref(0);
const inLibrary = computed(() => !!productFile.value);
const wantOwnLogo = ref(false); // sản phẩm có trong kho nhưng muốn dùng logo khác
const resetLogo = ref(false); // bỏ logo riêng đã lưu, quay về logo trong kho (gửi kèm lần lưu tới)
const savedOwnLogo = computed(() => {
  const f = detail.value?.film;
  if (isNew.value || !f?.hasLogo || f.logoAuto !== false || f.logoUrl || resetLogo.value) return false;
  return !(f.product !== form.product && inLibrary.value);
});
const hasOwnLogo = computed(() => !!pendingLogo.value || !!form.logoUrl || savedOwnLogo.value);
const showLogoUpload = computed(() => hasOwnLogo.value || wantOwnLogo.value || (!!form.product && !inLibrary.value));
const logoPreview = computed(() => {
  if (pendingLogo.value) return URL.createObjectURL(pendingLogo.value);
  if (/^https?:\/\//i.test(form.logoUrl)) return form.logoUrl;
  if (savedOwnLogo.value) return `/api/films/${slugNow.value}/file?p=logo&v=${logoBust.value}`;
  if (!form.logoUrl && productFile.value) return `/api/assets/logo/${encodeURIComponent(productFile.value)}`;
  return null;
});
const logoNote = computed(() => {
  if (pendingLogo.value) return `Logo tải lên: ${pendingLogo.value.name}`;
  if (form.logoUrl) return 'Logo lấy từ link khi dựng phim.';
  if (savedOwnLogo.value) return 'Logo riêng đã tải lên.';
  if (inLibrary.value) return `Tự lấy logo "${form.product}" từ kho logo MISA.`;
  if (form.product) return `Kho logo chưa có "${form.product}": tải logo lên.`;
  if (scenes.value) return 'Chọn sản phẩm để tự lấy logo dùng trong phim, hoặc gõ tên sản phẩm mới rồi tải logo lên.';
  return feature.value ? 'Chọn sản phẩm để tự lấy logo (hiện ở thẻ tiêu đề đầu phim), hoặc gõ tên sản phẩm mới rồi tải logo lên.' : 'Chọn sản phẩm để tự lấy logo, hoặc gõ tên sản phẩm mới rồi tải logo lên. Không có logo thì intro chỉ hiện tên phim.';
});
const logoUploadLabel = computed(() => (form.product ? `Tải logo "${form.product}" lên (PNG nền trong)` : 'Tải logo lên (PNG nền trong)'));
function useLibraryLogo() {
  pendingLogo.value = null; form.logoUrl = ''; wantOwnLogo.value = false;
  if (detail.value?.film?.logoAuto === false && detail.value?.film?.hasLogo) resetLogo.value = true;
}

// ───── lưu
const payload = () => ({ ...form, sources: form.sources.map(toSource), ...(resetLogo.value ? { logoReset: true } : {}), options: { ...form.options }, publish: { ...form.publish } });

// ───── Beta: AI quay màn hình tự động — TW đăng nhập phần mềm trong Chrome quay riêng của ứng dụng, AI dò đường + quay
const openingChrome = ref(false);
async function openRecorder() {
  if (form.appUrl && !/^https?:\/\/\S+$/i.test(form.appUrl)) { validateField('appUrl', form.appUrl); return; }
  openingChrome.value = true;
  try {
    const r = await post('/api/quay/login', { url: form.appUrl });
    toast.success(r.reused ? 'Đã đưa cửa sổ Chrome quay lên. Chưa thấy thì bấm biểu tượng Chrome trên thanh tác vụ, rồi đăng nhập phần mềm trong cửa sổ đó.' : 'Đã mở Chrome quay trên máy chạy ứng dụng. Đăng nhập phần mềm trong cửa sổ đó (chỉ cần làm một lần).');
  } catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); } finally { openingChrome.value = false; }
}
const resettingQuay = ref(false);
async function resetQuay() {
  resettingQuay.value = true;
  try { detail.value = await del(`/api/films/${slugNow.value}/quay`); toast.success('Đã xoá bản quay tự động. Lần Dựng phim sau AI sẽ dò đường và quay lại từ đầu.'); }
  catch (e) { toast.error(e.hint ? `${e.message} ${e.hint}` : e.message); } finally { resettingQuay.value = false; }
}

async function sendFiles(slug) {
  // file voice gửi trước: nhỏ, và nếu hỏng thì báo ngay chứ không chờ tải xong video nguồn (có thể vài GB)
  const jobs = [
    ...(pendingVoice.value && form.voiceSource === 'upload' ? [['voice', pendingVoice.value]] : []),
    ...pendingSources.value.map((f) => ['source', f]),
    ...pendingScripts.value.map((f) => ['script', f]),
    ...(pendingLogo.value ? [['logo', pendingLogo.value]] : []),
    ...(pendingMusic.value ? [['music', pendingMusic.value]] : []),
    ...(pendingThumb.value && form.publish.thumbMode === 'upload' ? [['thumb', pendingThumb.value]] : []),
  ];
  // file tải xong thì bỏ khỏi danh sách chờ → lưu lại sau một file lỗi không tải lại các file đã xong
  const sent = (kind, f) => {
    if (kind === 'source') pendingSources.value = pendingSources.value.filter((x) => x !== f);
    else if (kind === 'script') pendingScripts.value = pendingScripts.value.filter((x) => x !== f);
    else if (kind === 'logo') pendingLogo.value = null;
    else if (kind === 'music') pendingMusic.value = null;
    else if (kind === 'voice') pendingVoice.value = null;
    else if (kind === 'thumb') pendingThumb.value = null;
  };
  uploadingList.value = []; // bỏ dòng lỗi của lần lưu trước
  for (const [kind, f] of jobs) {
    const item = reactive({ id: `up:${kind}:${f.name}`, kind, name: f.name, size: f.size, status: 'uploading', progress: 0 });
    uploadingList.value.push(item);
    try {
      const url = kind === 'thumb' ? `/api/films/${slug}/thumbnail?name=${encodeURIComponent(f.name)}`
        : kind === 'voice' ? `/api/films/${slug}/voice-upload?name=${encodeURIComponent(f.name)}`
        : `/api/films/${slug}/upload?kind=${kind}&name=${encodeURIComponent(f.name)}`;
      const r = await upload(url, f, (p) => { item.progress = p; });
      if (r?.warning) toast.warning(r.warning);
      detail.value = r;
      item.status = 'done';
      sent(kind, f);
    } catch (e) { item.status = 'error'; item.errorMessage = e.message; throw e; }
  }
  pendingSources.value = []; pendingScripts.value = []; pendingLogo.value = null; pendingMusic.value = null; pendingThumb.value = null; pendingVoice.value = null;
  uploadingList.value = [];
}

async function save(next = 'detail') {
  if (!validate(form)) {
    // lỗi nằm ở tab đang ẩn: mở tab đó để thấy ô lỗi (validate focus sau một khung hình)
    if (errors.scriptPath || errors.scriptFile) scriptTab.value = 'path';
    sourceError();
    return;
  }
  if (sourceError()) { document.querySelector('[data-field="sources"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (voiceError()) { document.querySelector('[data-field="voiceSource"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  // kịch bản AI viết từ trang help đã sửa trên form: lưu cùng lúc (bấm sinh lại thì AI ghi đè, không cần lưu)
  const saveDraft = next !== 'script' && helpDirty.value;
  if (saveDraft && !helpLines.value.length) {
    toast.error('Kịch bản cần ít nhất một câu. Nhập lại lời thoại hoặc bấm "Sinh lại kịch bản".');
    scriptTab.value = 'help';
    setTimeout(() => document.querySelector('[data-field="helpDraft"] textarea')?.focus(), 0);
    return;
  }
  saving.value = next;
  let made = null; // phim mới vừa tạo trong lần lưu này
  try {
    let slug = slugNow.value;
    const wasNew = isNew.value;
    if (wasNew) { slug = (await post('/api/films', payload())).slug; made = slug; }
    else { detail.value = await put(`/api/films/${slug}`, payload()); resetLogo.value = false; }
    await sendFiles(slug);
    if (saveDraft) await put(`/api/films/${slug}/script`, { lines: draftLines() });
    if (next === 'script') {
      // ở lại form: AI viết xong thì lời thoại hiện ngay trong tab "Sinh từ trang help" để sửa
      const job = await post(`/api/films/${slug}/run`, { action: 'script', mode: 'help' });
      if (wasNew) { createdSlug.value = slug; history.replaceState(null, '', `#/phim/${slug}/sua`); }
      genJob.value = job.id; genSeen = false; genError.value = ''; markClean();
      toast.info(feature.value ? 'AI đang đọc tư liệu tính năng để viết kịch bản. Viết xong lời thoại hiện ngay bên dưới để sửa.' : 'AI đang đọc trang help để viết kịch bản. Viết xong lời thoại hiện ngay bên dưới để sửa.');
      return;
    }
    if (next === 'make') { await post(`/api/films/${slug}/run`, { action: 'make' }); toast.success(scenes.value ? 'Đã lưu. AI lập bảng phân cảnh, xong sẽ chờ bạn duyệt ở tab Phân cảnh.' : 'Đã lưu và đưa phim vào hàng đợi dựng.'); }
    else toast.success('Đã lưu thông tin phim.');
    leaving = true; // sự kiện đổi địa chỉ tới sau finally (saving đã tắt) → báo trước để không hỏi lại
    location.hash = next === 'leave' && leaveTarget ? leaveTarget : `#/phim/${slug}`;
  } catch (e) {
    // phim đã được tạo nhưng bước sau (tải file, đưa vào hàng đợi) lỗi: ở lại form ở chế độ sửa phim đó,
    // để lần lưu sau cập nhật chính phim này chứ không tạo thêm phim trùng tên
    if (made && !createdSlug.value) {
      createdSlug.value = made; uploadingList.value = uploadingList.value.filter((x) => x.status !== 'done');
      history.replaceState(null, '', `#/phim/${made}/sua`);
      toast.error(`${e.hint ? `${e.message} ${e.hint}` : e.message} Phim đã được lưu; sửa chỗ lỗi rồi bấm Lưu lại.`);
    } else toast.error(e.hint ? `${e.message} ${e.hint}` : e.message);
  } finally { saving.value = ''; }
}
function genFromHelp() {
  if (feature.value && !form.helpUrl && !form.featureNote.trim()) { errors.featureNote = 'Dán release note / mô tả tính năng, hoặc nhập link trang help để AI đọc'; document.querySelector('[data-field="featureNote"] textarea')?.focus(); return; }
  if (!feature.value && !form.helpUrl) { errors.helpUrl = 'Nhập link trang help để AI đọc'; document.querySelector('[data-field="helpUrl"] input')?.focus(); return; }
  save('script');
}

// ───── sinh kịch bản từ trang help ngay trên form: AI viết xong hiện lời thoại (mỗi dòng một câu) để TW sửa, bấm Lưu là ghi vào kịch bản phim
const genJob = ref(null);   // id việc "Sinh kịch bản" của phim này đang chờ/chạy
let genSeen = false;        // đã thấy việc trong hàng đợi (tránh kết luận "xong" trước lần hỏi máy chủ đầu tiên)
const genError = ref('');
const helpDraft = ref('');
const helpBase = ref('');   // bản đang lưu trên máy chủ, để biết TW đã sửa chưa
const helpLines = computed(() => helpDraft.value.split(/\r?\n/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean));
const helpDirty = computed(() => helpDraft.value.trim() !== helpBase.value.trim());
const genStatus = computed(() => {
  const j = store.job.running.find((x) => x.id === genJob.value);
  if (j) return store.job.logs[j.id]?.at(-1)?.l || j.step || 'AI đang viết kịch bản…';
  return 'Đang chờ đến lượt trong hàng đợi…';
});
function loadHelpDraft(d) {
  if (d?.scriptSource !== 'help' || !d.lines?.length) return false;
  helpBase.value = helpDraft.value = d.lines.map((l) => l.text).join('\n');
  return true;
}
/** câu trên form → dòng kịch bản: câu không đổi giữ nguyên id (và cách đọc riêng nếu có), câu mới được id mới */
function draftLines() {
  const pool = [...(detail.value?.lines ?? [])];
  const stamp = Date.now().toString(36).slice(-5);
  return helpLines.value.map((text, i) => {
    const k = pool.findIndex((l) => l.text.replace(/\s+/g, ' ').trim() === text);
    if (k < 0) return { id: `n${stamp}${i}`, text };
    const [l] = pool.splice(k, 1);
    return l.manual ? { id: l.id, text, say: l.say } : { id: l.id, text };
  });
}
async function checkGen() {
  const id = genJob.value;
  if (!id || !store.job.loaded) return;
  if (store.job.running.some((j) => j.id === id) || store.job.queue.some((j) => j.id === id)) { genSeen = true; return; }
  const last = store.job.last?.id === id ? store.job.last : null;
  if (!last && !genSeen) return;
  genJob.value = null;
  if (last && last.state !== 'done') {
    genError.value = last.state === 'stopped' ? 'Đã dừng sinh kịch bản.' : `AI chưa viết được kịch bản: ${last.error || 'lỗi không rõ'}${last.hint ? ` ${last.hint}` : ''}`;
    return;
  }
  try {
    detail.value = await get(`/api/films/${slugNow.value}`);
    if (loadHelpDraft(detail.value)) toast.success(`AI đã viết ${detail.value.lines.length} câu. Sửa trực tiếp trong ô kịch bản rồi bấm Lưu.`);
    else genError.value = 'AI chưa viết được kịch bản. Xem nhật ký ở dải việc dưới cùng rồi bấm sinh lại.';
  } catch (e) { genError.value = e.message; }
}
watch(() => [store.job.running.map((j) => j.id).join(), store.job.last?.id, store.job.queue.length, store.job.loaded], checkGen);
onMounted(() => {
  const s = slugNow.value;
  const j = s && [...store.job.running, ...store.job.queue].find((x) => x?.slug === s && x.kind === 'script');
  if (j) { genJob.value = j.id; genSeen = true; }
});
const goVoices = () => { location.hash = '#/giong'; };
function onKey(e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!saving.value && !loading.value) save('detail'); } }
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
const cancel = () => { location.hash = isNew.value ? '#/' : `#/phim/${slugNow.value}`; };

// ───── tệp
async function removeUploaded(item, kind) {
  if (item.id.startsWith('p:')) {
    const i = +item.id.slice(2);
    (kind === 'script' ? pendingScripts : pendingSources).value.splice(i, 1);
    return;
  }
  if (!item.id.startsWith('u:')) return;
  try { detail.value = await del(`/api/films/${slugNow.value}/upload?name=${encodeURIComponent(item.id.slice(2))}`); toast.success('Đã gỡ file.'); }
  catch (e) { toast.error(e.message); }
}
const tooBig = (files, mb) => toast.warning(`${files.map((f) => f.name).join(', ')} vượt quá ${mb} MB.`);
const pickLogo = (files) => { pendingLogo.value = files[0]; form.logoUrl = ''; };
const pickMusic = (files) => { pendingMusic.value = files[0]; if (scenes.value) form.creative.music = 'file'; else form.options.music = true; };
const connections = computed(() => meta.value?.connections ?? {});

// ───── thumbnail + mô tả cho Vimeo/YouTube (đặt ngay khi tạo phim: dựng xong tự đẩy lên là đã đúng kế hoạch)
const pendingThumb = ref(null);
const thumbModes = computed(() => [
  { value: 'intro', label: scenes.value ? 'Một khung hình đầu phim (mặc định)' : feature.value ? 'Khung thẻ tiêu đề đầu phim (tên tính năng + lợi ích) — mặc định' : 'Khung tiêu đề phim ở intro (tên sản phẩm + tên phim) — mặc định' },
  { value: 'frame', label: 'Một khung hình của phim, ở giây…' },
  { value: 'upload', label: 'Ảnh tự thiết kế (tải lên)' },
  { value: 'none', label: 'Không đặt (YouTube/Vimeo tự chọn)' },
]);
const thumbPreview = computed(() => {
  if (pendingThumb.value) return URL.createObjectURL(pendingThumb.value);
  return !isNew.value && detail.value?.hasThumbnail && detail.value?.thumbMode === 'upload' ? `/api/films/${slugNow.value}/file?p=thumbnail&v=${detail.value.film.updatedAt}` : null;
});
const pickThumb = (files) => { pendingThumb.value = files[0]; };
// tên mặc định khi đẩy lên (tools/kinds.mjs): HDSD "Tên phim | Sản phẩm"; tính năng mới Vimeo "[Sản phẩm] Tên phim", YouTube "Tên phim | Sản phẩm"
// phim tính năng: chữ vi phạm quy định quảng cáo → máy chủ từ chối dựng phim (tools/ad-gate.mjs); báo ngay khi gõ
const adOf = (text) => (adStrict.value ? adScan(text) : []);
const defaultTitle = computed(() => (form.title ? publishTitles(form).vimeo : feature.value ? '[tên sản phẩm] tên tính năng + lợi ích' : 'tên phim | tên sản phẩm'));
const defaultYtTitle = computed(() => (feature.value ? (form.title ? publishTitles(form).youtube : 'tên tính năng + lợi ích | tên sản phẩm') : form.publish.vimeoTitle || defaultTitle.value));

// kho logo: cập nhật từ GitHub ngay trên form (thêm logo sản phẩm mới không phải chờ)
const assetsInfo = computed(() => meta.value?.assets ?? {});
const syncingLogos = ref(false);
async function syncLogos() {
  syncingLogos.value = true;
  try { await post('/api/assets/sync'); toast.info('Đang tải kho logo mới từ GitHub (xem dải dưới cùng). Xong danh sách sản phẩm tự cập nhật.'); }
  catch (e) { toast.error(e.message); syncingLogos.value = false; }
}
watch(() => store.jobTick, () => { if (syncingLogos.value) { syncingLogos.value = false; loadMeta(); } });

// ───── rời form khi còn khai báo chưa lưu (bấm nhầm mục khác ở thanh bên, nút quay lại, đóng tab): hỏi Lưu / Không lưu / Ở lại (bẫy #68)
const snap = () => JSON.stringify([payload(), resetLogo.value]);
const baseline = ref(null); // ảnh chụp form lúc vừa mở/vừa lưu
async function markClean() { await nextTick(); await nextTick(); baseline.value = snap(); }
const pendingFiles = computed(() => pendingSources.value.length + pendingScripts.value.length + [pendingLogo.value, pendingMusic.value, pendingThumb.value, pendingVoice.value].filter(Boolean).length);
const dirty = computed(() => baseline.value !== null && (snap() !== baseline.value || pendingFiles.value > 0 || helpDirty.value));
const leaveTo = ref(null);
let leaving = false; // đã lưu xong hoặc chọn Không lưu: cho đi
const guard = (to) => { if (saving.value || leaving || !dirty.value) return false; leaveTo.value = to; return true; };
store.leaveGuard = guard;
const onUnload = (e) => { if (dirty.value && !saving.value && !leaving) { e.preventDefault(); e.returnValue = ''; } };
window.addEventListener('beforeunload', onUnload);
onBeforeUnmount(() => { if (store.leaveGuard === guard) store.leaveGuard = null; window.removeEventListener('beforeunload', onUnload); });
let leaveTarget = null;
function leaveDiscard() { const to = leaveTo.value; leaveTo.value = null; leaving = true; location.hash = to; }
// Lưu rồi đi tiếp tới chỗ đã bấm; thiếu thông tin bắt buộc thì ở lại form, ô lỗi được tô đỏ
function leaveSave() { leaveTarget = leaveTo.value; leaveTo.value = null; save('leave'); }
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4">
      <MButton variant="icon" title="Quay lại" aria-label="Quay lại" @click="cancel"><MIcon name="arrow-left" :size="20" /></MButton>
      <h1 class="text-[20px] font-semibold leading-7">{{ isNew ? 'Thêm phim' : 'Sửa thông tin phim' }}</h1>
      <MTag v-if="!isNew" size="sm" :color="K.color ?? 'brand'">{{ K.label }}</MTag>
    </div>

    <div v-if="loading" class="grid flex-1 place-items-center"><MSpinner :size="24" /></div>
    <div v-else class="relative min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-4">
        <!-- 0. Loại phim: chọn khi tạo, chia nhánh pipeline (không đổi được sau khi lưu) -->
        <section v-if="isNew" class="mds-card p-6" data-field="kind">
          <h2 class="mb-1 text-[16px] font-semibold leading-[22px]">Loại phim</h2>
          <p class="mb-3 text-[var(--mds-text-secondary)]">Mỗi loại phim đi theo quy chuẩn riêng của đội TW (lời đọc, intro/outro, tag dữ liệu, che thông tin). Không đổi được sau khi lưu.</p>
          <MRadioGroup v-model="form.kind" :options="kindOptions" direction="vertical" />
        </section>

        <!-- 1. Thông tin phim -->
        <section class="mds-card p-6">
          <h2 class="mb-4 text-[16px] font-semibold leading-[22px]">Thông tin phim</h2>
          <div class="grid grid-cols-[1fr_200px] gap-6">
            <div class="flex flex-col gap-4">
              <div data-field="product">
                <label class="field-label">Sản phẩm</label>
                <MCombobox v-model="form.product" :options="productOptions" allow-create create-on-blur placeholder="Chọn sản phẩm có sẵn logo, hoặc gõ tên sản phẩm mới" @create="(v) => (form.product = v)" />
              </div>
              <div data-field="tw">
                <label class="field-label">TW thực hiện <span class="req">*</span></label>
                <MCombobox v-model="form.tw" :options="twOptions" allow-create create-on-blur :error="errors.tw" placeholder="Chọn tên TW trong danh sách, hoặc gõ tên mới" @create="(v) => { form.tw = v; validateField('tw', v); }" @update:model-value="(v) => validateField('tw', v)" />
                <p class="field-hint">Phim dựng xong được đẩy lên Drive chung vào thư mục "TW Film Agent / {{ form.tw || 'tên TW' }} / {{ form.title || 'tên phim' }}" và ghi vào Sheet tổng hợp. Đặt sẵn tên cho máy này ở Thiết lập › Kết nối.</p>
              </div>
              <div data-field="title">
                <label class="field-label">Tên phim <span class="req">*</span></label>
                <MInput v-model="form.title" :placeholder="scenes ? 'Ví dụ: AMIS Mail Mobile, làm việc mọi lúc mọi nơi' : feature ? 'Ví dụ: Kiểm tra bận rảnh, tìm giờ họp phù hợp chỉ với một thao tác' : 'Ví dụ: Hướng dẫn kết nối tài khoản Zimbra'" :error="errors.title" @blur="validateField('title', form.title)" />
                <div v-if="adOf(form.title).length" class="mt-1 flex flex-wrap items-center gap-1" role="alert">
                  <span class="text-[var(--mds-text-danger)]">Vi phạm quy định quảng cáo, phim sẽ bị từ chối dựng:</span>
                  <MTooltip v-for="a in adOf(form.title)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip>
                </div>
                <p v-if="feature" class="field-hint">Tên tính năng + ngắn gọn lợi ích. Khi đẩy lên: Vimeo "[Sản phẩm] Tên phim", YouTube "Tên phim | Sản phẩm". Không dùng từ tuyệt đối (tốt nhất, số 1, duy nhất…).</p>
              </div>
              <div v-if="showLogoUpload" data-field="logo">
                <label class="field-label">Logo sản phẩm</label>
                <div v-if="form.logoUrl" class="mb-2 flex min-w-0 items-center gap-2 text-[13px] leading-[18px]">
                  <span class="shrink-0 text-[var(--mds-text-secondary)]">Đang lấy logo từ link:</span>
                  <span class="min-w-0 truncate" :title="form.logoUrl">{{ form.logoUrl }}</span>
                  <MButton variant="link" class="shrink-0" @click="form.logoUrl = ''">Bỏ link</MButton>
                </div>
                <MUpload :model-value="[]" accept=".png,.jpg,.jpeg,.webp" :multiple="false" :maxSizeMB="10" :label="logoUploadLabel" @select-files="pickLogo" @oversized="(f) => tooBig(f, 10)" />
                <MButton v-if="inLibrary" variant="link" class="mt-1" @click="useLibraryLogo">Dùng logo "{{ form.product }}" trong kho</MButton>
              </div>
              <MButton v-else-if="inLibrary" variant="link" class="self-start" @click="wantOwnLogo = true">Dùng logo khác cho phim này</MButton>
            </div>
            <div class="flex flex-col items-center gap-2">
              <span class="field-label self-start">Xem trước logo</span>
              <div class="grid h-[140px] w-full place-items-center rounded-lg bg-[var(--mds-bg-disabled)]">
                <img v-if="logoPreview" :src="logoPreview" alt="Logo sản phẩm" class="max-h-[110px] max-w-[160px] object-contain" />
                <MIcon v-else name="photo" :size="32" class="text-[var(--mds-text-muted)]" />
              </div>
              <p class="field-hint text-center">{{ logoNote }}</p>
              <MTag v-if="assetsInfo.behind" size="sm" color="warning">Kho logo trên GitHub có bản mới</MTag>
              <MTooltip :content="`Tải logo mới nhất từ ${assetsInfo.repo || 'kho logo MISA'}. Khi dựng phim, ứng dụng cũng tự kiểm tra và tải bản mới.`">
                <MButton variant="link" :loading="syncingLogos" @click="syncLogos"><template #icon><MIcon name="cloud-download" :size="16" /></template>Cập nhật kho logo</MButton>
              </MTooltip>
            </div>
          </div>
        </section>

        <!-- Beta 29/12: phim Sự kiện, PR — phong cách và cách tạo hình -->
        <section v-if="scenes" class="mds-card p-6" data-section="creative">
          <h2 class="mb-1 text-[16px] font-semibold leading-[22px]">Phong cách phim</h2>
          <p class="mb-3 text-[var(--mds-text-secondary)]">AI đọc kịch bản, nghĩ hình cho từng câu rồi dừng hai lần để bạn duyệt: bảng phân cảnh, sau đó là ảnh từng cảnh.</p>
          <MRadioGroup v-model="form.creative.style" :options="styleOptions" direction="vertical" />
          <div class="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
            <div data-field="cap">
              <label class="field-label">Trần credit OneAI cho phim</label>
              <MInput v-model="form.creative.cap" type="number" />
              <p class="field-hint">Ảnh khoảng 3 credit, video khoảng 2 credit mỗi giây. Gần chạm trần thì ứng dụng dừng lại và báo.</p>
            </div>
            <div>
              <label class="field-label">Tài khoản OneAI tạo ảnh, video, nhạc</label>
              <MButton variant="secondary" :loading="oneaiBusy === 'login'" @click="openOneai"><template #icon><MIcon name="login" :size="16" /></template>Mở OneAI để đăng nhập</MButton>
              <p class="field-hint">Đăng nhập tài khoản MISA một lần trên máy này, dùng chung với giọng đọc OneAI.</p>
            </div>
          </div>
        </section>

        <!-- 2. Nguồn quay màn hình -->
        <section class="mds-card p-6">
          <h2 class="mb-1 text-[16px] font-semibold leading-[22px]">{{ scenes ? 'Tư liệu hình (tuỳ chọn)' : feature ? 'Nguồn hình' : 'Bản quay màn hình' }}</h2>
          <p class="mb-4 text-[var(--mds-text-secondary)]">
            <template v-if="scenes">Ảnh, video, màn hình phần mềm, mascot, phim cũ cần dùng. Giao diện phần mềm trong phim luôn lấy từ đây, AI không tự vẽ; thiếu màn hình nào ứng dụng sẽ báo để bạn gửi thêm.</template>
            <template v-else-if="feature">Video quay màn hình và/hoặc ảnh chụp màn hình (png, jpg, kể cả ảnh xuất từ Figma; mỗi ảnh thành một đoạn hình tĩnh 5 giây).</template>
            <template v-else>Video quay màn hình, có thể kèm file kịch bản trong cùng thư mục.</template>
            <template v-if="!scenes">Phim lấy được từ nhiều nguồn: bấm "Thêm nguồn phim", các nguồn ghép theo thứ tự từ trên xuống.</template>
          </p>
          <div v-if="scenes" class="mb-4" data-field="links">
            <label class="field-label">Link tư liệu (Figma, Google Drive), mỗi dòng một link</label>
            <MTextarea v-model="form.creative.links" :rows="3" :maxlength="20000" placeholder="https://www.figma.com/design/…?node-id=…
https://drive.google.com/drive/folders/…" />
            <p class="field-hint">Link nằm sẵn trong file kịch bản thì không cần dán lại. <template v-if="!connections.figma">Muốn lấy màn hình từ Figma thì <a href="#/settings?tab=connect" class="text-[var(--mds-text-link-brand)] hover:underline">kết nối Figma ở Thiết lập</a>, hoặc xuất màn hình ra ảnh PNG rồi tải lên.</template></p>
          </div>
          <div class="flex flex-col gap-4" data-field="sources">
            <div v-for="(c, i) in form.sources" :key="c.id" :data-source="c.id" class="flex flex-col gap-3" :class="form.sources.length > 1 ? 'rounded-lg border border-[var(--mds-border-light)] p-4' : ''">
              <div v-if="form.sources.length > 1" class="flex items-center justify-between gap-2">
                <span class="font-semibold">Nguồn {{ i + 1 }}</span>
                <span class="flex items-center gap-1">
                  <MButton variant="icon" title="Đưa lên trước" aria-label="Đưa lên trước" :disabled="i === 0" @click="moveSource(i, -1)"><MIcon name="arrow-up" :size="16" /></MButton>
                  <MButton variant="icon" title="Đưa xuống sau" aria-label="Đưa xuống sau" :disabled="i === form.sources.length - 1" @click="moveSource(i, 1)"><MIcon name="arrow-down" :size="16" /></MButton>
                  <MButton variant="icon" :title="keepCard(c) ? 'Xoá hết video trong nguồn này trước' : 'Xoá nguồn này'" aria-label="Xoá nguồn này" :disabled="keepCard(c)" @click="removeSource(i)"><MIcon name="trash" :size="16" /></MButton>
                </span>
              </div>
              <MTabs v-model="c.tab" :tabs="tabsOf(c)" variant="pill" />

              <template v-if="c.tab === 'auto'">
                <p class="field-hint">{{ scenes ? 'Sau khi bạn duyệt phân cảnh, AI mở phần mềm và quay các cảnh "Màn hình phần mềm" với dữ liệu mẫu khớp câu chuyện.' : 'AI tự quay màn hình phần mềm theo kịch bản. Quay xong, bạn xem lại bản quay và duyệt (chọn tốc độ thao tác) rồi ứng dụng mới dựng phim.' }}</p>
                <div v-if="mixed">
                  <label class="field-label">AI quay phần nào</label>
                  <MTextarea v-model="c.part" :rows="2" :maxlength="4000" placeholder="Ví dụ: chỉ quay bước 3 đến bước 5 (soạn thư và đặt lịch gửi); phần đăng nhập và báo cáo đã có video" />
                  <p v-if="sourceErrors[c.id]?.part" class="text-[var(--mds-text-danger)]" role="alert">{{ sourceErrors[c.id].part }}</p>
                </div>
                <div data-field="appUrl">
                  <label class="field-label">Link phần mềm (trang bắt đầu quay)</label>
                  <div class="flex items-start gap-2">
                    <div class="min-w-0 flex-1">
                      <MInput v-model="form.appUrl" placeholder="https://amismail.misa.vn/…" clearable :error="errors.appUrl" @blur="validateField('appUrl', form.appUrl)">
                        <template #prefix><MIcon name="world" :size="16" class="text-[var(--mds-icon-neutral)]" /></template>
                      </MInput>
                    </div>
                    <MButton variant="secondary" :loading="openingChrome" @click="openRecorder"><template #icon><MIcon name="login" :size="16" /></template>Mở Chrome quay để đăng nhập</MButton>
                  </div>
                </div>
                <p class="field-hint -mt-2">
                  Bấm "Mở Chrome quay để đăng nhập", đăng nhập phần mềm bằng tài khoản dùng để quay (tài khoản thử nghiệm), rồi để cửa sổ đó mở. Chrome quay là hồ sơ riêng của ứng dụng (khác Chrome thường ngày) nên phải đăng nhập riêng một lần; quên đăng nhập thì khi dựng phim ứng dụng mở trang đăng nhập và chờ tối đa 15 phút. Khi dựng phim, AI đọc kịch bản, thao tác thử trên phần mềm, ghi kịch bản thao tác rồi quay lại sạch sẽ (1920×1080, có con trỏ chuột).
                  AI không nhập mật khẩu, không bấm nút Gửi/Xác nhận, không xoá dữ liệu. Cần có kịch bản (mục Kịch bản bên dưới).
                </p>
                <div v-if="detail?.quay" class="flex flex-wrap items-center gap-2">
                  <MTag v-if="detail.quay.actions" size="sm" color="info">Kịch bản thao tác: {{ detail.quay.actions.steps }} bước, {{ detail.quay.actions.lines }} câu</MTag>
                  <MTag v-if="detail.quay.video" size="sm" color="success">Đã quay{{ detail.quay.video.duration ? ` ${Math.round(detail.quay.video.duration)} giây` : '' }}</MTag>
                  <MTag v-if="detail.quay.error" size="sm" color="danger">Lần quay trước dừng: {{ detail.quay.error }}</MTag>
                  <MTooltip v-if="detail.quay.actions || detail.quay.video" content="Xoá kịch bản thao tác và bản quay của AI. Lần Dựng phim sau AI dò đường và quay lại từ đầu (dùng khi phần mềm đổi giao diện hoặc kịch bản đổi nhiều).">
                    <MButton variant="link" :loading="resettingQuay" @click="resetQuay"><template #icon><MIcon name="refresh" :size="16" /></template>Quay lại từ đầu</MButton>
                  </MTooltip>
                  <span v-for="n in detail.quay.actions?.notes ?? []" :key="n" class="field-hint w-full">! {{ n }}</span>
                </div>
              </template>

              <div v-else-if="c.tab === 'upload'">
                <MUpload :model-value="videoItems" :accept="sourceAccept" :maxSizeMB="8192" :label="scenes ? 'Kéo thả ảnh, video, giao diện phần mềm (png, jpg, mp4, mov… hoặc cả file zip)' : feature ? 'Kéo thả video quay màn hình hoặc ảnh chụp màn hình (mp4, mov, png, jpg…)' : 'Kéo thả video quay màn hình (mp4, mov, mkv…)'" @select-files="(fs) => pendingSources.push(...fs)" @oversized="(f) => tooBig(f, 8192)" @remove="(id) => removeUploaded(videoItems.find((x) => x.id === id), 'source')" />
                <p v-if="sourceErrors[c.id]?.upload" class="text-[var(--mds-text-danger)]" role="alert">{{ sourceErrors[c.id].upload }}</p>
              </div>

              <div v-else class="flex flex-col gap-2">
                <div class="grid gap-4" :class="driveFileLink(c) ? 'grid-cols-1' : 'grid-cols-[3fr_2fr]'">
                  <div data-field="sourcePath">
                    <label class="field-label">{{ c.tab === 'path' ? 'Đường dẫn thư mục nguồn' : 'Link Google Drive' }}</label>
                    <MInput :model-value="shownPath(c)" :placeholder="c.tab === 'path' ? 'Ví dụ: D:\Quay\Zimbra' : 'https://drive.google.com/drive/folders/…  hoặc link một file video'" clearable :error="sourceErrors[c.id]?.path" @update:model-value="(v) => setPath(c, v)">
                      <template #prefix><MIcon :name="c.tab === 'path' ? 'folder' : 'brand-google-drive'" :size="16" class="text-[var(--mds-icon-neutral)]" /></template>
                    </MInput>
                  </div>
                  <div v-if="!driveFileLink(c)" data-field="sourceFile">
                    <label class="field-label">{{ feature ? 'Tên file video, ảnh' : 'Tên file video' }}</label>
                    <MInput v-model="c.file" :placeholder="feature ? 'Để trống: lấy tất cả video và ảnh' : 'Để trống: lấy tất cả video'" clearable :error="sourceErrors[c.id]?.file">
                      <template #prefix><MIcon name="movie" :size="16" class="text-[var(--mds-icon-neutral)]" /></template>
                    </MInput>
                  </div>
                </div>
                <p v-if="c.tab === 'drive' && !connections.drive" class="field-hint !text-[var(--mds-text-warning)]">Chưa kết nối Google Drive: vào Thiết lập › Kết nối để ứng dụng tải video về.</p>
                <p v-if="driveFileLink(c)" class="field-hint">Link một file: ứng dụng tải đúng video đó. Muốn ghép nhiều video thì dán link thư mục.</p>
                <p v-else class="field-hint">
                  <template v-if="c.tab === 'drive'">Link thư mục (Chia sẻ › Sao chép đường liên kết). Tài khoản Drive đã kết nối phải xem được thư mục này. </template>
                  <template v-if="c.file.trim()">Chỉ lấy các file đã nhập, ghép theo đúng thứ tự nhập. Nhiều file cách nhau bằng dấu ; (ví dụ <b>buoc1; buoc2</b>). Không cần gõ phần đuôi .mp4.</template>
                  <template v-else>Để trống tên file: lấy tất cả {{ feature ? 'video và ảnh' : 'video' }} trong thư mục, ghép lần lượt theo tên file (buoc1, buoc2, … buoc10).</template>
                </p>
              </div>
            </div>
            <!-- video đã tải lên mà không còn nguồn "tải lên" vẫn được ghép vào cuối phim (máy NTNANH2 14/12) -->
            <p v-if="videoCount && !hasUploadCard" class="field-hint !text-[var(--mds-text-warning)]">Phim còn {{ videoCount }} {{ feature ? 'file video, ảnh' : 'video' }} đã tải lên ({{ [...uploadedVideos, ...pendingSources.map((f) => f.name)].join(', ') }}): khi dựng sẽ được ghép sau cùng. Không dùng thì thêm nguồn "{{ uploadLabel }}" rồi xoá.</p>
            <MButton variant="secondary" class="self-start" :disabled="form.sources.length >= MAX_SOURCES" @click="addSource">
              <template #icon><MIcon name="plus" :size="16" /></template>
              {{ scenes ? 'Thêm nguồn tư liệu' : 'Thêm nguồn phim' }}
            </MButton>
            <div v-if="!scenes">
              <label class="field-label">Tỷ lệ và kích thước đầu ra</label>
              <MRadioGroup v-model="form.size" :options="sizeOptions" />
            </div>
          </div>
        </section>

        <!-- 3. Kịch bản -->
        <section class="mds-card p-6">
          <h2 class="mb-1 text-[16px] font-semibold leading-[22px]">Kịch bản</h2>
          <p class="mb-3 text-[var(--mds-text-secondary)]">
            <template v-if="scenes">Dán hoặc tải kịch bản TW đã viết. AI đọc cả cột hình ảnh, ghi chú, link và lấy bản thoại mới nhất, giữ nguyên câu chữ. Chưa có kịch bản thì ghi ý tưởng ở ô "Yêu cầu, góp ý cho AI", AI viết lời rồi chờ bạn duyệt.</template>
            <template v-else-if="feature">Dán hoặc tải kịch bản TW đã viết (AI giữ nguyên câu chữ, chỉ tách câu và nhắc chỗ dùng từ ngữ quảng cáo). Chưa có kịch bản thì để AI viết từ release note, trang help và hình: mở đầu bằng khó khăn của khách hàng, giới thiệu giá trị tính năng, kết bằng lợi ích.</template>
            <template v-else>Dán hoặc tải kịch bản TW đã viết; AI giữ nguyên câu chữ, chỉ tách câu cho khớp màn hình. Chưa có kịch bản thì để AI viết từ trang help và video.</template>
          </p>
          <MTabs v-model="scriptTab" :tabs="scriptTabs" variant="pill" />
          <div class="mt-4">
            <div v-show="scriptTab === 'paste'">
              <MTextarea v-model="form.scriptText" :rows="10" :maxlength="100000" placeholder="Dán lời thoại hoặc kịch bản (mỗi câu/bước một dòng)…" />
                <div v-if="adOf(form.scriptText).length" class="mt-1 flex flex-wrap items-center gap-1" role="alert">
                  <span class="text-[var(--mds-text-danger)]">Kịch bản vi phạm quy định quảng cáo, phim sẽ bị từ chối dựng tới khi sửa:</span>
                  <MTooltip v-for="a in adOf(form.scriptText)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip>
                </div>
            </div>
            <div v-show="scriptTab === 'file'">
              <MUpload :model-value="scriptItems" accept=".xlsx,.docx,.txt,.md,.csv,.srt,.pdf" :maxSizeMB="50" label="Kéo thả file kịch bản (Excel, Word, txt, pdf)" @select-files="(fs) => pendingScripts.push(...fs)" @oversized="(f) => tooBig(f, 50)" @remove="(id) => removeUploaded(scriptItems.find((x) => x.id === id), 'script')" />
            </div>
            <div v-show="scriptTab === 'path'" class="flex flex-col gap-2">
              <div class="grid grid-cols-[3fr_2fr] gap-4">
                <div data-field="scriptPath">
                  <label class="field-label">Đường dẫn thư mục kịch bản</label>
                  <MInput v-model="form.scriptPath" placeholder="D:\Kich ban\Zimbra  hoặc  link Google Drive" clearable :error="errors.scriptPath" @blur="validateField('scriptPath', form.scriptPath)">
                    <template #prefix><MIcon :name="/^https?:/i.test(form.scriptPath) ? 'brand-google-drive' : 'folder'" :size="16" class="text-[var(--mds-icon-neutral)]" /></template>
                  </MInput>
                </div>
                <div data-field="scriptFile">
                  <label class="field-label">Tên file kịch bản</label>
                  <MInput v-model="form.scriptFile" placeholder="Ví dụ: kich-ban-zimbra.xlsx" clearable :error="errors.scriptFile" @blur="validateField('scriptFile', form.scriptFile)">
                    <template #prefix><MIcon name="file-text" :size="16" class="text-[var(--mds-icon-neutral)]" /></template>
                  </MInput>
                </div>
              </div>
              <p class="field-hint">
                Excel, Word, txt hoặc pdf. Tên file có hoặc không có phần đuôi (.xlsx) đều được. Để trống tên file: lấy mọi file kịch bản trong thư mục. Nhiều file cách nhau bằng dấu ;.
                Không nhập đường dẫn kịch bản: ứng dụng tự lấy file kịch bản nằm cùng thư mục với bản quay màn hình.
              </p>
            </div>
            <div v-if="scriptTab === 'file' || scriptTab === 'path'" class="mt-4" data-field="scriptSheet">
              <label class="field-label">Sheet kịch bản trong file Excel</label>
              <div class="flex items-start gap-2">
                <div class="min-w-0 flex-1">
                  <MCombobox v-model="sheetSel" multiple allow-create :options="sheetOptions" :loading="sheetsLoading"
                    :error="sheetMissingMsg"
                    placeholder="Để trống: AI đọc mọi sheet. Chọn hoặc gõ tên sheet rồi nhấn Enter"
                    @focus="loadSheets()" @create="addSheet" />
                </div>
                <MButton variant="secondary" :loading="sheetsLoading" @click="loadSheets(true)">
                  <template #icon><MIcon name="refresh" :size="16" /></template>
                  Lấy danh sách sheet
                </MButton>
              </div>
              <p v-if="sheetsLoading" class="field-hint">{{ fromDrive ? 'Đang tải file kịch bản từ Google Drive để đọc tên sheet…' : 'Đang đọc file kịch bản…' }}</p>
              <p v-else-if="sheetsError" class="field-hint !text-[var(--mds-text-danger)]">{{ sheetsError }}</p>
              <p v-else-if="sheetFiles && !sheetFiles.length" class="field-hint">Không thấy file Excel (.xlsx) kịch bản ở chỗ đã nhập. Vẫn gõ được tên sheet; file Word, txt, pdf không có sheet.</p>
              <p v-else-if="sheetFiles" class="field-hint">
                Đã đọc <template v-for="(f, i) in sheetFiles" :key="f.name">{{ i ? '; ' : '' }}<b>{{ f.name }}</b>: {{ f.sheets ? `${f.sheets.length} sheet` : f.error }}</template>.
                Chọn một hoặc nhiều sheet; để trống thì AI đọc mọi sheet.
              </p>
              <p v-else class="field-hint">Bấm "Lấy danh sách sheet" để chọn từ file (ứng dụng chỉ đọc tên sheet, không tốn lượt AI), hoặc gõ tên sheet. Đổi sheet khi phim đã có kịch bản: vào tab Kịch bản của phim bấm "AI viết lại kịch bản".</p>
            </div>
            <div v-show="scriptTab === 'help'" class="flex flex-col gap-3">
              <div v-if="feature" data-field="featureNote">
                <label class="field-label">Release note / mô tả tính năng</label>
                <MTextarea v-model="form.featureNote" :rows="6" :maxlength="20000" :error="errors.featureNote" placeholder="Khách hàng đang gặp khó khăn gì, tính năng mới giải quyết thế nào, dành cho ai, lợi ích mang lại…" />
              </div>
              <div data-field="helpUrl">
                <label class="field-label">Link trang help{{ feature ? ' (tuỳ chọn)' : '' }}</label>
                <MInput v-model="form.helpUrl" placeholder="https://helpamis.misa.vn/…" clearable :error="errors.helpUrl" @blur="validateField('helpUrl', form.helpUrl)" />
              </div>
              <div class="flex items-center gap-3">
                <MButton variant="ai" :loading="saving === 'script' || !!genJob" :disabled="!!saving || !!genJob" @click="genFromHelp">
                  <template #icon><MIcon name="sparkles" :size="16" /></template>
                  {{ helpBase ? 'Sinh lại kịch bản' : feature ? 'Sinh kịch bản giới thiệu' : 'Sinh kịch bản hướng dẫn' }}
                </MButton>
                <span class="text-[var(--mds-text-secondary)]">{{ helpBase ? 'AI viết lại từ đầu, thay lời thoại bên dưới.' : feature ? 'Lưu phim, rồi AI đọc release note, trang help và hình để viết lời thoại ngay bên dưới.' : 'Lưu phim, rồi AI đọc trang help + video để viết lời thoại ngay bên dưới.' }}</span>
              </div>
              <div v-if="genJob" class="flex items-center gap-2 rounded-lg bg-[var(--mds-brand-50)] px-3 py-2" role="status">
                <MSpinner :size="16" />
                <span class="min-w-0 flex-1 truncate">{{ genStatus }}</span>
              </div>
              <p v-if="genError" class="text-[var(--mds-text-danger)]" role="alert">{{ genError }}</p>
              <div v-if="helpBase && !genJob" data-field="helpDraft">
                <label class="field-label">Kịch bản AI viết <span class="font-normal text-[var(--mds-text-secondary)]">({{ helpLines.length }} câu, mỗi dòng một câu)</span></label>
                <MTextarea v-model="helpDraft" :rows="Math.min(16, Math.max(6, helpLines.length + 1))" />
                <div v-if="adOf(helpDraft).length" class="mt-1 flex flex-wrap items-center gap-1" role="alert">
                  <span class="text-[var(--mds-text-danger)]">Lời thoại vi phạm quy định quảng cáo, phim sẽ bị từ chối dựng tới khi sửa:</span>
                  <MTooltip v-for="a in adOf(helpDraft)" :key="a.term" :content="a.hint"><MTag size="sm" color="danger">{{ AD_LABEL[a.type] }}: {{ a.term }}</MTag></MTooltip>
                </div>
                <p class="field-hint">
                  Sửa trực tiếp, thêm hoặc xoá dòng; bấm Lưu để ghi vào kịch bản phim.
                  <template v-if="detail?.hasStoryboard"> Phim đã dựng: sửa xong vào tab Kịch bản của phim để đọc lại giọng.</template>
                  <template v-else> Cách đọc từng câu chỉnh ở tab Kịch bản của phim.</template>
                </p>
              </div>
            </div>
          </div>
          <p v-if="scriptTab !== 'help' && form.helpUrl" class="field-hint">Có link help: AI dùng thêm để gọi đúng tên chức năng.</p>
          <!-- Beta 22/12: góp ý cho AI ngay từ lần dựng đầu (trước đây phải dựng xong mới góp ý được) -->
          <div class="mt-5 border-t border-[var(--mds-border-light)] pt-4" data-field="aiNote">
            <label class="field-label">Yêu cầu, góp ý cho AI <span class="font-normal text-[var(--mds-text-secondary)]">(tuỳ chọn)</span></label>
            <MTextarea v-model="form.aiNote" :rows="4" :maxlength="20000" :error="errors.aiNote" :placeholder="aiNoteHint" />
            <p class="field-hint">AI làm theo ngay từ lần dựng đầu ({{ scenes ? 'lập bảng phân cảnh, tạo hình' : 'viết kịch bản, lập kế hoạch hình' }}{{ auto ? ', quay màn hình' : '' }}) và cả các lần sửa sau. Phim dựng xong vẫn góp ý thêm được ở tab "Góp ý cho AI".</p>
          </div>
        </section>

        <!-- 4. Giọng đọc -->
        <section class="mds-card p-6">
          <div class="mb-4 flex items-center justify-between">
            <h2 class="text-[16px] font-semibold leading-[22px]">Giọng đọc</h2>
            <MButton variant="link" @click="goVoices">
              <template #icon><MIcon name="microphone-2" :size="16" /></template>
              Clone giọng mới
            </MButton>
          </div>
          <div class="mb-4" data-field="voiceSource">
            <label class="field-label">Lời đọc lấy từ</label>
            <MRadioGroup v-model="form.voiceSource" :options="voiceSources" />
          </div>
          <div v-if="form.voiceSource === 'upload'" class="flex flex-col gap-2">
            <MUpload :model-value="voiceItems" accept=".mp3,.wav,.m4a,.flac,.ogg,.aac" :multiple="false" :maxSizeMB="2048" label="Kéo thả file voice đã thu (mp3, wav, m4a…), đọc đủ cả kịch bản trong một file" @select-files="pickVoice" @oversized="(f) => tooBig(f, 2048)" @remove="removeVoice" @retry="save()" />
            <p v-if="voiceErr" class="text-[var(--mds-text-danger)]" role="alert">{{ voiceErr }}</p>
            <p class="field-hint">Ứng dụng chuẩn âm lượng rồi tự cắt file thành từng câu theo kịch bản (dựa vào chỗ nghỉ giữa các câu), nên cần kịch bản đúng như lời đã thu và nghỉ rõ giữa các câu. Dựng xong, nghe lại và chỉnh điểm cắt ở tab Kịch bản và giọng của phim.</p>
          </div>
          <div v-else-if="form.voiceSource === 'oneai'" class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <MButton variant="secondary" :loading="oneaiBusy === 'login'" @click="openOneai">
                <template #icon><MIcon name="login" :size="16" /></template>
                Mở OneAI để đăng nhập
              </MButton>
              <MButton variant="secondary" :loading="oneaiBusy === 'list'" :disabled="!!oneaiBusy" @click="loadOneai(true)">
                <template #icon><MIcon name="refresh" :size="16" /></template>
                Lấy danh sách giọng
              </MButton>
              <MButton variant="ghost" :disabled="!!oneaiBusy" @click="openOneai" title="Mở trang tạo voice OneAI: bấm Chọn giọng › Tạo giọng cá nhân để clone giọng của bạn, xong bấm Lấy danh sách giọng">
                <template #icon><MIcon name="microphone" :size="16" /></template>
                Tạo giọng cá nhân trên OneAI
              </MButton>
              <span v-if="oneai.at" class="text-[var(--mds-text-secondary)]">Cập nhật {{ fmtDate(oneai.at) }}</span>
            </div>
            <template v-if="oneai.voices.length">
              <MTabs v-model="oneaiGroup" :tabs="oneaiTabs" variant="pill" />
              <div class="flex flex-wrap items-start gap-2">
                <div class="w-[560px] max-w-full">
                  <MCombobox v-model="oneaiPick" :options="oneaiOptions" :placeholder="oneaiGroup === 'clone' ? 'Chọn giọng clone của tài khoản OneAI' : 'Chọn giọng đọc'" />
                </div>
                <SampleButton :voice-id="form.oneaiVoice ? `oneai:${form.oneaiVoice.id}` : ''" />
              </div>
              <SampleHint :voice-id="form.oneaiVoice ? `oneai:${form.oneaiVoice.id}` : ''" />
            </template>
            <p v-else-if="form.oneaiVoice" class="field-hint">Đang chọn: {{ form.oneaiVoice.name }}. Bấm "Lấy danh sách giọng" để đổi giọng khác.</p>
            <p v-if="voiceErr" class="text-[var(--mds-text-danger)]" role="alert">{{ voiceErr }}</p>
            <p class="field-hint">Ứng dụng mở trang tạo voice của OneAI ({{ oneai.url || 'misajsc.amis.vn/oneai/ai-studio/text-to-speech' }}) trong một cửa sổ Chrome riêng cho OneAI (tách khỏi Chrome quay dùng tài khoản demo, nên đổi tài khoản demo không mất phiên OneAI). Chưa đăng nhập thì ứng dụng chờ TW đăng nhập tài khoản MISA trong cửa sổ đó, xong tự về trang tạo voice. Đăng nhập một lần dùng cho các phim sau, kể cả khi đóng Chrome hay tắt máy, tới khi OneAI tự hết phiên. Lời đọc tính credit OneAI của tài khoản đăng nhập.</p>
          </div>
          <template v-else>
            <MRadioGroup v-model="voiceMode" :options="voiceModes" />
            <div class="mt-3 flex items-start gap-2">
              <div v-if="voiceMode === 'other'" class="w-[440px]">
                <MCombobox v-model="voicePick" :options="voiceOptions" placeholder="Chọn giọng VieNeu hoặc giọng đã clone" />
              </div>
              <SampleButton :voice-id="sampleId" />
            </div>
            <SampleHint :voice-id="sampleId" />
          </template>
          <p class="field-hint">Đọc tiếng Việt theo quy tắc của TW (anh/chị, tên tiếng Anh, viết tắt…). Từ hay đọc sai ghi ở trang <a href="#/tu-dien" class="text-[var(--mds-text-link-brand)] hover:underline">Từ điển</a> (dùng chung mọi phim); cách đọc riêng của phim sửa ở tab Kịch bản.</p>
        </section>

        <!-- 5. Tuỳ chọn hiển thị -->
        <section class="mds-card p-6">
          <h2 class="mb-4 text-[16px] font-semibold leading-[22px]">Tuỳ chọn hiển thị</h2>
          <div class="grid grid-cols-2 gap-x-6 gap-y-4">
            <div class="col-span-2"><MSwitch v-model="form.options.dataTag" :label="scenes ? 'Gắn nhãn “Dữ liệu minh họa” ở cảnh có màn hình phần mềm' : feature ? 'Gắn nhãn “Dữ liệu minh họa” ở góc dưới phải' : 'Gắn nhãn “Dữ liệu mẫu” ở góc dưới trái'" /></div>
            <div>
              <label class="field-label">Phụ đề</label>
              <MSelect v-model="form.options.subtitles" :options="subtitleOptions" />
            </div>
            <div v-if="scenes">
              <label class="field-label">Nhạc nền</label>
              <MSelect v-model="form.creative.music" :options="musicOptions" />
            </div>
            <div v-else>
              <label class="field-label">Nền phía sau thẻ tóm tắt, các bước, lưu ý</label>
              <MSelect v-model="form.options.backdrop" :options="backdropOptions" />
            </div>
            <div v-if="scenes" class="col-span-2"><MSwitch v-model="form.creative.aiLabel" label="Ghi “Hình ảnh tạo bởi AI” ở cảnh do AI tạo" /></div>
            <div class="col-span-2" data-field="mask">
              <label class="field-label">Che thông tin trên màn hình quay</label>
              <div class="grid grid-cols-2 gap-x-6 gap-y-2">
                <MCheckbox v-for="m in MASKS" :key="m.key" v-model="form.options.mask[m.key]" :label="`${m.label} (${m.hint})`" />
              </div>
              <p v-if="scenes" class="field-hint">Áp dụng cho màn hình phần mềm: AI thay dữ liệu thật thuộc các loại đã chọn bằng dữ liệu giả. Không ảnh hưởng tới người trong cảnh AI tạo.</p>
              <p v-else-if="feature" class="field-hint">Quy tắc phim tính năng mới: che mọi thông tin định danh cá nhân, tổ chức, kể cả dữ liệu giả lập (mặc định chọn hết). Đổi lựa chọn khi phim đã dựng: trang phim sẽ có nút để AI che lại.</p>
              <p v-else class="field-hint">AI chỉ che các loại đã chọn, loại khác giữ nguyên (dữ liệu quay là dữ liệu demo). Bỏ chọn hết thì không che gì. Đổi lựa chọn khi phim đã dựng: trang phim sẽ có nút để AI che lại.</p>
            </div>
            <div v-if="K.music && !scenes" class="col-span-2"><MSwitch v-model="form.options.music" label="Nhạc nền (mặc định tắt theo quy chuẩn TW)" /></div>
            <p v-else-if="!scenes" class="field-hint col-span-2">Phim giới thiệu tính năng mới không dùng nhạc nền và không có intro (chỉ outro MISA), theo quy tắc của đội TW.</p>
            <template v-if="scenes ? form.creative.music !== 'none' : K.music && form.options.music">
              <div v-if="!scenes || form.creative.music === 'file'">
                <label class="field-label">File nhạc nền</label>
                <MUpload :model-value="pendingMusic ? [{ id: 'm', name: pendingMusic.name, size: pendingMusic.size, status: 'done' }] : detail?.film?.hasMusic ? [{ id: 'm0', name: detail.film.musicName, size: 0, status: 'done' }] : []" accept=".mp3,.m4a,.wav,.aac,.ogg" :multiple="false" :maxSizeMB="60" label="Tải nhạc nền (mp3, m4a, wav)" @select-files="pickMusic" @oversized="(f) => tooBig(f, 60)" @remove="pendingMusic = null" />
              </div>
              <div>
                <label class="field-label">Âm lượng nhạc nền</label>
                <MSelect v-model="form.options.musicVolume" :options="volumeOptions" />
              </div>
            </template>
          </div>
        </section>

        <!-- 6. Xuất bản -->
        <section class="mds-card p-6">
          <h2 class="mb-4 text-[16px] font-semibold leading-[22px]">Tự động đẩy lên sau khi dựng xong</h2>
          <div class="flex flex-col gap-4">
            <div class="flex items-center gap-3">
              <MIcon name="brand-google-drive" :size="20" class="text-[var(--mds-icon-neutral)]" />
              <span>Google Drive chung của TW (luôn đẩy, ghi kèm Sheet tổng hợp)</span>
              <MTag v-if="!connections.drive" size="sm" color="danger">Chưa kết nối</MTag>
              <MTag v-else size="sm" color="success">Đã kết nối</MTag>
            </div>
            <div class="flex items-center gap-3">
              <MSwitch v-model="form.publish.vimeo" label="Vimeo" />
              <MTag v-if="!connections.vimeo" size="sm" color="warning">Chưa kết nối</MTag>
            </div>
            <div v-if="form.publish.vimeo" class="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg bg-[var(--mds-bg-disabled)] p-4">
              <div>
                <label class="field-label">Tiêu đề trên Vimeo</label>
                <MInput v-model="form.publish.vimeoTitle" :placeholder="`Để trống: ${defaultTitle}`" />
              </div>
              <div>
                <label class="field-label">Quyền xem</label>
                <MSelect v-model="form.publish.vimeoPrivacy" :options="privacyOptions" />
              </div>
              <div class="col-span-2">
                <label class="field-label">Mô tả</label>
                <MTextarea v-model="form.publish.vimeoDescription" :rows="3" :maxlength="5000" :placeholder="form.publish.autoDescribe ? 'Để trống: AI viết mô tả từ lời thoại khi đẩy lên (dùng chung cho YouTube).' : 'Để trống: đẩy lên không có mô tả.'" />
              </div>
            </div>
            <div class="flex items-center gap-3">
              <MSwitch v-model="form.publish.youtube" label="YouTube (mỗi lần dựng xong là một video mới)" />
              <MTag v-if="!connections.youtube" size="sm" color="warning">Chưa kết nối</MTag>
            </div>
            <div v-if="form.publish.youtube" class="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg bg-[var(--mds-bg-disabled)] p-4">
              <div v-if="meta?.ytChannels?.length || form.publish.youtubeChannelId" class="col-span-2">
                <YoutubeTarget v-model:channel-id="form.publish.youtubeChannelId" v-model:channel-name="form.publish.youtubeChannel" v-model:playlists="form.publish.youtubePlaylists" :channels="meta?.ytChannels ?? []" :default-id="meta?.ytDefault ?? ''" />
              </div>
              <div>
                <label class="field-label">Tên video trên YouTube</label>
                <MInput v-model="form.publish.youtubeTitle" :maxlength="100" :placeholder="`Để trống: ${defaultYtTitle}`" />
              </div>
              <div>
                <label class="field-label">Chế độ hiển thị</label>
                <MSelect v-model="form.publish.youtubePrivacy" :options="ytPrivacyOptions" />
              </div>
              <div class="col-span-2">
                <label class="field-label">Mô tả</label>
                <MTextarea v-model="form.publish.youtubeDescription" :rows="3" :maxlength="5000" :placeholder="form.publish.autoDescribe ? 'Để trống: dùng mô tả Vimeo; cả hai trống thì AI viết từ lời thoại khi đẩy lên.' : 'Để trống: dùng mô tả của Vimeo.'" />
              </div>
            </div>
            <div v-if="form.publish.vimeo || form.publish.youtube" class="flex flex-col gap-4 rounded-lg bg-[var(--mds-bg-disabled)] p-4">
              <div class="font-semibold">Ảnh thumbnail và mô tả (dùng cho Vimeo và YouTube)</div>
              <div class="grid grid-cols-[1fr_240px] gap-6">
                <div class="flex flex-col gap-3">
                  <MRadioGroup v-model="form.publish.thumbMode" :options="thumbModes" direction="vertical" />
                  <div v-if="form.publish.thumbMode === 'frame'" class="flex items-center gap-2">
                    <div class="w-[120px]"><MInput v-model="form.publish.thumbAt" type="number" /></div>
                    <span class="text-[var(--mds-text-secondary)]">{{ !K.intro ? 'giây của phim (phim không có intro)' : 'giây (tính cả intro 9 giây đầu phim)' }}</span>
                  </div>
                  <MUpload v-if="form.publish.thumbMode === 'upload'" :model-value="pendingThumb ? [{ id: 't', name: pendingThumb.name, size: pendingThumb.size, status: 'done' }] : []" accept=".jpg,.jpeg,.png,.webp" :multiple="false" :maxSizeMB="10" label="Tải ảnh thumbnail (16:9, JPG/PNG/WebP)" @select-files="pickThumb" @oversized="(f) => tooBig(f, 10)" @remove="pendingThumb = null" />
                  <p class="field-hint">Khung hình tự chụp lại sau mỗi lần render. Đổi ảnh sau khi phim đã đẩy lên: vào tab Xuất bản của phim.</p>
                </div>
                <div class="flex flex-col gap-1">
                  <span class="field-label">Xem trước</span>
                  <div class="grid aspect-video w-full place-items-center overflow-hidden rounded-lg bg-[var(--mds-bg)]">
                    <img v-if="form.publish.thumbMode === 'upload' && thumbPreview" :src="thumbPreview" alt="Ảnh thumbnail" class="h-full w-full object-cover" />
                    <span v-else class="px-3 text-center text-[12px] text-[var(--mds-text-muted)]">{{ form.publish.thumbMode === 'none' ? 'Không đặt thumbnail' : form.publish.thumbMode === 'upload' ? 'Chưa chọn ảnh' : 'Chụp tự động khi dựng xong' }}</span>
                  </div>
                </div>
              </div>
              <MSwitch v-model="form.publish.autoDescribe" label="Ô mô tả để trống thì AI viết mô tả từ lời thoại khi đẩy lên (lưu lại để sửa ở tab Xuất bản)" />
            </div>
            <p v-if="(form.publish.vimeo && !connections.vimeo) || (form.publish.youtube && !connections.youtube)" class="field-hint">Kết nối tài khoản ở Thiết lập trước khi dựng, nếu không phim chỉ lưu trên máy.</p>
          </div>
        </section>
      </div>
    </div>

    <!-- Lưu/Hủy ghim cuối form; Primary ngoài cùng bên phải -->
    <div v-if="!loading" class="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--mds-border-light)] bg-[var(--mds-bg)] px-4 py-3">
      <span class="text-[var(--mds-text-secondary)]">
        <span v-if="!connections.drive && !saving" class="inline-flex items-center gap-1 text-[var(--mds-text-danger)]" role="alert">
          <MIcon name="alert-circle" :size="16" />Chưa kết nối Drive chung của TW nên chưa dựng được phim. <a href="#/settings?tab=connect" class="whitespace-nowrap underline">Kết nối</a>
        </span>
        <template v-if="saving && uploadingList.length">Đang tải file lên… {{ uploadingList.filter((x) => x.status === 'done').length }}/{{ uploadingList.length }}</template>
      </span>
      <div class="flex items-center gap-2">
        <MButton variant="secondary" :disabled="!!saving" @click="cancel">Hủy</MButton>
        <MTooltip content="Lưu" shortcut="Ctrl+S">
          <MButton variant="secondary" :loading="saving === 'detail'" :disabled="!!saving && saving !== 'detail'" @click="save('detail')">Lưu</MButton>
        </MTooltip>
        <MButton variant="primary" :loading="saving === 'make'" :disabled="(!!saving && saving !== 'make') || !connections.drive" @click="save('make')">
          <template #icon><MIcon name="player-play" :size="16" /></template>
          Lưu và dựng phim
        </MButton>
      </div>
    </div>

    <MDialog :model-value="!!leaveTo" type="confirm" :title="isNew ? 'Lưu phim đang khai báo?' : 'Lưu thay đổi của phim?'" @update:model-value="(v) => !v && (leaveTo = null)">
      <p>Phần khai báo trên form chưa được lưu. Rời trang mà không lưu thì phần này sẽ mất.</p>
      <template #footer>
        <MButton variant="secondary" @click="leaveTo = null">Ở lại</MButton>
        <MButton variant="secondary" @click="leaveDiscard">Không lưu</MButton>
        <MButton variant="primary" @click="leaveSave">Lưu</MButton>
      </template>
    </MDialog>
  </div>
</template>
