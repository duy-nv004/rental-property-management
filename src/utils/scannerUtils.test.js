import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCccdQrPayload,
  computeSharpnessScore,
  shouldStopAutoScan,
  isCameraSupported,
  toAntdUploadFile,
  buildCccdSidePrompt,
} from './scannerUtils.js';

describe('scannerUtils (TDD)', () => {
  describe('parseCccdQrPayload', () => {
    test('trích xuất đầy đủ thông tin từ mã QR CCCD gắn chip chuẩn', () => {
      const raw = '079201012345|025123456|Nguyễn Văn Duy|05082001|Nam|Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh|12042021';
      const parsed = parseCccdQrPayload(raw);
      assert.deepEqual(parsed, {
        cccdNumber: '079201012345',
        oldId: '025123456',
        name: 'Nguyễn Văn Duy',
        dob: '05/08/2001',
        gender: 'Nam',
        hometown: 'Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        issueDate: '12/04/2021',
      });
    });

    test('hỗ trợ mã QR CCCD không có số CMND cũ ở trường thứ 2', () => {
      const raw = '001199004321||Trần Thị Lan|19111999|Nữ|Quận Cầu Giấy, Hà Nội|20052022';
      const parsed = parseCccdQrPayload(raw);
      assert.equal(parsed?.cccdNumber, '001199004321');
      assert.equal(parsed?.oldId, '');
      assert.equal(parsed?.name, 'Trần Thị Lan');
      assert.equal(parsed?.dob, '19/11/1999');
    });

    test('trả về null nếu chuỗi QR không đúng định dạng CCCD Việt Nam', () => {
      assert.equal(parseCccdQrPayload(''), null);
      assert.equal(parseCccdQrPayload(null), null);
      assert.equal(parseCccdQrPayload('https://example.com/qr'), null);
      assert.equal(parseCccdQrPayload('12345|abc|Test|01012000|Nam|HN'), null);
      assert.equal(parseCccdQrPayload('079201012345||Test|invalid_date|Nam|HN'), null);
    });
  });

  describe('computeSharpnessScore', () => {
    test('ảnh phẳng đồng màu trả về 0, ảnh có tương phản cạnh trả về điểm > 0', () => {
      const w = 16;
      const h = 16;
      const flat = new Uint8ClampedArray(w * h * 4).fill(128);
      assert.equal(computeSharpnessScore(flat, w, h), 0);

      const sharp = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const val = (x + y) % 2 === 0 ? 255 : 0;
          const idx = (y * w + x) * 4;
          sharp[idx] = val;
          sharp[idx + 1] = val;
          sharp[idx + 2] = val;
          sharp[idx + 3] = 255;
        }
      }
      assert.ok(computeSharpnessScore(sharp, w, h) > 100);
    });
  });

  describe('shouldStopAutoScan', () => {
    test('dừng ngay khi hết hạn mức (403) hoặc quá tần suất (429)', () => {
      assert.deepEqual(shouldStopAutoScan(403, 1, 3), { stop: true, reason: 'limit_or_auth' });
      assert.deepEqual(shouldStopAutoScan(429, 1, 3), { stop: true, reason: 'rate_limit' });
    });

    test('dừng khi đạt số lần thử tối đa và gợi ý chụp thủ công', () => {
      assert.deepEqual(shouldStopAutoScan(422, 3, 3), { stop: true, reason: 'max_attempts' });
      assert.deepEqual(shouldStopAutoScan(422, 1, 3), { stop: false, reason: null });
    });
  });

  describe('isCameraSupported', () => {
    test('trả false an toàn khi môi trường không có navigator.mediaDevices', () => {
      assert.equal(isCameraSupported(undefined), false);
      assert.equal(isCameraSupported({}), false);
      assert.equal(
        isCameraSupported({ mediaDevices: { getUserMedia: () => {} } }),
        true,
      );
    });
  });

  describe('toAntdUploadFile', () => {
    test('chuyển File thành object UploadFile chuẩn Ant Design kèm thumbUrl', () => {
      const fakeFile = new File(['abc'], 'cccd-front.jpg', { type: 'image/jpeg' });
      const item = toAntdUploadFile(fakeFile, () => 'blob:mock-preview');
      assert.equal(item.name, 'cccd-front.jpg');
      assert.equal(item.status, 'done');
      assert.equal(item.originFileObj, fakeFile);
      assert.equal(item.thumbUrl, 'blob:mock-preview');
      assert.ok(item.uid);
    });

    test('trả về null nếu file không hợp lệ', () => {
      assert.equal(toAntdUploadFile(null), null);
      assert.equal(toAntdUploadFile(undefined), null);
    });
  });

  describe('buildCccdSidePrompt', () => {
    test('trả về hướng dẫn phù hợp cho mặt trước và mặt sau CCCD', () => {
      const front = buildCccdSidePrompt('front');
      const back = buildCccdSidePrompt('back');
      assert.match(front.statusText, /QR/i);
      assert.match(back.statusText, /mặt sau/i);
      assert.notEqual(front.frameLabel, back.frameLabel);
    });
  });
});
