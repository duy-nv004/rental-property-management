import { useState, useEffect, useCallback } from 'react';
import { Row, Col, Card, Form, Input, Button, message, Avatar, Spin, Alert, Select, Modal, Popconfirm } from 'antd';
import { User, KeyRound, Save, Send, CheckCircle2, Smartphone, Landmark, Unlink } from 'lucide-react';
import authService from '../../services/authService';
import PageHeader from '../../components/admin/PageHeader';
import { VN_PHONE_RULE, CCCD_RULE, DOB_RULE } from '../../utils/formRules';

const BANK_OPTIONS = [
  { value: 'MB', label: 'MB Bank (MB)' },
  { value: 'VCB', label: 'Vietcombank (VCB)' },
  { value: 'TCB', label: 'Techcombank (TCB)' },
  { value: 'ACB', label: 'ACB' },
  { value: 'BIDV', label: 'BIDV' },
  { value: 'ICB', label: 'VietinBank (CTG)' },
  { value: 'TPB', label: 'TPBank (TPB)' },
  { value: 'VPB', label: 'VPBank (VPB)' },
  { value: 'VIB', label: 'VIB' },
  { value: 'MSB', label: 'MSB' },
  { value: 'SHB', label: 'SHB' },
  { value: 'OCB', label: 'OCB' },
  { value: 'HDB', label: 'HDBank (HDB)' },
  { value: 'STB', label: 'Sacombank (STB)' },
  { value: 'VBA', label: 'Agribank (VBA)' },
];

const LandlordProfile = () => {
  const [profileForm] = Form.useForm();
  const [bankForm] = Form.useForm();
  const [passwordForm] = Form.useForm();
  const [profileLoading, setProfileLoading] = useState(false);
  const [bankLoading, setBankLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [telegramUnlinkLoading, setTelegramUnlinkLoading] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState({});

  const fetchProfile = useCallback(async () => {
    try {
      const response = await authService.getProfile();
      setUser(response);
      profileForm.setFieldsValue({
        name: response.name || '',
        email: response.email || '',
        phone: response.phone || '',
        cccd: response.cccd || '',
        dob: response.dob || '',
        hometown: response.hometown || ''
      });
      bankForm.setFieldsValue({
        bankId: response.bankId || undefined,
        bankAccount: response.bankAccount || '',
        bankAccountName: response.bankAccountName || ''
      });
    } catch (err) {
      console.error('Error fetching profile:', err);
      message.error('Không thể tải thông tin hồ sơ.');
    } finally {
      setLoading(false);
    }
  }, [profileForm, bankForm]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const handleUpdateProfile = async (values) => {
    setProfileLoading(true);
    try {
      const response = await authService.updateProfile({
        name: values.name,
        email: values.email,
        phone: values.phone,
        cccd: values.cccd,
        dob: values.dob,
        hometown: values.hometown
      });
      message.success('Cập nhật hồ sơ cá nhân thành công!');

      setUser(response);
      // Lưu lại thông tin mới vào localStorage để đồng bộ Header
      localStorage.setItem('username', response.name);
      try {
        const stored = JSON.parse(localStorage.getItem('user') || '{}');
        localStorage.setItem('user', JSON.stringify({ ...stored, name: response.name, phone: response.phone }));
      } catch {}
      window.dispatchEvent(new Event('storage'));
    } catch (err) {
      console.error('Error updating profile:', err);
      const errMsg = err.response?.data?.message || 'Có lỗi xảy ra khi cập nhật thông tin.';
      message.error(errMsg);
    } finally {
      setProfileLoading(false);
    }
  };

  const handleUpdateBank = async (values) => {
    setBankLoading(true);
    try {
      const response = await authService.updateProfile({
        bankId: values.bankId,
        bankAccount: values.bankAccount,
        bankAccountName: values.bankAccountName
      });
      setUser((prev) => ({ ...prev, ...response }));
      message.success('Lưu cấu hình tài khoản nhận tiền thành công!');
    } catch (err) {
      console.error('Error updating bank info:', err);
      message.error(err.response?.data?.message || 'Không thể lưu tài khoản nhận tiền.');
    } finally {
      setBankLoading(false);
    }
  };

  const handleChangePassword = async (values) => {
    setPasswordLoading(true);
    try {
      const res = await authService.changePassword({
        currentPassword: values.oldPassword,
        newPassword: values.newPassword
      });
      // Đổi mật khẩu thu hồi mọi phiên cũ -> phải lưu token mới
      if (res?.token) localStorage.setItem('accessToken', res.token);
      message.success('Đổi mật khẩu thành công!');
      passwordForm.resetFields();
      setPasswordModalOpen(false);
    } catch (err) {
      console.error('Error changing password:', err);
      const errMsg = err.response?.data?.message || 'Không thể đổi mật khẩu (hãy kiểm tra lại mật khẩu cũ).';
      message.error(errMsg);
    } finally {
      setPasswordLoading(false);
    }
  };

  // Link phải chứa token ngắn hạn do backend sinh (GET /auth/telegram-link), không dùng user.id
  const handleConnectTelegram = async () => {
    const tab = window.open('', '_blank');
    try {
      const res = await authService.getTelegramLink();
      if (tab) {
        tab.opener = null;
        tab.location.href = res.telegramConnectLink;
      } else {
        window.open(res.telegramConnectLink, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      tab?.close();
      message.error(err.response?.data?.message || 'Không thể tạo liên kết Telegram.');
    }
  };

  const handleUnlinkTelegram = async () => {
    setTelegramUnlinkLoading(true);
    try {
      await authService.unlinkTelegram();
      setUser((prev) => ({ ...prev, telegramChatId: null }));
      message.success('Đã hủy liên kết Telegram.');
    } catch (err) {
      message.error(err.response?.data?.message || 'Không thể hủy liên kết Telegram.');
    } finally {
      setTelegramUnlinkLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '60vh' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Cài đặt hồ sơ cá nhân" description="Cập nhật thông tin liên hệ và mật khẩu đăng nhập của bạn." />

      <Row gutter={[20, 20]}>
        <Col xs={24} lg={12}>
          <Card title={<span className="card-title"><User size={18} color="#0F766E" aria-hidden="true" /> Thông tin cá nhân</span>}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 24 }}>
              <Avatar size={80} style={{ background: '#CCFBF1', color: '#0F766E', fontWeight: 700, fontSize: 30, marginBottom: 12 }}>
                {(user.name || 'C').trim().charAt(0).toUpperCase()}
              </Avatar>
              <strong style={{ fontSize: 18, color: '#0F172A' }}>{user.name}</strong>
              <span style={{ fontSize: 12, color: '#64748B', textTransform: 'uppercase', fontWeight: 600, letterSpacing: 0.6, marginTop: 4 }}>
                {user.role === 'landlord' ? 'Chủ nhà' : (user.role || 'Chủ nhà')}
              </span>
            </div>

            <Form form={profileForm} layout="vertical" onFinish={handleUpdateProfile} requiredMark={false}>
              <Form.Item name="name" label="Họ và tên" rules={[{ required: true, message: 'Vui lòng điền họ tên!' }]}>
                <Input placeholder="Nhập họ tên của bạn" autoComplete="name" />
              </Form.Item>

              <Form.Item
                name="email"
                label="Địa chỉ Email"
                rules={[
                  { required: true, message: 'Vui lòng nhập Email!' },
                  { type: 'email', message: 'Địa chỉ email không hợp lệ!' }
                ]}
              >
                <Input placeholder="ban@example.com" autoComplete="email" />
              </Form.Item>

              <Form.Item name="phone" label="Số điện thoại liên hệ" rules={[VN_PHONE_RULE]}>
                <Input placeholder="Ví dụ: 0987654321" inputMode="numeric" autoComplete="tel" />
              </Form.Item>

              <Form.Item name="cccd" label="Số CCCD chủ nhà" rules={[CCCD_RULE]}>
                <Input placeholder="12 chữ số (VD: 001196008731)" inputMode="numeric" maxLength={12} />
              </Form.Item>

              <Form.Item name="dob" label="Ngày tháng năm sinh" rules={[DOB_RULE]}>
                <Input placeholder="DD/MM/YYYY (VD: 10/05/1985)" />
              </Form.Item>

              <Form.Item name="hometown" label="Hộ khẩu thường trú">
                <Input placeholder="Ví dụ: Ba Đình, Hà Nội" />
              </Form.Item>

              <Button type="primary" htmlType="submit" loading={profileLoading} icon={<Save size={16} />} block>
                Lưu hồ sơ cá nhân
              </Button>
            </Form>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card title={<span className="card-title"><Landmark size={18} color="#0F766E" aria-hidden="true" /> Tài khoản nhận tiền (VietQR)</span>}>
            <div style={{ fontSize: 13, color: '#64748B', marginBottom: 14 }}>
              Tài khoản ngân hàng dùng để tạo mã VietQR thanh toán hóa đơn hàng tháng cho khách thuê.
            </div>
            <Form form={bankForm} layout="vertical" onFinish={handleUpdateBank} requiredMark={false}>
              <Form.Item
                name="bankId"
                label="Ngân hàng"
                rules={[{ required: true, message: 'Vui lòng chọn ngân hàng!' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Chọn ngân hàng nhận tiền"
                  options={BANK_OPTIONS}
                />
              </Form.Item>

              <Form.Item
                name="bankAccount"
                label="Số tài khoản"
                rules={[
                  { required: true, message: 'Vui lòng nhập số tài khoản!' },
                  { pattern: /^[0-9A-Za-z]{4,30}$/, message: 'Số tài khoản chỉ gồm chữ hoặc số (4-30 ký tự)!' }
                ]}
              >
                <Input placeholder="Ví dụ: 0383808466" inputMode="numeric" />
              </Form.Item>

              <Form.Item
                name="bankAccountName"
                label="Tên chủ tài khoản"
                rules={[{ required: true, message: 'Vui lòng nhập tên chủ tài khoản!' }]}
              >
                <Input placeholder="Ví dụ: NGUYEN VAN DUY" />
              </Form.Item>

              <Button type="primary" htmlType="submit" loading={bankLoading} icon={<Save size={16} />} block>
                Lưu tài khoản nhận tiền
              </Button>
            </Form>
          </Card>

          <Card
            title={<span className="card-title"><KeyRound size={18} color="#0F766E" aria-hidden="true" /> Bảo mật tài khoản</span>}
            style={{ marginTop: 20 }}
          >
            <div style={{ fontSize: 13, color: '#475569', marginBottom: 12 }}>
              Thay đổi mật khẩu định kỳ để bảo vệ tài khoản chủ nhà và dữ liệu phòng trọ của bạn.
            </div>
            <Button
              type="default"
              block
              icon={<KeyRound size={16} />}
              onClick={() => setPasswordModalOpen(true)}
            >
              Đổi mật khẩu
            </Button>
          </Card>

          <Card
            title={<span className="card-title"><Send size={18} color="#0F766E" aria-hidden="true" /> Kết nối Telegram Bot</span>}
            style={{ marginTop: 20 }}
          >
            {user.telegramChatId ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F0FDF4', padding: 12, borderRadius: 8, border: '1px solid #BBF7D0' }}>
                  <CheckCircle2 size={16} color="#15803D" aria-hidden="true" />
                  <span style={{ fontSize: 13, color: '#15803D', fontWeight: 600 }}>
                    Đã liên kết Telegram (ID: {user.telegramChatId})
                  </span>
                </div>
                <Popconfirm
                  title="Hủy liên kết Telegram?"
                  description="Bạn sẽ không nhận được thông báo sự cố và báo cáo qua Telegram cho đến khi kết nối lại."
                  okText="Hủy liên kết"
                  cancelText="Giữ lại"
                  okButtonProps={{ danger: true, loading: telegramUnlinkLoading }}
                  onConfirm={handleUnlinkTelegram}
                >
                  <Button
                    danger
                    block
                    icon={<Unlink size={16} />}
                    loading={telegramUnlinkLoading}
                    style={{ marginTop: 12 }}
                  >
                    Hủy liên kết Telegram
                  </Button>
                </Popconfirm>
              </div>
            ) : (
              <>
                <Alert
                  type="warning"
                  showIcon
                  message="Chưa kết nối Telegram"
                  description="Kết nối Bot Telegram để nhận thông báo báo hỏng tức thời từ khách thuê."
                  style={{ marginBottom: 16 }}
                />
                <Button
                  type="primary"
                  block
                  icon={<Send size={16} />}
                  onClick={handleConnectTelegram}
                >
                  Kết nối Bot Telegram
                </Button>
              </>
            )}
          </Card>
          <Card
            title={<span className="card-title"><Smartphone size={18} color="#0F766E" aria-hidden="true" /> Ứng dụng Di động (PWA)</span>}
            style={{ marginTop: 20 }}
          >
            <div style={{ fontSize: 13, color: '#475569', marginBottom: 12 }}>
              Cài đặt SmartRental vào điện thoại hoặc máy tính để truy cập nhanh từ màn hình chính, hoạt động mượt mà không cần thanh địa chỉ trình duyệt.
            </div>
            <Button
              type="default"
              block
              icon={<Smartphone size={16} />}
              style={{ borderColor: '#0F766E', color: '#0F766E', fontWeight: 600 }}
              onClick={() => window.dispatchEvent(new CustomEvent('pwa:open-install-modal'))}
            >
              Xem hướng dẫn & Cài đặt App
            </Button>
          </Card>
        </Col>
      </Row>

      <Modal
        title={<span className="card-title"><KeyRound size={18} color="#0F766E" aria-hidden="true" /> Đổi mật khẩu</span>}
        open={passwordModalOpen}
        onCancel={() => {
          setPasswordModalOpen(false);
          passwordForm.resetFields();
        }}
        footer={null}
        destroyOnHidden
      >
        <Form form={passwordForm} layout="vertical" onFinish={handleChangePassword} requiredMark={false} style={{ marginTop: 12 }}>
          <Form.Item name="oldPassword" label="Mật khẩu hiện tại" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại!' }]}>
            <Input.Password placeholder="••••••••" autoComplete="current-password" />
          </Form.Item>

          <Form.Item
            name="newPassword"
            label="Mật khẩu mới"
            extra="Tối thiểu 6 ký tự"
            rules={[
              { required: true, message: 'Vui lòng nhập mật khẩu mới!' },
              { min: 6, message: 'Mật khẩu phải dài tối thiểu 6 ký tự!' }
            ]}
          >
            <Input.Password placeholder="••••••••" autoComplete="new-password" />
          </Form.Item>

          <Form.Item
            name="confirmPassword"
            label="Xác nhận mật khẩu mới"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: 'Vui lòng xác nhận mật khẩu mới!' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error('Mật khẩu xác nhận không khớp!'));
                },
              }),
            ]}
          >
            <Input.Password placeholder="••••••••" autoComplete="new-password" />
          </Form.Item>

          <Button type="primary" htmlType="submit" loading={passwordLoading} icon={<KeyRound size={16} />} block>
            Cập nhật mật khẩu
          </Button>
        </Form>
      </Modal>
    </div>
  );
};

export default LandlordProfile;
