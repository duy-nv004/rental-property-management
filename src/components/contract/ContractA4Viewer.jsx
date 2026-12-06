import React from 'react';

const defaultParseInventory = (raw) => {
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

const defaultFormatVND = (val) => `${Number(val || 0).toLocaleString('vi-VN')} đ`;

const defaultFormatDate = (d) => {
  if (!d) return 'N/A';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('vi-VN');
};

/**
 * Hiển thị bản hợp đồng cho thuê phòng trọ dạng phân trang khổ giấy A4 (Trang 1/2, Trang 2/2).
 * Dùng chung cho màn hình xem/in của Chủ nhà và Khách thuê.
 */
export default function ContractA4Viewer({
  contract,
  room: roomProp,
  building: buildingProp,
  landlord: landlordProp,
  tenant: tenantProp,
  parseInventory = defaultParseInventory,
  formatVND = defaultFormatVND,
  formatDate = defaultFormatDate,
  showCccdImages = false,
  extraPage2BeforeSignatures = null,
  tenantPendingSignatureNode = null,
}) {
  if (!contract) return null;

  const room = contract.room || roomProp;
  const building = room?.building || buildingProp;
  const landlord = building?.landlord || contract.landlord || landlordProp;
  const tenant = contract.tenant || tenantProp;

  const startDt = contract.startDate ? new Date(contract.startDate) : null;
  const hasValidStart = startDt && !Number.isNaN(startDt.getTime());

  const landlordName = contract.landlordName || landlord?.name || 'N/A';
  const landlordPhone = contract.landlordPhone || landlord?.phone || 'N/A';
  const landlordAddress = contract.landlordAddress || building?.address || 'N/A';

  const tenantName = contract.tenantName || tenant?.name || 'N/A';
  const tenantPhone = contract.tenantPhone || tenant?.phone || 'N/A';

  const inventoryList = parseInventory(contract.inventory);

  return (
    <div className="a4-viewer-backdrop">
      {/* TRANG 1: Quốc hiệu, Thông tin các bên, Điều 1 & Điều 2 */}
      <div className="a4-page printable-contract paper doc-paper">
        <div className="a4-page-body">
          <div className="paper-national">
            <strong>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</strong><br />
            <strong>Độc lập - Tự do - Hạnh phúc</strong>
            <div className="paper-national-line" />
          </div>

          <div className="paper-heading">
            <h2 className="paper-title">HỢP ĐỒNG CHO THUÊ PHÒNG TRỌ</h2>
            <small className="paper-basis">Căn cứ Bộ luật Dân sự nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.</small>
          </div>

          <p>
            Hôm nay, ngày {hasValidStart ? startDt.getDate() : '...'} tháng{' '}
            {hasValidStart ? startDt.getMonth() + 1 : '...'} năm{' '}
            {hasValidStart ? startDt.getFullYear() : '...'}, chúng tôi gồm có:
          </p>

          <div className="paper-section">
            <strong>BÊN A: BÊN CHO THUÊ (PHÒNG TRỌ)</strong><br />
            - Họ và Tên: {landlordName}<br />
            - Điện thoại: {landlordPhone}<br />
            - CCCD số: {contract.landlordCccd || 'Chưa cung cấp'}<br />
            - HK thường trú: {contract.landlordHometown || 'N/A'}<br />
            - Địa chỉ bàn giao phòng thuê: {landlordAddress}
          </div>

          <div className="paper-section">
            <strong>BÊN B: BÊN THUÊ (PHÒNG TRỌ)</strong><br />
            - Họ và Tên: {tenantName}<br />
            - Điện thoại: {tenantPhone}<br />
            - CCCD số: {contract.tenantCccd || 'Chưa cung cấp'}{' '}
            {contract.tenantDob && ` - Ngày sinh: ${contract.tenantDob}`}<br />
            - HK thường trú: {contract.tenantHometown || 'N/A'}
            {showCccdImages && (contract.cccdFrontUrl || contract.cccdBackUrl) && (
              <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
                {contract.cccdFrontUrl && (
                  <a href={contract.cccdFrontUrl} target="_blank" rel="noreferrer">
                    <img
                      src={contract.cccdFrontUrl}
                      alt="CCCD mặt trước"
                      style={{ width: 132, height: 84, objectFit: 'cover', borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                  </a>
                )}
                {contract.cccdBackUrl && (
                  <a href={contract.cccdBackUrl} target="_blank" rel="noreferrer">
                    <img
                      src={contract.cccdBackUrl}
                      alt="CCCD mặt sau"
                      style={{ width: 132, height: 84, objectFit: 'cover', borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="paper-section">
            <strong>ĐIỀU 1: ĐỐI TƯỢNG CỦA HỢP ĐỒNG</strong><br />
            Bên A đồng ý cho bên B thuê phòng trọ số <strong>{room?.roomNumber || '—'}</strong> thuộc tòa nhà{' '}
            <strong>{building?.name || '—'}</strong>.<br />
            - Thời hạn thuê phòng là tính từ ngày {formatDate(contract.startDate)} đến ngày {formatDate(contract.endDate)}.<br />
            - Mục đích thuê để lưu trú sinh hoạt với số lượng người ở thực tế là: {contract.numTenants || 1} người.
          </div>

          <div className="paper-section">
            <strong>ĐIỀU 2: GIÁ THUÊ VÀ PHƯƠNG THỨC THANH TOÁN</strong><br />
            - Hai bên nhất trí giá thuê phòng trọ là:{' '}
            <strong>{formatVND(contract.rentPrice ?? room?.price)} / tháng</strong>.<br />
            - Tiền đặt cọc phòng: <strong>{formatVND(contract.deposit)}</strong> (Được hoàn trả lại đầy đủ khi kết thúc hợp đồng theo quy định).<br />
            - Đơn giá dịch vụ tiện ích áp dụng:<br />
            &nbsp;&nbsp;+ Tiền điện: {formatVND(contract.electricityPrice)} / kWh (Chỉ số đầu: {contract.initialElectricity || 0} kWh)<br />
            &nbsp;&nbsp;+ Tiền nước: {formatVND(contract.waterPrice)} / m³ (Chỉ số đầu: {contract.initialWater || 0} m³)<br />
            &nbsp;&nbsp;+ Phí Internet: {formatVND(contract.internetPrice)} / tháng<br />
            &nbsp;&nbsp;+ Phí vệ sinh dịch vụ: {formatVND(contract.cleaningPrice)} / tháng<br />
            - Kỳ thanh toán: Bên B có nghĩa vụ thanh toán đầy đủ tiền phòng trọ và dịch vụ vào ngày{' '}
            {contract.paymentDay || 30} hàng tháng.
          </div>
        </div>
        <div className="a4-page-footer">Trang 1 / 2</div>
      </div>

      {/* TRANG 2: Điều 3, Điều 4, Thanh lý (nếu có) & Chữ ký */}
      <div className="a4-page printable-contract paper doc-paper">
        <div className="a4-page-body">
          <div className="paper-section">
            <strong>ĐIỀU 3: DANH SÁCH ĐỒ DÙNG VÀ THIẾT BỊ BÊN A BÀN GIAO</strong><br />
            {inventoryList.length > 0 ? (
              <div className="scroll-x">
                <table className="inv-table">
                  <thead>
                    <tr>
                      <th className="c col-stt">STT</th>
                      <th>Tên loại thiết bị</th>
                      <th className="c col-qty">Số lượng</th>
                      <th>Tình trạng bàn giao</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventoryList.map((item, index) => (
                      <tr key={index}>
                        <td className="c">{index + 1}</td>
                        <td>{item.name}</td>
                        <td className="c">{item.quantity}</td>
                        <td>{item.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <span>Không bàn giao thiết bị đặc biệt nào kèm theo.</span>
            )}
          </div>

          <div className="paper-section">
            <strong>ĐIỀU 4: NỘI QUY VÀ CAM KẾT CHUNG</strong><br />
            - Bên B có nghĩa vụ thanh toán tiền thuê phòng và các chi phí dịch vụ đúng hạn định.<br />
            - Giữ gìn vệ sinh chung, nếp sống văn minh đô thị, giữ gìn trật tự và hạn chế tiếng ồn sau 23:00.<br />
            - Tuân thủ nghiêm ngặt các quy định về an toàn phòng cháy chữa cháy (PCCC).<br />
            - Không tự ý đục phá, sửa chữa hoặc làm thay đổi kết cấu hiện trạng phòng khi chưa có sự đồng ý của Bên A.<br />
            - Thực hiện nghiêm túc việc khai báo tạm trú tạm vắng theo đúng quy định pháp luật.
          </div>

          {contract.status === 'terminated' && (
            <div className="paper-section">
              <strong>BIÊN BẢN THANH LÝ</strong><br />
              Ngày thanh lý: {contract.terminatedAt ? formatDate(contract.terminatedAt) : 'N/A'}<br />
              Ghi chú: {contract.terminationNote || 'Hợp đồng đã hoàn tất thủ tục trả phòng và thanh lý.'}
            </div>
          )}

          {extraPage2BeforeSignatures}

          <div className="paper-signs">
            <div className="paper-sign">
              <strong>Đại diện Bên A</strong><br />
              <small className="paper-sign-hint">(Ký và ghi rõ họ tên)</small>
              {contract.landlordSignature ? (
                <div className="paper-sign-slot">
                  <img src={contract.landlordSignature} alt="Chữ ký bên A" className="paper-sign-img" /><br />
                  <small className="paper-sign-hint">
                    Ký ngày: {contract.landlordSignedAt ? formatDate(contract.landlordSignedAt) : 'N/A'}
                  </small>
                </div>
              ) : <div className="paper-sign-gap" />}
              <strong>{landlordName}</strong>
            </div>

            <div className="paper-sign">
              <strong>Đại diện Bên B</strong><br />
              <small className="paper-sign-hint">(Ký và ghi rõ họ tên)</small>
              {contract.tenantSignature ? (
                <div className="paper-sign-slot">
                  <img src={contract.tenantSignature} alt="Chữ ký bên B" className="paper-sign-img" /><br />
                  <small className="paper-sign-hint">
                    Ký ngày: {contract.tenantSignedAt ? formatDate(contract.tenantSignedAt) : 'N/A'}
                  </small>
                </div>
              ) : tenantPendingSignatureNode ? (
                tenantPendingSignatureNode
              ) : (
                <div className="paper-sign-wait">(Chờ người thuê ký xác nhận)</div>
              )}
              <strong>{tenantName}</strong>
            </div>
          </div>
        </div>
        <div className="a4-page-footer">Trang 2 / 2</div>
      </div>
    </div>
  );
}
