<script setup>
// Chọn đoạn 3–8 giây trong file giọng mẫu + mức khử ồn, nghe thử trước khi clone (bản nháp: tools/voice-sample.mjs).
// Dạng sóng: kéo vùng chọn để dời, kéo hai mép để đổi độ dài, bấm chỗ khác để chuyển vùng chọn tới đó.
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import MInput from './mds/MInput.vue';
import MRadioGroup from './mds/MRadioGroup.vue';
import { useToast } from './mds/toast.js';
import { post } from '../lib/api.js';

const props = defineProps({
  draft: { type: Object, required: true }, // { token, duration, start, end, peaks, denoiseOptions, min, max }
  modelValue: { type: Object, required: true }, // { start, end, denoise }
  disabled: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue']);
const toast = useToast();

const dur = computed(() => props.draft.duration);
const MIN = computed(() => props.draft.min ?? 3);
const MAX = computed(() => props.draft.max ?? 8);
const sel = computed(() => props.modelValue);
const len = computed(() => sel.value.end - sel.value.start);
const r2 = (x) => Math.round(x * 100) / 100;
const set = (patch) => emit('update:modelValue', { ...sel.value, ...patch });
const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const lenError = computed(() => (len.value < MIN.value - 0.01 ? `Đoạn chọn ngắn hơn ${MIN.value} giây.` : len.value > MAX.value + 0.01 ? `Đoạn chọn dài hơn ${MAX.value} giây.` : ''));

// ───── dạng sóng
const N = computed(() => props.draft.peaks.length);
const wavePath = computed(() => props.draft.peaks.map((p, i) => `M${i + 0.5} ${50 - Math.max(0.6, p * 46)}V${50 + Math.max(0.6, p * 46)}`).join(''));
const pct = (t) => `${(t / dur.value) * 100}%`;
const box = ref(null);
let drag = null;
const timeAt = (e) => { const r = box.value.getBoundingClientRect(); return Math.min(dur.value, Math.max(0, ((e.clientX - r.left) / r.width) * dur.value)); };
function place(start, end) {
  // giữ vùng chọn trong file và trong khoảng [MIN, MAX] giây
  let s = Math.max(0, start), e = Math.min(dur.value, end);
  if (e - s > MAX.value) e = s + MAX.value;
  if (e - s < MIN.value) { if (s + MIN.value <= dur.value) e = s + MIN.value; else { e = dur.value; s = Math.max(0, e - MIN.value); } }
  set({ start: r2(s), end: r2(e) });
}
function down(e, mode) {
  if (props.disabled) return;
  stop();
  const t = timeAt(e);
  if (mode === 'body') drag = { mode, off: t - sel.value.start, len: len.value };
  else if (mode === 'l' || mode === 'r') drag = { mode };
  else { const l = len.value; place(t - l / 2, t + l / 2); drag = { mode: 'body', off: l / 2, len: l }; }
  box.value.setPointerCapture(e.pointerId);
}
function move(e) {
  if (!drag) return;
  const t = timeAt(e);
  if (drag.mode === 'body') { const s = Math.min(Math.max(0, t - drag.off), dur.value - drag.len); set({ start: r2(s), end: r2(s + drag.len) }); }
  else if (drag.mode === 'l') set({ start: r2(Math.min(Math.max(t, sel.value.end - MAX.value, 0), sel.value.end - MIN.value)) });
  else set({ end: r2(Math.max(Math.min(t, sel.value.start + MAX.value, dur.value), sel.value.start + MIN.value)) });
}
function up() { drag = null; }
function key(e, edge) { // bàn phím: ←/→ dời 0,1 giây (Shift: 1 giây)
  const d = (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0) * (e.shiftKey ? 1 : 0.1);
  if (!d) return;
  e.preventDefault();
  if (edge === 'l') place(sel.value.start + d, sel.value.end); else if (edge === 'r') place(sel.value.start, sel.value.end + d);
  else place(sel.value.start + d, sel.value.end + d);
}
const startText = computed({ get: () => String(sel.value.start), set: (v) => { const x = +String(v).replace(',', '.'); if (Number.isFinite(x)) set({ start: r2(x) }); } });
const endText = computed({ get: () => String(sel.value.end), set: (v) => { const x = +String(v).replace(',', '.'); if (Number.isFinite(x)) set({ end: r2(x) }); } });

// ───── nghe thử
const audio = new Audio();
const playing = ref(''); // 'full' (cả file) | 'src' (đoạn chọn, bản gốc) | 'preview' (đoạn chọn sau khử ồn)
const head = ref(-1);
const pos = ref(0); // vị trí nghe cả file (giây): giữ lại khi tạm dừng, tua bằng thanh dưới dạng sóng
let raf = 0;
function stop() { cancelAnimationFrame(raf); audio.pause(); playing.value = ''; head.value = -1; }
async function playFrom(which, url, from, to) {
  stop();
  audio.src = url;
  try {
    await new Promise((ok, no) => { audio.onloadedmetadata = ok; audio.onerror = no; audio.load(); });
    audio.currentTime = from;
    await audio.play();
  } catch { toast.error('Không phát được âm thanh.'); return; }
  playing.value = which;
  const tick = () => {
    if (audio.paused || audio.currentTime >= to) {
      if (which === 'full' && (audio.ended || audio.currentTime >= to - 0.05)) pos.value = 0; // nghe hết file → lần sau nghe lại từ đầu
      stop(); return;
    }
    head.value = which === 'preview' ? sel.value.start + audio.currentTime : audio.currentTime;
    if (which === 'full') pos.value = audio.currentTime;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
const base = computed(() => `/api/voices/draft/${props.draft.token}/audio`);
function playSrc() { if (playing.value === 'src') return stop(); playFrom('src', `${base.value}?p=src`, sel.value.start, sel.value.end); }
// nghe cả file trước khi chọn đoạn: phát / tạm dừng, tiếp tục từ chỗ dừng
function playFull() { if (playing.value === 'full') return stop(); playFrom('full', `${base.value}?p=src`, pos.value, dur.value); }
// vạch đỏ: đang phát thì theo tiếng; đang dừng thì ở vị trí nghe cả file (nếu đã nghe/tua)
const headShown = computed(() => (playing.value ? head.value : pos.value > 0 ? pos.value : -1));
const seekBox = ref(null);
let seeking = false;
function seekTo(e) {
  const r = seekBox.value.getBoundingClientRect();
  pos.value = r2(Math.min(dur.value, Math.max(0, ((e.clientX - r.left) / r.width) * dur.value)));
  if (playing.value === 'full') audio.currentTime = pos.value;
  else if (playing.value) stop();
}
function seekDown(e) { if (props.disabled) return; seeking = true; seekBox.value.setPointerCapture(e.pointerId); seekTo(e); }
function seekMove(e) { if (seeking) seekTo(e); }
function seekKey(e) {
  const d = (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0) * (e.shiftKey ? 10 : 2);
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); return playFull(); }
  if (!d) return;
  e.preventDefault();
  pos.value = r2(Math.min(dur.value, Math.max(0, pos.value + d)));
  if (playing.value === 'full') audio.currentTime = pos.value;
}
// lấy đoạn bắt đầu từ chỗ đang nghe, giữ nguyên độ dài đoạn đang chọn
function pickHere() { const t = playing.value === 'full' ? audio.currentTime : pos.value; place(t, t + len.value); }
const pv = ref(null); // tham số của bản nghe thử đã làm
const making = ref(false);
const same = (a, b) => a && b && a.start === b.start && a.end === b.end && a.denoise === b.denoise;
async function playPreview() {
  if (playing.value === 'preview') return stop();
  if (lenError.value) return toast.warning(lenError.value);
  if (!same(pv.value, sel.value)) {
    making.value = true;
    try { const r = await post(`/api/voices/draft/${props.draft.token}/preview`, { ...sel.value }); pv.value = { start: r.start, end: r.end, denoise: r.denoise, v: r.v }; }
    catch (e) { toast.error(e.message); return; } finally { making.value = false; }
  }
  playFrom('preview', `${base.value}?p=preview&v=${pv.value.v}`, 0, 1e9);
}
watch(() => props.draft.token, stop);
onBeforeUnmount(stop);
defineExpose({ stop });

const denoiseOptions = computed(() => Object.entries(props.draft.denoiseOptions ?? {}).map(([value, label]) => ({ value, label })));
const HINT = {
  off: 'Giữ nguyên âm thanh. Chỉ chọn khi file thu trong phòng yên tĩnh, đã sạch.',
  ai: 'Bộ khử nhiễu AI của VieNeu: lọc tiếng ồn nhẹ, tiếng vang. Hợp với đa số file thu.',
  strong: 'Thêm bước lọc ù, rung và tiếng ồn đều (quạt, điều hoà, xì) trước khi khử nhiễu AI. Dùng cho file thu ngoài hiện trường; nghe thử để chắc giọng không bị méo.',
};
</script>

<template>
  <div class="flex flex-col gap-4">
    <div>
      <div class="mb-1 flex items-center justify-between gap-3">
        <label class="field-label mb-0">Chọn đoạn giọng mẫu ({{ MIN }}–{{ MAX }} giây)</label>
        <span class="text-[var(--mds-text-secondary)]">File dài {{ fmt(dur) }}</span>
      </div>
      <div ref="box" class="relative h-[96px] cursor-pointer touch-none select-none overflow-hidden rounded-lg bg-[var(--mds-bg-disabled)]" :class="disabled ? 'pointer-events-none opacity-60' : ''"
        @pointerdown="(e) => down(e, 'bg')" @pointermove="move" @pointerup="up" @pointercancel="up">
        <svg :viewBox="`0 0 ${N} 100`" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
          <path :d="wavePath" stroke="var(--mds-neutral-400, #a4a7ae)" stroke-width="0.7" />
        </svg>
        <div class="absolute inset-y-0 cursor-grab border-y-2 border-[var(--mds-brand-600)] bg-[color-mix(in_srgb,var(--mds-brand-600)_14%,transparent)] active:cursor-grabbing"
          :style="{ left: pct(sel.start), width: pct(len) }" role="slider" tabindex="0" :aria-label="`Đoạn chọn từ giây ${sel.start} đến ${sel.end}`" :aria-valuenow="sel.start" :aria-valuemin="0" :aria-valuemax="dur"
          @pointerdown.stop="(e) => down(e, 'body')" @keydown="(e) => key(e, 'body')">
          <svg :viewBox="`${(sel.start / dur) * N} 0 ${(len / dur) * N} 100`" preserveAspectRatio="none" class="absolute inset-0 h-full w-full" aria-hidden="true">
            <path :d="wavePath" stroke="var(--mds-brand-600)" stroke-width="0.7" />
          </svg>
          <span class="absolute inset-y-0 -left-[5px] w-[10px] cursor-ew-resize" role="slider" tabindex="0" aria-label="Mép đầu đoạn chọn" @pointerdown.stop="(e) => down(e, 'l')" @keydown.stop="(e) => key(e, 'l')">
            <span class="absolute inset-y-0 left-[3px] w-[4px] rounded bg-[var(--mds-brand-600)]" />
          </span>
          <span class="absolute inset-y-0 -right-[5px] w-[10px] cursor-ew-resize" role="slider" tabindex="0" aria-label="Mép cuối đoạn chọn" @pointerdown.stop="(e) => down(e, 'r')" @keydown.stop="(e) => key(e, 'r')">
            <span class="absolute inset-y-0 left-[3px] w-[4px] rounded bg-[var(--mds-brand-600)]" />
          </span>
        </div>
        <div v-if="headShown >= 0" class="pointer-events-none absolute inset-y-0 w-[2px] bg-[var(--mds-danger)]" :style="{ left: pct(headShown) }" />
      </div>
      <!-- thanh tua để nghe cả file: bấm / kéo để tới chỗ muốn nghe -->
      <div ref="seekBox" class="group relative mt-1 h-[16px] cursor-pointer touch-none select-none" :class="disabled ? 'pointer-events-none opacity-60' : ''"
        role="slider" tabindex="0" aria-label="Vị trí nghe cả file" :aria-valuenow="pos" :aria-valuemin="0" :aria-valuemax="dur" :aria-valuetext="fmt(pos)"
        @pointerdown="seekDown" @pointermove="seekMove" @pointerup="seeking = false" @pointercancel="seeking = false" @keydown="seekKey">
        <div class="absolute inset-x-0 top-[6px] h-[4px] rounded-full bg-[var(--mds-bg-disabled)]" />
        <div class="absolute left-0 top-[6px] h-[4px] rounded-full bg-[var(--mds-danger)]" :style="{ width: pct(pos) }" />
        <div class="absolute top-[2px] h-[12px] w-[12px] -translate-x-1/2 rounded-full border-2 border-white bg-[var(--mds-danger)] shadow" :style="{ left: pct(pos) }" />
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <MButton variant="secondary" :disabled="disabled" @click="playFull">
          <template #icon><MIcon :name="playing === 'full' ? 'player-pause' : 'player-play'" :size="16" /></template>
          {{ playing === 'full' ? 'Tạm dừng' : pos > 0 ? 'Nghe tiếp cả file' : 'Nghe cả file' }}
        </MButton>
        <span class="tabular-nums text-[var(--mds-text-secondary)]">{{ fmt(playing === 'full' ? Math.max(0, head) : pos) }} / {{ fmt(dur) }}</span>
        <MButton variant="secondary" :disabled="disabled || (!pos && playing !== 'full')" @click="pickHere">
          <template #icon><MIcon name="scissors" :size="16" /></template>
          Chọn đoạn từ đây
        </MButton>
      </div>
      <p class="field-hint">Nghe cả file để tìm đoạn ưng ý (bấm hoặc kéo thanh đỏ để tua), rồi bấm "Chọn đoạn từ đây". Ứng dụng đã chọn sẵn đoạn nhiều tiếng nói nhất. Trên dạng sóng: kéo vùng xanh để dời, kéo hai mép để đổi độ dài, bấm chỗ khác để chuyển vùng chọn tới đó (phím ←/→ dời 0,1 giây).</p>
    </div>

    <div class="flex flex-wrap items-end gap-4">
      <div class="w-[120px]"><label class="field-label">Bắt đầu (giây)</label><MInput v-model="startText" type="number" :disabled="disabled" /></div>
      <div class="w-[120px]"><label class="field-label">Kết thúc (giây)</label><MInput v-model="endText" type="number" :disabled="disabled" /></div>
      <div class="pb-2" :class="lenError ? 'text-[var(--mds-danger)]' : 'text-[var(--mds-text-secondary)]'">Dài {{ len.toFixed(1) }} giây{{ lenError ? ` — ${lenError}` : '' }}</div>
      <MButton class="ml-auto" variant="secondary" :disabled="disabled || !!lenError" @click="playSrc">
        <template #icon><MIcon :name="playing === 'src' ? 'player-stop' : 'player-play'" :size="16" /></template>
        {{ playing === 'src' ? 'Dừng' : 'Nghe đoạn gốc' }}
      </MButton>
    </div>

    <div>
      <label class="field-label">Khử tiếng ồn</label>
      <MRadioGroup :model-value="sel.denoise" :options="denoiseOptions" direction="vertical" :disabled="disabled" @update:model-value="(v) => set({ denoise: v })" />
      <p class="field-hint">{{ HINT[sel.denoise] }}</p>
      <MButton class="mt-2" variant="secondary" :loading="making" :disabled="disabled || !!lenError" @click="playPreview">
        <template #icon><MIcon :name="playing === 'preview' ? 'player-stop' : 'wave-sine'" :size="16" /></template>
        {{ playing === 'preview' ? 'Dừng' : 'Nghe thử sau khi khử ồn' }}
      </MButton>
    </div>
  </div>
</template>
