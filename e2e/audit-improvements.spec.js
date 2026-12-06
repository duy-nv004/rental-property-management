import { test, expect } from '@playwright/test';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function seedAuth(page, role, userObj) {
  await page.addInitScript(({ r, u }) => {
    localStorage.setItem('accessToken', `e2e-${r}-token`);
    localStorage.setItem('role', r);
    localStorage.setItem('username', u.name);
    localStorage.setItem('user', JSON.stringify(u));
  }, { r: role, u: userObj });
}

test.describe('Kiểm thử E2E các cải thiện sau rà soát Hội đồng', () => {
  test('Landlord: Thu nốt hóa đơn partial cộng dồn đúng paidAmount & hủy SePay yêu cầu cancelReason', async ({ page }) => {
    await seedAuth(page, 'landlord', { id: 5, name: 'Chủ trọ E2E', role: 'landlord' });

    let capturedPayPayload = null;
    let capturedCancelPayload = null;

    await page.route('**/api/**', (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      if (path === '/notifications') return json(route, []);
      if (path === '/auth/profile') return json(route, { id: 5, name: 'Chủ trọ E2E', role: 'landlord', plan: 'pro' });
      if (path === '/invoices' && req.method() === 'GET') {
        return json(route, [
          {
            id: 101,
            month: 11,
            year: 2026,
            roomPrice: 2500000,
            electricityTotal: 300000,
            waterTotal: 100000,
            serviceTotal: 100000,
            repairFee: 0,
            totalAmount: 3000000,
            paidAmount: 1000000,
            isPaid: false,
            status: 'partial',
            dueDate: '2026-12-05',
            roomDetails: { roomNumber: '101', building: { name: 'Nhà A' } },
            tenant: { name: 'Nguyễn Văn A' },
          },
          {
            id: 102,
            month: 11,
            year: 2026,
            totalAmount: 2000000,
            paidAmount: 2000000,
            isPaid: true,
            status: 'paid',
            paymentMethod: 'sepay',
            dueDate: '2026-12-05',
            roomDetails: { roomNumber: '102', building: { name: 'Nhà A' } },
            tenant: { name: 'Trần Thị B' },
          },
        ]);
      }
      if (path === '/invoices/101/payment' && req.method() === 'POST') {
        capturedPayPayload = JSON.parse(req.postData() || '{}');
        return json(route, { message: 'Đã cập nhật thanh toán', isPaid: true });
      }
      if (path === '/invoices/102/payment' && req.method() === 'POST') {
        capturedCancelPayload = JSON.parse(req.postData() || '{}');
        return json(route, { message: 'Đã hủy xác nhận thanh toán', isPaid: false });
      }
      return json(route, {});
    });

    await page.goto('/landlord/invoices');
    await expect(page.getByText('Phòng 101')).toBeVisible();

    // 1. Thu nốt 2.000.000đ cho hóa đơn 101 (đã thu 1.000.000đ / 3.000.000đ)
    await page.getByRole('button', { name: 'Xác nhận đã thu tiền' }).click();
    await expect(page.getByText(/Đã thu trước đó:/)).toBeVisible();
    await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();

    await expect.poll(() => capturedPayPayload).not.toBeNull();
    expect(capturedPayPayload.isPaid).toBe(true);
    expect(capturedPayPayload.paidAmount).toBe(3000000);

    // 2. Hủy xác nhận hóa đơn SePay 102 phải mở Modal nhập cancelReason
    await page.getByRole('button', { name: 'Hủy xác nhận thanh toán' }).click();
    await expect(page.getByText('Hủy xác nhận thanh toán SePay - Hóa đơn #102')).toBeVisible();
    await page.getByPlaceholder(/Giao dịch nhầm hóa đơn/).fill('Chuyển nhầm hóa đơn tháng 11');
    await page.getByRole('button', { name: 'Xác nhận hủy' }).click();

    await expect.poll(() => capturedCancelPayload).not.toBeNull();
    expect(capturedCancelPayload.isPaid).toBe(false);
    expect(capturedCancelPayload.cancelReason).toBe('Chuyển nhầm hóa đơn tháng 11');
  });

  test('Landlord: Đặt lại mật khẩu mặc định cho khách thuê không có Email', async ({ page }) => {
    await seedAuth(page, 'landlord', { id: 5, name: 'Chủ trọ E2E', role: 'landlord' });

    let resetCalled = false;
    await page.route('**/api/**', (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      if (path === '/notifications') return json(route, []);
      if (path === '/auth/profile') return json(route, { id: 5, name: 'Chủ trọ E2E', role: 'landlord', plan: 'pro' });
      if (path === '/manage/tenants' && req.method() === 'GET') {
        return json(route, [
          {
            id: 55,
            name: 'Khách Không Email',
            phone: '0911222333',
            email: null,
            status: 'active',
            createdAt: '2026-11-01T00:00:00Z',
            rentals: [],
          },
        ]);
      }
      if (path === '/manage/tenants/55/reset-password' && req.method() === 'POST') {
        resetCalled = true;
        return json(route, { message: 'Đã đặt lại mật khẩu về mặc định (123456)', defaultPassword: '123456' });
      }
      return json(route, {});
    });

    await page.goto('/landlord/tenants');
    await expect(page.getByText('Khách Không Email')).toBeVisible();
    await page.getByRole('button', { name: 'Đặt lại mật khẩu khách thuê Khách Không Email' }).click();
    await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();

    await expect.poll(() => resetCalled).toBe(true);
    await expect(page.getByText(/mặc định \(123456\)/)).toBeVisible();
  });

  test('Tenant Dashboard: Tính đúng số tiền chưa đóng khi hóa đơn partial', async ({ page }) => {
    await seedAuth(page, 'tenant', { id: 12, name: 'Người Thuê E2E', role: 'tenant' });

    await page.route('**/api/**', (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      if (path === '/notifications') return json(route, []);
      if (path === '/tenant/summary') {
        return json(route, {
          profile: { id: 12, name: 'Người Thuê E2E', phone: '0912345678', telegramChatId: '12345' },
          hasActiveContract: true,
          hasPendingContract: false,
          contract: { id: 1, status: 'active' },
          contracts: [{ id: 1, status: 'active', roomId: 10 }],
          room: { id: 10, roomNumber: '101', price: 3000000 },
          building: { id: 1, name: 'Nhà A', address: 'Hà Nội' },
          landlord: { id: 5, name: 'Chủ trọ', phone: '0909111222' },
          invoices: [
            { id: 201, month: 11, year: 2026, totalAmount: 3000000, paidAmount: 1000000, isPaid: false, status: 'partial' },
          ],
          supportRequests: [],
        });
      }
      return json(route, {});
    });

    await page.goto('/tenant/dashboard');
    await expect(page.getByText('2.000.000 ₫')).toBeVisible();
  });
});
