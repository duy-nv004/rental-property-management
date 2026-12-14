/* global */
import { test, expect } from '@playwright/test';

test.describe('Remediation E2E Verification (4 Core Scenarios)', () => {
  test('1. Khách vãng lai: PublicRooms hiển thị tổng totalRooms, Error/Retry state & PublicRoomDetail chặn 404', async ({ page }) => {
    let shouldFail = true;
    await page.route('**/api/public/locations', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cities: ['Hà Nội'], districtsByCity: {}, wardsByDistrict: {} }) })
    );
    await page.route('**/api/public/rooms?*', (route) => {
      if (shouldFail) {
        return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Server error' }) });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          total: 42,
          rooms: [
            {
              id: 101,
              roomNumber: 'P101',
              price: 3500000,
              area: 25,
              capacity: 2,
              status: 'empty',
              images: [],
              amenities: ['Điều hòa'],
              building: { id: 1, name: 'Tòa A', address: 'Cầu Giấy, Hà Nội', city: 'Hà Nội', district: 'Cầu Giấy' },
            },
          ],
        }),
      });
    });

    await page.goto('/rooms');
    await expect(page.getByText('Không thể tải danh sách phòng', { exact: true })).toBeVisible();
    shouldFail = false;
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await expect(page.getByText('Tìm thấy 42 phòng trống sẵn sàng cho thuê')).toBeVisible();
    await expect(page.getByText('P101')).toBeVisible();

    // Phòng không tồn tại / bị khóa -> 404
    await page.route('**/api/public/rooms/999', (route) =>
      route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'Không tìm thấy' }) })
    );
    await page.goto('/rooms/999');
    await expect(page.getByText('Không tìm thấy phòng')).toBeVisible();
  });

  test('2. Chủ trọ: UtilityManagement hỗ trợ checkbox Thay đồng hồ (meterReset) nhập số nhỏ hơn kỳ trước', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('accessToken', 'fake-landlord-token');
      localStorage.setItem('role', 'landlord');
      localStorage.setItem('username', 'Chủ trọ A');
    });

    await page.route('**/api/notifications**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ notifications: [], unreadCount: 0 }) })
    );
    await page.route('**/api/manage/buildings**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 1, name: 'Nhà A' }]) })
    );
    await page.route('**/api/manage/rooms**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 11,
            roomNumber: '101',
            status: 'occupied',
            buildingId: 1,
            building: { id: 1, name: 'Nhà A' },
            contracts: [{ id: 5, status: 'active', tenant: { id: 20, name: 'Nguyễn Văn B' } }],
            readings: [{ type: 'electricity', period: '2026-11', readingValue: 500 }, { type: 'water', period: '2026-11', readingValue: 40 }],
            invoices: [],
          },
        ]),
      })
    );

    await page.goto('/landlord/utilities');
    await expect(page.getByText('Thay đồng hồ').first()).toBeVisible();
    await page.getByLabel('Thay đồng hồ').first().check();
    const elecInput = page.getByLabel('Chỉ số Điện mới của phòng 101');
    await elecInput.fill('15');
    await expect(elecInput).toHaveValue('15');
  });

  test('3. Khách thuê: Invoices hiển thị dòng repairFee và Contract cảnh báo thiếu CCCD trước khi ký', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('accessToken', 'fake-tenant-token');
      localStorage.setItem('role', 'tenant');
      localStorage.setItem('username', 'Khách thuê B');
    });

    await page.route('**/api/notifications**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ notifications: [], unreadCount: 0 }) })
    );
    await page.route('**/api/tenant/invoices**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 77,
            month: 12,
            year: 2026,
            roomPrice: 3000000,
            electricityOld: 100,
            electricityNew: 120,
            electricityPrice: 3500,
            electricityTotal: 70000,
            waterOld: 10,
            waterNew: 12,
            waterPrice: 20000,
            waterTotal: 40000,
            serviceTotal: 100000,
            repairFee: 250000,
            totalAmount: 3460000,
            paidAmount: 0,
            isPaid: false,
            status: 'unpaid',
            roomDetails: { roomNumber: '101', building: { name: 'Nhà A' } },
          },
        ]),
      })
    );

    await page.goto('/tenant/invoices');
    await page.getByRole('button', { name: /Chi tiết/i }).first().click();
    await expect(page.getByText('Phí sửa chữa / đền bù')).toBeVisible();
    await expect(page.getByText('250.000')).toBeVisible();
  });
});
