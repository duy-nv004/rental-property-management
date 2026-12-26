import { test, expect } from '@playwright/test';

const fakeToken = 'e2e-fake-token';

async function loginAs(page, role) {
  await page.addInitScript(([r, token]) => {
    localStorage.setItem('accessToken', token);
    localStorage.setItem('role', r);
    localStorage.setItem('username', 'E2E User');
  }, [role, fakeToken]);
  await page.route('**/api/**', (route) =>
    route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ message: 'E2E skip' }) }),
  );
}

test.describe('AI Features Phase 5 E2E', () => {
  test('ChatWidget SSE Streaming: hiển thị câu trả lời stream từ /api/chat/stream', async ({ page }) => {
    await loginAs(page, 'tenant');
    await page.goto('/tenant/dashboard');
    await page.getByTestId('chat-launcher').click();
    await expect(page.getByTestId('chat-panel')).toBeVisible();

    await page.route('**/api/chat/stream', async (route) => {
      const sseBody = [
        'event: token\ndata: {"delta":"Hóa đơn "}\n\n',
        'event: token\ndata: {"delta":"tháng này là 3.500.000đ."}\n\n',
        'event: done\ndata: {"reply":"Hóa đơn tháng này là 3.500.000đ.","pendingAction":null}\n\n',
      ].join('');
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        body: sseBody,
      });
    });

    await page.getByTestId('chat-input').fill('Hóa đơn tháng này bao nhiêu?');
    await page.getByTestId('chat-send').click();

    await expect(page.getByTestId('chat-messages')).toContainText('Hóa đơn tháng này là 3.500.000đ.');
    // Nút micro chỉ hiện cho landlord/admin, không hiện cho tenant
    await expect(page.getByTestId('chat-voice-btn')).toHaveCount(0);
  });

  test('ChatWidget Voice button: hiển thị nút micro cho landlord', async ({ page }) => {
    await loginAs(page, 'landlord');
    await page.goto('/landlord/dashboard');
    await page.getByTestId('chat-launcher').click();
    await expect(page.getByTestId('chat-panel')).toBeVisible();
    await expect(page.getByTestId('chat-voice-btn')).toBeVisible();
    await expect(page.getByText('Tự gửi sau khi nói')).toBeVisible();
  });

  test('PublicRooms Natural Language Search: tìm phòng bằng AI và hiển thị giải thích', async ({ page }) => {
    await page.route('**/api/public/locations', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          cities: ['Hà Nội'],
          districtsByCity: { 'Hà Nội': ['Quận Cầu Giấy'] },
          wardsByDistrict: {},
        }),
      }),
    );
    await page.route('**/api/public/rooms?*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [], pagination: { page: 1, total: 0 } }),
      }),
    );
    await page.route('**/api/public/rooms/ai-search', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 101,
              roomNumber: '202',
              price: 3200000,
              area: 25,
              capacity: 2,
              status: 'empty',
              amenities: ['Điều hòa', 'Wifi'],
              images: [],
              building: { id: 1, name: 'Nhà Trọ Cầu Giấy', address: '12 Xuân Thủy', city: 'Hà Nội', district: 'Quận Cầu Giấy' },
            },
          ],
          pagination: { page: 1, total: 1 },
          appliedFilters: {
            city: 'Hà Nội',
            district: 'Quận Cầu Giấy',
            maxPrice: 3500000,
            capacity: 2,
            amenities: ['Điều hòa'],
            sort: 'newest',
          },
          explanation: 'Đang tìm phòng ở Quận Cầu Giấy, Hà Nội giá dưới 3.5 triệu cho 2 người có Điều hòa.',
          fallback: false,
        }),
      });
    });

    await page.goto('/rooms');
    await page.getByTestId('ai-search-input').fill('Tìm phòng dưới 3.5 triệu ở Cầu Giấy, 2 người, có điều hòa');
    await page.getByTestId('ai-search-submit').click();

    await expect(page.getByTestId('ai-search-explanation')).toContainText('Quận Cầu Giấy');
    await expect(page.getByText('Nhà Trọ Cầu Giấy')).toBeVisible();
  });

  test('BuildingManager AI Description: sinh mô tả phòng trong modal Thêm phòng', async ({ page }) => {
    await loginAs(page, 'landlord');

    await page.route('**/api/manage/quota-status', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ isOverQuota: false }) }),
    );
    await page.route('**/api/manage/buildings', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 1, name: 'Sunshine House', address: '12 Xuân Thủy', city: 'Hà Nội', district: 'Quận Cầu Giấy', rooms: [] },
        ]),
      }),
    );
    await page.route('**/api/manage/rooms', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      }),
    );
    await page.route('**/api/manage/buildings/1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 1, name: 'Sunshine House', address: '12 Xuân Thủy', city: 'Hà Nội', district: 'Quận Cầu Giấy', rooms: [] }),
      }),
    );
    await page.route('**/api/ai/generate-room-description', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          title: 'Phòng 105 Sunshine House 25m2 Cầu Giấy giá 3.5 triệu',
          description: 'Phòng 105 rộng 25m2, thoáng mát, gần Xuân Thủy, giá chỉ 3.5 triệu/tháng.',
        }),
      }),
    );

    await page.goto('/landlord/buildings');
    await expect(page.getByText('Sunshine House')).toBeVisible();

    await page.getByRole('button', { name: 'Xem sơ đồ phòng' }).click();
    await page.getByRole('button', { name: /Thêm phòng/i }).first().click();
    await page.getByRole('dialog').getByRole('textbox').first().fill('105');
    await page.getByTestId('ai-generate-desc-btn').click();

    await expect(page.getByTestId('room-description-input')).toHaveValue(/Phòng 105 rộng 25m2/);
    await expect(page.getByText(/Tiêu đề gợi ý:/)).toBeVisible();
  });
});
