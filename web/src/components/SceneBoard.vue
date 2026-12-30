<script setup>
// Beta 29/12 — phim Sự kiện, PR: bảng phân cảnh (tools/creative/director.mjs). TW duyệt ở hai chốt:
//  1) phân cảnh: ý tưởng, cách làm, lời đọc từng cảnh (chưa tốn credit OneAI);
//  2) ảnh từng cảnh: ảnh khung hình thật của phim, trước khi tạo video.
// Sửa một cảnh: bấm vào ảnh (sửa tay) hoặc "Góp ý cảnh này" (AI sửa đúng cảnh đó, cảnh khác giữ nguyên).
import { computed, onMounted, reactive, ref, watch } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MTag from './mds/MTag.vue';
import MTextarea from './mds/MTextarea.vue';
import MInput from './mds/MInput.vue';
import MSelect from './mds/MSelect.vue';
import MDrawer from './mds/MDrawer.vue';
import MSpinner from './mds/MSpinner.vue';
import MTooltip from './mds/MTooltip.vue';
import MEmptyState from './mds/MEmptyState.vue';
import MImageViewer from './mds/MImageViewer.vue';
import { useToast } from './mds/toast.js';
import { get, post, put, fmtTime } from '../lib/api.js';

const props = defineProps({
  slug: { type: String, required: true },
  busy: { type: Boolean, default: false },
  bust: { type: Number, default: 0 }, // đổi khi một việc của phim chạy xong → tải lại
});
const emit = defineEmits(['changed']);
const toast = useToast();
const b = ref(null);
const loading = ref(true);
const fail = (e) => toast.error(e.hint ? `${e.message} ${e.hint}` : e.message);
async function load() {
  try { b.value = await get(`/api/films/${props.slug}/scenes`); } catch (e) { fail(e); } finally { loading.value = false; }
}
onMounted(load);
watch(() => props.bust, load);

const KIND = {
  'ai-video': { label: 'Video AI', icon: 'video', color: 'brand' },
  'ai-anh': { label: 'Ảnh AI', icon: 'photo', color: 'info' },
  'do-hoa': { label: 'Đồ hoạ', icon: 'chart-bar', color: 'success' },
  'man-hinh': { label: 'Màn hình phần mềm', icon: 'layout-grid', color: 'warning' },
  'tu-lieu': { label: 'Tư liệu của TW', icon: 'folder', color: 'neutral' },
};
const kindOptions = Object.entries(KIND).map(([value, k]) => ({ value, label: k.label }));
const gen = (f) => `/api/films/${props.slug}/gen/${f}`;
const material = (id) => `/api/films/${props.slug}/material/${id}`;
const materialOf = (id) => b.value?.materials.find((m) => m.id === id);
/** hình đại diện của cảnh quay: khung hình phim đã dựng → ảnh AI → tư liệu */
const thumb = (x) => (x.still ? gen(x.still) : x.image ? gen(x.image) : x.material && materialOf(x.material)?.kind === 'image' ? material(x.material) : null);
const shots = computed(() => (b.value?.scenes ?? []).flatMap((s) => s.shots.map((x) => ({ ...x, scene: s.id }))));
const at = (t) => (t == null ? '' : fmtTime(t));
const sec = (n) => `${String(Math.round(n * 10) / 10).replace('.', ',')} giây`;
const num = (n) => Math.ceil(n ?? 0).toLocaleString('vi-VN');
const materialOptions = computed(() => [{ value: '', label: 'Không dùng' }, ...(b.value?.materials ?? []).map((m) => ({ value: m.id, label: `${m.id} · ${m.name}` }))]);
const badLinks = computed(() => (b.value?.links ?? []).filter((l) => !l.ok));

// ───── xem ảnh lớn
const viewer = ref(false);
const viewerIndex = ref(0);
const images = computed(() => shots.value.filter(thumb).map((x) => ({ src: thumb(x), name: `${x.id} · ${x.title}` })));
function zoom(x) { viewerIndex.value = Math.max(0, images.value.findIndex((i) => i.name.startsWith(`${x.id} ·`))); viewer.value = true; }

// ───── duyệt chốt
const working = ref('');
async function act(key, fn, ok) {
  working.value = key;
  try { const r = await fn(); if (ok) toast.success(ok); emit('changed'); return r ?? true; } catch (e) { fail(e); return null; } finally { working.value = ''; }
}
const approve = () => act('approve', () => post(`/api/films/${props.slug}/scenes/approve`, { gate: b.value.gate }),
  b.value.gate === 'storyboard' ? 'Đã duyệt phân cảnh. Ứng dụng tạo ảnh từng cảnh rồi chờ bạn duyệt lần nữa.' : 'Đã duyệt ảnh. Ứng dụng tạo video từng cảnh rồi dựng phim.');
const update = () => act('update', () => post(`/api/films/${props.slug}/run`, { action: 'make' }), 'Đang làm lại các cảnh đã đổi; cảnh khác giữ nguyên.');
const GATE = {
  storyboard: { title: 'Chờ bạn duyệt phân cảnh', text: 'Đọc ý tưởng và lời từng cảnh. Cảnh nào chưa ưng thì sửa trực tiếp hoặc góp ý cho AI. Bước này chưa tạo hình nên chưa tốn credit OneAI.', button: 'Duyệt phân cảnh' },
  images: { title: 'Chờ bạn duyệt ảnh từng cảnh', text: 'Ảnh dưới đây là khung hình thật của phim. Cảnh nào chưa đẹp thì tạo lại hoặc góp ý; duyệt xong ứng dụng mới tạo video (phần tốn credit nhất).', button: 'Duyệt ảnh, dựng phim' },
};

// ───── góp ý một cảnh
const asking = ref('');
const note = ref('');
function ask(s) { asking.value = asking.value === s.id ? '' : s.id; note.value = ''; }
async function sendNote(s) {
  if (!note.value.trim()) return;
  if (await act(`fix:${s.id}`, () => post(`/api/films/${props.slug}/scenes/${s.id}/fix`, { note: note.value }), `AI đang sửa cảnh ${s.id}. Cảnh khác giữ nguyên.`)) { asking.value = ''; note.value = ''; }
}

// ───── sửa lời đọc ngay trên thẻ cảnh
const says = reactive({});
const sayDirty = (s) => says[s.id] !== undefined && says[s.id].trim() !== s.say;
async function saveScene(s, body, ok) {
  working.value = `save:${s.id}`;
  try { b.value = await put(`/api/films/${props.slug}/scenes/${s.id}`, body); toast.success(ok); emit('changed'); return true; } catch (e) { fail(e); return false; } finally { working.value = ''; }
}
async function saveSay(s) { if (await saveScene(s, { say: says[s.id] }, `Đã lưu lời cảnh ${s.id}.`)) delete says[s.id]; }

// ───── ngăn sửa một cảnh quay
const edit = ref(null); // { scene, id, title, kind, prompt, motion, material, seconds }
const editing = computed(() => shots.value.find((x) => x.id === edit.value?.id));
const isAi = computed(() => edit.value?.kind?.startsWith('ai-'));
const open = (s, x) => { edit.value = { scene: s.id, id: x.id, title: x.title, kind: x.kind, prompt: x.prompt, motion: x.motion, material: x.material ?? '', seconds: x.seconds }; };
async function saveShot(redo = null) {
  const e = edit.value, x = editing.value, shot = { id: e.id, ...(redo ? { redo } : {}) };
  for (const f of ['title', 'kind', 'prompt', 'motion', 'material', 'seconds']) if (String(e[f] ?? '') !== String(x[f] ?? '')) shot[f] = e[f];
  if (Object.keys(shot).length === 1) { edit.value = null; return; }
  if (await saveScene({ id: e.scene }, { shots: [shot] }, redo ? 'Đã đánh dấu làm lại. Bấm "Cập nhật các cảnh đã đổi" khi sửa xong.' : `Đã lưu cảnh quay ${e.id}.`)) edit.value = null;
}
const dirty = computed(() => Object.keys(says).some((id) => { const s = b.value?.scenes.find((q) => q.id === id); return s && sayDirty(s); }));
defineExpose({ dirty });
</script>

<template>
  <div v-if="loading" class="grid place-items-center p-10"><MSpinner :size="24" /></div>
  <section v-else-if="!b?.scenes.length" class="mds-card p-10">
    <MEmptyState type="initial" :title="busy ? 'AI đang lập bảng phân cảnh…' : 'Chưa có bảng phân cảnh'" :description="busy ? 'AI đọc kịch bản, xem tư liệu rồi nghĩ hình cho từng câu. Xong sẽ hiện ở đây để bạn duyệt.' : 'Bấm Dựng phim: AI đọc kịch bản và tư liệu, lập bảng phân cảnh rồi chờ bạn duyệt. Chưa tạo hình, chưa tốn credit OneAI.'" />
  </section>
  <template v-else>
    <!-- chốt duyệt -->
    <section class="mds-card p-4" data-section="scene-gate" :class="b.gate && !busy ? 'ring-2 ring-[var(--mds-warning)]' : ''">
      <div class="flex items-start gap-4">
        <div class="min-w-0 flex-1">
          <h2 class="text-[16px] font-semibold">{{ busy ? 'Đang xử lý phim' : b.gate ? GATE[b.gate].title : 'Bảng phân cảnh' }}</h2>
          <p class="mt-1 text-[var(--mds-text-secondary)]">{{ busy ? 'Theo dõi tiến độ ở dải dưới cùng. Xong một bước bảng này tự cập nhật.' : b.gate ? GATE[b.gate].text : 'Sửa hoặc góp ý từng cảnh; ứng dụng chỉ làm lại cảnh đã đổi.' }}</p>
          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{{ b.scenes.length }} cảnh, {{ shots.length }} cảnh quay</span>
            <span v-if="b.total">Phim khoảng {{ fmtTime(b.total) }}</span>
            <MTooltip v-if="b.credit" :content="`Còn cần: ảnh ${num(b.credit.images)}, video ${num(b.credit.videos)}, nhạc ${num(b.credit.music)}. Trần của phim đặt ở Sửa thông tin.`">
              <span :class="b.credit.total + b.credit.spent > b.credit.cap ? 'text-[var(--mds-text-danger)]' : ''">Credit OneAI: đã dùng {{ num(b.credit.spent) }}, còn cần khoảng {{ num(b.credit.total) }} (trần {{ num(b.credit.cap) }})</span>
            </MTooltip>
          </div>
        </div>
        <div v-if="!busy" class="flex shrink-0 items-center gap-2">
          <MButton v-if="b.edited && b.gate !== 'storyboard'" variant="primary" :loading="working === 'update'" :disabled="!!working || dirty" @click="update">
            <template #icon><MIcon name="refresh" :size="16" /></template>
            Cập nhật các cảnh đã đổi
          </MButton>
          <MButton v-if="b.gate" :variant="b.edited && b.gate === 'images' ? 'secondary' : 'primary'" :loading="working === 'approve'" :disabled="!!working || dirty" @click="approve">
            <template #icon><MIcon name="check" :size="16" /></template>
            {{ GATE[b.gate].button }}
          </MButton>
        </div>
      </div>
      <p v-if="dirty" class="mt-2 text-[var(--mds-text-warning)]">Có lời đọc đã sửa chưa lưu: bấm Lưu ở cảnh đó trước.</p>
      <ul v-if="b.errors?.length" class="mt-3 list-disc pl-5 text-[var(--mds-text-danger)]" role="alert"><li v-for="e in b.errors" :key="e">{{ e }}</li></ul>
    </section>

    <!-- ý tưởng lớn: thứ TW nên duyệt trước khi xem từng cảnh -->
    <section v-if="b.concept" class="mds-card p-4" data-section="concept">
      <div class="flex items-center gap-2"><h2 class="text-[16px] font-semibold">Ý tưởng của phim</h2><MTag v-if="b.styleName" size="sm" color="info">{{ b.styleName }}</MTag></div>
      <p class="mt-2">{{ b.concept }}</p>
      <template v-if="b.alts?.length">
        <h3 class="mt-3 font-semibold">Ý tưởng khác AI đã nghĩ</h3>
        <ol class="mt-1 list-decimal pl-5 text-[var(--mds-text-secondary)]"><li v-for="a in b.alts" :key="a">{{ a }}</li></ol>
        <p v-if="b.gate === 'storyboard'" class="field-hint">Thích ý khác hơn? Ghi vào "Yêu cầu, góp ý cho AI" ở Sửa thông tin phim rồi chọn "AI lập lại bảng phân cảnh".</p>
      </template>
    </section>

    <!-- điều TW cần xử lý -->
    <section v-if="b.missing?.length || b.questions?.length || badLinks.length || b.musicError || b.composeNote" class="mds-card flex flex-col gap-3 p-4" data-section="scene-notes">
      <div v-if="b.missing?.length || badLinks.length">
        <h3 class="font-semibold">Tư liệu còn thiếu</h3>
        <ul class="mt-1 list-disc pl-5">
          <li v-for="m in b.missing" :key="m">{{ m }}</li>
          <li v-for="l in badLinks" :key="l.url"><span class="break-all">{{ l.url }}</span>: <span class="text-[var(--mds-text-secondary)]">{{ l.error }}</span></li>
        </ul>
        <p class="field-hint">Bổ sung ở Sửa thông tin phim rồi chọn "AI lập lại bảng phân cảnh". Không bổ sung thì AI dùng hình thay thế như bên dưới.</p>
      </div>
      <div v-if="b.questions?.length">
        <h3 class="font-semibold">AI cần bạn xác nhận</h3>
        <ul class="mt-1 list-disc pl-5"><li v-for="q in b.questions" :key="q">{{ q }}</li></ul>
      </div>
      <p v-if="b.composeNote && b.gate === 'images'" class="whitespace-pre-wrap text-[var(--mds-text-secondary)]">{{ b.composeNote }}</p>
      <p v-if="b.musicError" class="text-[var(--mds-text-warning)]">Chưa tạo được nhạc nền: {{ b.musicError }}</p>
    </section>

    <!-- nhân vật, bối cảnh chuẩn -->
    <section v-if="b.refs.length" class="mds-card p-4">
      <h2 class="text-[16px] font-semibold">Nhân vật và bối cảnh dùng xuyên suốt</h2>
      <div class="mt-3 flex flex-wrap gap-3">
        <figure v-for="r in b.refs" :key="r.id" class="w-[160px]">
          <div class="grid aspect-video place-items-center overflow-hidden rounded-lg bg-[var(--mds-bg-disabled)]">
            <img v-if="r.image || r.material" :src="r.material ? material(r.material) : gen(r.image)" :alt="r.name" class="h-full w-full object-cover" loading="lazy" />
            <span v-else class="px-2 text-center text-[12px] text-[var(--mds-text-muted)]">{{ r.error ? 'Tạo ảnh bị lỗi' : 'Tạo sau khi duyệt' }}</span>
          </div>
          <figcaption class="mt-1 truncate" :title="r.error || r.name">{{ r.name || r.id }}</figcaption>
        </figure>
      </div>
    </section>

    <!-- từng cảnh -->
    <section v-for="s in b.scenes" :key="s.id" class="mds-card p-4" :data-scene="s.id">
      <div class="flex items-start gap-3">
        <div class="w-12 shrink-0">
          <div class="font-semibold">{{ s.id }}</div>
          <div class="text-[12px] text-[var(--mds-text-muted)]">{{ at(s.start) }}</div>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-3">
            <p class="font-medium">{{ s.idea }}</p>
            <MButton variant="ghost" class="shrink-0" :disabled="busy || !!working" @click="ask(s)">
              <template #icon><MIcon name="wand" :size="16" /></template>
              Góp ý cảnh này
            </MButton>
          </div>
          <div class="mt-2">
            <MTextarea :model-value="says[s.id] ?? s.say" :rows="s.say.length > 130 ? 3 : 2" :disabled="busy" placeholder="Cảnh không có lời đọc" @update:model-value="(v) => (says[s.id] = v)" />
            <div v-if="sayDirty(s)" class="mt-2 flex justify-end gap-2">
              <MButton variant="secondary" :disabled="!!working" @click="delete says[s.id]">Hủy</MButton>
              <MButton variant="primary" :loading="working === `save:${s.id}`" :disabled="!!working" @click="saveSay(s)">Lưu lời đọc</MButton>
            </div>
          </div>
          <div v-if="asking === s.id" class="mt-3 rounded-lg bg-[var(--mds-bg-disabled)] p-3">
            <MTextarea v-model="note" :rows="3" :maxlength="4000" placeholder="Ví dụ: robot nhìn thân thiện hơn, đứng cạnh người chứ không đứng trước; con số cho to và chạy chậm lại" />
            <div class="mt-2 flex justify-end gap-2">
              <MButton variant="secondary" @click="asking = ''">Hủy</MButton>
              <MButton variant="ai" :loading="working === `fix:${s.id}`" :disabled="!note.trim() || !!working" @click="sendNote(s)">
                <template #icon><MIcon name="sparkles" :size="16" /></template>
                AI sửa cảnh {{ s.id }}
              </MButton>
            </div>
          </div>
          <div class="mt-3 grid grid-cols-3 gap-3 xl:grid-cols-4">
            <div v-for="x in s.shots" :key="x.id" class="flex min-w-0 flex-col gap-1" :data-shot="x.id">
              <button type="button" class="group relative grid aspect-video w-full place-items-center overflow-hidden rounded-lg bg-[var(--mds-bg-disabled)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--mds-brand-600)]" :aria-label="thumb(x) ? `Xem ảnh ${x.id}` : `Sửa ${x.id}`" @click="thumb(x) ? zoom(x) : open(s, x)">
                <img v-if="thumb(x)" :src="thumb(x)" :alt="x.title" class="h-full w-full object-cover" loading="lazy" />
                <MIcon v-else :name="KIND[x.kind].icon" :size="24" class="text-[var(--mds-text-muted)]" />
              </button>
              <div class="flex items-center gap-1">
                <MTag size="sm" :color="KIND[x.kind].color">{{ KIND[x.kind].label }}</MTag>
                <span class="text-[12px] text-[var(--mds-text-muted)]">{{ sec(x.length ?? x.seconds) }}</span>
                <span class="flex-1" />
                <MTooltip content="Sửa cảnh quay này"><MButton variant="icon" :aria-label="`Sửa ${x.id}`" :disabled="busy" @click="open(s, x)"><MIcon name="pencil" :size="16" /></MButton></MTooltip>
              </div>
              <p class="line-clamp-3" :title="x.title">{{ x.title }}</p>
              <p v-if="x.error" class="line-clamp-3 text-[12px] text-[var(--mds-text-danger)]" :title="x.error">Chưa tạo được: {{ x.error }}</p>
              <p v-else-if="x.note" class="line-clamp-3 text-[12px] text-[var(--mds-text-warning)]" :title="x.note">AI thấy video chưa đẹp: {{ x.note }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <MImageViewer v-model="viewer" :initial-index="viewerIndex" :images="images" />

    <MDrawer :model-value="!!edit" :title="edit ? `Sửa cảnh quay ${edit.id}` : ''" :width="560" @update:model-value="(v) => !v && (edit = null)">
      <div v-if="edit && editing" class="flex flex-col gap-4">
        <video v-if="editing.video" :src="gen(editing.video)" controls preload="metadata" class="aspect-video w-full rounded-lg bg-black" />
        <img v-else-if="thumb(editing)" :src="thumb(editing)" :alt="editing.title" class="aspect-video w-full rounded-lg object-cover" />
        <div><label class="field-label">Cảnh này có gì</label><MTextarea v-model="edit.title" :rows="2" :maxlength="200" /></div>
        <div class="grid grid-cols-2 gap-4">
          <div><label class="field-label">Cách làm</label><MSelect v-model="edit.kind" :options="kindOptions" /></div>
          <div><label class="field-label">Độ dài dự kiến (giây)</label><MInput v-model="edit.seconds" type="number" /></div>
        </div>
        <template v-if="isAi">
          <div>
            <label class="field-label">Mô tả hình gửi AI (tiếng Anh cho kết quả tốt nhất)</label>
            <MTextarea v-model="edit.prompt" :rows="5" :maxlength="2000" />
          </div>
          <div v-if="edit.kind === 'ai-video'">
            <label class="field-label">Chuyển động trong video</label>
            <MTextarea v-model="edit.motion" :rows="3" :maxlength="1200" />
          </div>
          <p class="field-hint">Không ghi chữ, số hay logo vào mô tả: AI vẽ sai chính tả. Cần chữ trên hình thì góp ý cho AI, ứng dụng tự đặt chữ lên cảnh.</p>
        </template>
        <div v-else>
          <label class="field-label">Tư liệu dùng cho cảnh</label>
          <MSelect v-model="edit.material" :options="materialOptions" />
          <p v-if="edit.kind !== 'tu-lieu'" class="field-hint">Đổi mô tả "Cảnh này có gì" thì AI dựng lại phần đồ hoạ của cảnh này.</p>
        </div>
        <div v-if="b.gate !== 'storyboard'" class="flex flex-wrap gap-2">
          <MButton v-if="isAi && editing.image" variant="secondary" :disabled="!!working" @click="saveShot('image')"><template #icon><MIcon name="refresh" :size="16" /></template>Tạo lại ảnh khác</MButton>
          <MButton v-if="edit.kind === 'ai-video' && editing.video" variant="secondary" :disabled="!!working" @click="saveShot('video')"><template #icon><MIcon name="refresh" :size="16" /></template>Tạo lại video khác</MButton>
          <MButton v-if="!isAi && edit.kind !== 'tu-lieu'" variant="secondary" :disabled="!!working" @click="saveShot('layers')"><template #icon><MIcon name="refresh" :size="16" /></template>AI dựng lại đồ hoạ</MButton>
        </div>
      </div>
      <template #footer>
        <MButton variant="secondary" @click="edit = null">Hủy</MButton>
        <MButton variant="primary" :loading="working.startsWith('save:')" :disabled="busy || !!working" @click="saveShot()">Lưu</MButton>
      </template>
    </MDrawer>
  </template>
</template>
