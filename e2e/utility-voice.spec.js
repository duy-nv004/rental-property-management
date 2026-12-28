import { test, expect } from '@playwright/test';

const json = (route, data, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

test.describe('Chủ nhà: chốt số điện nước bằng giọng nói', () => {
  test('bấm nút Đọc số điện nước điền nháp nhiều phòng vào bảng để kiểm tra trước khi xuất hóa đơn hàng loạt', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('accessToken', 'e2e-landlord-token');
      localStorage.setItem('role', 'landlord');
      localStorage.setItem('username', 'Chủ nhà E2E');
      localStorage.setItem('user', JSON.stringify({ id: 5, name: 'Chủ nhà E2E', role: 'landlord' }));

      window.SpeechRecognition = class MockSpeechRecognition {
        start() {
          setTimeout(() => {
            if (this.onresult) {
              const r1 = [{ transcript: 'Phòng 101 điện 1520 nước 84' }];
              r1.isFinal = true;
              this.onresult({ results: [r1] });
            }
          }, 80);
          setTimeout(() => {
            if (this.onresult) {
              const r1 = [{ transcript: 'Phòng 101 điện 1520 nước 84' }];
              r1.isFinal = true;
              const r2 = [{ transcript: 'phòng 102 điện 2310 nước 105' }];
              r2.isFinal = false;
              this.onresult({ results: [r1, r2] });
            }
          }, 300);
        }
        stop() {
          if (this.onend) this.onend();
        }
      };
    });

    const apiCalls = [];
    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname.replace(/^\/api/, '');
      const key = `${req.method()} ${path}`;

      if (key === 'GET /auth/profile') {
        return json(route, { id: 5, name: 'Chủ nhà E2E', role: 'landlord' });
      }
      if (key === 'GET /manage/buildings') {
        return json(route, [{ id: 1, name: 'Nhà trọ Cầu Giấy' }]);
      }
      if (key === 'GET /manage/rooms') {
        return json(route, [
          {
            id: 101,
            buildingId: 1,
            roomNumber: '101',
            status: 'occupied',
            price: 3500000,
            contracts: [{ id: 1, tenant: { name: 'Nguyễn Văn A' } }],
            readings: [
              { type: 'electricity', readingValue: 1400, period: '2026-11' },
              { type: 'water', readingValue: 75, period: '2026-11' },
            ],
            invoices: [],
          },
          {
            id: 102,
            buildingId: 1,
            roomNumber: '102',
            status: 'occupied',
            price: 3800000,
            contracts: [{ id: 2, tenant: { name: 'Trần Thị B' } }],
            readings: [
              { type: 'electricity', readingValue: 2200, period: '2026-11' },
              { type: 'water', readingValue: 95, period: '2026-11' },
            ],
            invoices: [],
          },
        ]);
      }
      if (key === 'POST /invoices/generate-bulk') {
        apiCalls.push({ key, body: req.postDataJSON() });
        return json(route, {
          message: 'Đã xuất 2 hóa đơn!',
          summary: { createdCount: 2, skippedCount: 0, errorCount: 0 },
          created: [],
          skipped: [],
          errors: [],
        });
      }
      return json(route, {});
    });

    await page.goto('/landlord/utilities');
    await expect(page.getByText('Phòng 101')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Phòng 102')).toBeVisible();

    const voiceBtn = page.getByTestId('btn-voice-meter');
    await expect(voiceBtn).toBeVisible();
    await voiceBtn.click();

    // Khi ĐANG NGHE (chưa bấm Dừng đọc), các ô phải tự điền luôn theo thời gian thực
    await expect(page.getByLabel('Chỉ số điện mới của phòng 101')).toHaveValue('1520');
    await expect(page.getByLabel('Chỉ số nước mới của phòng 101')).toHaveValue('84');
    await expect(page.getByLabel('Chỉ số điện mới của phòng 102')).toHaveValue('2310');
    await expect(page.getByLabel('Chỉ số nước mới của phòng 102')).toHaveValue('105');

    // Bấm Dừng đọc sau khi đã điền xong
    await page.getByTestId('btn-voice-meter').click();
    await expect(page.getByTestId('voice-meter-banner')).toContainText('Đã điền nháp');

    // Bấm Xuất hóa đơn hàng loạt sau khi đã kiểm tra lại
    await page.getByRole('button', { name: 'Xuất hóa đơn hàng loạt' }).click();
    await expect.poll(() => apiCalls.length).toBe(1);
    expect(apiCalls[0].body.buildingId).toBe(1);
  });
});
