<script setup>
// Nút "Nghe thử" giọng dùng chung cho form phim và trang chi tiết phim. Đang phát: hiện giây đang chạy, bấm lại để dừng.
// Đặt <SampleHint> dưới hàng chứa nút để nhắc kiểm tra loa khi đang phát.
import { computed, onBeforeUnmount } from 'vue';
import MButton from './mds/MButton.vue';
import MIcon from './mds/MIcon.vue';
import { useToast } from './mds/toast.js';
import { playSample, stopSample, sample, sampleClock } from '../lib/sample.js';

const props = defineProps({ voiceId: { type: String, default: '' } });
const toast = useToast();
const state = computed(() => (props.voiceId && sample.id === props.voiceId ? sample.state : ''));
const listen = () => playSample(props.voiceId, toast);
onBeforeUnmount(stopSample);
</script>

<template>
  <MButton variant="secondary" :loading="state === 'wait'" :disabled="!voiceId" @click="listen">
    <template #icon><MIcon :name="state === 'playing' ? 'player-stop' : 'volume'" :size="16" /></template>
    {{ state === 'playing' ? `Đang phát ${sampleClock()} · bấm để dừng` : 'Nghe thử' }}
  </MButton>
</template>
