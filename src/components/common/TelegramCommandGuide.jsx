import React from 'react';

const COMMANDS_BY_ROLE = {
  landlord: [
    { cmd: '/menu', desc: 'Mở bảng nút bấm nhanh' },
    { cmd: '/doanhthu', desc: 'Xem doanh thu tháng này' },
    { cmd: '/phongtrong', desc: 'Thống kê phòng trống' },
    { cmd: '/suco', desc: 'Xem sự cố chờ xử lý' },
    { cmd: '/help', desc: 'Xem mục lục lệnh' },
  ],
  tenant: [
    { cmd: '/menu', desc: 'Mở bảng nút bấm nhanh' },
    { cmd: '/hoadon', desc: 'Xem hóa đơn hiện tại & VietQR' },
    { cmd: '/hopdong', desc: 'Xem chi tiết hợp đồng thuê' },
    { cmd: '/baohong', desc: 'Gửi báo hỏng thiết bị' },
    { cmd: '/chunha', desc: 'Xem thông tin liên hệ chủ nhà' },
    { cmd: '/help', desc: 'Xem mục lục lệnh' },
  ],
  admin: [
    { cmd: '/menu', desc: 'Mở bảng nút bấm nhanh' },
    { cmd: '/thongke', desc: 'Thống kê tổng quan hệ thống' },
    { cmd: '/nangcap', desc: 'Yêu cầu nâng cấp gói gần nhất' },
    { cmd: '/sepay', desc: 'Nhật ký đối soát SePay' },
    { cmd: '/khieunai', desc: 'Ticket kháng nghị chờ xử lý' },
    { cmd: '/help', desc: 'Xem mục lục lệnh' },
  ],
};

/**
 * Hiển thị mục lục lệnh Telegram Bot tương ứng với vai trò người dùng.
 */
export default function TelegramCommandGuide({ role }) {
  const items = COMMANDS_BY_ROLE[role];
  if (!items) return null;

  return (
    <div
      data-testid="telegram-command-guide"
      style={{
        marginTop: 12,
        padding: '10px 12px',
        background: '#F8FAFC',
        borderRadius: 8,
        border: '1px solid #E2E8F0',
        fontSize: 12,
        color: '#334155',
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 6, color: '#0F172A' }}>
        Mục lục lệnh Bot Telegram:
      </div>
      <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
        {items.map((item) => (
          <li key={item.cmd}>
            <code>{item.cmd}</code> — {item.desc}
          </li>
        ))}
      </ul>
    </div>
  );
}
