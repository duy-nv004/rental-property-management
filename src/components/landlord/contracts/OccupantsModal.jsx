import { useState } from 'react';
import { Modal, Table, Tag, Button, Space, Popconfirm, Form, Row, Col, Input, message } from 'antd';
import { Eye, QrCode, Trash2 } from 'lucide-react';
import dayjs from 'dayjs';
import { CccdUploadFields } from './contractHelpers';
import { CCCD_RULE } from '../../../utils/formRules';
import LiveScannerModal from '../../LiveScannerModal';
import aiService from '../../../services/aiService';
import { toAntdUploadFile } from '../../../utils/scannerUtils';

const OccupantsModal = ({
  target,
  occupants,
  form,
  onCancel,
  onAddOccupant,
  onUpdateOccupant,
  onRemoveOccupant,
  onViewCccd,
}) => {
  const [cccdScannerOpen, setCccdScannerOpen] = useState(false);

  return (
    <>
      <Modal
    title={`Người ở cùng & tạm trú - HĐ #${target?.id || ''}`}
    open={!!target}
    onCancel={onCancel}
    footer={null}
    width={880}
    centered
    destroyOnHidden
    styles={{ body: { maxHeight: '78vh', overflowY: 'auto' } }}
  >
    <Table
      rowKey="id"
      size="small"
      dataSource={occupants}
      pagination={false}
      scroll={{ x: 'max-content', y: 180 }}
      locale={{ emptyText: 'Chưa có người ở nào' }}
      columns={[
        {
          title: 'Họ tên',
          render: (_, o) => (
            <>
              {o.fullName}
              {o.isPrimary && <Tag style={{ marginLeft: 6 }}>Khách chính</Tag>}
            </>
          ),
        },
        {
          title: 'CCCD',
          dataIndex: 'cccd',
          render: (v) => <span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{v}</span>,
        },
        {
          title: 'Ảnh CCCD',
          render: (_, o) =>
            o.cccdFrontUrl || o.cccdBackUrl || o.cccdFrontImage || o.cccdBackImage ? (
              <Button
                size="small"
                icon={<Eye size={14} aria-hidden="true" />}
                onClick={() =>
                  onViewCccd(
                    target.id,
                    `CCCD - ${o.fullName}`,
                    [o.cccdFrontImage, o.cccdBackImage],
                    [o.cccdFrontUrl, o.cccdBackUrl]
                  )
                }
              >
                Xem
              </Button>
            ) : (
              <Tag>Chưa có ảnh</Tag>
            ),
        },
        { title: 'Quan hệ', dataIndex: 'relation' },
        {
          title: 'Tạm trú',
          render: (_, o) =>
            o.residenceStatus === 'registered' ? (
              <Tag color="green">
                Đã khai báo{o.registeredAt ? ` (${new Date(o.registeredAt).toLocaleDateString('vi-VN')})` : ''}
              </Tag>
            ) : (
              <Tag color="orange">Chưa khai báo</Tag>
            ),
        },
        {
          title: '',
          render: (_, o) => (
            <Space>
              {o.residenceStatus === 'registered' ? (
                <Button
                  size="small"
                  onClick={() => onUpdateOccupant(o.id, { residenceStatus: 'not_registered', registeredAt: null })}
                >
                  Bỏ đánh dấu
                </Button>
              ) : (
                <Button
                  size="small"
                  type="primary"
                  onClick={() =>
                    onUpdateOccupant(o.id, {
                      residenceStatus: 'registered',
                      registeredAt: dayjs().format('YYYY-MM-DD'),
                    })
                  }
                >
                  Đánh dấu đã tạm trú
                </Button>
              )}
              {!o.isPrimary && (
                <Popconfirm
                  title="Xóa người ở này?"
                  okText="Xóa"
                  cancelText="Hủy"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => onRemoveOccupant(o.id)}
                >
                  <Button size="small" danger aria-label={`Xóa ${o.fullName}`} icon={<Trash2 size={14} />} />
                </Popconfirm>
              )}
            </Space>
          ),
        },
      ]}
    />
    <Form
      form={form}
      name="occupantForm"
      layout="vertical"
      onFinish={onAddOccupant}
      requiredMark={false}
      className="modal-form"
      style={{ marginTop: 16 }}
    >
      <Row gutter={12}>
        <Col xs={24} sm={8}>
          <Form.Item name="fullName" label="Họ tên" rules={[{ required: true, message: 'Nhập họ tên!' }]}>
            <Input />
          </Form.Item>
        </Col>
        <Col xs={24} sm={8}>
          <Form.Item name="cccd" label="CCCD" rules={[CCCD_RULE]}>
            <Input placeholder="12 chữ số" inputMode="numeric" maxLength={12} />
          </Form.Item>
        </Col>
        <Col xs={24} sm={8}>
          <Form.Item name="relation" label="Quan hệ">
            <Input />
          </Form.Item>
        </Col>
      </Row>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={{ fontSize: 12, color: '#64748B' }}>
          Ảnh CCCD 2 mặt bắt buộc, dùng làm minh chứng khai báo tạm trú.
        </span>
        <Button
          size="small"
          type="primary"
          ghost
          icon={<QrCode size={14} aria-hidden="true" />}
          onClick={() => setCccdScannerOpen(true)}
        >
          Quét QR / Camera CCCD
        </Button>
      </div>
      <CccdUploadFields />
      <Button type="primary" htmlType="submit">
        Thêm người ở
      </Button>
    </Form>
  </Modal>

      <LiveScannerModal
        open={cccdScannerOpen}
        mode="cccd-qr"
        enableTwoSideCccd
        title="Quét CCCD người ở cùng"
        onClose={() => setCccdScannerOpen(false)}
        onQrSuccess={(parsed, capturedFile) => {
          const frontItem = toAntdUploadFile(capturedFile);
          form.setFieldsValue({
            fullName: parsed.name || form.getFieldValue('fullName') || '',
            cccd: parsed.cccdNumber || form.getFieldValue('cccd') || '',
            ...(frontItem ? { cccdFront: [frontItem] } : {}),
          });
          message.success(
            frontItem
              ? 'Đã đọc thông tin QR và lưu ảnh CCCD mặt trước!'
              : 'Đã đọc thông tin từ mã QR CCCD!',
          );
        }}
        onBackCaptured={(file) => {
          const backItem = toAntdUploadFile(file);
          if (backItem) {
            form.setFieldsValue({ cccdBack: [backItem] });
            message.success('Đã lưu ảnh CCCD mặt sau!');
          }
        }}
        onCaptureFile={async (file, opts) => {
          try {
            const fd = new FormData();
            fd.append('cccdImages', file);
            const res = await aiService.scanCccd(fd);
            if (res?.data) {
              const frontItem = opts?.side !== 'back' ? toAntdUploadFile(file) : null;
              form.setFieldsValue({
                fullName: res.data.name || form.getFieldValue('fullName') || '',
                cccd: res.data.cccdNumber || form.getFieldValue('cccd') || '',
                ...(frontItem ? { cccdFront: [frontItem] } : {}),
              });
              message.success('AI đã trích xuất thông tin CCCD thành công!');
              return { ok: true, parsed: res.data };
            }
            message.warning('AI không trích xuất được thông tin, vui lòng nhập thủ công.');
            return { ok: false, status: 422 };
          } catch (err) {
            message.error(err.response?.data?.message || 'Không thể quét ảnh CCCD lúc này.');
            return { ok: false, status: err?.response?.status || 500 };
          }
        }}
      />
    </>
  );
};

export default OccupantsModal;
