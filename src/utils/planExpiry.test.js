import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getTodayVNDateOnly,
  parseDateOnlyUTC,
  isPlanExpiredVN,
  formatDateVN,
  computePlanExpiryStatus,
} from './planExpiry.js';

describe('planExpiry helpers (UTC+7 timezone-safe)', () => {
  it('getTodayVNDateOnly returns YYYY-MM-DD in Asia/Ho_Chi_Minh regardless of UTC date boundary', () => {
    // 2026-12-30T17:30:00Z = 2026-12-31T00:30:00+07:00 (already Dec 31 in VN)
    const lateUtc = new Date('2026-12-30T17:30:00Z');
    assert.equal(getTodayVNDateOnly(lateUtc), '2026-12-31');

    // 2026-12-30T16:00:00Z = 2026-12-30T23:00:00+07:00 (still Dec 30 in VN)
    const vnNight = new Date('2026-12-30T16:00:00Z');
    assert.equal(getTodayVNDateOnly(vnNight), '2026-12-30');
  });

  it('parseDateOnlyUTC parses YYYY-MM-DD and ISO strings, and returns null for invalid inputs', () => {
    assert.equal(parseDateOnlyUTC('2027-01-07'), Date.UTC(2027, 0, 7));
    assert.equal(parseDateOnlyUTC('2027-01-07T00:00:00.000Z'), Date.UTC(2027, 0, 7));
    assert.equal(parseDateOnlyUTC('invalid-date'), null);
    assert.equal(parseDateOnlyUTC(null), null);
    assert.equal(parseDateOnlyUTC(''), null);
  });

  it('formatDateVN formats YYYY-MM-DD to DD/MM/YYYY', () => {
    assert.equal(formatDateVN('2027-01-07'), '07/01/2027');
    assert.equal(formatDateVN('2027-01-07T10:20:30Z'), '07/01/2027');
    assert.equal(formatDateVN(null), '—');
  });

  it('isPlanExpiredVN compares strictly before VN today', () => {
    const now = new Date('2026-12-30T16:00:00Z'); // 2026-12-30 23:00 VN
    assert.equal(isPlanExpiredVN('2027-01-07', now), false);
    assert.equal(isPlanExpiredVN('2026-12-30', now), false);
    assert.equal(isPlanExpiredVN('2026-12-29', now), true);
    assert.equal(isPlanExpiredVN('invalid', now), false);
    assert.equal(isPlanExpiredVN(null, now), false);
  });

  it('computePlanExpiryStatus returns active with exact remaining days when not expired', () => {
    const now = new Date('2026-12-30T16:00:00Z'); // 2026-12-30 VN
    const res = computePlanExpiryStatus({ plan: 'basic', planExpiresAt: '2027-01-07' }, now);
    assert.equal(res.isFree, false);
    assert.equal(res.status, 'active');
    assert.equal(res.badgeColor, 'green');
    assert.equal(res.daysCount, 8);
    assert.equal(res.daysLeftText, 'Còn 8 ngày');
    assert.equal(res.text, 'Đang hoạt động • Hết hạn vào 07/01/2027');
  });

  it('computePlanExpiryStatus handles expiring today, expired, free, and invalid date without NaN', () => {
    const now = new Date('2026-12-30T16:00:00Z'); // 2026-12-30 VN

    const todayRes = computePlanExpiryStatus({ plan: 'basic', planExpiresAt: '2026-12-30' }, now);
    assert.equal(todayRes.status, 'today');
    assert.equal(todayRes.daysCount, 0);
    assert.equal(todayRes.daysLeftText, 'Hết hạn hôm nay');

    const expRes = computePlanExpiryStatus({ plan: 'pro', planExpiresAt: '2026-12-27' }, now);
    assert.equal(expRes.status, 'expired');
    assert.equal(expRes.daysCount, -3);
    assert.equal(expRes.daysLeftText, 'Đã quá hạn 3 ngày');

    const freeRes = computePlanExpiryStatus({ plan: 'free', planExpiresAt: null }, now);
    assert.equal(freeRes.isFree, true);
    assert.equal(freeRes.status, 'active');

    const badRes = computePlanExpiryStatus({ plan: 'basic', planExpiresAt: 'not-a-date' }, now);
    assert.equal(badRes.status, 'none');
    assert.equal(Number.isNaN(badRes.daysCount), false);
    assert.ok(!badRes.daysLeftText.includes('NaN'));
  });
});
