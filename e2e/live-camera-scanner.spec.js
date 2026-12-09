import { test, expect } from '@playwright/test';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const sampleBuilding = { id: 1, name: 'Tòa A', address: 'Hà Nội', status: 'active' };
const sampleRoom = {
  id: 101,
  roomNumber: '101',
  buildingId: 1,
  status: 'occupied',
  price: '2500000.00',
  contracts: [{ tenant: { id: 7, name: 'Nguyễn Văn E2E', phone: '0900000000' } }],
  readings: [
    { id: 'e-1', type: 'electricity', period: '2026-10', readingValue: 150 },
    { id: 'w-1', type: 'water', period: '2026-10', readingValue: 14 },
  ],
  invoices: [{ id: 1, month: 10, year: 2026, isPaid: true }],
};

async function setupLandlordPage(page, url, { mockCameraStream = false } = {}) {
  await page.clock.setFixedTime(new Date('2026-11-20T09:00:00'));
  await page.addInitScript(({ allowCam }) => {
    localStorage.setItem('accessToken', 'e2e-fake-token');
    localStorage.setItem('role', 'landlord');
    localStorage.setItem('username', 'E2E Landlord');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (!allowCam) {
            const err = new Error('Permission denied');
            err.name = 'NotAllowedError';
            throw err;
          }
          const canvas = document.createElement('canvas');
          canvas.width = 640;
          canvas.height = 480;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, 640, 480);
          return canvas.captureStream(5);
        },
      },
    });
  }, { allowCam: mockCameraStream });

  await page.route('**/api/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
    if (path === '/manage/buildings') return json(route, [sampleBuilding]);
    if (path === '/manage/rooms') return json(route, [{ ...sampleRoom, status: 'empty', contracts: [] }]);
    if (path === '/manage/tenants') return json(route, [{ id: 7, name: 'Nguyễn Văn E2E', phone: '0900000000' }]);
    if (path === '/manage/bookings') return json(route, []);
    if (path === '/contracts') return json(route, []);
    if (path === '/contracts/requests') return json(route, []);
    if (path === '/ai/read-meter') return json(route, { readingValue: 185 });
    if (path === '/ai/scan-cccd') {
      return json(route, {
        data: {
          name: 'Nguyễn Văn E2E',
          cccdNumber: '079201012345',
          dob: '05/08/2001',
          hometown: 'Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
        },
      });
    }
    return json(route, {});
  });

  await page.goto(url);
}

test('UtilityManagement: mở LiveScannerModal, fallback chọn ảnh khi không có quyền camera và tự điền chỉ số', async ({ page }) => {
  await setupLandlordPage(page, '/landlord/utilities', { mockCameraStream: false });

  await page.route('**/api/manage/rooms', (route) => json(route, [sampleRoom]));
  await page.reload();

  const scanBtn = page.getByRole('button', { name: 'Quét số điện phòng 101' });
  await scanBtn.click();

  await expect(page.getByText('Quét chỉ số điện — Phòng 101')).toBeVisible();
  await expect(page.getByText('Không dùng được Camera trực tiếp')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chụp bằng máy ảnh' })).toBeVisible();

  const fileInputs = page.locator('input[type="file"]');
  await fileInputs.nth(1).setInputFiles({
    name: 'meter.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
  });

  await expect(page.getByLabel('Chỉ số điện mới của phòng 101')).toHaveValue('185');
});

test('ContractManager: quét mặt trước CCCD hiển thị ảnh xác nhận và chuyển sang chụp mặt sau', async ({ page }) => {
  await setupLandlordPage(page, '/landlord/contracts', { mockCameraStream: true });

  await page.getByRole('button', { name: /Lập hợp đồng mới/i }).click();
  const qrBtn = page.getByRole('button', { name: /Quét QR \/ Camera/i });
  await expect(qrBtn).toBeVisible();

  await qrBtn.click();
  await expect(page.getByText('Quét nhanh CCCD bằng Camera')).toBeVisible();

  const captureFrontBtn = page.getByRole('button', { name: /Chụp gửi AI/i });
  await expect(captureFrontBtn).toBeVisible();
  await captureFrontBtn.click();

  await expect(page.getByText('Đã chụp ảnh mặt trước CCCD — Vui lòng kiểm tra lại')).toBeVisible();
  await expect(page.getByText('079201012345')).toBeVisible();

  await page.getByRole('button', { name: /Lấy ảnh này & Chụp mặt sau/i }).click();
  await expect(page.getByText('Chụp mặt sau CCCD', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Chụp mặt sau', exact: true }).click();
  await expect(page.getByText('Đã chụp ảnh mặt sau CCCD — Vui lòng kiểm tra lại')).toBeVisible();

  await page.getByRole('button', { name: /Xác nhận lấy ảnh mặt sau/i }).click();
  await expect(page.getByText('Đã chụp ảnh mặt sau CCCD — Vui lòng kiểm tra lại')).toBeHidden();
});
