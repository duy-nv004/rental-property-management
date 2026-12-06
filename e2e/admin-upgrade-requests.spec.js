import { test, expect } from '@playwright/test';

/**
 * E2E (POM): Admin theo dõi yêu cầu nâng cấp gói (/admin/landlords -> tab Yêu cầu nâng cấp gói)
 * và kiểm tra Login không còn modal Telegram thừa.
 */

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

class AdminLandlordListPage {
  constructor(page) {
    this.page = page;
    this.upgradeTab = page.locator('[data-testid="tab-upgrade-requests"]');
    this.upgradeTable = page.locator('[data-testid="upgrade-requests-table"]');
    this.statusFilter = page.locator('[data-testid="upgrade-status-filter"]');
  }

  async seedAdminSession() {
    await this.page.addInitScript(() => {
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.setItem('accessToken', 'e2e-admin-token');
      localStorage.setItem('role', 'admin');
      localStorage.setItem('username', 'E2E Admin');
      localStorage.setItem('user', JSON.stringify({ id: 1, role: 'admin', name: 'E2E Admin' }));
    });
  }

  async goto() {
    await this.page.goto('/admin/landlords');
    await expect(this.upgradeTab).toBeVisible();
  }

  async openUpgradeRequestsTab() {
    await this.upgradeTab.click();
    await expect(this.upgradeTable).toBeVisible();
  }
}

const mockRequests = [
  {
    id: 101,
    landlordId: 5,
    landlord: { id: 5, name: 'Nguyễn Văn Chủ', email: 'chu@example.com', phone: '0901234567' },
    planName: 'pro',
    billingCycle: 'annual',
    amount: 24750000,
    transferCode: 'UPGRADE PRO 5 ANNUAL',
    status: 'pending',
    createdAt: '2026-11-19T10:00:00.000Z',
  },
  {
    id: 102,
    landlordId: 6,
    landlord: { id: 6, name: 'Trần Thị B', email: 'b@example.com', phone: '0907654321' },
    planName: 'basic',
    billingCycle: 'monthly',
    amount: 725000,
    transferCode: 'UPGRADE BASIC 6 MONTHLY',
    status: 'paid',
    paidAt: '2026-11-18T08:30:00.000Z',
    transactionReference: 'SEPAY-9988',
    createdAt: '2026-11-18T08:00:00.000Z',
  },
];

test.describe('Admin LandlordList - Yêu cầu nâng cấp gói & Login cleanup', () => {
  test('hiển thị tab Yêu cầu nâng cấp gói và lọc theo trạng thái', async ({ page }) => {
    const adminPage = new AdminLandlordListPage(page);
    await adminPage.seedAdminSession();

    const requestedStatuses = [];

    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname.replace(/^.*\/api/, '');

      if (req.method() === 'GET' && path === '/admin/landlords') {
        return json(route, [
          { id: 5, name: 'Nguyễn Văn Chủ', email: 'chu@example.com', phone: '0901234567', plan: 'free', status: 'active' },
        ]);
      }

      if (req.method() === 'GET' && path === '/admin/upgrade-requests') {
        const status = url.searchParams.get('status') || '';
        requestedStatuses.push(status);
        const items = status ? mockRequests.filter((r) => r.status === status) : mockRequests;
        return json(route, { items, total: items.length, page: 1, pageSize: 20 });
      }

      return json(route, []);
    });

    await adminPage.goto();
    await adminPage.openUpgradeRequestsTab();

    await expect(adminPage.upgradeTable).toContainText('Nguyễn Văn Chủ');
    await expect(adminPage.upgradeTable).toContainText('UPGRADE PRO 5 ANNUAL');
    await expect(adminPage.upgradeTable).toContainText('Chờ thanh toán');
    await expect(adminPage.upgradeTable).toContainText('Trần Thị B');
    await expect(adminPage.upgradeTable).toContainText('Đã thanh toán');

    // Lọc theo trạng thái 'pending'
    await adminPage.statusFilter.click();
    await page.locator('.ant-select-item-option[title="Chờ thanh toán"]').click();

    await expect.poll(() => requestedStatuses.includes('pending')).toBe(true);
    await expect(adminPage.upgradeTable).toContainText('Nguyễn Văn Chủ');
    await expect(adminPage.upgradeTable).not.toContainText('Trần Thị B');
  });

  test('trang Login không render modal Telegram thừa trong DOM', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('button', { name: /Đăng nhập/i })).toBeVisible();
    await expect(page.getByText('Liên kết Telegram nhận hóa đơn')).toHaveCount(0);
  });
});
