import { consumeSseStream } from '../utils/sseStream.js';

const MULTIPART_CONFIG = { headers: { 'Content-Type': 'multipart/form-data' } };

export const createAuthService = (http) => ({
  login: (payload) => http.post('/auth/login', payload),
  registerLandlord: (payload) => http.post('/auth/register', payload),
  registerTenant: (payload) => http.post('/auth/register-tenant', payload),
  appeal: (payload) => http.post('/auth/appeal', payload),
  forgotPassword: (email) => http.post('/auth/forgot-password', { email }),
  resetPassword: (payload) => http.post('/auth/reset-password', payload),
  getProfile: () => http.get('/auth/profile'),
  updateProfile: (payload) => http.put('/auth/profile', payload),
  changePassword: (payload) => http.put('/auth/change-password', payload),
  getTelegramLink: () => http.get('/auth/telegram-link'),
  unlinkTelegram: () => http.delete('/auth/telegram-link'),
  createTenant: (payload) => http.post('/auth/create-tenant', payload),
  getPlans: () => http.get('/auth/plans'),
  createUpgradeRequest: (payload) => http.post('/auth/upgrade-request', payload),
  cancelUpgradeRequest: async (id) => {
    try {
      return await http.delete(`/auth/upgrade-request/${id}`);
    } catch (err) {
      if (err?.response?.status === 404 || err?.response?.status === 405) {
        return http.post('/auth/upgrade-request/cancel', { id });
      }
      throw err;
    }
  },
  getSepayConfig: () => http.get('/sepay/config'),
});

export const createAdminService = (http) => ({
  getStats: () => http.get('/admin/stats'),
  getCacheStatus: () => http.get('/admin/cache/status'),
  flushCache: (scope = 'all') => http.post('/admin/cache/flush', { scope }),
  getLandlords: () => http.get('/admin/landlords'),
  updateLandlordPlan: (id, payload) => http.put(`/admin/landlords/${id}/plan`, payload),
  updateLandlordStatus: (id, payload) => http.put(`/admin/landlords/${id}/status`, payload),
  getUpgradeRequests: ({ page = 1, pageSize = 20, status } = {}) => {
    const params = { page, pageSize };
    if (status) params.status = status;
    return http.get('/admin/upgrade-requests', { params });
  },
  getPlans: () => http.get('/admin/plans'),
  updatePlan: (id, payload) => http.put(`/admin/plans/${id}`, payload),
  getLogs: (params) => http.get('/admin/logs', { params }),
  getSePayEvents: (params) => http.get('/admin/sepay-events', { params }),
  getTickets: () => http.get('/admin/tickets'),
  resolveTicket: (id, payload) => http.put(`/admin/tickets/${id}/resolve`, payload),
});

export const createBuildingService = (http) => ({
  getBuildings: () => http.get('/manage/buildings'),
  createBuilding: (payload) => http.post('/manage/buildings', payload),
  updateBuilding: (id, payload) => http.put(`/manage/buildings/${id}`, payload),
  deleteBuilding: (id) => http.delete(`/manage/buildings/${id}`),
  updateBuildingService: (id, payload) => http.put(`/manage/buildings/${id}/service`, payload),
  getRooms: () => http.get('/manage/rooms'),
  createRoom: (payload, isMultipart = false) =>
    isMultipart ? http.post('/manage/rooms', payload, MULTIPART_CONFIG) : http.post('/manage/rooms', payload),
  updateRoom: (id, payload, isMultipart = false) =>
    isMultipart ? http.put(`/manage/rooms/${id}`, payload, MULTIPART_CONFIG) : http.put(`/manage/rooms/${id}`, payload),
  deleteRoom: (id) => http.delete(`/manage/rooms/${id}`),
  getQuotaStatus: () => http.get('/manage/quota-status'),
  updateQuotaSelection: (payload) => http.post('/manage/quota-selection', payload),
  syncMeterReadings: (payload) => http.post('/manage/meter-readings/sync', payload),
  notifyMeterTelegram: (payload) => http.post('/manage/meter-readings/notify-telegram', payload),
  getTenants: () => http.get('/manage/tenants'),
  updateTenant: (id, payload) => http.put(`/manage/tenants/${id}`, payload),
  resetTenantPassword: (id) => http.post(`/manage/tenants/${id}/reset-password`),
  deleteTenant: (id) => http.delete(`/manage/tenants/${id}`),
  getSupportRequests: () => http.get('/manage/support-requests'),
  updateSupportRequestStatus: (id, payload) => http.put(`/manage/support-requests/${id}`, payload),
  getBookings: () => http.get('/manage/bookings'),
  updateBookingStatus: (id, payload) => http.put(`/manage/bookings/${id}/status`, payload),
});

export const createContractService = (http) => ({
  getContracts: () => http.get('/contracts'),
  getContractDetail: (id) => http.get(`/contracts/${id}`),
  createContract: (formData) => http.post('/contracts/create', formData, MULTIPART_CONFIG),
  settlementPreview: (id, payload) => http.post(`/contracts/${id}/settlement-preview`, payload),
  terminateContract: (id, payload) => http.post(`/contracts/${id}/terminate`, payload, { timeout: 30000 }),
  cancelContract: (id) => http.put(`/contracts/${id}/cancel`),
  renewContract: (id, payload) => http.post(`/contracts/${id}/renew`, payload),
  getRequests: () => http.get('/contracts/requests'),
  respondRequest: (requestId, payload) => http.put(`/contracts/requests/${requestId}`, payload),
  getOccupants: (contractId) => http.get(`/contracts/${contractId}/occupants`),
  addOccupant: (contractId, formData) => http.post(`/contracts/${contractId}/occupants`, formData, MULTIPART_CONFIG),
  updateOccupant: (occupantId, payload) => http.put(`/contracts/occupants/${occupantId}`, payload),
  removeOccupant: (occupantId) => http.delete(`/contracts/occupants/${occupantId}`),
  getDeposits: (contractId) => http.get(`/deposits/contract/${contractId}`),
  refundDeposit: (contractId, payload) => http.post(`/deposits/contract/${contractId}/refund`, payload),
  getCccdImageBlob: (contractId, filename) =>
    http.get(`/contracts/${contractId}/cccd-images/${encodeURIComponent(filename)}`, { responseType: 'blob' }),
});

export const createInvoiceService = (http) => ({
  getInvoices: (params) => http.get('/invoices', { params }),
  generateInvoice: (payload) => http.post('/invoices/generate', payload),
  generateBulkInvoices: (payload) => http.post('/invoices/generate-bulk', payload),
  updatePaymentStatus: (id, payload) => http.post(`/invoices/${id}/payment`, payload),
  deleteInvoice: (id) => http.delete(`/invoices/${id}`),
  getRevenueStats: (month, year) => http.get('/invoices/status', { params: { month, year } }),
});

export const createTenantService = (http) => ({
  getSummary: (contractId) =>
    http.get('/tenant/summary', contractId ? { params: { contractId } } : undefined),
  getInvoices: () => http.get('/tenant/invoices'),
  getBookings: () => http.get('/tenant/bookings'),
  getRequests: () => http.get('/tenant/requests'),
  createContractRequest: (contractId, payload) => http.post(`/tenant/contract/${contractId}/requests`, payload),
  signContract: (contractId, payload, isMultipart = false) =>
    isMultipart
      ? http.post(`/tenant/contract/${contractId}/sign`, payload, MULTIPART_CONFIG)
      : http.post(`/tenant/contract/${contractId}/sign`, payload),
  rejectContract: (contractId, payload) => http.post(`/tenant/contract/${contractId}/reject`, payload),
  getOccupants: (contractId) => http.get(`/tenant/contract/${contractId}/occupants`),
  addOccupant: (contractId, formData) => http.post(`/tenant/contract/${contractId}/occupants`, formData, MULTIPART_CONFIG),
  getSupportRequests: () => http.get('/tenant/support'),
  createSupportRequest: (formData) => http.post('/tenant/support', formData, MULTIPART_CONFIG),
});

export const createPublicService = (http) => ({
  getLocations: () => http.get('/public/locations'),
  getRooms: (params) => http.get('/public/rooms', { params }),
  aiSearchRooms: (payload) => http.post('/public/rooms/ai-search', payload, { timeout: 25000 }),
  getRoomDetail: (id) => http.get(`/public/rooms/${id}`),
  createBooking: (payload) => http.post('/public/bookings', payload),
  getBookingStatus: (id, token) =>
    http.get(token ? `/public/bookings/${id}/status?token=${encodeURIComponent(token)}` : `/public/bookings/${id}/status`),
  markBookingTransferred: (id, token) =>
    http.post(
      token
        ? `/public/bookings/${id}/mark-transferred?token=${encodeURIComponent(token)}`
        : `/public/bookings/${id}/mark-transferred`
    ),
});

export const createAiService = (http) => ({
  scanCccd: (formData) => http.post('/ai/scan-cccd', formData, MULTIPART_CONFIG),
  readMeter: (formData) => http.post('/ai/read-meter', formData, MULTIPART_CONFIG),
  transcribeAudio: (formData) => http.post('/ai/transcribe', formData, { ...MULTIPART_CONFIG, timeout: 45000 }),
  generateRoomDescription: (payload) => http.post('/ai/generate-room-description', payload, { timeout: 30000 }),
});

export const createChatService = (http) => ({
  sendMessage: (messages) => http.post('/chat', { messages }),
  async sendMessageStream(messages, { onToken, signal } = {}) {
    const baseURL = String(http?.defaults?.baseURL || import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('accessToken') : null;

    const response = await fetch(`${baseURL}/chat/stream`, {
      method: 'POST',
      credentials: 'include',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ messages }),
    });

    if (!response.ok) {
      let msg = 'Không thể kết nối trợ lý AI.';
      try {
        const errBody = await response.json();
        if (errBody?.message) msg = errBody.message;
      } catch {
        // ignore
      }
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }

    return consumeSseStream(response, { onToken });
  },
  executeAction: (payload) => http.post('/chat/execute', payload),
});

export const createNotificationService = (http) => ({
  getNotifications: () => http.get('/notifications'),
  markAsRead: (id) => http.put(`/notifications/${id}/read`),
  markAllAsRead: () => http.put('/notifications/read-all'),
});
