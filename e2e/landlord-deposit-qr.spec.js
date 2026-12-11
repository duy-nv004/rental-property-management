import { test, expect } from '@playwright/test';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test.describe('Đặt cọc giữ phòng công khai theo QR tài khoản chủ trọ', () => {
  test('Hiển thị đúng ngân hàng, số tài khoản, tên chủ tài khoản và QR của chủ trọ', async ({ page }) => {
    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      if (req.method() === 'GET' && path === '/public/rooms/101') {
        return json(route, {
          id: 101,
          buildingId: 1,
          roomNumber: '101',
          price: 3500000,
          depositAmount: 3500000,
          area: 25,
          capacity: 2,
          status: 'empty',
          description: 'Phòng thoáng mát.',
          images: [],
          amenities: ['Wifi'],
          building: {
            id: 1,
            name: 'Nhà Trọ Duy',
            address: '12 Cầu Giấy',
            city: 'Hà Nội',
            district: 'Cầu Giấy',
            ward: 'Dịch Vọng',
            landlord: { id: 5, name: 'Nguyễn Văn Duy', phone: '0985408685' },
          },
        });
      }
      if (req.method() === 'POST' && path === '/public/bookings') {
        return json(
          route,
          {
            message: 'Đã tạo yêu cầu đặt cọc giữ phòng.',
            booking: {
              id: 108,
              roomId: 101,
              type: 'deposit',
              status: 'pending',
              paymentStatus: 'unpaid',
              depositAmount: 3500000,
              transferCode: 'COC 108 LL 5',
              lookupToken: 'tok-108',
            },
            payment: {
              bankId: 'VCB',
              bankAccount: '1020304050',
              bankName: 'NGUYEN VAN DUY',
              amount: 3500000,
              transferCode: 'COC 108 LL 5',
              qrCodeUrl: `data:image/png;base64,${TINY_PNG_BASE64}`,
            },
            auth: {
              token: 'guest-jwt-108',
              user: { id: 91, name: 'Khách Đặt Cọc', phone: '0912345678', role: 'tenant' },
              isNewAccount: true,
            },
          },
          201
        );
      }
      if (req.method() === 'GET' && path === '/public/bookings/108/status') {
        return json(route, { id: 108, status: 'pending', paymentStatus: 'unpaid' });
      }
      return json(route, {});
    });

    await page.goto('/rooms/101');
    await page.getByRole('button', { name: 'Đặt cọc giữ phòng ngay' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Họ và tên người thuê').fill('Khách Đặt Cọc');
    await dialog.getByLabel('Số điện thoại').fill('0912345678');
    await dialog.getByLabel('Ngày dự kiến dọn vào ở').fill('2026-12-20');
    await dialog.getByRole('button', { name: 'Tạo mã QR đặt cọc giữ phòng' }).click();

    await expect(dialog.getByAltText('Mã QR chuyển khoản đặt cọc VietQR')).toBeVisible();
    await expect(dialog).toContainText('VCB');
    await expect(dialog).toContainText('1020304050');
    await expect(dialog).toContainText('NGUYEN VAN DUY');
    await expect(dialog.getByTestId('transfer-code')).toContainText('COC 108 LL 5');
  });
});
