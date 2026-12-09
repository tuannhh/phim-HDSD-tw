// Kiểu dữ liệu của timeline (tools/steps/timeline.mjs ghi) + màu/phông chung của phim HDSD.
export type Box = [number, number, number, number];
export type Line = {
  id: string; start: number; end: number; voice: number; vdur: number; rate: number; srcLen: number;
  hold: number | null; chip?: string | null; case?: string | null; card?: string | null; file: string; text?: string;
};
export type NoteItem = { text?: string; icon?: 'key' | 'shield' | 'alert' | 'check' | 'info'; at?: string; delay?: number;
  compare?: { head: string; val: string; tone?: 'green' | 'orange' | 'blue' | 'red' }[] };
export type Card = {
  type: 'lower-third' | 'steps' | 'callout' | 'notes' | 'recap' | 'picture';
  title?: string; subtitle?: string; footer?: string; blur?: boolean;
  image?: string; width?: number; // ảnh TW gửi kèm góp ý ("att/…"): callout = ảnh tròn thay icon; picture = ảnh đặt lên khung phim
  tone?: 'blue' | 'green' | 'orange' | 'red'; icon?: 'product' | 'key' | 'shield' | 'alert' | 'check' | 'info';
  steps?: ({ title: string; desc?: string } | string)[]; items?: NoteItem[]; pos?: [number, number];
};
export type Timeline = {
  fps: number; total: number; frames: number; intro: number; outro: number; bodyEnd: number; app: Box;
  src: { w: number; h: number };
  lines: Line[]; cards: Record<string, Card>;
  runs: { f: number; n: number; src: number; rate: number }[];
  blur: { box: Box; t: [number, number] }[];
  srcmap: number[];
  sfx: { name: string; t: number; vol?: number; dur?: number }[];
  highlights: { box: Box; start: number; end: number; label?: string | null }[];
  camera: [number, number, number][];
  // nhãn bước/trường hợp: top = góc trên trái, một hàng (mặc định); bottom = dưới trái. stack = "Cách/Trường hợp" một dòng, "Bước" dòng dưới
  stepLabel?: { pos?: 'top' | 'bottom'; stack?: boolean } | null;
};
export type Film = {
  product: string; title: string; icon?: string | null; dataTag?: boolean;
  // loại phim (tools/kinds.mjs): hdsd | tinh-nang; tag dữ liệu: file (qua máy chủ file tạm) + góc dưới trái/phải
  kind?: string; tag?: { file: string; side: 'left' | 'right' };
  subtitles?: 'none' | 'srt' | 'burn'; backdrop?: 'light' | 'none' | 'strong'; music?: string | null; musicVolume?: number;
  captions?: { id: string; text: string }[];
};
export type Props = { tl: Timeline; film: Film; base: string };

export const C = {
  ink: '#0f172a', sub: '#475569', blue: '#1d5ce6', blueSoft: '#e8f0ff', red: '#ea2227',
  green: '#12a150', orange: '#ea580c', amber: '#d97706', card: '#ffffff',
};
export const TONE: Record<string, { fg: string; bg: string; border: string }> = {
  blue: { fg: '#1d5ce6', bg: '#eff5ff', border: '#93b4f5' },
  green: { fg: '#12a150', bg: '#f0fdf4', border: '#86efac' },
  orange: { fg: '#ea580c', bg: '#fff7ed', border: '#fdba74' },
  red: { fg: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
};
// Quy chuẩn phim HDSD: chữ hướng dẫn dùng thống nhất font Inter
export const FONT_TITLE = 'Inter, sans-serif';
export const FONT_BODY = 'Inter, sans-serif';
