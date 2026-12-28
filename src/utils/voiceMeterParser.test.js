/**
 * Unit test TDD (RED -> GREEN) cho bộ phân tích giọng nói chốt số điện nước (voiceMeterParser.js).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVoiceMeterTranscript, collectVoiceChunks } from './voiceMeterParser.js';

const sampleRooms = [
  { id: 1, roomNumber: '101' },
  { id: 2, roomNumber: '102' },
  { id: 3, roomNumber: 'P.201' },
  { id: 4, roomNumber: 'A305' },
];

describe('parseVoiceMeterTranscript (TDD)', () => {
  test('bóc tách đúng điện và nước cho 1 phòng', () => {
    const res = parseVoiceMeterTranscript('Phòng 101 điện 1520 nước 84', sampleRooms);
    assert.deepEqual(res.updates, [
      { roomId: 1, roomNumber: '101', electricity: 1520, water: 84 },
    ]);
    assert.deepEqual(res.skippedClosed, []);
    assert.deepEqual(res.unmatchedRooms, []);
  });

  test('bóc tách nối tiếp nhiều phòng trong cùng 1 câu nói', () => {
    const res = parseVoiceMeterTranscript(
      'Phòng 101 điện 1520 nước 84, phòng 102 điện 2310 nước 105',
      sampleRooms
    );
    assert.deepEqual(res.updates, [
      { roomId: 1, roomNumber: '101', electricity: 1520, water: 84 },
      { roomId: 2, roomNumber: '102', electricity: 2310, water: 105 },
    ]);
  });

  test('hỗ trợ chỉ đọc điện hoặc chỉ đọc nước và tên phòng có tiền tố P./chữ', () => {
    const res = parseVoiceMeterTranscript(
      'Phòng 201 chỉ số điện 890, phòng A305 nước 42',
      sampleRooms
    );
    assert.deepEqual(res.updates, [
      { roomId: 3, roomNumber: 'P.201', electricity: 890 },
      { roomId: 4, roomNumber: 'A305', water: 42 },
    ]);
  });

  test('gom các chữ số bị Speech API tách khoảng trắng hoặc dấu chấm', () => {
    const res = parseVoiceMeterTranscript(
      'Phòng 101 điện 1 5 2 0 nước 84',
      sampleRooms
    );
    assert.deepEqual(res.updates, [
      { roomId: 1, roomNumber: '101', electricity: 1520, water: 84 },
    ]);
  });

  test('bỏ qua phòng đã chốt kỳ này và ghi nhận phòng không khớp', () => {
    const closedIds = new Set([2]);
    const res = parseVoiceMeterTranscript(
      'Phòng 101 điện 1520 nước 84, phòng 102 điện 2310 nước 105, phòng 999 điện 100 nước 20',
      sampleRooms,
      closedIds
    );
    assert.deepEqual(res.updates, [
      { roomId: 1, roomNumber: '101', electricity: 1520, water: 84 },
    ]);
    assert.deepEqual(res.skippedClosed, ['102']);
    assert.deepEqual(res.unmatchedRooms, ['999']);
  });

  test('trả rỗng an toàn khi transcript trống hoặc không hợp lệ', () => {
    const res = parseVoiceMeterTranscript('   ', sampleRooms);
    assert.deepEqual(res, { updates: [], skippedClosed: [], unmatchedRooms: [] });
  });
});

describe('collectVoiceChunks (real-time TDD)', () => {
  test('tách phần isFinal mới chưa xử lý và phần interim đang nói dở', () => {
    const processed = new Set([0]);
    const results = [
      { isFinal: true, 0: { transcript: 'Phòng 101 điện 1520 nước 84' } },
      { isFinal: true, 0: { transcript: 'phòng 102 điện 2310 nước 105' } },
      { isFinal: false, 0: { transcript: 'phòng 103 điện 50' } },
    ];
    const res = collectVoiceChunks(results, processed);
    assert.equal(res.newFinalText, 'phòng 102 điện 2310 nước 105');
    assert.equal(res.interimText, 'phòng 103 điện 50');
    assert.deepEqual(res.newIndices, [1]);
    assert.equal(
      res.fullTranscript,
      'Phòng 101 điện 1520 nước 84 phòng 102 điện 2310 nước 105 phòng 103 điện 50'
    );
  });
});
