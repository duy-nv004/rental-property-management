import { test, expect } from '@playwright/test';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function loginLandlord(page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-init')) return;
    sessionStorage.setItem('e2e-init', '1');
    localStorage.setItem('accessToken', 'e2e-fake-token');
    localStorage.setItem('role', 'landlord');
    localStorage.setItem('username', 'E2E Landlord');
  });
}

test.describe('Plan Over-Quota Lock & 1-Time Selection (Mức 2)', () => {
  test('hiển thị banner vượt gói, badge khóa, cho phép chọn giữ lại 1 lần và chốt lựa chọn', async ({ page }) => {
    await loginLandlord(page);

    let quotaState = {
      plan: 'free',
      maxBuildings: 1,
      maxRoomsPerBuilding: 5,
      quotaSelectionLocked: false,
      isOverQuota: true,
      canModifySelection: true,
      hasBuildingSlot: false,
      hasRoomSlot: false,
      buildings: [
        {
          id: 1,
          name: 'Tòa Alpha',
          address: '123 Nguyễn Trãi, Hà Nội',
          isPlanLocked: false,
          rooms: [
            { id: 101, roomNumber: '101', buildingId: 1, status: 'occupied', price: 3000000, isPlanLocked: false },
            { id: 102, roomNumber: '102', buildingId: 1, status: 'empty', price: 3000000, isPlanLocked: true },
          ],
        },
        {
          id: 2,
          name: 'Tòa Beta',
          address: '456 Cầu Giấy, Hà Nội',
          isPlanLocked: true,
          rooms: [
            { id: 201, roomNumber: '201', buildingId: 2, status: 'empty', price: 3500000, isPlanLocked: true },
          ],
        },
      ],
    };

    const selectionCalls = [];

    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^.*\/api/, '');
      const key = `${req.method()} ${path}`;

      if (key === 'GET /auth/profile') {
        return json(route, { id: 10, name: 'E2E Landlord', role: 'landlord', plan: 'free' });
      }
      if (key === 'GET /manage/buildings') {
        return json(
          route,
          quotaState.buildings.map((b) => ({
            ...b,
            roomsCount: b.rooms.length,
            occupiedCount: b.rooms.filter((r) => r.status === 'occupied').length,
          }))
        );
      }
      if (key === 'GET /manage/rooms') {
        const bId = Number(new URL(req.url()).searchParams.get('buildingId'));
        const found = quotaState.buildings.find((b) => b.id === bId);
        return json(route, found ? found.rooms : []);
      }
      if (key === 'GET /manage/quota-status') {
        return json(route, quotaState);
      }
      if (key === 'POST /manage/quota-selection') {
        const body = req.postDataJSON();
        selectionCalls.push(body);
        quotaState = {
          ...quotaState,
          quotaSelectionLocked: true,
          canModifySelection: false,
          buildings: quotaState.buildings.map((b) => {
            const bActive = body.activeBuildingIds.includes(b.id);
            return {
              ...b,
              isPlanLocked: !bActive,
              rooms: b.rooms.map((r) => ({
                ...r,
                isPlanLocked: !body.activeRoomIds.includes(r.id),
              })),
            };
          }),
        };
        return json(route, {
          message: 'Đã cập nhật danh sách tòa nhà và phòng hoạt động!',
          activeBuildingIds: body.activeBuildingIds,
          activeRoomIds: body.activeRoomIds,
          quotaSelectionLocked: true,
        });
      }
      return json(route, []);
    });

    await page.goto('/landlord/buildings');

    // 1. Banner vượt gói hiển thị và có nút chọn giữ lại
    const banner = page.getByTestId('over-quota-banner');
    await expect(banner).toBeVisible();
    const openBtn = page.getByTestId('open-quota-selection-btn');
    await expect(openBtn).toBeVisible();

    // 2. Tòa Beta đang bị khóa hiển thị badge Tạm khóa
    await expect(page.getByText('Tạm khóa (Vượt gói)').first()).toBeVisible();

    // 3. Mở Modal chọn tòa nhà & phòng giữ lại
    await openBtn.click();
    const modal = page.getByTestId('quota-selection-modal');
    await expect(modal).toBeVisible();

    // Bỏ chọn Tòa Alpha, chọn Tòa Beta -> Phòng 201 tự động được tích vì Tòa Beta không vượt giới hạn phòng
    await modal.getByRole('checkbox', { name: /Tòa Alpha/i }).uncheck();
    await modal.getByRole('checkbox', { name: /Tòa Beta/i }).check();
    await expect(modal.getByRole('checkbox', { name: /Phòng 201/i })).toBeChecked();

    await page.getByRole('dialog').getByRole('button', { name: /Xác nhận giữ lại/i }).click();

    // 4. Đã gọi API và chốt quotaSelectionLocked = true -> nút mở modal biến mất
    await expect.poll(() => selectionCalls.length).toBe(1);
    expect(selectionCalls[0].activeBuildingIds).toEqual([2]);
    expect(selectionCalls[0].activeRoomIds).toEqual([201]);
    await expect(page.getByTestId('open-quota-selection-btn')).toHaveCount(0);
  });
});
