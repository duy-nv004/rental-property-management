/**
 * Xác định đường dẫn điều hướng khi người dùng bấm vào một thông báo trên chuông.
 * Trả về { path, state } hoặc null nếu thông báo không có trang đích cụ thể.
 */
export const getNotificationTarget = (notification, profilePath = '', roleFromStorage = '') => {
  const type = String(notification?.type || '').toLowerCase();
  const isTenant = String(profilePath).startsWith('/tenant') || roleFromStorage === 'tenant';

  if (isTenant) {
    if (type.includes('booking')) {
      return {
        path: '/tenant/contract?openBookings=1',
        state: { openBookingsAt: Date.now(), bookingId: notification?.relatedId || null },
      };
    }
    if (type.includes('invoice') || type.includes('payment')) return { path: '/tenant/invoices' };
    if (type.includes('contract')) return { path: '/tenant/contract' };
    if (type.includes('support')) return { path: '/tenant/support' };
    if (type.includes('telegram')) return { path: '/tenant/profile' };
    return null;
  }

  if (type.includes('booking')) {
    return {
      path: '/landlord/contracts?openBookings=1',
      state: { openBookingsAt: Date.now(), bookingId: notification?.relatedId || null },
    };
  }
  if (type.includes('support')) return { path: '/landlord/support' };
  if (type.includes('invoice') || type.includes('payment')) return { path: '/landlord/invoices' };
  if (type.includes('contract')) return { path: '/landlord/contracts' };
  if (type.includes('plan')) return { path: '/landlord/plans' };
  if (type.includes('telegram')) return { path: '/landlord/profile' };
  return null;
};

export const getNotificationTargetRoute = (notification, profilePath = '', roleFromStorage = '') => {
  const target = getNotificationTarget(notification, profilePath, roleFromStorage);
  return target ? target.path : null;
};
