import { test, expect } from '@playwright/test';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function loginLandlord(page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-init')) return;
    sessionStorage.setItem('e2e-init', '1');
    localStorage.setItem('accessToken', 'e2e-fake-token');
    localStorage.setItem('role', 'landlord');
    localStorage.setItem('username', 'Chủ nhà Test');
  });
}

test.describe('Chủ nhà gửi nhắc chốt số điện nước qua Telegram', () => {
  test('Bấm nút Nhắc chốt số Telegram gọi API với buildingId & period và hiển thị thông báo thành công', async ({ page }) => {
    let notifyPayload = null;
    await loginLandlord(page);

    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      if (req.method() === 'GET' && path === '/manage/buildings') {
        return json(route, [{ id: 1, name: 'Nhà Trọ A' }]);
      }
      if (req.method() === 'GET' && path === '/manage/rooms') {
        return json(route, [
          {
            id: 5,
            buildingId: 1,
            roomNumber: '101',
            status: 'occupied',
            contracts: [{ id: 10, status: 'active', tenant: { id: 7, name: 'Khách A' } }],
            meterReadings: [],
          },
        ]);
      }
      if (req.method() === 'POST' && path === '/manage/meter-readings/notify-telegram') {
        notifyPayload = req.postDataJSON();
        return json(route, {
          message: 'Đã gửi nhắc chốt số qua Telegram cho 1 phòng (0 phòng chưa liên kết Telegram).',
          period: notifyPayload.period,
          sentCount: 1,
          skippedCount: 0,
        });
      }
      return json(route, []);
    });

    await page.goto('/landlord/utilities');
    const btn = page.getByRole('button', { name: /Nhắc chốt số Telegram/i });
    await expect(btn).toBeEnabled();
    await btn.click();

    await expect.poll(() => notifyPayload?.buildingId).toBe(1);
    expect(notifyPayload.period).toMatch(/^\d{4}-\d{2}$/);
    await expect(page.getByText(/Đã gửi nhắc chốt số qua Telegram cho 1 phòng/i)).toBeVisible();
  });
});
