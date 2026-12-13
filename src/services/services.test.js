import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuthService,
  createAdminService,
  createBuildingService,
  createContractService,
  createInvoiceService,
  createTenantService,
  createPublicService,
  createAiService,
  createChatService,
  createNotificationService,
} from './apiFactory.js';

const createMockHttp = () => {
  const calls = [];
  const record = (method) => async (url, arg2, arg3) => {
    calls.push({ method, url, arg2, arg3 });
    return { ok: true, method, url, arg2, arg3 };
  };
  return {
    calls,
    get: record('GET'),
    post: record('POST'),
    put: record('PUT'),
    patch: record('PATCH'),
    delete: record('DELETE'),
  };
};

describe('Frontend API Services (TDD)', () => {
  test('authService gọi đúng endpoints xác thực, hồ sơ và gói cước', async () => {
    const http = createMockHttp();
    const svc = createAuthService(http);

    await svc.login({ identity: 'a@b.com', password: '123' });
    await svc.registerLandlord({ email: 'a@b.com' });
    await svc.registerTenant({ phone: '0901234567' });
    await svc.appeal({ email: 'a@b.com' });
    await svc.forgotPassword('a@b.com');
    await svc.resetPassword({ email: 'a@b.com', otp: '123456', newPassword: 'abc' });
    await svc.getProfile();
    await svc.updateProfile({ name: 'A' });
    await svc.changePassword({ currentPassword: '1', newPassword: '2' });
    await svc.getTelegramLink();
    await svc.unlinkTelegram();
    await svc.createTenant({ name: 'T' });
    await svc.getPlans();
    await svc.createUpgradeRequest({ planName: 'pro' });
    await svc.cancelUpgradeRequest(9);
    await svc.getSepayConfig();

    assert.deepEqual(
      http.calls.map((c) => `${c.method} ${c.url}`),
      [
        'POST /auth/login',
        'POST /auth/register',
        'POST /auth/register-tenant',
        'POST /auth/appeal',
        'POST /auth/forgot-password',
        'POST /auth/reset-password',
        'GET /auth/profile',
        'PUT /auth/profile',
        'PUT /auth/change-password',
        'GET /auth/telegram-link',
        'DELETE /auth/telegram-link',
        'POST /auth/create-tenant',
        'GET /auth/plans',
        'POST /auth/upgrade-request',
        'DELETE /auth/upgrade-request/9',
        'GET /sepay/config',
      ],
    );
  });

  test('adminService gọi đúng endpoints quản trị và truyền params lọc upgrade requests', async () => {
    const http = createMockHttp();
    const svc = createAdminService(http);

    await svc.getStats();
    await svc.getCacheStatus();
    await svc.flushCache('all');
    await svc.getLandlords();
    await svc.updateLandlordPlan(5, { plan: 'PRO', billingCycle: 'annual' });
    await svc.updateLandlordStatus(5, { status: 'locked', reason: 'vi phạm' });
    await svc.getUpgradeRequests({ page: 2, pageSize: 20, status: 'pending' });
    await svc.getPlans();
    await svc.updatePlan(2, { price: 500000 });
    await svc.getLogs({ page: 1 });
    await svc.getSePayEvents({ status: 'REJECTED' });
    await svc.getTickets();
    await svc.resolveTicket(7, { status: 'resolved' });

    assert.deepEqual(
      http.calls.map((c) => `${c.method} ${c.url}`),
      [
        'GET /admin/stats',
        'GET /admin/cache/status',
        'POST /admin/cache/flush',
        'GET /admin/landlords',
        'PUT /admin/landlords/5/plan',
        'PUT /admin/landlords/5/status',
        'GET /admin/upgrade-requests',
        'GET /admin/plans',
        'PUT /admin/plans/2',
        'GET /admin/logs',
        'GET /admin/sepay-events',
        'GET /admin/tickets',
        'PUT /admin/tickets/7/resolve',
      ],
    );
    assert.deepEqual(http.calls[6].arg2, { params: { page: 2, pageSize: 20, status: 'pending' } });
  });

  test('buildingService gọi đúng endpoints tòa nhà, phòng, điện nước, khách thuê, sự cố, booking', async () => {
    const http = createMockHttp();
    const svc = createBuildingService(http);

    await svc.getBuildings();
    await svc.createBuilding({ name: 'B1' });
    await svc.updateBuilding(1, { name: 'B2' });
    await svc.deleteBuilding(1);
    await svc.updateBuildingService(1, { electricityPrice: 3500 });
    await svc.getRooms();
    await svc.createRoom({}, true);
    await svc.updateRoom(10, { price: 2000000 }, false);
    await svc.deleteRoom(10);
    await svc.getQuotaStatus();
    await svc.updateQuotaSelection({ keepBuildingIds: [1] });
    await svc.syncMeterReadings({ roomId: 10 });
    await svc.getTenants();
    await svc.updateTenant(3, { name: 'Khách' });
    await svc.deleteTenant(3);
    await svc.getSupportRequests();
    await svc.updateSupportRequestStatus(8, { status: 'resolved' });
    await svc.getBookings();
    await svc.updateBookingStatus(12, { status: 'confirmed' });

    assert.equal(http.calls[6].arg3.headers['Content-Type'], 'multipart/form-data');
    assert.equal(http.calls[7].arg3, undefined);
    assert.deepEqual(
      http.calls.map((c) => `${c.method} ${c.url}`),
      [
        'GET /manage/buildings',
        'POST /manage/buildings',
        'PUT /manage/buildings/1',
        'DELETE /manage/buildings/1',
        'PUT /manage/buildings/1/service',
        'GET /manage/rooms',
        'POST /manage/rooms',
        'PUT /manage/rooms/10',
        'DELETE /manage/rooms/10',
        'GET /manage/quota-status',
        'POST /manage/quota-selection',
        'POST /manage/meter-readings/sync',
        'GET /manage/tenants',
        'PUT /manage/tenants/3',
        'DELETE /manage/tenants/3',
        'GET /manage/support-requests',
        'PUT /manage/support-requests/8',
        'GET /manage/bookings',
        'PUT /manage/bookings/12/status',
      ],
    );
  });

  test('contractService, invoiceService, tenantService, publicService, aiService, chatService, notificationService', async () => {
    const http = createMockHttp();
    const contractSvc = createContractService(http);
    const invoiceSvc = createInvoiceService(http);
    const tenantSvc = createTenantService(http);
    const publicSvc = createPublicService(http);
    const aiSvc = createAiService(http);
    const chatSvc = createChatService(http);
    const notifSvc = createNotificationService(http);

    await contractSvc.getContracts();
    await contractSvc.getContractDetail(4);
    await contractSvc.createContract({});
    await contractSvc.settlementPreview(4, {});
    await contractSvc.terminateContract(4, {});
    await contractSvc.cancelContract(4);
    await contractSvc.renewContract(4, {});
    await contractSvc.getRequests();
    await contractSvc.respondRequest(9, {});
    await contractSvc.getOccupants(4);
    await contractSvc.addOccupant(4, {});
    await contractSvc.updateOccupant(2, {});
    await contractSvc.removeOccupant(2);
    await contractSvc.getDeposits(4);
    await contractSvc.refundDeposit(4, {});
    await contractSvc.getCccdImageBlob(4, 'front.jpg');

    await invoiceSvc.getInvoices({ status: 'unpaid' });
    await invoiceSvc.generateInvoice({});
    await invoiceSvc.generateBulkInvoices({});
    await invoiceSvc.updatePaymentStatus(5, {});
    await invoiceSvc.deleteInvoice(5);
    await invoiceSvc.getRevenueStats(11, 2026);

    await tenantSvc.getSummary(4);
    await tenantSvc.getInvoices();
    await tenantSvc.getBookings();
    await tenantSvc.getRequests();
    await tenantSvc.createContractRequest(4, {});
    await tenantSvc.signContract(4, {}, true);
    await tenantSvc.rejectContract(4, {});
    await tenantSvc.getOccupants(4);
    await tenantSvc.addOccupant(4, {});
    await tenantSvc.getSupportRequests();
    await tenantSvc.createSupportRequest({});

    await publicSvc.getLocations();
    await publicSvc.getRooms({ city: 'Hà Nội' });
    await publicSvc.getRoomDetail(15);
    await publicSvc.createBooking({});
    await publicSvc.getBookingStatus(99, 'tok&1');
    await publicSvc.markBookingTransferred(99, 'tok&1');

    await aiSvc.scanCccd({});
    await aiSvc.readMeter({});
    await chatSvc.sendMessage([]);
    await chatSvc.executeAction({});
    await notifSvc.getNotifications();
    await notifSvc.markAsRead(1);
    await notifSvc.markAllAsRead();

    assert.ok(http.calls.some((c) => c.method === 'GET' && c.url === '/public/bookings/99/status?token=tok%261'));
    assert.ok(http.calls.some((c) => c.method === 'POST' && c.url === '/public/bookings/99/mark-transferred?token=tok%261'));
    assert.ok(http.calls.some((c) => c.method === 'POST' && c.url === '/ai/scan-cccd' && c.arg3?.headers?.['Content-Type'] === 'multipart/form-data'));
    assert.ok(http.calls.some((c) => c.method === 'GET' && c.url === '/invoices/status'));
    assert.ok(http.calls.some((c) => c.method === 'PUT' && c.url === '/notifications/read-all'));
  });
});
