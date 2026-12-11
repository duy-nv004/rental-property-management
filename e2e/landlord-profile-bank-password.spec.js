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

test.describe('Trang cá nhân Chủ nhà: Tài khoản nhận tiền & Popup đổi mật khẩu', () => {
  test('Lưu tài khoản nhận tiền, mở popup đổi mật khẩu và không hiện mục lục Telegram', async ({ page }) => {
    let updatedPayload = null;
    let passwordPayload = null;

    await setAuth(page, 'landlord', 'Chủ nhà Test');
    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      if (req.method() === 'GET' && path === '/auth/profile') {
        return json(route, {
          id: 2,
          name: 'Chủ nhà Test',
          email: 'landlord@example.com',
          phone: '0988000111',
          telegramChatId: '7001',
          bankId: 'MB',
          bankAccount: '0383808466',
          bankAccountName: 'NGUYEN VAN DUY',
          roleData: { name: 'landlord' },
        });
      }
      if (req.method() === 'PUT' && path === '/auth/profile') {
        updatedPayload = req.postDataJSON();
        return json(route, { id: 2, ...updatedPayload });
      }
      if (req.method() === 'PUT' && path === '/auth/change-password') {
        passwordPayload = req.postDataJSON();
        return json(route, { message: 'Đổi mật khẩu thành công', token: 'new-token' });
      }
      return json(route, {});
    });

    await page.goto('/landlord/profile');

    // 1. Không hiển thị mục lục lệnh Bot Telegram trên Profile
    await expect(page.getByText(/Đã liên kết Telegram/i)).toBeVisible();
    await expect(page.getByTestId('telegram-command-guide')).toHaveCount(0);

    // 2. Cấu hình tài khoản nhận tiền
    await page.getByLabel('Số tài khoản').fill('9988776655');
    await page.getByLabel('Tên chủ tài khoản').fill('NGUYEN VAN DUY');
    await page.getByRole('button', { name: /Lưu tài khoản nhận tiền/i }).click();

    await expect.poll(() => updatedPayload).toEqual({
      bankId: 'MB',
      bankAccount: '9988776655',
      bankAccountName: 'NGUYEN VAN DUY',
    });

    // 3. Form đổi mật khẩu ẩn ban đầu, bấm nút mới hiện popup
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: /Đổi mật khẩu/i }).click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await modal.getByLabel('Mật khẩu hiện tại').fill('oldpass123');
    await modal.getByLabel('Mật khẩu mới', { exact: true }).fill('newpass123');
    await modal.getByLabel('Xác nhận mật khẩu mới').fill('newpass123');
    await modal.getByRole('button', { name: /Cập nhật mật khẩu/i }).click();

    await expect.poll(() => passwordPayload).toEqual({
      currentPassword: 'oldpass123',
      newPassword: 'newpass123',
    });
    await expect(modal).toHaveCount(0);
  });
});
