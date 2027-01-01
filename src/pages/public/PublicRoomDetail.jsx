import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Alert,
  Button,
  Col,
  DatePicker,
  Form,
  Input,
  Modal,
  Result,
  Row,
  Select,
  Space,
  Spin,
  Tag,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { VN_PHONE_RULE } from '../../utils/formRules';
import {
  ArrowLeft,
  Building2,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  MapPin,
  Maximize2,
  Phone,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import publicService from '../../services/publicService';
import {
  buildRoomImageUrl,
  formatVND,
  parseJsonArray,
  resolveAddressCoordinates,
} from '../../utils/publicRooms';
import { ROOM_PLACEHOLDER_SVG } from './PublicRooms';
import '../../styles/public.css';

const saveBookingLookupToken = (booking) => {
  if (booking?.id && booking?.lookupToken) {
    try {
      localStorage.setItem(`booking_token_${booking.id}`, booking.lookupToken);
    } catch {
      // ignore storage error
    }
  }
};

const getBookingLookupToken = (booking) => {
  if (booking?.lookupToken) return booking.lookupToken;
  if (!booking?.id) return '';
  try {
    return localStorage.getItem(`booking_token_${booking.id}`) || '';
  } catch {
    return '';
  }
};

const saveGuestAuthIfEligible = (auth) => {
  if (!auth?.token || auth?.requiresLogin) return;
  const existingToken = localStorage.getItem('accessToken');
  const existingRole = localStorage.getItem('role');
  if (!existingToken || existingRole === 'tenant') {
    localStorage.setItem('accessToken', auth.token);
    localStorage.setItem('role', auth.user?.role || 'tenant');
    localStorage.setItem('username', auth.user?.name || 'Người thuê');
    if (auth.user) {
      localStorage.setItem('user', JSON.stringify(auth.user));
    }
  }
};

const getSavedUserDefaults = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const VIEWING_TIME_SLOTS = Array.from({ length: 27 }, (_, idx) => {
  const totalMinutes = 8 * 60 + idx * 30;
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const minutes = String(totalMinutes % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
});

const getRequestErrorMessage = (err, fallback) => {
  if (err?.response?.data?.message) return err.response.data.message;
  if (err?.code === 'ECONNABORTED' || /timeout/i.test(err?.message || '')) {
    return 'Kết nối tới máy chủ bị quá thời gian. Vui lòng thử lại.';
  }
  return fallback;
};

const PublicRoomDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [room, setRoom] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  // Modal đặt lịch xem phòng
  const [viewingOpen, setViewingOpen] = useState(false);
  const [viewingSubmitting, setViewingSubmitting] = useState(false);
  const [viewingResult, setViewingResult] = useState(null);
  const [viewingForm] = Form.useForm();
  const selectedViewingDate = Form.useWatch('viewingDate', viewingForm);

  const viewingTimeOptions = VIEWING_TIME_SLOTS.map((slot) => {
    if (!selectedViewingDate || !selectedViewingDate.isSame(dayjs(), 'day')) {
      return { label: slot, value: slot };
    }
    const [h, m] = slot.split(':').map(Number);
    const slotTime = selectedViewingDate.hour(h).minute(m).second(0).millisecond(0);
    return {
      label: slot,
      value: slot,
      disabled: slotTime.isBefore(dayjs().add(15, 'minute')),
    };
  });

  // Modal đặt cọc giữ phòng
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositSubmitting, setDepositSubmitting] = useState(false);
  const [depositSession, setDepositSession] = useState(null); // { booking, payment }
  const [depositLiveStatus, setDepositLiveStatus] = useState(null);
  const [reportedTransfer, setReportedTransfer] = useState(false);
  const [requiresLoginNotice, setRequiresLoginNotice] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState(null);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [markingTransfer, setMarkingTransfer] = useState(false);
  const [depositForm] = Form.useForm();

  const fetchRoomDetail = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await publicService.getRoomDetail(id);
      setRoom(data);
      setFetchError(null);
      if (!silent) setActiveImageIdx(0);
    } catch (err) {
      console.error('Lỗi tải chi tiết phòng:', err);
      const status = err?.response?.status;
      if (status === 404) {
        setFetchError(null);
        setRoom(null);
      } else if (!silent) {
        setFetchError('Không thể tải thông tin phòng lúc này. Vui lòng kiểm tra kết nối và thử lại.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchRoomDetail();
  }, [fetchRoomDetail]);

  // Cập nhật trạng thái phòng & đơn đặt phòng theo SSE app:data-changed + fallback 60s
  useEffect(() => {
    const handleDataChanged = () => {
      fetchRoomDetail({ silent: true });
    };
    window.addEventListener('app:data-changed', handleDataChanged);
    const bgTimer = setInterval(() => fetchRoomDetail({ silent: true }), 60000);
    return () => {
      window.removeEventListener('app:data-changed', handleDataChanged);
      clearInterval(bgTimer);
    };
  }, [fetchRoomDetail]);

  // Poll trạng thái thanh toán VietQR cọc phòng mỗi 3 giây khi modal QR đang mở
  useEffect(() => {
    const bookingId = depositSession?.booking?.id;
    const isPaid =
      depositLiveStatus?.status === 'deposit_paid' ||
      depositLiveStatus?.paymentStatus === 'paid';
    const isConflict = depositLiveStatus?.status === 'deposit_conflict';
    if (!depositOpen || !bookingId || isPaid || isConflict) return undefined;

    let cancelled = false;
    const checkStatus = async () => {
      try {
        const tok = getBookingLookupToken(depositSession?.booking);
        const res = await publicService.getBookingStatus(bookingId, tok);
        if (cancelled || !res) return;
        setDepositLiveStatus(res);
        if (res.status === 'deposit_paid' || res.paymentStatus === 'paid') {
          message.success('Đã xác nhận nhận tiền cọc! Phòng đã được giữ cho bạn.');
          fetchRoomDetail();
        } else if (res.status === 'deposit_conflict') {
          message.warning('Phòng vừa có giao dịch giữ chỗ khác trước đó. Tiền cọc đang chờ đối soát hoàn trả.');
          fetchRoomDetail();
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời trong lúc polling
      }
    };

    const handleSseSync = () => {
      checkStatus();
    };
    window.addEventListener('app:data-changed', handleSseSync);
    const timer = setInterval(checkStatus, 3000);
    return () => {
      cancelled = true;
      window.removeEventListener('app:data-changed', handleSseSync);
      clearInterval(timer);
    };
  }, [depositOpen, depositSession, depositLiveStatus, fetchRoomDetail]);

  const rawBuilding = room?.building || {};
  const rawFullAddress = [rawBuilding.address, rawBuilding.ward, rawBuilding.district, rawBuilding.city]
    .filter(Boolean)
    .join(', ');
  const hasExactCoords =
    rawBuilding.latitude !== null &&
    rawBuilding.latitude !== undefined &&
    rawBuilding.latitude !== '' &&
    rawBuilding.longitude !== null &&
    rawBuilding.longitude !== undefined &&
    rawBuilding.longitude !== '' &&
    Number.isFinite(Number(rawBuilding.latitude)) &&
    Number.isFinite(Number(rawBuilding.longitude));
  const fallbackGeo = !hasExactCoords && room ? resolveAddressCoordinates(rawFullAddress || rawBuilding.name || '') : null;
  const mapLat = hasExactCoords ? Number(rawBuilding.latitude) : fallbackGeo?.latitude ?? null;
  const mapLng = hasExactCoords ? Number(rawBuilding.longitude) : fallbackGeo?.longitude ?? null;

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!room || !el || !Number.isFinite(mapLat) || !Number.isFinite(mapLng)) return undefined;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(el, {
      center: [mapLat, mapLng],
      zoom: hasExactCoords ? 16 : 14,
      scrollWheelZoom: false,
      attributionControl: false,
    });

    const primaryTileLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 }
    );
    let switchedToFallback = false;
    primaryTileLayer.on('tileerror', () => {
      if (switchedToFallback) return;
      switchedToFallback = true;
      map.removeLayer(primaryTileLayer);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);
    });
    primaryTileLayer.addTo(map);

    const pinIcon = L.divIcon({
      className: 'public-map-pin-icon',
      html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#0F766E;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.35);transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    });

    L.marker([mapLat, mapLng], { icon: pinIcon }).addTo(map);
    mapInstanceRef.current = map;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      if (mapInstanceRef.current === map) {
        mapInstanceRef.current = null;
      }
    };
  }, [room, mapLat, mapLng, hasExactCoords]);

  const openViewingModal = () => {
    const saved = getSavedUserDefaults();
    viewingForm.setFieldsValue({
      guestName: saved.name || '',
      guestPhone: saved.phone || '',
      guestEmail: saved.email || '',
      viewingDate: null,
      viewingTime: undefined,
      note: '',
    });
    setViewingResult(null);
    setRequiresLoginNotice(false);
    setGeneratedPassword(null);
    setCopiedPassword(false);
    setViewingOpen(true);
  };

  const openDepositModal = () => {
    const saved = getSavedUserDefaults();
    depositForm.setFieldsValue({
      guestName: saved.name || '',
      guestPhone: saved.phone || '',
      guestEmail: saved.email || '',
      moveInDate: null,
      note: '',
    });
    setDepositSession(null);
    setDepositLiveStatus(null);
    setReportedTransfer(false);
    setRequiresLoginNotice(false);
    setGeneratedPassword(null);
    setCopiedPassword(false);
    setDepositOpen(true);
  };

  const handleCopyGeneratedPassword = async () => {
    if (!generatedPassword) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generatedPassword);
      }
      setCopiedPassword(true);
      message.success('Đã sao chép mật khẩu tạm thời!');
    } catch {
      setCopiedPassword(true);
    }
  };

  const handleViewingSubmit = async (values) => {
    setViewingSubmitting(true);
    try {
      let combinedViewingDate;
      if (values.viewingDate) {
        if (values.viewingTime) {
          const [h, m] = values.viewingTime.split(':').map(Number);
          combinedViewingDate = values.viewingDate.hour(h).minute(m).second(0).millisecond(0).toISOString();
        } else if (values.viewingDate.isSame(dayjs(), 'day')) {
          const nextHour = dayjs().add(1, 'hour').startOf('hour');
          combinedViewingDate = (nextHour.isSame(dayjs(), 'day') ? nextHour : values.viewingDate.endOf('day')).toISOString();
        } else {
          combinedViewingDate = values.viewingDate.hour(9).minute(0).second(0).millisecond(0).toISOString();
        }
      }

      const res = await publicService.createBooking({
        roomId: room.id,
        type: 'viewing',
        guestName: values.guestName,
        guestPhone: values.guestPhone,
        guestEmail: values.guestEmail || undefined,
        viewingDate: combinedViewingDate,
        note: values.note || undefined,
        password: values.password || undefined,
      });
      const createdBooking = res?.booking || res;
      saveBookingLookupToken(createdBooking);
      setRequiresLoginNotice(Boolean(res?.auth?.requiresLogin));
      setGeneratedPassword(res?.auth?.generatedPassword || null);
      setCopiedPassword(false);
      saveGuestAuthIfEligible(res?.auth);
      setViewingResult(createdBooking);
      message.success('Đặt lịch xem phòng thành công!');
    } catch (err) {
      message.error(getRequestErrorMessage(err, 'Không thể đặt lịch xem phòng.'));
    } finally {
      setViewingSubmitting(false);
    }
  };

  const handleDepositSubmit = async (values) => {
    setDepositSubmitting(true);
    try {
      const res = await publicService.createBooking({
        roomId: room.id,
        type: 'deposit',
        guestName: values.guestName,
        guestPhone: values.guestPhone,
        guestEmail: values.guestEmail || undefined,
        moveInDate: values.moveInDate ? values.moveInDate.format('YYYY-MM-DD') : undefined,
        note: values.note || undefined,
        password: values.password || undefined,
      });
      const createdBooking = res?.booking || res;
      saveBookingLookupToken(createdBooking);
      setRequiresLoginNotice(Boolean(res?.auth?.requiresLogin));
      setGeneratedPassword(res?.auth?.generatedPassword || null);
      setCopiedPassword(false);
      saveGuestAuthIfEligible(res?.auth);
      setDepositSession({
        booking: createdBooking,
        payment: res?.payment || null,
      });
      setDepositLiveStatus({
        status: createdBooking?.status || 'pending',
        paymentStatus: createdBooking?.paymentStatus || 'unpaid',
      });
      message.success('Đã tạo mã giữ phòng! Vui lòng quét VietQR để hoàn tất đặt cọc.');
    } catch (err) {
      message.error(getRequestErrorMessage(err, 'Không thể tạo yêu cầu đặt cọc.'));
    } finally {
      setDepositSubmitting(false);
    }
  };

  const handleMarkTransferred = async () => {
    if (!depositSession?.booking?.id || markingTransfer) return;
    setMarkingTransfer(true);
    try {
      const tok = getBookingLookupToken(depositSession?.booking);
      const res = await publicService.markBookingTransferred(depositSession.booking.id, tok);
      setReportedTransfer(true);
      setDepositLiveStatus((prev) => ({
        ...prev,
        paymentStatus: res?.paymentStatus || 'pending',
      }));
      message.success(res?.message || 'Đã ghi nhận thông báo chuyển khoản.');
    } catch (err) {
      message.error(err.response?.data?.message || 'Không thể gửi thông báo chuyển khoản.');
    } finally {
      setMarkingTransfer(false);
    }
  };

  if (loading) {
    return (
      <div className="public-shell">
        <div style={{ padding: '120px 20px', textAlign: 'center' }}>
          <Spin size="large" />
          <div style={{ marginTop: 14, color: '#475569' }}>Đang tải thông tin phòng...</div>
        </div>
      </div>
    );
  }

  if (fetchError && !room) {
    return (
      <div className="public-shell">
        <div className="public-container" style={{ paddingTop: 48 }}>
          <Result
            status="error"
            title="Lỗi tải thông tin phòng"
            subTitle={fetchError}
            extra={
              <Button type="primary" className="public-btn-touch" onClick={() => fetchRoomDetail()}>
                Thử lại
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="public-shell">
        <div className="public-container" style={{ paddingTop: 48 }}>
          <Result
            status="404"
            title="Không tìm thấy phòng"
            subTitle="Phòng này không tồn tại hoặc đã được gỡ khỏi danh sách cho thuê."
            extra={
              <Button type="primary" className="public-btn-touch" onClick={() => navigate('/rooms')}>
                Quay lại danh sách phòng trống
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const building = room.building || {};
  const service = building.service || {};
  const landlord = building.landlord || {};
  const images = parseJsonArray(room.images).map((img) => buildRoomImageUrl(img)).filter(Boolean);
  const gallery = images.length > 0 ? images : [ROOM_PLACEHOLDER_SVG];
  const activeSrc = gallery[activeImageIdx] || gallery[0];
  const amenities = parseJsonArray(room.amenities);
  const depositAmount = Number(room.depositAmount || 0) || Number(room.price || 0);
  const fullAddress = [building.address, building.ward, building.district, building.city].filter(Boolean).join(', ');

  const generatedPasswordAlert = generatedPassword ? (
    <Alert
      type="warning"
      showIcon
      data-testid="guest-generated-password-alert"
      style={{ marginBottom: 14, textAlign: 'left' }}
      message="Tài khoản theo dõi hợp đồng đã được tạo tự động"
      description={
        <div style={{ display: 'grid', gap: 8, marginTop: 4 }}>
          <div>
            Lưu lại mật khẩu tạm thời dưới đây (chỉ hiển thị 1 lần) để đăng nhập bằng SĐT của bạn:
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <code
              data-testid="guest-generated-password-value"
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                background: '#FEF3C7',
                border: '1px solid #F59E0B',
                color: '#92400E',
                fontWeight: 700,
                fontSize: '0.95rem',
                letterSpacing: '0.03em',
              }}
            >
              {generatedPassword}
            </code>
            <Button
              size="small"
              icon={copiedPassword ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              onClick={handleCopyGeneratedPassword}
              data-testid="btn-copy-generated-password"
              aria-label="Sao chép mật khẩu tạm thời"
              style={{ minHeight: 36, display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              {copiedPassword ? 'Đã sao chép!' : 'Sao chép mật khẩu'}
            </Button>
          </div>
        </div>
      }
    />
  ) : null;

  const googleMapsUrl =
    hasExactCoords
      ? `https://www.google.com/maps/search/?api=1&query=${mapLat},${mapLng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress || building.name || 'Hà Nội')}`;

  const isAvailable = room.status === 'empty';
  const statusLabel =
    room.status === 'empty'
      ? 'Còn trống'
      : room.status === 'reserved'
        ? 'Đã đặt cọc giữ phòng'
        : room.status === 'occupied'
          ? 'Đã có người thuê'
          : 'Đang bảo trì';

  const isDepositPaid =
    depositLiveStatus?.status === 'deposit_paid' ||
    depositLiveStatus?.paymentStatus === 'paid';
  const isDepositConflict = depositLiveStatus?.status === 'deposit_conflict';

  const loggedIn = Boolean(localStorage.getItem('accessToken'));

  return (
    <div className="public-shell">
      <header className="public-header">
        <div className="public-container public-header-inner">
          <Link to="/rooms" className="public-brand">
            <span className="public-brand-mark" aria-hidden="true">
              <Building2 size={20} />
            </span>
            <span>HomeSync · Tìm phòng trọ</span>
          </Link>

          <div className="public-header-actions">
            <Button
              className="public-btn-touch"
              icon={<ArrowLeft size={16} aria-hidden="true" />}
              onClick={() => navigate('/rooms')}
            >
              Danh sách phòng
            </Button>
            {loggedIn ? (
              <Button
                type="primary"
                className="public-btn-touch"
                onClick={() =>
                  navigate(localStorage.getItem('role') === 'landlord' ? '/landlord/dashboard' : '/tenant/dashboard')
                }
              >
                {localStorage.getItem('role') === 'landlord' ? 'Trang quản lý' : 'Trang người thuê'}
              </Button>
            ) : (
              <Button type="primary" className="public-btn-touch" onClick={() => navigate('/login')}>
                Đăng nhập
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="public-container public-detail-wrap">
        <div className="public-detail-layout">
          <div>
            {/* Bộ sưu tập ảnh phòng */}
            <div className="public-gallery-main">
              <img
                src={activeSrc}
                alt={`Ảnh phòng ${room.roomNumber} (${activeImageIdx + 1}/${gallery.length})`}
                onError={(e) => {
                  e.currentTarget.src = ROOM_PLACEHOLDER_SVG;
                }}
              />
            </div>

            {gallery.length > 1 && (
              <div className="public-gallery-thumbs" role="group" aria-label="Ảnh thu nhỏ của phòng">
                {gallery.map((src, idx) => (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    aria-label={`Xem ảnh ${idx + 1}`}
                    className={`public-gallery-thumb-btn${idx === activeImageIdx ? ' is-active' : ''}`}
                    onClick={() => setActiveImageIdx(idx)}
                  >
                    <img
                      src={src}
                      alt={`Ảnh thu nhỏ ${idx + 1} phòng ${room.roomNumber}`}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = ROOM_PLACEHOLDER_SVG;
                      }}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Thông tin tổng quan & mô tả */}
            <section className="public-detail-section">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                <Tag color={isAvailable ? 'cyan' : 'gold'} style={{ margin: 0, fontWeight: 600 }}>
                  {statusLabel}
                </Tag>
                <span style={{ color: '#475569', fontSize: '0.875rem', display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                  <Maximize2 size={15} aria-hidden="true" />
                  {room.area || 20} m²
                </span>
                <span style={{ color: '#475569', fontSize: '0.875rem', display: 'inline-flex', gap: 5, alignItems: 'center' }}>
                  <Users size={15} aria-hidden="true" />
                  Tối đa {room.capacity || 2} người
                </span>
              </div>

              <h1 style={{ margin: '0 0 8px', fontSize: '1.625rem', fontWeight: 700, color: '#0f172a' }}>
                Phòng {room.roomNumber} · {building.name || 'Tòa nhà HomeSync'}
              </h1>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: '#475569', marginBottom: 16 }}>
                <MapPin size={17} color="#0F766E" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <span>{fullAddress || 'Đang cập nhật địa chỉ cụ thể'}</span>
              </div>

              {room.description && (
                <p style={{ margin: '0 0 16px', color: '#334155', lineHeight: 1.65, whiteSpace: 'pre-line' }}>
                  {room.description}
                </p>
              )}

              {amenities.length > 0 && (
                <div>
                  <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: 8 }}>Tiện ích sẵn có</div>
                  <div className="public-room-amenities">
                    {amenities.map((item) => (
                      <span key={item} className="public-amenity-tag">
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Chi phí dịch vụ minh bạch */}
            <section className="public-detail-section">
              <h2 className="public-detail-section-title">
                <Zap size={18} color="#0F766E" aria-hidden="true" />
                Chi phí dịch vụ tòa nhà niêm yết
              </h2>
              <div className="public-service-grid">
                <div className="public-service-item">
                  <div className="public-service-label">Giá điện</div>
                  <div className="public-service-val">
                    {service.electricityPrice ? `${formatVND(service.electricityPrice)}/kWh` : 'Theo đơn giá nhà nước'}
                  </div>
                </div>
                <div className="public-service-item">
                  <div className="public-service-label">Giá nước</div>
                  <div className="public-service-val">
                    {service.waterPrice ? `${formatVND(service.waterPrice)}/m³` : 'Theo hóa đơn thực tế'}
                  </div>
                </div>
                <div className="public-service-item">
                  <div className="public-service-label">Internet / Wifi</div>
                  <div className="public-service-val">
                    {service.internetPrice ? `${formatVND(service.internetPrice)}/tháng` : 'Thỏa thuận'}
                  </div>
                </div>
                <div className="public-service-item">
                  <div className="public-service-label">Vệ sinh &amp; Dịch vụ chung</div>
                  <div className="public-service-val">
                    {service.cleaningPrice ? `${formatVND(service.cleaningPrice)}/tháng` : 'Thỏa thuận'}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Cột phải: Đặt lịch / Đặt cọc & Bản đồ vị trí */}
          <div className="public-detail-sidebar-col">
            <aside className="public-sticky-sidebar" aria-label="Đặt lịch và đặt cọc phòng">
              <div style={{ fontSize: '0.875rem', color: '#475569', fontWeight: 500 }}>Giá thuê hàng tháng</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f766e', margin: '4px 0 6px' }}>
                {formatVND(room.price)}
                <span style={{ fontSize: '0.95rem', fontWeight: 500, color: '#475569' }}>/tháng</span>
              </div>
              <div style={{ fontSize: '0.95rem', color: '#0f172a', fontWeight: 600, marginBottom: 16 }}>
                Tiền cọc giữ phòng: {formatVND(depositAmount)}
              </div>

              {!isAvailable && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 16 }}
                  title="Phòng hiện không nhận đặt mới"
                  description={`Trạng thái hiện tại: ${statusLabel}. Vui lòng chọn phòng trống khác.`}
                />
              )}

              <div style={{ display: 'grid', gap: 10 }}>
                <Button
                  type="primary"
                  block
                  size="large"
                  className="public-btn-touch"
                  disabled={!isAvailable}
                  icon={<CreditCard size={17} aria-hidden="true" />}
                  onClick={openDepositModal}
                >
                  Đặt cọc giữ phòng ngay
                </Button>

                <Button
                  block
                  size="large"
                  className="public-btn-touch"
                  disabled={!isAvailable}
                  icon={<CalendarCheck size={17} aria-hidden="true" />}
                  onClick={openViewingModal}
                >
                  Đặt lịch xem phòng
                </Button>
              </div>

              <div
                style={{
                  marginTop: 18,
                  paddingTop: 16,
                  borderTop: '1px solid #e2e8f0',
                  display: 'grid',
                  gap: 10,
                  fontSize: '0.875rem',
                  color: '#334155',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ShieldCheck size={17} color="#0F766E" aria-hidden="true" />
                  <span>Chủ nhà trực tiếp: <strong>{landlord.name || 'Chủ quản HomeSync'}</strong></span>
                </div>
                {landlord.phone && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Phone size={16} color="#0F766E" aria-hidden="true" />
                    <span>Liên hệ: <strong>{landlord.phone}</strong></span>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Clock size={16} color="#0F766E" aria-hidden="true" />
                  <span>Tự động tạo tài khoản theo dõi &amp; ký hợp đồng online bằng SĐT.</span>
                </div>
              </div>
            </aside>

            {/* Vị trí & Bản đồ */}
            <section className="public-detail-section" style={{ marginTop: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                <h2 className="public-detail-section-title" style={{ margin: 0 }}>
                  <MapPin size={18} color="#0F766E" aria-hidden="true" />
                  Vị trí trên bản đồ
                </h2>
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#0F766E', fontWeight: 600, fontSize: '0.875rem' }}
                >
                  <span>Mở Google Maps</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              </div>

              <div
                ref={mapContainerRef}
                className="public-map-frame"
                aria-label={`Bản đồ vị trí phòng ${room.roomNumber}`}
              />

              {!hasExactCoords && (
                <div style={{ marginTop: 10, fontSize: '0.8125rem', color: '#64748b' }}>
                  Vị trí ước lượng theo địa chỉ ({fullAddress || 'chưa có địa chỉ chi tiết'}). Nhấn &ldquo;Mở Google Maps&rdquo; để xem chỉ đường chính xác.
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* MODAL ĐẶT LỊCH XEM PHÒNG */}
      <Modal
        title="Đặt lịch xem phòng miễn phí"
        open={viewingOpen}
        onCancel={() => { setViewingOpen(false); setViewingResult(null); }}
        footer={null}
        width={640}
        centered
        destroyOnHidden
      >
        {viewingResult ? (
          <div>
            {requiresLoginNotice && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 14 }}
                message="Số điện thoại đã có tài khoản HomeSync"
                description={
                  <span>
                    Vui lòng{' '}
                    <Link to="/login" style={{ fontWeight: 600 }}>
                      đăng nhập ngay
                    </Link>{' '}
                    bằng SĐT và mật khẩu hiện có để theo dõi lịch hẹn &amp; ký hợp đồng.
                  </span>
                }
              />
            )}
            {generatedPasswordAlert}
            <Result
              status="success"
              title="Đã gửi lịch hẹn xem phòng!"
              subTitle={`Mã yêu cầu #${viewingResult.id}. Chủ nhà sẽ xác nhận lịch hẹn cho bạn sớm nhất.`}
              extra={[
                <Button
                  key="track"
                  type="primary"
                  className="public-btn-touch"
                  onClick={() => navigate(requiresLoginNotice && !loggedIn ? '/login' : '/tenant/contract')}
                >
                  {requiresLoginNotice && !loggedIn ? 'Đăng nhập để theo dõi' : 'Theo dõi lịch hẹn & Hợp đồng'}
                </Button>,
                <Button key="close" className="public-btn-touch" onClick={() => setViewingOpen(false)}>
                  Đóng
                </Button>,
              ]}
            />
          </div>
        ) : (
          <Form form={viewingForm} layout="vertical" onFinish={handleViewingSubmit} requiredMark={false}>
            <Row gutter={12}>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="guestName"
                  label="Họ và tên"
                  rules={[{ required: true, message: 'Vui lòng nhập họ và tên!' }]}
                >
                  <Input size="large" placeholder="Nguyễn Văn A" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="guestPhone"
                  label="Số điện thoại"
                  rules={[
                    { required: true, message: 'Vui lòng nhập số điện thoại!' },
                    VN_PHONE_RULE,
                  ]}
                >
                  <Input size="large" inputMode="numeric" placeholder="0912345678" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="guestEmail" label="Email (tùy chọn)" rules={[{ type: 'email', message: 'Email không đúng định dạng!' }]}>
                  <Input size="large" placeholder="email@example.com" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item label="Thời gian dự kiến xem phòng">
                  <Space.Compact style={{ width: '100%' }}>
                    <Form.Item name="viewingDate" noStyle>
                      <DatePicker
                        size="large"
                        format="DD/MM/YYYY"
                        placeholder="Chọn ngày"
                        disabledDate={(d) => d && d.isBefore(dayjs().startOf('day'))}
                        onChange={(date) => {
                          if (!date) return;
                          const currentTime = viewingForm.getFieldValue('viewingTime');
                          if (currentTime && date.isSame(dayjs(), 'day')) {
                            const [h, m] = currentTime.split(':').map(Number);
                            const slotTime = date.hour(h).minute(m).second(0).millisecond(0);
                            if (slotTime.isBefore(dayjs().add(15, 'minute'))) {
                              viewingForm.setFieldValue('viewingTime', undefined);
                            }
                          }
                        }}
                        style={{ width: '56%' }}
                      />
                    </Form.Item>
                    <Form.Item name="viewingTime" noStyle>
                      <Select
                        size="large"
                        placeholder="Chọn giờ"
                        allowClear
                        options={viewingTimeOptions}
                        style={{ width: '44%' }}
                      />
                    </Form.Item>
                  </Space.Compact>
                </Form.Item>
              </Col>
              {!loggedIn && (
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="password"
                    label="Mật khẩu tài khoản (tùy chọn)"
                    extra="Dùng SĐT và mật khẩu để xem lịch hẹn & ký hợp đồng."
                    rules={[{ min: 6, message: 'Mật khẩu phải có ít nhất 6 ký tự!' }]}
                  >
                    <Input.Password size="large" placeholder="Tối thiểu 6 ký tự (hoặc để trống)" />
                  </Form.Item>
                </Col>
              )}
              <Col xs={24} sm={loggedIn ? 24 : 12}>
                <Form.Item name="note" label="Ghi chú cho chủ nhà">
                  <Input.TextArea rows={2} placeholder="Ví dụ: Mình muốn xem phòng vào cuối tuần buổi sáng" />
                </Form.Item>
              </Col>
            </Row>
            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              className="public-btn-touch"
              loading={viewingSubmitting}
            >
              Xác nhận đặt lịch xem phòng
            </Button>
          </Form>
        )}
      </Modal>

      {/* MODAL ĐẶT CỌC GIỮ PHÒNG QUA VIETQR SEPAY */}
      <Modal
        title="Đặt cọc giữ phòng ngay qua VietQR"
        open={depositOpen}
        onCancel={() => { setDepositOpen(false); setDepositSession(null); }}
        footer={null}
        width={640}
        centered
        destroyOnHidden
      >
        {!depositSession ? (
          <Form form={depositForm} layout="vertical" onFinish={handleDepositSubmit} requiredMark={false}>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 14 }}
              title={`Số tiền cọc giữ phòng: ${formatVND(depositAmount)}`}
              description="Sau khi thanh toán qua VietQR thành công, hệ thống tự động giữ phòng và mở bước lập hợp đồng thuê."
            />
            <Row gutter={12}>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="guestName"
                  label="Họ và tên người thuê"
                  rules={[{ required: true, message: 'Vui lòng nhập họ và tên!' }]}
                >
                  <Input size="large" placeholder="Nguyễn Văn A" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item
                  name="guestPhone"
                  label="Số điện thoại"
                  rules={[
                    { required: true, message: 'Vui lòng nhập số điện thoại!' },
                    VN_PHONE_RULE,
                  ]}
                >
                  <Input size="large" inputMode="numeric" placeholder="0912345678" />
                </Form.Item>
              </Col>
              <Col xs={24} sm={12}>
                <Form.Item name="moveInDate" label="Ngày dự kiến dọn vào ở">
                  <DatePicker
                    size="large"
                    format="DD/MM/YYYY"
                    placeholder="Chọn ngày dự kiến dọn vào"
                    disabledDate={(d) => d && d.isBefore(dayjs().startOf('day'))}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
              {!loggedIn ? (
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="password"
                    label="Mật khẩu tài khoản (tùy chọn)"
                    rules={[{ min: 6, message: 'Mật khẩu phải có ít nhất 6 ký tự!' }]}
                  >
                    <Input.Password size="large" placeholder="Tối thiểu 6 ký tự (hoặc để trống)" />
                  </Form.Item>
                </Col>
              ) : (
                <Col xs={24} sm={12}>
                  <Form.Item name="note" label="Ghi chú thêm">
                    <Input size="large" placeholder="Thông tin bổ sung cho chủ nhà (nếu có)" />
                  </Form.Item>
                </Col>
              )}
              {!loggedIn && (
                <Col xs={24}>
                  <Form.Item name="note" label="Ghi chú thêm">
                    <Input.TextArea rows={2} placeholder="Thông tin bổ sung cho chủ nhà (nếu có)" />
                  </Form.Item>
                </Col>
              )}
            </Row>
            <Button
              type="primary"
              htmlType="submit"
              block
              size="large"
              className="public-btn-touch"
              loading={depositSubmitting}
            >
              Tạo mã QR đặt cọc giữ phòng
            </Button>
          </Form>
        ) : isDepositConflict ? (
          <div>
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 14 }}
              message="Giao dịch xảy ra trùng giữ chỗ (deposit_conflict)"
              description="Phòng vừa được giữ chỗ bởi giao dịch khác trước đó. Tiền cọc bạn đã chuyển đã được ghi nhận ở trạng thái chờ đối soát & hoàn trả."
            />
            <Result
              status="warning"
              title="Phòng đã được giữ chỗ trước đó"
              subTitle={`Đơn đặt cọc #${depositSession.booking.id} đang chờ chủ nhà / quản trị viên đối soát hoàn tiền.`}
              extra={[
                <Button key="rooms" type="primary" className="public-btn-touch" onClick={() => navigate('/rooms')}>
                  Tìm phòng trống khác
                </Button>,
                <Button key="close" className="public-btn-touch" onClick={() => setDepositOpen(false)}>
                  Đóng
                </Button>,
              ]}
            />
          </div>
        ) : isDepositPaid ? (
          <div>
            {requiresLoginNotice && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 14 }}
                message="Số điện thoại đã có tài khoản HomeSync"
                description={
                  <span>
                    Vui lòng{' '}
                    <Link to="/login" style={{ fontWeight: 600 }}>
                      đăng nhập ngay
                    </Link>{' '}
                    bằng SĐT và mật khẩu hiện có để theo dõi &amp; ký hợp đồng.
                  </span>
                }
              />
            )}
            {generatedPasswordAlert}
            <Result
              status="success"
              icon={<CheckCircle2 size={56} color="#0F766E" />}
              title="Đã nhận tiền cọc & Giữ phòng thành công!"
              subTitle={`Phòng ${room.roomNumber} đã được giữ chỗ cho bạn (Mã đơn #${depositSession.booking.id}). Chủ nhà sẽ tạo hợp đồng để bạn ký trực tuyến.`}
              extra={[
                <Button
                  key="contract"
                  type="primary"
                  className="public-btn-touch"
                  onClick={() => navigate(requiresLoginNotice && !loggedIn ? '/login' : '/tenant/contract')}
                >
                  {requiresLoginNotice && !loggedIn ? 'Đăng nhập & Ký hợp đồng' : 'Theo dõi & Ký hợp đồng'}
                </Button>,
                <Button key="close" className="public-btn-touch" onClick={() => setDepositOpen(false)}>
                  Đóng
                </Button>,
              ]}
            />
          </div>
        ) : (
          <div className="sepay-qr-card">
            {requiresLoginNotice && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 12, textAlign: 'left' }}
                message="Số điện thoại đã có tài khoản HomeSync"
                description={
                  <span>
                    Bạn có thể quét QR thanh toán ngay bên dưới, sau đó{' '}
                    <Link to="/login" style={{ fontWeight: 600 }}>
                      đăng nhập
                    </Link>{' '}
                    bằng SĐT hiện có để ký hợp đồng.
                  </span>
                }
              />
            )}
            {generatedPasswordAlert}
            <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#0f172a', marginBottom: 6 }}>
              Quét mã VietQR để đặt cọc {formatVND(depositSession.payment?.amount || depositAmount)}
            </div>
            <div style={{ fontSize: '0.85rem', color: '#475569', marginBottom: 14 }}>
              Hệ thống tự động kiểm tra giao dịch mỗi 3 giây và khóa giữ phòng tạm thời trong 15 phút trong lúc chờ chuyển khoản.
            </div>

            {depositSession.payment?.qrCodeUrl && (
              <img
                src={depositSession.payment.qrCodeUrl}
                alt="Mã QR chuyển khoản đặt cọc VietQR"
                className="sepay-qr-image"
              />
            )}

            <div className="sepay-transfer-meta">
              <div>
                <strong>Ngân hàng:</strong> {depositSession.payment?.bankId || 'MB'} — {depositSession.payment?.bankName || 'HomeSync'}
              </div>
              <div>
                <strong>Số tài khoản:</strong> {depositSession.payment?.bankAccount}
              </div>
              <div>
                <strong>Số tiền:</strong> {formatVND(depositSession.payment?.amount || depositAmount)}
              </div>
              <div>
                <strong>Nội dung chuyển khoản bắt buộc:</strong>{' '}
                <span className="sepay-transfer-code" data-testid="transfer-code">
                  {depositSession.payment?.transferCode || depositSession.booking?.transferCode}
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
              <Button
                type="primary"
                block
                className="public-btn-touch"
                loading={markingTransfer}
                disabled={reportedTransfer || depositLiveStatus?.paymentStatus === 'pending'}
                onClick={handleMarkTransferred}
              >
                {reportedTransfer || depositLiveStatus?.paymentStatus === 'pending'
                  ? 'Đã báo chuyển khoản — Đang chờ xác nhận'
                  : 'Tôi đã chuyển khoản'}
              </Button>
              <Button
                block
                className="public-btn-touch"
                onClick={() => navigate('/tenant/contract')}
              >
                Theo dõi lịch hẹn &amp; Ký hợp đồng
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default PublicRoomDetail;
