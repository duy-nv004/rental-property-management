/**
 * Tiện ích hỗ trợ quét Camera trực tiếp (QR CCCD gắn chip & đánh giá độ nét đồng hồ điện/nước).
 */

const formatDdMmYyyy = (rawDate) => {
  if (!rawDate || !/^\d{8}$/.test(rawDate)) return null;
  const dd = rawDate.slice(0, 2);
  const mm = rawDate.slice(2, 4);
  const yyyy = rawDate.slice(4, 8);
  const d = Number(dd);
  const m = Number(mm);
  const y = Number(yyyy);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  return `${dd}/${mm}/${yyyy}`;
};

/**
 * Parse chuỗi dữ liệu từ mã QR trên CCCD gắn chip Việt Nam:
 * Format: <SoCCCD>|<SoCMNDCu>|<HoTen>|<NgaySinh DDMMYYYY>|<GioiTinh>|<DiaChi>|<NgayCap DDMMYYYY>
 */
export const parseCccdQrPayload = (raw) => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parts = trimmed.split('|');
  if (parts.length < 6) return null;

  const cccdNumber = (parts[0] || '').trim();
  const oldId = (parts[1] || '').trim();
  const name = (parts[2] || '').trim();
  const dob = formatDdMmYyyy((parts[3] || '').trim());
  const gender = (parts[4] || '').trim();
  const hometown = (parts[5] || '').trim();
  const issueDateRaw = (parts[6] || '').trim();
  const issueDate = issueDateRaw ? formatDdMmYyyy(issueDateRaw) || '' : '';

  if (!/^\d{12}$/.test(cccdNumber)) return null;
  if (!name || !dob) return null;

  return {
    cccdNumber,
    oldId,
    name,
    dob,
    gender,
    hometown,
    issueDate,
  };
};

/**
 * Tính điểm độ nét (gradient energy trung bình) trên mảng pixel RGBA của canvas.
 * Dùng để nhận diện khung hình đồng hồ điện/nước đủ nét trước khi tự động gửi AI OCR.
 */
export const computeSharpnessScore = (rgbaData, width, height) => {
  if (!rgbaData || width < 3 || height < 3) return 0;

  let sumSq = 0;
  let count = 0;
  const step = width * height > 80000 ? 2 : 1;

  for (let y = 1; y < height - 1; y += step) {
    for (let x = 1; x < width - 1; x += step) {
      const idx = (y * width + x) * 4;
      const idxRight = (y * width + (x + 1)) * 4;
      const idxDown = ((y + 1) * width + x) * 4;

      const lum = rgbaData[idx] * 0.299 + rgbaData[idx + 1] * 0.587 + rgbaData[idx + 2] * 0.114;
      const lumR = rgbaData[idxRight] * 0.299 + rgbaData[idxRight + 1] * 0.587 + rgbaData[idxRight + 2] * 0.114;
      const lumD = rgbaData[idxDown] * 0.299 + rgbaData[idxDown + 1] * 0.587 + rgbaData[idxDown + 2] * 0.114;

      const gx = lumR - lum;
      const gy = lumD - lum;
      sumSq += gx * gx + gy * gy;
      count++;
    }
  }

  return count > 0 ? Math.round(sumSq / count) : 0;
};

/**
 * Quyết định có dừng vòng lặp tự động quét AI OCR hay không.
 * Dừng ngay khi chạm rate limit (429), hết quota/auth (401/403), hoặc quá số lần thử tối đa.
 */
export const shouldStopAutoScan = (statusCode, attemptCount, maxAttempts = 3) => {
  if (statusCode === 401 || statusCode === 403) {
    return { stop: true, reason: 'limit_or_auth' };
  }
  if (statusCode === 429) {
    return { stop: true, reason: 'rate_limit' };
  }
  if (attemptCount >= maxAttempts) {
    return { stop: true, reason: 'max_attempts' };
  }
  return { stop: false, reason: null };
};

/**
 * Kiểm tra môi trường trình duyệt có hỗ trợ mở camera trực tiếp không (HTTPS / localhost).
 */
export const isCameraSupported = (navObj = typeof navigator !== 'undefined' ? navigator : undefined) => {
  return Boolean(navObj && navObj.mediaDevices && typeof navObj.mediaDevices.getUserMedia === 'function');
};

/**
 * Chuyển File ảnh chụp từ camera thành object UploadFile chuẩn cho Ant Design <Upload>.
 */
export const toAntdUploadFile = (
  file,
  createObjectUrl = (f) => (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : undefined),
) => {
  if (!file) return null;
  const thumbUrl = createObjectUrl(file);
  return {
    uid: `cam-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name || `cccd-${Date.now()}.jpg`,
    status: 'done',
    originFileObj: file,
    ...(thumbUrl ? { thumbUrl } : {}),
  };
};

/**
 * Trả về tiêu đề & hướng dẫn hiển thị theo mặt CCCD đang quét ('front' | 'back').
 */
export const buildCccdSidePrompt = (side = 'front') => {
  if (side === 'back') {
    return {
      frameLabel: 'Chụp mặt sau CCCD',
      statusText: 'Đưa toàn bộ mặt sau CCCD vào khung hình rồi bấm Chụp mặt sau...',
    };
  }
  return {
    frameLabel: 'Quét QR & Mặt trước CCCD',
    statusText: 'Đưa mã QR & mặt trước CCCD vào khung hình (tự động chụp khi đọc được QR)...',
  };
};
