import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { getNotificationTarget, getNotificationTargetRoute } from './notifications.js';

describe('getNotificationTarget & getNotificationTargetRoute', () => {
  test('chủ nhà bấm thông báo room_booking sẽ mở /landlord/contracts?openBookings=1 kèm state bookingId', () => {
    const target = getNotificationTarget(
      { id: 10, type: 'room_booking', relatedId: 55 },
      '/landlord/profile',
      'landlord'
    );
    assert.equal(target.path, '/landlord/contracts?openBookings=1');
    assert.equal(target.state.bookingId, 55);
    assert.ok(typeof target.state.openBookingsAt === 'number');
  });

  test('khách thuê bấm thông báo room_booking sẽ mở /tenant/contract?openBookings=1 kèm state bookingId', () => {
    const target = getNotificationTarget(
      { id: 11, type: 'room_booking', relatedId: 77 },
      '/tenant/profile',
      'tenant'
    );
    assert.equal(target.path, '/tenant/contract?openBookings=1');
    assert.equal(target.state.bookingId, 77);
  });

  test('các loại thông báo khác vẫn điều hướng đúng cho cả chủ nhà và khách thuê', () => {
    assert.equal(getNotificationTargetRoute({ type: 'invoice_overdue' }, '/landlord/profile', 'landlord'), '/landlord/invoices');
    assert.equal(getNotificationTargetRoute({ type: 'contract_expiry' }, '/landlord/profile', 'landlord'), '/landlord/contracts');
    assert.equal(getNotificationTargetRoute({ type: 'support' }, '/tenant/profile', 'tenant'), '/tenant/support');
    assert.equal(getNotificationTargetRoute({ type: 'telegram_link' }, '/tenant/profile', 'tenant'), '/tenant/profile');
    assert.equal(getNotificationTargetRoute({ type: 'info' }, '/landlord/profile', 'landlord'), null);
  });
});
