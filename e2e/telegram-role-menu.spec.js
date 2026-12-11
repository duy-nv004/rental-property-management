import { test, expect } from '@playwright/test';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function setAuth(page, role, username) {
  await page.addInitScript(({ r, u }) => {
    if (sessionStorage.getItem('e2e-init')) return;
    sessionStorage.setItem('e2e-init', '1');
    localStorage.setItem('accessToken', 'e2e-fake-token');
    localStorage.setItem('role', r);
    localStorage.setItem('username', u);
  }, { r: role, u: username });
}

test.describe('Mục lục lệnh Bot Telegram theo từng vai trò trên Profile', () => {
  test('Chủ nhà đã liên kết Telegram thấy mục lục lệnh Chủ nhà', async ({ page }) => {
    await setAuth(page, 'landlord', 'Chủ nhà Test');
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api/, '');
      if (path === '/auth/profile') {
        return json(route, {
          id: 2,
          name: 'Chủ nhà Test',
          email: 'landlord@example.com',
          phone: '0988000111',
          telegramChatId: '7001',
          roleData: { name: 'landlord' },
        });
      }
      return json(route, {});
    });

    await page.goto('/landlord/profile');
    await expect(page.getByText(/Đã liên kết Telegram/i)).toBeVisible();
    const guide = page.getByTestId('telegram-command-guide');
    await expect(guide).toBeVisible();
    await expect(guide).toContainText('/doanhthu');
    await expect(guide).toContainText('/phongtrong');
    await expect(guide).toContainText('/suco');
    await expect(guide).toContainText('/help');
    await expect(guide).not.toContainText('/hoadon');
  });

  test('Khách thuê đã liên kết Telegram thấy mục lục lệnh Khách thuê', async ({ page }) => {
    await setAuth(page, 'tenant', 'Khách thuê Test');
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api/, '');
      if (path === '/tenant/summary') {
        return json(route, {
          hasActiveContract: false,
          contracts: [],
          profile: {
            id: 7,
            name: 'Khách thuê Test',
            email: 'tenant@example.com',
            phone: '0911222333',
            telegramChatId: '7002',
          },
        });
      }
      return json(route, []);
    });

    await page.goto('/tenant/profile');
    await expect(page.getByText(/Đã liên kết Telegram thành công/i)).toBeVisible();
    const guide = page.getByTestId('telegram-command-guide');
    await expect(guide).toBeVisible();
    await expect(guide).toContainText('/hoadon');
    await expect(guide).toContainText('/hopdong');
    await expect(guide).toContainText('/baohong');
    await expect(guide).toContainText('/chunha');
    await expect(guide).not.toContainText('/doanhthu');
  });

  test('Chưa liên kết Telegram thì hiện nút kết nối và ẩn mục lục', async ({ page }) => {
    await setAuth(page, 'landlord', 'Chủ nhà Mới');
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/^.*\/api/, '');
      if (path === '/auth/profile') {
        return json(route, {
          id: 3,
          name: 'Chủ nhà Mới',
          email: 'new@example.com',
          telegramChatId: null,
          roleData: { name: 'landlord' },
        });
      }
      return json(route, {});
    });

    await page.goto('/landlord/profile');
    await expect(page.getByRole('button', { name: /Kết nối Bot Telegram/i })).toBeVisible();
    await expect(page.getByTestId('telegram-command-guide')).toHaveCount(0);
  });
});
