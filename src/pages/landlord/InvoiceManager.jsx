import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Card, Table, Tag, Button, Space, Segmented, Modal, Form, Radio, Input, InputNumber, Alert, Popconfirm, Drawer, Descriptions, message, Tooltip } from 'antd';
import { Eye, Check, RotateCcw, Trash2, FileSpreadsheet, Printer } from 'lucide-react';
import invoiceService from '../../services/invoiceService';
import PageHeader from '../../components/admin/PageHeader';
import ResponsiveFilterBar from '../../components/common/ResponsiveFilterBar';
import { vndFormatter, vndParser } from '../../utils/formRules';
import { buildInvoicesCsv, buildPrintableInvoiceHtml, downloadCsvFile, openPrintDocument } from '../../utils/exportReport';

const formatVND = (value) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value || 0);
const formatDate = (d) => (d ? new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
const todayStr = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD theo giờ máy

const METHOD_LABEL = { cash: 'Tiền mặt', bank_transfer: 'Chuyển khoản', sepay: 'SePay', deposit: 'Cấn trừ cọc' };

const statusTag = (inv) => {
  if (inv.isPaid) return <Tag color="success">Đã thu</Tag>;
  if (inv.status === 'partial' || (!inv.isPaid && Number(inv.paidAmount) > 0)) {
    return <Tag color="processing">Đã thu một phần</Tag>;
  }
  if (inv.dueDate && inv.dueDate < todayStr()) return <Tag color="error">Quá hạn</Tag>;
  return <Tag color="warning">Chưa thu</Tag>;
};

const currentYear = new Date().getFullYear();

const InvoiceManager = () => {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [month, setMonth] = useState('all');
  const [year, setYear] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(null);
  const [cancellingSepay, setCancellingSepay] = useState(null);
  const [cancelForm] = Form.useForm();
  const [viewing, setViewing] = useState(null);
  const [qrPreview, setQrPreview] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [payForm] = Form.useForm();

  const fetchInvoices = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const params = {};
      if (status) params.status = status;
      if (month !== 'all') params.month = month;
      if (year !== 'all') params.year = year;
      setInvoices(await invoiceService.getInvoices(params));
    } catch (err) {
      if (!isSilent) message.error(err.response?.data?.message || 'Không thể tải danh sách hóa đơn.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [status, month, year]);

  useEffect(() => {
    fetchInvoices();
    // Đồng bộ chính qua SSE app:data-changed; fallback nền mỗi 60 giây
    const timer = setInterval(() => fetchInvoices(true), 60000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') fetchInvoices(true);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onVisibilityChange);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onVisibilityChange);
    };
  }, [fetchInvoices]);

  // Chatbot vừa thay đổi dữ liệu (ChatWidget phát 'app:data-changed') thì tải lại
  useEffect(() => {
    const onChanged = () => { fetchInvoices(true); };
    window.addEventListener('app:data-changed', onChanged);
    return () => window.removeEventListener('app:data-changed', onChanged);
  }, [fetchInvoices]);

  const openPay = (inv) => {
    setPaying(inv);
    const remaining = Math.max(0, Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0));
    payForm.setFieldsValue({ paymentMethod: 'cash', paidAmount: remaining || Number(inv.totalAmount) });
  };

  const updatePayment = async (inv, body) => {
    setSubmitting(true);
    try {
      const res = await invoiceService.updatePaymentStatus(inv.id, body);
      message.success(res.message);
      setPaying(null);
      fetchInvoices();
    } catch (err) {
      message.error(err.response?.data?.message || 'Không thể cập nhật thanh toán.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (inv) => {
    try {
      const res = await invoiceService.deleteInvoice(inv.id);
      message.success(res.message);
      fetchInvoices();
    } catch (err) {
      message.error(err.response?.data?.message || 'Không thể xóa hóa đơn.');
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    const kw = searchText.trim().toLowerCase();
    if (!kw) return true;
    const roomNum = String(inv.roomDetails?.roomNumber || '').toLowerCase();
    const tenantName = String(inv.tenant?.name || '').toLowerCase();
    return roomNum.includes(kw) || tenantName.includes(kw);
  });

  const columns = [
    {
      title: 'Phòng / Khách',
      key: 'roomTenant',
      width: 170,
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600, color: '#0F172A' }}>
            Phòng {r.roomDetails?.roomNumber || '—'}
            {r.roomDetails?.building?.name && <span style={{ fontWeight: 400, color: '#64748B', fontSize: 12 }}> · {r.roomDetails?.building?.name}</span>}
          </div>
          <div style={{ fontSize: 12, color: '#0F766E' }}>{r.tenant?.name || 'Chưa gán khách'}</div>
        </div>
      )
    },
    {
      title: 'Kỳ',
      key: 'period',
      width: 85,
      render: (_, r) => <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>{r.month}/{r.year}</span>
    },
    {
      title: 'Tổng tiền',
      align: 'right',
      key: 'totalAmount',
      width: 130,
      render: (_, r) => <b style={{ color: '#0F766E' }}>{formatVND(r.totalAmount)}</b>
    },
    {
      title: 'Hạn',
      key: 'dueDate',
      width: 105,
      render: (_, r) => <span style={{ fontSize: 12, color: '#64748B' }}>{formatDate(r.dueDate)}</span>
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 120,
      render: (_, r) => statusTag(r)
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 120,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Xem chi tiết hóa đơn">
            <Button size="small" icon={<Eye size={14} />} onClick={() => setViewing(r)} aria-label="Xem" />
          </Tooltip>
          {!r.isPaid && (
            <Tooltip title="Xác nhận đã thu tiền">
              <Button size="small" type="primary" icon={<Check size={14} />} onClick={() => openPay(r)} aria-label="Xác nhận đã thu tiền">
                Thu
              </Button>
            </Tooltip>
          )}
          {r.isPaid && r.paymentMethod !== 'deposit' && (
            r.paymentMethod === 'sepay' ? (
              <Tooltip title="Hủy xác nhận thu tiền SePay">
                <Button
                  size="small"
                  danger
                  icon={<RotateCcw size={14} />}
                  aria-label="Hủy xác nhận thanh toán"
                  onClick={() => {
                    cancelForm.resetFields();
                    setCancellingSepay(r);
                  }}
                />
              </Tooltip>
            ) : (
              <Popconfirm
                title="Hủy xác nhận thanh toán của hóa đơn này?"
                okText="Hủy xác nhận"
                cancelText="Không"
                onConfirm={() => updatePayment(r, { isPaid: false })}
              >
                <Tooltip title="Hủy xác nhận thu tiền">
                  <Button size="small" danger icon={<RotateCcw size={14} />} aria-label="Hủy xác nhận thanh toán" />
                </Tooltip>
              </Popconfirm>
            )
          )}
          {!r.isPaid && Number(r.paidAmount || 0) === 0 && (
            <Popconfirm title="Xóa hóa đơn này để xuất lại?" okText="Xóa" cancelText="Không" onConfirm={() => handleDelete(r)}>
              <Tooltip title="Xóa hóa đơn">
                <Button size="small" danger type="text" icon={<Trash2 size={14} />} aria-label="Xóa hóa đơn" />
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Hóa đơn"
        description="Theo dõi công nợ từng phòng và xác nhận khi đã thu tiền."
        extra={
          <Button
            icon={<FileSpreadsheet size={15} aria-hidden="true" />}
            disabled={!filteredInvoices.length}
            onClick={() => {
              const csv = buildInvoicesCsv(filteredInvoices);
              downloadCsvFile(csv, `danh-sach-hoa-don-${todayStr()}.csv`);
            }}
          >
            Xuất Excel
          </Button>
        }
      />

      {/* Thanh bộ lọc đáp ứng chuẩn UI/UX Pro Max */}
      <ResponsiveFilterBar
        search={{
          placeholder: 'Tìm số phòng hoặc tên khách...',
          value: searchText,
          onChange: (e) => setSearchText(e.target.value),
          'data-testid': 'invoice-search-input'
        }}
        filters={[
          {
            key: 'month',
            label: 'Chọn tháng',
            placeholder: 'Mọi tháng',
            value: month,
            onChange: (v) => setMonth(v ?? 'all'),
            options: [
              { value: 'all', label: 'Mọi tháng' },
              ...Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Tháng ${i + 1}` }))
            ],
            'data-testid': 'invoice-month-filter',
            width: 130
          },
          {
            key: 'year',
            label: 'Chọn năm',
            placeholder: 'Mọi năm',
            value: year,
            onChange: (v) => setYear(v ?? 'all'),
            options: [
              { value: 'all', label: 'Mọi năm' },
              ...[currentYear + 1, currentYear, currentYear - 1, currentYear - 2].map((y) => ({ value: y, label: `${y}` }))
            ],
            'data-testid': 'invoice-year-filter',
            width: 120
          }
        ]}
        onReset={() => {
          setSearchText('');
          setMonth('all');
          setYear('all');
        }}
      />

      <Card>
        <div className="scroll-x" style={{ marginBottom: 16 }}>
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: 'Tất cả' },
              { value: 'unpaid', label: 'Chưa thu' },
              { value: 'partial', label: 'Đã thu một phần' },
              { value: 'overdue', label: 'Quá hạn' },
              { value: 'paid', label: 'Đã thu' },
            ]}
          />
        </div>
        <Table rowKey="id" loading={loading} columns={columns} dataSource={filteredInvoices} scroll={{ x: 740 }}
          locale={{ emptyText: 'Không có hóa đơn nào' }} />
      </Card>

      <Modal
        title={paying ? `Xác nhận đã thu - Phòng ${paying.roomDetails?.roomNumber} (${paying.month}/${paying.year})` : ''}
        open={!!paying}
        okText="Xác nhận"
        cancelText="Hủy"
        confirmLoading={submitting}
        width={460}
        centered
        destroyOnHidden
        onCancel={() => setPaying(null)}
        onOk={() => payForm.validateFields().then((v) => {
          const total = Number(paying?.totalAmount || 0);
          const alreadyPaid = Number(paying?.paidAmount || 0);
          const addAmount = Number(v.paidAmount || 0);
          const newTotalPaid = alreadyPaid + addAmount;
          const isFull = newTotalPaid >= total;
          return updatePayment(paying, { isPaid: isFull, allowPartial: !isFull, ...v, paidAmount: newTotalPaid });
        })}
      >
        {paying && Number(paying.paidAmount || 0) > 0 && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 14 }}
            message={`Đã thu trước đó: ${formatVND(paying.paidAmount)} · Còn lại: ${formatVND(Math.max(0, Number(paying.totalAmount || 0) - Number(paying.paidAmount || 0)))}`}
          />
        )}
        <Form form={payForm} layout="vertical" requiredMark={false} initialValues={{ paymentMethod: 'cash' }}>
          <Form.Item name="paymentMethod" label="Cách thu" rules={[{ required: true, message: 'Vui lòng chọn cách thu!' }]}>
            <Radio.Group>
              <Radio value="cash">Tiền mặt</Radio>
              <Radio value="bank_transfer">Chuyển khoản</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="paidAmount" label="Số tiền đã thu (VND)" rules={[{ required: true, message: 'Vui lòng nhập số tiền!' }]}>
            <InputNumber min={0} step={1000} precision={0} style={{ width: '100%' }}
              formatter={vndFormatter} parser={vndParser} />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title={viewing ? `Hóa đơn #${viewing.id} - Phòng ${viewing.roomDetails?.roomNumber}` : ''}
        open={!!viewing}
        onClose={() => setViewing(null)}
        width={420}
        extra={
          <Space size="small">
            {viewing && (
              <Button
                size="small"
                icon={<Printer size={14} aria-hidden="true" />}
                onClick={() => openPrintDocument(buildPrintableInvoiceHtml(viewing))}
              >
                In / Xuất PDF
              </Button>
            )}
            {viewing?.qrCodeUrl && (
              <Button size="small" type="primary" onClick={() => setQrPreview(viewing)}>
                Xem lại QR
              </Button>
            )}
          </Space>
        }
      >
        {viewing && (
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Kỳ">{viewing.month}/{viewing.year}</Descriptions.Item>
            <Descriptions.Item label="Người thuê">{viewing.tenant?.name || '—'}</Descriptions.Item>
            <Descriptions.Item label={viewing.prorated && viewing.daysCharged
              ? `Tiền phòng (${viewing.daysCharged}/${new Date(viewing.year, viewing.month, 0).getDate()} ngày)`
              : 'Tiền phòng'}>{formatVND(viewing.roomPrice)}</Descriptions.Item>
            <Descriptions.Item label="Tiền điện">
              {formatVND(viewing.electricityTotal)}
              {viewing.electricityNew != null && <div style={{ fontSize: 12, color: '#64748B' }}>
                {viewing.electricityOld} → {viewing.electricityNew} = {viewing.electricityNew - viewing.electricityOld} kWh × {formatVND(viewing.electricityPrice)}</div>}
            </Descriptions.Item>
            <Descriptions.Item label="Tiền nước">
              {formatVND(viewing.waterTotal)}
              {viewing.waterNew != null && <div style={{ fontSize: 12, color: '#64748B' }}>
                {viewing.waterOld} → {viewing.waterNew} = {viewing.waterNew - viewing.waterOld} m³ × {formatVND(viewing.waterPrice)}</div>}
            </Descriptions.Item>
            <Descriptions.Item label="Dịch vụ">{formatVND(viewing.serviceTotal)}</Descriptions.Item>
            {Number(viewing.repairFee || 0) > 0 && (
              <Descriptions.Item label="Phí sửa chữa / sự cố">{formatVND(viewing.repairFee)}</Descriptions.Item>
            )}
            <Descriptions.Item label="Tổng cộng"><b>{formatVND(viewing.totalAmount)}</b></Descriptions.Item>
            <Descriptions.Item label="Hạn đóng">{formatDate(viewing.dueDate)}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái">{statusTag(viewing)}</Descriptions.Item>
            {(viewing.isPaid || Number(viewing.paidAmount) > 0) && (
              <Descriptions.Item label="Đã thu">
                {formatVND(viewing.paidAmount)} • {METHOD_LABEL[viewing.paymentMethod] || '—'} • {formatDate(viewing.paidAt)}
              </Descriptions.Item>
            )}
          </Descriptions>
        )}
      </Drawer>

      <Modal
        title={cancellingSepay ? `Hủy xác nhận thanh toán SePay - Hóa đơn #${cancellingSepay.id}` : ''}
        open={!!cancellingSepay}
        okText="Xác nhận hủy"
        okButtonProps={{ danger: true }}
        cancelText="Đóng"
        confirmLoading={submitting}
        width={460}
        centered
        destroyOnHidden
        onCancel={() => setCancellingSepay(null)}
        onOk={() => cancelForm.validateFields().then(async (v) => {
          await updatePayment(cancellingSepay, { isPaid: false, cancelReason: v.cancelReason.trim() });
          setCancellingSepay(null);
        })}
      >
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 14 }}
          message="Hóa đơn này đã được gạch nợ tự động qua SePay"
          description="Vui lòng nhập rõ lý do hủy xác nhận (tối thiểu 5 ký tự). Hệ thống sẽ ghi nhận vào nhật ký kiểm soát."
        />
        <Form form={cancelForm} layout="vertical" requiredMark={false}>
          <Form.Item
            name="cancelReason"
            label="Lý do hủy xác nhận"
            rules={[
              { required: true, message: 'Vui lòng nhập lý do hủy xác nhận!' },
              { min: 5, message: 'Lý do phải có ít nhất 5 ký tự!' }
            ]}
          >
            <Input.TextArea rows={3} placeholder="Ví dụ: Giao dịch nhầm hóa đơn, đã hoàn trả cho khách..." maxLength={300} showCount />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={qrPreview ? `Mã VietQR - Hóa đơn #${qrPreview.id} (Phòng ${qrPreview.roomDetails?.roomNumber})` : ''}
        open={!!qrPreview}
        onCancel={() => setQrPreview(null)}
        footer={[
          <Button key="close" onClick={() => setQrPreview(null)}>Đóng</Button>,
        ]}
        width={380}
        centered
      >
        {qrPreview?.qrCodeUrl && (
          <div style={{ textAlign: 'center' }}>
            <img src={qrPreview.qrCodeUrl} alt="VietQR" style={{ maxWidth: '100%', borderRadius: 8 }} />
            <div style={{ marginTop: 8, fontWeight: 600 }}>
              Số tiền: {formatVND(Math.max(0, Number(qrPreview.totalAmount || 0) - Number(qrPreview.paidAmount || 0)))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default InvoiceManager;
