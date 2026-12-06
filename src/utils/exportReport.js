const escapeCsvCell = (val) => {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

const toCsv = (rows) => `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n')}`;

const escapeHtml = (val) =>
  String(val ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const formatVND = (val) =>
  `${Number(val || 0).toLocaleString('vi-VN')} đ`;

const formatDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/**
 * Tạo nội dung CSV báo cáo tài chính (UTF-8 BOM cho Excel).
 */
export const buildFinancialCsv = (stats = {}, year, month = 'all') => {
  const periodLabel = month === 'all' ? `Cả năm ${year}` : `Tháng ${month}/${year}`;
  const rows = [
    ['BÁO CÁO TÀI CHÍNH HOMESYNC', periodLabel],
    [],
    ['Chỉ tiêu', 'Giá trị'],
    ['Tổng doanh thu kỳ vọng (VND)', Number(stats.totalExpected || 0)],
    ['Đã thu thực tế (VND)', Number(stats.totalCollected || 0)],
    ['Tiền phòng nợ đọng (VND)', Number(stats.unpaidAmount || 0)],
    ['Chi phí sửa chữa/bảo dưỡng (VND)', Number(stats.totalRepairCost || 0)],
    ['Lợi nhuận ròng (VND)', Number(stats.netProfit || 0)],
    ['Tỷ lệ lấp đầy (%)', Number(stats.occupancyRate || 0)],
  ];

  if (Array.isArray(stats.trend12Months) && stats.trend12Months.length > 0) {
    rows.push([]);
    rows.push([`XU HƯỚNG 12 THÁNG NĂM ${year}`]);
    rows.push(['Tháng', 'Kỳ vọng (VND)', 'Đã thu (VND)', 'Chi phí sửa chữa (VND)', 'Lợi nhuận ròng (VND)']);
    for (const item of stats.trend12Months) {
      rows.push([
        `Tháng ${item.month}`,
        Number(item.expected || 0),
        Number(item.collected || 0),
        Number(item.repairCost || 0),
        Number(item.profit || 0),
      ]);
    }
  }

  return toCsv(rows);
};

/**
 * Tạo nội dung CSV danh sách hóa đơn chi tiết.
 */
export const buildInvoicesCsv = (invoices = []) => {
  const rows = [
    [
      'Mã HĐ',
      'Kỳ',
      'Tòa nhà',
      'Phòng',
      'Khách thuê',
      'Tiền phòng (VND)',
      'Tiền điện (VND)',
      'Tiền nước (VND)',
      'Dịch vụ (VND)',
      'Sửa chữa (VND)',
      'Tổng cộng (VND)',
      'Đã thu (VND)',
      'Trạng thái',
      'Hạn thanh toán',
    ],
  ];

  for (const inv of invoices) {
    const statusText = inv.isPaid
      ? 'Đã thu'
      : inv.status === 'partial' || Number(inv.paidAmount) > 0
        ? 'Đã thu một phần'
        : 'Chưa thu';

    rows.push([
      inv.id,
      `${inv.month}/${inv.year}`,
      inv.roomDetails?.building?.name || '',
      inv.roomDetails?.roomNumber || '',
      inv.tenant?.name || '',
      Number(inv.roomPrice || 0),
      Number(inv.electricityTotal || 0),
      Number(inv.waterTotal || 0),
      Number(inv.serviceTotal || 0),
      Number(inv.repairFee || 0),
      Number(inv.totalAmount || 0),
      Number(inv.paidAmount || (inv.isPaid ? inv.totalAmount : 0)),
      statusText,
      inv.dueDate || '',
    ]);
  }

  return toCsv(rows);
};

/**
 * Tải xuống file CSV trên trình duyệt.
 */
export const downloadCsvFile = (csvContent, filename) => {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const parseContractInventory = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const PRINT_STYLES = `
  @page { size: A4; margin: 18mm 20mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 28px; line-height: 1.55; font-size: 13px; }
  h1 { text-align: center; font-size: 20px; margin: 0 0 4px; text-transform: uppercase; }
  .subtitle { text-align: center; color: #475569; margin-bottom: 20px; font-size: 12px; }
  .section { margin-bottom: 16px; }
  .section-title { font-weight: 700; font-size: 14px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; margin-bottom: 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
  th { background: #f8fafc; font-weight: 600; }
  .right { text-align: right; }
  .center { text-align: center; }
  .total-row { font-weight: 700; background: #f1f5f9; }
  .signatures { display: flex; justify-content: space-between; margin-top: 32px; gap: 24px; }
  .sig-box { flex: 1; text-align: center; }
  .sig-box img { max-height: 80px; margin-top: 8px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 600; font-size: 12px; background: #e2e8f0; }

  /* Chuẩn văn bản hợp đồng tiếng Việt (A4) */
  body.contract-doc {
    font-family: 'Times New Roman', Times, serif;
    font-size: 14px;
    line-height: 1.7;
    color: #0f172a;
    margin: 0;
  }
  .contract-national { text-align: center; margin-bottom: 16px; }
  .contract-national-line { width: 180px; margin: 6px auto 0; border-bottom: 1.5px solid #0f172a; }
  .contract-heading { text-align: center; margin-bottom: 18px; }
  .contract-heading h1 { font-size: 19px; font-weight: 700; margin: 0 0 4px; }
  .contract-basis { font-style: italic; color: #475569; font-size: 13px; }
  .contract-meta { font-size: 12px; color: #64748b; margin-top: 4px; }
  .contract-section { margin-bottom: 14px; break-inside: avoid; }
  .contract-section-title { font-weight: 700; text-transform: uppercase; margin-bottom: 4px; }
  .contract-indent { padding-left: 16px; }
  .contract-page-break { page-break-before: always; break-before: page; }
  .contract-signs {
    display: flex; justify-content: space-between; gap: 24px;
    margin-top: 28px; padding-top: 16px; border-top: 1px dashed #cbd5e1;
    break-inside: avoid;
  }
  .contract-sign { width: 46%; text-align: center; }
  .contract-sign-hint { color: #64748b; font-size: 12.5px; }
  .contract-sign-slot { margin: 10px 0; min-height: 70px; }
  .contract-sign-img { max-height: 76px; object-fit: contain; }
  .contract-sign-wait { margin: 22px 0; font-size: 13px; font-style: italic; color: #b45309; }
  @media print { body { margin: 12mm; } body.contract-doc { margin: 0; } }
`;

/**
 * Tạo HTML chuẩn A4 để in / xuất PDF Hợp đồng thuê phòng đầy đủ các điều khoản.
 */
export const buildPrintableContractHtml = (contract = {}) => {
  const roomNumber = escapeHtml(contract.room?.roomNumber || contract.roomNumber || '—');
  const buildingName = escapeHtml(contract.room?.building?.name || contract.building?.name || '—');
  const buildingAddress = escapeHtml(
    contract.landlordAddress || contract.room?.building?.address || contract.building?.address || '—'
  );

  const landlordName = escapeHtml(
    contract.landlordName || contract.room?.building?.landlord?.name || contract.landlord?.name || 'Bên cho thuê'
  );
  const landlordPhone = escapeHtml(
    contract.landlordPhone || contract.room?.building?.landlord?.phone || contract.landlord?.phone || 'N/A'
  );
  const landlordCccd = escapeHtml(contract.landlordCccd || 'Chưa cung cấp');
  const landlordHometown = escapeHtml(contract.landlordHometown || 'N/A');

  const tenantName = escapeHtml(contract.tenantName || contract.tenant?.name || '—');
  const tenantPhone = escapeHtml(contract.tenantPhone || contract.tenant?.phone || '—');
  const tenantCccd = escapeHtml(contract.tenantCccd || contract.tenant?.cccd || 'Chưa cung cấp');
  const tenantDob = contract.tenantDob ? ` - Ngày sinh: ${escapeHtml(contract.tenantDob)}` : '';
  const tenantHometown = escapeHtml(contract.tenantHometown || 'N/A');

  const startDt = contract.startDate ? new Date(contract.startDate) : null;
  const hasValidStart = startDt && !Number.isNaN(startDt.getTime());
  const dayStr = hasValidStart ? startDt.getDate() : '...';
  const monthStr = hasValidStart ? startDt.getMonth() + 1 : '...';
  const yearStr = hasValidStart ? startDt.getFullYear() : '...';

  const rentPrice = contract.rentPrice ?? contract.room?.price ?? 0;
  const inventoryItems = parseContractInventory(contract.inventory);

  const inventoryHtml = inventoryItems.length > 0
    ? `<table>
        <thead>
          <tr>
            <th class="center" style="width:48px;">STT</th>
            <th>Tên loại thiết bị</th>
            <th class="center" style="width:90px;">Số lượng</th>
            <th>Tình trạng bàn giao</th>
          </tr>
        </thead>
        <tbody>
          ${inventoryItems.map((item, idx) => `
            <tr>
              <td class="center">${idx + 1}</td>
              <td>${escapeHtml(item?.name || '—')}</td>
              <td class="center">${escapeHtml(item?.quantity ?? 1)}</td>
              <td>${escapeHtml(item?.status || 'Tốt')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>`
    : '<div>Không bàn giao thiết bị đặc biệt nào kèm theo.</div>';

  const terminationHtml = contract.status === 'terminated'
    ? `<div class="contract-section">
        <div class="contract-section-title">BIÊN BẢN THANH LÝ</div>
        <div>- Ngày thanh lý: ${formatDate(contract.terminatedAt)}</div>
        <div>- Ghi chú: ${escapeHtml(contract.terminationNote || 'Hợp đồng đã hoàn tất thủ tục trả phòng và thanh lý.')}</div>
      </div>`
    : '';

  const renderSignature = (sig, signedAt, fallbackHtml) => {
    if (typeof sig === 'string' && sig.startsWith('data:image/')) {
      const dateText = signedAt ? `<div class="contract-sign-hint">Ký ngày: ${formatDate(signedAt)}</div>` : '';
      return `<div class="contract-sign-slot"><img src="${escapeHtml(sig)}" alt="Chữ ký" class="contract-sign-img" />${dateText}</div>`;
    }
    return fallbackHtml;
  };

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8" /><title>HỢP ĐỒNG THUÊ PHÒNG #${escapeHtml(contract.id || '')}</title><style>${PRINT_STYLES}</style></head>
<body class="contract-doc">
  <div class="contract-national">
    <strong>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong><br />
    <strong>Độc lập - Tự do - Hạnh phúc</strong>
    <div class="contract-national-line"></div>
  </div>

  <div class="contract-heading">
    <h1>HỢP ĐỒNG CHO THUÊ PHÒNG TRỌ</h1>
    <div class="contract-basis">Căn cứ Bộ luật Dân sự nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.</div>
    <div class="contract-meta">Mã hợp đồng: #${escapeHtml(contract.id || '—')} • Ngày xuất bản: ${formatDate(new Date())}</div>
  </div>

  <p>Hôm nay, ngày ${dayStr} tháng ${monthStr} năm ${yearStr}, chúng tôi gồm có:</p>

  <div class="contract-section">
    <div class="contract-section-title">BÊN A: BÊN CHO THUÊ (PHÒNG TRỌ)</div>
    <div>- Họ và Tên: <strong>${landlordName}</strong></div>
    <div>- Điện thoại: ${landlordPhone}</div>
    <div>- CCCD số: ${landlordCccd}</div>
    <div>- HK thường trú: ${landlordHometown}</div>
    <div>- Địa chỉ bàn giao phòng thuê: ${buildingAddress}</div>
  </div>

  <div class="contract-section">
    <div class="contract-section-title">BÊN B: BÊN THUÊ (PHÒNG TRỌ)</div>
    <div>- Họ và Tên: <strong>${tenantName}</strong></div>
    <div>- Điện thoại: ${tenantPhone}</div>
    <div>- CCCD số: ${tenantCccd}${tenantDob}</div>
    <div>- HK thường trú: ${tenantHometown}</div>
  </div>

  <div class="contract-section">
    <div class="contract-section-title">ĐIỀU 1: ĐỐI TƯỢNG CỦA HỢP ĐỒNG</div>
    <div>Bên A đồng ý cho bên B thuê phòng trọ số <strong>${roomNumber}</strong> thuộc tòa nhà <strong>${buildingName}</strong>.</div>
    <div>- Thời hạn thuê phòng tính từ ngày <strong>${formatDate(contract.startDate)}</strong> đến ngày <strong>${formatDate(contract.endDate)}</strong>.</div>
    <div>- Mục đích thuê để lưu trú sinh hoạt với số lượng người ở thực tế là: ${escapeHtml(contract.numTenants || 1)} người.</div>
  </div>

  <div class="contract-section">
    <div class="contract-section-title">ĐIỀU 2: GIÁ THUÊ VÀ PHƯƠNG THỨC THANH TOÁN</div>
    <div>- Hai bên nhất trí giá thuê phòng trọ là: <strong>${formatVND(rentPrice)} / tháng</strong>.</div>
    <div>- Tiền đặt cọc phòng: <strong>${formatVND(contract.deposit)}</strong> (Được hoàn trả lại đầy đủ khi kết thúc hợp đồng theo quy định).</div>
    <div>- Đơn giá dịch vụ tiện ích áp dụng:</div>
    <div class="contract-indent">
      + Tiền điện: ${formatVND(contract.electricityPrice)} / kWh (Chỉ số đầu: ${escapeHtml(contract.initialElectricity || 0)} kWh)<br />
      + Tiền nước: ${formatVND(contract.waterPrice)} / m³ (Chỉ số đầu: ${escapeHtml(contract.initialWater || 0)} m³)<br />
      + Phí Internet: ${formatVND(contract.internetPrice)} / tháng<br />
      + Phí vệ sinh dịch vụ: ${formatVND(contract.cleaningPrice)} / tháng
    </div>
    <div>- Kỳ thanh toán: Bên B có nghĩa vụ thanh toán đầy đủ tiền phòng trọ và dịch vụ vào ngày <strong>${escapeHtml(contract.paymentDay || 30)}</strong> hàng tháng.</div>
  </div>

  <div class="contract-section contract-page-break">
    <div class="contract-section-title">ĐIỀU 3: DANH SÁCH ĐỒ DÙNG VÀ THIẾT BỊ BÊN A BÀN GIAO</div>
    ${inventoryHtml}
  </div>

  <div class="contract-section">
    <div class="contract-section-title">ĐIỀU 4: NỘI QUY VÀ CAM KẾT CHUNG</div>
    <div>- Bên B có nghĩa vụ thanh toán tiền thuê phòng và các chi phí dịch vụ đúng hạn định.</div>
    <div>- Giữ gìn vệ sinh chung, nếp sống văn minh đô thị, giữ gìn trật tự và hạn chế tiếng ồn sau 23:00.</div>
    <div>- Tuân thủ nghiêm ngặt các quy định về an toàn phòng cháy chữa cháy (PCCC).</div>
    <div>- Không tự ý đục phá, sửa chữa hoặc làm thay đổi kết cấu hiện trạng phòng khi chưa có sự đồng ý của Bên A.</div>
    <div>- Thực hiện nghiêm túc việc khai báo tạm trú tạm vắng theo đúng quy định pháp luật.</div>
  </div>

  ${terminationHtml}

  <div class="contract-signs">
    <div class="contract-sign">
      <div><strong>Đại diện Bên A</strong></div>
      <div class="contract-sign-hint">(Ký và ghi rõ họ tên)</div>
      ${renderSignature(contract.landlordSignature, contract.landlordSignedAt, '<div class="contract-sign-wait">(Chưa ký)</div>')}
      <div><strong>${landlordName}</strong></div>
    </div>
    <div class="contract-sign">
      <div><strong>Đại diện Bên B</strong></div>
      <div class="contract-sign-hint">(Ký và ghi rõ họ tên)</div>
      ${renderSignature(contract.tenantSignature, contract.tenantSignedAt, '<div class="contract-sign-wait">(Chờ người thuê ký xác nhận)</div>')}
      <div><strong>${tenantName}</strong></div>
    </div>
  </div>
</body>
</html>`;
};

/**
 * Tạo HTML chuẩn A4 để in / xuất PDF Hóa đơn tiền phòng.
 */
export const buildPrintableInvoiceHtml = (invoice = {}) => {
  const roomNumber = escapeHtml(invoice.roomDetails?.roomNumber || invoice.roomNumber || '—');
  const buildingName = escapeHtml(invoice.roomDetails?.building?.name || '—');
  const tenantName = escapeHtml(invoice.tenant?.name || '—');
  const tenantPhone = escapeHtml(invoice.tenant?.phone || '—');
  const statusLabel = invoice.isPaid
    ? 'Đã thanh toán'
    : invoice.status === 'partial' || Number(invoice.paidAmount) > 0
      ? `Đã thu một phần (${formatVND(invoice.paidAmount)})`
      : 'Chưa thanh toán';
  const eUsage = Math.max(0, Number(invoice.electricityNew || 0) - Number(invoice.electricityOld || 0));
  const wUsage = Math.max(0, Number(invoice.waterNew || 0) - Number(invoice.waterOld || 0));

  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8" /><title>Hóa đơn tháng ${escapeHtml(invoice.month)}/${escapeHtml(invoice.year)}</title><style>${PRINT_STYLES}</style></head>
<body>
  <h1>HÓA ĐƠN TIỀN PHÒNG</h1>
  <div class="subtitle">Mã hóa đơn: #${escapeHtml(invoice.id || '—')} • Kỳ: ${escapeHtml(invoice.month)}/${escapeHtml(invoice.year)} • Trạng thái: <span class="badge">${escapeHtml(statusLabel)}</span></div>

  <div class="section">
    <table>
      <tr><th>Tòa nhà / Phòng</th><td>${buildingName} — Phòng ${roomNumber}</td><th>Hạn thanh toán</th><td>${formatDate(invoice.dueDate)}</td></tr>
      <tr><th>Khách thuê</th><td>${tenantName}</td><th>Số điện thoại</th><td>${tenantPhone}</td></tr>
    </table>
  </div>

  <div class="section">
    <div class="section-title">Chi tiết các khoản phí</div>
    <table>
      <thead>
        <tr><th>Khoản mục</th><th>Chi tiết chỉ số / Định mức</th><th class="right">Thành tiền</th></tr>
      </thead>
      <tbody>
        <tr><td>Tiền thuê phòng</td><td>${invoice.prorated ? `Tính theo ngày (${escapeHtml(invoice.daysCharged)} ngày)` : 'Trọn tháng'}</td><td class="right">${formatVND(invoice.roomPrice)}</td></tr>
        <tr><td>Tiền điện</td><td>${escapeHtml(invoice.electricityOld ?? 0)} → ${escapeHtml(invoice.electricityNew ?? 0)} (${eUsage} kWh × ${formatVND(invoice.electricityPrice)})</td><td class="right">${formatVND(invoice.electricityTotal)}</td></tr>
        <tr><td>Tiền nước</td><td>${escapeHtml(invoice.waterOld ?? 0)} → ${escapeHtml(invoice.waterNew ?? 0)} (${wUsage} m³ × ${formatVND(invoice.waterPrice)})</td><td class="right">${formatVND(invoice.waterTotal)}</td></tr>
        <tr><td>Dịch vụ (Internet, vệ sinh...)</td><td>Theo hợp đồng</td><td class="right">${formatVND(invoice.serviceTotal)}</td></tr>
        ${Number(invoice.repairFee) > 0 ? `<tr><td>Phí sửa chữa phát sinh</td><td>Theo phiếu sự cố</td><td class="right">${formatVND(invoice.repairFee)}</td></tr>` : ''}
        <tr class="total-row"><td colspan="2">TỔNG CỘNG THANH TOÁN</td><td class="right">${formatVND(invoice.totalAmount)}</td></tr>
      </tbody>
    </table>
  </div>
</body>
</html>`;
};

/**
 * Mở cửa sổ in / lưu PDF chuẩn A4 không bị dính layout dashboard.
 */
export const openPrintDocument = (html) => {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.print();
    return false;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 250);
  return true;
};
