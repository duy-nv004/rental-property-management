import { test, expect } from '@playwright/test';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const PLANS = [
  { id: 1, name: 'free', price: '0.00', annualPrice: '0.00', maxBuildings: 1, maxRoomsPerBuilding: 5, maxAICallsPerMonth: 0 },
  { id: 2, name: 'basic', price: '725000.00', annualPrice: '7250000.00', maxBuildings: 5, maxRoomsPerBuilding: 20, maxAICallsPerMonth: 30 },
  { id: 3, name: 'pro', price: '2475000.00', annualPrice: '24750000.00', maxBuildings: 9999, maxRoomsPerBuilding: 9999, maxAICallsPerMonth: -1 },
];

test.describe('Mobile Plan Expiry Display', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('hiển thị đúng số ngày còn lại trên mobile kể cả khi Intl.DateTimeFormat trả về DD/MM/YYYY', async ({ page }) => {
    // Cố định đồng hồ trình duyệt về 2026-12-30T16:00:00Z (23:00 VN)
    await page.clock.install({ time: new Date('2026-12-30T16:00:00Z') });

    // Giả lập trình duyệt mobile trả về DD/MM/YYYY thay vì YYYY-MM-DD cho en-CA
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('e2e-init')) {
        sessionStorage.setItem('e2e-init', '1');
        localStorage.setItem('accessToken', 'e2e-fake-token');
        localStorage.setItem('role', 'landlord');
        localStorage.setItem('username', 'E2E Landlord');
      }
      const OrigDTF = Intl.DateTimeFormat;
      Intl.DateTimeFormat = function (locale, opts) {
        const inst = new OrigDTF(locale, opts);
        if (locale === 'en-CA') {
          return { format: () => '30/12/2026' };
        }
        return inst;
      };
    });

    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api/, '');
      if (path === '/auth/plans') return json(route, PLANS);
      if (path === '/auth/profile') {
        return json(route, { id: 2, plan: 'basic', planExpiresAt: '2027-01-07' });
      }
      if (path === '/sepay/config') {
        return json(route, { bankId: 'MB', bankAccount: '123', bankName: 'MB' });
      }
      return json(route, []);
    });

    await page.goto('/landlord/plans');
    await expect(page.getByText('Còn 8 ngày')).toBeVisible();
    await expect(page.getByText(/Đang hoạt động • Hết hạn vào 07\/01\/2027/)).toBeVisible();
    await expect(page.getByText(/NaN/)).toHaveCount(0);

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow).toBe(false);
  });

  test('hiển thị đúng số ngày quá hạn trên mobile khi gói đã hết hạn', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-30T16:00:00Z') });

    await page.addInitScript(() => {
      if (!sessionStorage.getItem('e2e-init')) {
        sessionStorage.setItem('e2e-init', '1');
        localStorage.setItem('accessToken', 'e2e-fake-token');
        localStorage.setItem('role', 'landlord');
        localStorage.setItem('username', 'E2E Landlord');
      }
    });

    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api/, '');
      if (path === '/auth/plans') return json(route, PLANS);
      if (path === '/auth/profile') {
        return json(route, { id: 2, plan: 'basic', planExpiresAt: '2026-12-27' });
      }
      if (path === '/sepay/config') {
        return json(route, { bankId: 'MB', bankAccount: '123', bankName: 'MB' });
      }
      return json(route, []);
    });

    await page.goto('/landlord/plans');
    await expect(page.getByText('Đã quá hạn 3 ngày')).toBeVisible();
    await expect(page.getByText(/Đã hết hạn ngày 27\/12\/2026/)).toBeVisible();
    await expect(page.getByText(/NaN/)).toHaveCount(0);
  });
});
