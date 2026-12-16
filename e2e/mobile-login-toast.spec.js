import { test, expect } from '@playwright/test';

/**
 * E2E kiểm tra toast thông báo Ant Design (.ant-message) khi đăng nhập trên điện thoại (375x812):
 * không bị đẩy sát mép trên (top >= 16px + safe-area) và có z-index >= 11000 để không bị che.
 */
test.describe('Mobile Login Toast Visibility', () => {
  test('Hiển thị rõ thông báo lỗi đăng nhập và chào mừng trở lại trên màn hình điện thoại', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    let shouldSucceed = false;
    await page.route('**/api/auth/login', async (route) => {
      if (!shouldSucceed) {
        return route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Thông tin đăng nhập không chính xác' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: 'e2e-fake-token',
          role: 'tenant',
          name: 'Khách Test',
        }),
      });
    });

    await page.goto('/login');
    await page.getByPlaceholder('ban@example.com').fill('test@example.com');
    await page.getByPlaceholder('••••••••').fill('wrongpass');
    await page.getByRole('button', { name: /đăng nhập/i }).click();

    const errNotice = page.locator('.ant-message-notice-content').filter({ hasText: 'Thông tin đăng nhập không chính xác' });
    await expect(errNotice).toBeVisible();

    const errMetrics = await page.evaluate(async () => {
      await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
      const container = document.querySelector('.ant-message');
      const content = document.querySelector('.ant-message-notice-content');
      const cs = container ? getComputedStyle(container) : null;
      const r = content ? content.getBoundingClientRect() : null;
      return {
        zIndex: cs ? Number(cs.zIndex) : 0,
        top: r ? r.top : 0,
        left: r ? r.left : -1,
        right: r ? r.right : 9999,
      };
    });
    expect(errMetrics.zIndex).toBeGreaterThanOrEqual(11000);
    expect(errMetrics.top).toBeGreaterThanOrEqual(16);
    expect(errMetrics.left).toBeGreaterThanOrEqual(0);
    expect(errMetrics.right).toBeLessThanOrEqual(375);

    shouldSucceed = true;
    await page.getByPlaceholder('••••••••').fill('123456');
    await page.getByRole('button', { name: /đăng nhập/i }).click();

    const okNotice = page.locator('.ant-message-notice-content').filter({ hasText: /Chào mừng trở lại/i });
    await expect(okNotice).toBeVisible();
  });
});
