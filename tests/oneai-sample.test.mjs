// nghe thử giọng OneAI: tên file mẫu lấy đúng trường theo nhóm giọng và địa chỉ tải đúng loại
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVoices, sampleApi } from '../tools/tts/oneai.mjs';

test('file nghe thử theo nhóm giọng OneAI', () => {
  const [a, g, c] = normalizeVoices({
    SystemVoices: [{ Id: 1, TypeVoice: 't', NameVoice: 'Châu Anh', Gender: 0, Language: 'vi', SourceVoice: 'voice_chauanh_1.mp3' }],
    GoogleVoices: [{ Id: 2, TypeVoice: 'gemini-x', NameVoice: 'Cố vấn', Gender: 0, Language: 'vi', SourceVoice: 'vi-vn-advisor-1.wav' }],
    CloneVoices: [{ Id: 3, Name: 'Chủ tịch', Gender: 1, Status: 1, PreviewFileId: 'p.mp3', AudioFileId: 'a.mp3' }],
  });
  assert.equal(sampleApi(a), '/oneai/g1/api/file/v1/files/audio/5006?fileId=voice_chauanh_1.mp3&isTemp=false&tenantCode=system');
  assert.equal(sampleApi(g), '/oneai/g1/api/file/v1/files/audio/5006?fileId=vi-vn-advisor-1.wav&isTemp=false&tenantCode=system');
  assert.equal(sampleApi(c), '/oneai/g1/api/file/v1/files/audio/5003?fileId=p.mp3&isTemp=false');
});
