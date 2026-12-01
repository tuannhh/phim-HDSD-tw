<script setup>
// Lời nhắc khi đang phát câu mẫu: thời gian chạy mà không nghe tiếng = âm thanh bị tắt ngoài trang
// (tab/trang bị tắt tiếng, âm lượng Windows, sai loa). Kèm link mở file mẫu bằng trình phát của trình duyệt để thử.
import { computed } from 'vue';
import { sample, sampleUrl } from '../lib/sample.js';

const props = defineProps({ voiceId: { type: String, default: '' } });
const show = computed(() => !!props.voiceId && sample.id === props.voiceId && sample.state === 'playing');
</script>

<template>
  <p v-if="show" class="mt-2 text-[12px] leading-[16px] text-[var(--mds-text-secondary)]" role="status">
    Thời gian chạy mà không nghe tiếng: kiểm tra tab có bị tắt tiếng (biểu tượng loa gạch chéo trên tab), âm lượng Windows và loa/tai nghe đang chọn.
    <a :href="sampleUrl(voiceId)" target="_blank" rel="noopener" class="text-[var(--mds-brand-600)] hover:underline">Mở file mẫu ở tab mới</a>
  </p>
</template>
