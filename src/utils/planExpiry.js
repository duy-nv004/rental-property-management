const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * Lấy chuỗi ngày hiện tại (YYYY-MM-DD) theo múi giờ Việt Nam (UTC+7).
 * Tính trực tiếp bằng offset +7h thay vì Intl.DateTimeFormat('en-CA') / toLocaleString
 * để tránh lỗi trả về sai định dạng hoặc Invalid Date trên một số trình duyệt di động.
 */
export const getTodayVNDateOnly = (now = new Date()) => {
  const ref = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(ref.getTime())) {
    return new Date(Date.now() + VN_OFFSET_MS).toISOString().slice(0, 10);
  }
  return new Date(ref.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
};

/**
 * Parse chuỗi ngày YYYY-MM-DD (hoặc ISO) thành timestamp UTC 00:00:00.
 * Trả về null nếu chuỗi không hợp lệ để không bao giờ sinh NaN.
 */
export const parseDateOnlyUTC = (dateInput) => {
  if (!dateInput) return null;
  const match = String(dateInput).trim().match(DATE_ONLY_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ts;
};

/**
 * Định dạng YYYY-MM-DD -> DD/MM/YYYY.
 */
export const formatDateVN = (dateInput) => {
  if (!dateInput) return '—';
  const match = String(dateInput).trim().match(DATE_ONLY_RE);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(dateInput);
};

/**
 * Kiểm tra gói đã quá hạn so với ngày hôm nay theo giờ Việt Nam hay chưa.
 */
export const isPlanExpiredVN = (planExpiresAt, now = new Date()) => {
  const expUtc = parseDateOnlyUTC(planExpiresAt);
  if (expUtc === null) return false;
  const todayUtc = parseDateOnlyUTC(getTodayVNDateOnly(now));
  return expUtc < todayUtc;
};

/**
 * Tính trạng thái thời hạn gói dịch vụ hiển thị cho chủ nhà.
 */
export const computePlanExpiryStatus = ({ plan, planExpiresAt } = {}, now = new Date()) => {
  const currentPlan = String(plan || 'free').toLowerCase();
  if (currentPlan === 'free') {
    return {
      isFree: true,
      text: 'Miễn phí vĩnh viễn (có giới hạn hạn mức)',
      status: 'active',
      badgeColor: 'blue',
      daysLeftText: 'Vô thời hạn',
      daysCount: 0,
    };
  }

  const expUtc = parseDateOnlyUTC(planExpiresAt);
  if (expUtc === null) {
    return {
      isFree: false,
      text: 'Chưa có thông tin thời hạn',
      status: 'none',
      badgeColor: 'default',
      daysLeftText: 'N/A',
      daysCount: 0,
    };
  }

  const todayUtc = parseDateOnlyUTC(getTodayVNDateOnly(now));
  const diffDays = Math.round((expUtc - todayUtc) / MS_PER_DAY);
  const formattedDate = formatDateVN(planExpiresAt);

  if (diffDays > 0) {
    return {
      isFree: false,
      text: `Đang hoạt động • Hết hạn vào ${formattedDate}`,
      status: 'active',
      badgeColor: 'green',
      daysLeftText: `Còn ${diffDays} ngày`,
      daysCount: diffDays,
    };
  }

  if (diffDays === 0) {
    return {
      isFree: false,
      text: `Hết hạn vào hôm nay (${formattedDate})`,
      status: 'today',
      badgeColor: 'orange',
      daysLeftText: 'Hết hạn hôm nay',
      daysCount: 0,
    };
  }

  return {
    isFree: false,
    text: `Đã hết hạn ngày ${formattedDate}`,
    status: 'expired',
    badgeColor: 'red',
    daysLeftText: `Đã quá hạn ${Math.abs(diffDays)} ngày`,
    daysCount: diffDays,
  };
};
