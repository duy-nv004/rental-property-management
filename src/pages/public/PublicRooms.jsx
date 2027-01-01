import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Input, Select, Cascader, Popover, Slider, Empty, Spin, Pagination, Result, message } from 'antd';
import {
  Building2,
  MapPin,
  Search,
  Maximize2,
  Users,
  RotateCcw,
  LogIn,
  UserPlus,
  LayoutDashboard,
  ArrowRight,
  LogOut,
} from 'lucide-react';
import publicService from '../../services/publicService';
import axiosInstance from '../../utils/axios';
import { performLogout } from '../../utils/authSession';
import {
  ROOM_AMENITY_OPTIONS,
  DEFAULT_VN_LOCATIONS,
  normalizeText,
  canonicalCityName,
  buildRoomImageUrl,
  formatVND,
  filterAndSortPublicRooms,
  extractLocationOptions,
  mergeLocationOptions,
} from '../../utils/publicRooms';
import '../../styles/public.css';

export const ROOM_PLACEHOLDER_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" fill="none">
      <rect width="800" height="500" fill="#F1F5F9"/>
      <rect x="60" y="60" width="680" height="380" rx="20" fill="#E2E8F0"/>
      <path d="M180 340L320 205L430 305L515 235L620 340H180Z" fill="#0F766E" fill-opacity="0.22"/>
      <circle cx="290" cy="175" r="34" fill="#0F766E" fill-opacity="0.35"/>
      <text x="400" y="395" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="600" fill="#475569">HomeSync · Phòng cho thuê</text>
    </svg>`
  );

const PRICE_MIN = 0;
const PRICE_MAX = 20000000;
const PRICE_STEP = 500000;

const AREA_MIN = 0;
const AREA_MAX = 100;
const AREA_STEP = 5;

const clamp = (val, min, max) => Math.min(max, Math.max(min, val));

const toPriceBoundsTuple = (minPrice, maxPrice) => {
  const hasMin = minPrice !== undefined && minPrice !== null && minPrice !== '';
  const hasMax = maxPrice !== undefined && maxPrice !== null && maxPrice !== '';
  if (!hasMin && !hasMax) return null;
  const min = hasMin ? clamp(Number(minPrice), PRICE_MIN, PRICE_MAX) : PRICE_MIN;
  const max = hasMax ? clamp(Number(maxPrice), PRICE_MIN, PRICE_MAX) : PRICE_MAX;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo === PRICE_MIN && hi === PRICE_MAX ? null : [lo, hi];
};

const toAreaBoundsTuple = (minArea, maxArea) => {
  const hasMin = minArea !== undefined && minArea !== null && minArea !== '';
  const hasMax = maxArea !== undefined && maxArea !== null && maxArea !== '';
  if (!hasMin && !hasMax) return null;
  const min = hasMin ? clamp(Number(minArea), AREA_MIN, AREA_MAX) : AREA_MIN;
  const max = hasMax ? clamp(Number(maxArea), AREA_MIN, AREA_MAX) : AREA_MAX;
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo === AREA_MIN && hi === AREA_MAX ? null : [lo, hi];
};

const formatPriceRangeInput = (range) => {
  if (!Array.isArray(range)) return '';
  const [min, max] = range;
  const maxLabel = max >= PRICE_MAX ? `${formatVND(PRICE_MAX)}+` : formatVND(max);
  return `${formatVND(min)} - ${maxLabel}`;
};

const formatAreaRangeInput = (range) => {
  if (!Array.isArray(range)) return '';
  const [min, max] = range;
  const maxLabel = max >= AREA_MAX ? `${AREA_MAX}+ m²` : `${max} m²`;
  return `${min} m² - ${maxLabel}`;
};

const NEAR_ME_QUERY_RE = /vị\s*trí\s*(của\s*tôi|hiện\s*tại)|gần\s*(đây|tôi)|quanh\s*(đây|tôi)/i;

const getBrowserCoordsIfNeeded = (query) =>
  new Promise((resolve) => {
    if (!NEAR_ME_QUERY_RE.test(String(query || '')) || !navigator?.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 3500, maximumAge: 60000 }
    );
  });

const PublicRooms = () => {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [locations, setLocations] = useState(DEFAULT_VN_LOCATIONS);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);

  // Bộ lọc tìm kiếm & vị trí
  const [city, setCity] = useState(undefined);
  const [district, setDistrict] = useState(undefined);
  const [ward, setWard] = useState(undefined);
  const [searchInput, setSearchInput] = useState('');
  const [searchText, setSearchText] = useState('');
  const [priceRange, setPriceRange] = useState(null);
  const [areaRange, setAreaRange] = useState(null);
  const [pricePopoverOpen, setPricePopoverOpen] = useState(false);
  const [areaPopoverOpen, setAreaPopoverOpen] = useState(false);
  const [capacity, setCapacity] = useState(undefined);
  const [selectedAmenities, setSelectedAmenities] = useState([]);
  const [sort, setSort] = useState('newest');
  const [geoContext, setGeoContext] = useState(null);
  const [page, setPage] = useState(1);
  const [totalRooms, setTotalRooms] = useState(0);
  const [fetchError, setFetchError] = useState(null);
  const pageSize = 24;

  const accessToken = localStorage.getItem('accessToken');
  const role = localStorage.getItem('role');

  const handleLogout = async () => {
    await performLogout(axiosInstance, () => navigate('/login'));
  };

  const dashboardPath =
    role === 'landlord'
      ? '/landlord/dashboard'
      : role === 'admin'
        ? '/admin/dashboard'
        : '/tenant/dashboard';

  const activePriceBounds = useMemo(() => {
    if (!Array.isArray(priceRange)) return {};
    return {
      minPrice: priceRange[0] > PRICE_MIN ? String(priceRange[0]) : undefined,
      maxPrice: priceRange[1] < PRICE_MAX ? String(priceRange[1]) : undefined,
    };
  }, [priceRange]);

  const activeAreaBounds = useMemo(() => {
    if (!Array.isArray(areaRange)) return {};
    return {
      minArea: areaRange[0] > AREA_MIN ? String(areaRange[0]) : undefined,
      maxArea: areaRange[1] < AREA_MAX ? String(areaRange[1]) : undefined,
    };
  }, [areaRange]);

  const fetchLocations = useCallback(async () => {
    try {
      const res = await publicService.getLocations();
      if (res && Array.isArray(res.cities)) {
        setLocations(mergeLocationOptions(DEFAULT_VN_LOCATIONS, res));
      }
    } catch {
      // Giữ danh mục mặc định nếu endpoint locations lỗi; sẽ bổ sung thêm từ danh sách phòng
    }
  }, []);

  const fetchRooms = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const params = { page, limit: pageSize, sort };
      if (city) params.city = city;
      if (district) params.district = district;
      if (ward) params.ward = ward;
      if (searchText.trim()) params.search = searchText.trim();
      if (activePriceBounds.minPrice) params.minPrice = activePriceBounds.minPrice;
      if (activePriceBounds.maxPrice) params.maxPrice = activePriceBounds.maxPrice;
      if (activeAreaBounds.minArea) params.minArea = activeAreaBounds.minArea;
      if (activeAreaBounds.maxArea) params.maxArea = activeAreaBounds.maxArea;
      if (capacity) params.capacity = capacity;
      if (selectedAmenities.length > 0) params.amenity = selectedAmenities.join(',');
      if (geoContext) {
        params.lat = geoContext.lat;
        params.lng = geoContext.lng;
        if (geoContext.radiusKm) params.radiusKm = geoContext.radiusKm;
        params.sort = 'nearest';
      }

      const res = await publicService.getRooms(params);
      const fetched = Array.isArray(res?.rooms) ? res.rooms : Array.isArray(res) ? res : [];
      setRooms(fetched);
      setTotalRooms(Number(res?.total ?? fetched.length));

      const fromRooms = extractLocationOptions(fetched);
      if (fromRooms.cities.length > 0) {
        setLocations((prev) => mergeLocationOptions(DEFAULT_VN_LOCATIONS, prev, fromRooms));
      }
    } catch (err) {
      console.error('Lỗi tải danh sách phòng công khai:', err);
      setFetchError('Không thể tải danh sách phòng lúc này. Vui lòng thử lại.');
      message.error('Không thể tải danh sách phòng lúc này.');
    } finally {
      setLoading(false);
    }
  }, [city, district, ward, searchText, activePriceBounds, activeAreaBounds, capacity, selectedAmenities, geoContext, sort, page]);

  useEffect(() => {
    setPage(1);
  }, [city, district, ward, searchText, priceRange, areaRange, capacity, selectedAmenities, geoContext, sort]);

  useEffect(() => {
    fetchLocations();
  }, [fetchLocations]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchRooms();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchRooms]);

  // Xây dựng cây khu vực phân cấp: Tỉnh/Thành phố -> Quận/Huyện -> Phường/Xã
  const areaCascaderOptions = useMemo(() => {
    const sortVi = (arr) => [...arr].sort((a, b) => a.localeCompare(b, 'vi'));
    const districtsByCity = locations.districtsByCity || {};
    const wardsByDistrict = locations.wardsByDistrict || {};

    return (locations.cities || []).map((c) => {
      const cityCanon = canonicalCityName(c);
      const directDistricts = districtsByCity[c] || [];
      const aliasDistricts = Object.entries(districtsByCity)
        .filter(([k]) => canonicalCityName(k) === cityCanon)
        .flatMap(([, ds]) => ds);
      const mergedDistricts = sortVi(Array.from(new Set([...directDistricts, ...aliasDistricts])));

      return {
        label: c,
        value: c,
        children: mergedDistricts.map((d) => {
          const directWards = wardsByDistrict[`${c}|${d}`] || [];
          const aliasWards = Object.entries(wardsByDistrict)
            .filter(([k]) => {
              const [kCity, kDist] = k.split('|');
              return canonicalCityName(kCity) === cityCanon && kDist === d;
            })
            .flatMap(([, ws]) => ws);
          const mergedWards = sortVi(Array.from(new Set([...directWards, ...aliasWards])));

          return {
            label: d,
            value: d,
            ...(mergedWards.length > 0
              ? {
                  children: mergedWards.map((w) => ({
                    label: w,
                    value: w,
                  })),
                }
              : {}),
          };
        }),
      };
    });
  }, [locations]);

  const areaCascaderValue = useMemo(() => {
    if (!city) return undefined;
    const arr = [city];
    if (district) arr.push(district);
    if (district && ward) arr.push(ward);
    return arr;
  }, [city, district, ward]);

  const displayedRooms = useMemo(
    () =>
      filterAndSortPublicRooms(rooms, {
        city,
        district,
        ward,
        search: searchText,
        minPrice: activePriceBounds.minPrice,
        maxPrice: activePriceBounds.maxPrice,
        minArea: activeAreaBounds.minArea,
        maxArea: activeAreaBounds.maxArea,
        capacity,
        amenities: selectedAmenities,
        userLat: geoContext?.lat,
        userLng: geoContext?.lng,
        radiusKm: geoContext?.radiusKm,
        sort: geoContext ? 'nearest' : sort,
      }),
    [rooms, city, district, ward, searchText, activePriceBounds, activeAreaBounds, capacity, selectedAmenities, geoContext, sort]
  );

  const handleResetFilters = () => {
    setCity(undefined);
    setDistrict(undefined);
    setWard(undefined);
    setSearchInput('');
    setSearchText('');
    setPriceRange(null);
    setAreaRange(null);
    setCapacity(undefined);
    setSelectedAmenities([]);
    setGeoContext(null);
    setSort('newest');
  };

  const handleUnifiedSearch = async (e) => {
    if (e) e.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      setSearchText('');
      setGeoContext(null);
      return;
    }

    setSearching(true);
    setFetchError(null);
    try {
      const coords = await getBrowserCoordsIfNeeded(q);
      const res = await publicService.aiSearchRooms({
        query: q,
        page: 1,
        limit: pageSize,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      });
      const f = res?.appliedFilters || {};
      setCity(f.city || undefined);
      setDistrict(f.district || undefined);
      setWard(f.ward || undefined);
      setPriceRange(toPriceBoundsTuple(f.minPrice, f.maxPrice));
      setAreaRange(toAreaBoundsTuple(f.minArea, f.maxArea));
      setCapacity(f.capacity ? String(f.capacity) : undefined);
      setSelectedAmenities(Array.isArray(f.amenities) ? f.amenities : []);
      setSearchText(f.search || '');
      setGeoContext(res?.geoContext || null);
      setSort(f.sort && f.sort !== 'nearest' ? f.sort : 'newest');
      setPage(1);
      if (Array.isArray(res?.data)) {
        setRooms(res.data);
        setTotalRooms(res.pagination?.total ?? res.data.length);
      }
    } catch {
      // Fallback âm thầm sang tìm kiếm từ khóa thông thường
      setGeoContext(null);
      setSearchText(q);
      setPage(1);
    } finally {
      setSearching(false);
    }
  };

  const hasActiveFilters = Boolean(
    city ||
      district ||
      ward ||
      searchInput.trim() ||
      searchText ||
      priceRange ||
      areaRange ||
      capacity ||
      selectedAmenities.length ||
      geoContext ||
      sort !== 'newest'
  );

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

          <nav className="public-header-actions" aria-label="Điều hướng chính">
            {accessToken ? (
              <>
                <Button
                  type="primary"
                  className="public-btn-touch"
                  icon={<LayoutDashboard size={16} aria-hidden="true" />}
                  onClick={() => navigate(dashboardPath)}
                >
                  {role === 'tenant' ? 'Hợp đồng & Lịch hẹn' : 'Trang quản lý'}
                </Button>
                <Button
                  className="public-btn-touch"
                  icon={<LogOut size={16} aria-hidden="true" />}
                  onClick={handleLogout}
                >
                  Đăng xuất
                </Button>
              </>
            ) : (
              <>
                <Button
                  className="public-btn-touch"
                  icon={<LogIn size={16} aria-hidden="true" />}
                  onClick={() => navigate('/login')}
                >
                  Đăng nhập
                </Button>
                <Button
                  type="primary"
                  className="public-btn-touch"
                  icon={<UserPlus size={16} aria-hidden="true" />}
                  onClick={() => navigate('/register?role=tenant')}
                >
                  Đăng ký
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <section className="public-hero">
        <div className="public-container">
          <div className="public-hero-compact-head">
            <h1 className="public-hero-title">Tìm phòng trọ &amp; căn hộ phù hợp</h1>
          </div>

          <div className="public-search-panel">
            <form onSubmit={handleUnifiedSearch} className="public-search-row">
              <Input
                id="filter-keyword"
                data-testid="unified-search-input"
                aria-label="Tìm theo tên đường, tòa nhà hoặc mô tả nhu cầu"
                size="large"
                allowClear
                style={{ flex: '1 1 280px' }}
                prefix={<Search size={16} color="#64748b" aria-hidden="true" />}
                placeholder="Tìm tên đường, tòa nhà hoặc mô tả nhu cầu (VD: phòng Cầu Giấy dưới 4 triệu)..."
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  if (!val.trim()) {
                    setSearchText('');
                    setGeoContext(null);
                  }
                }}
              />
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                loading={searching}
                data-testid="unified-search-submit"
                className="public-btn-touch"
                icon={<Search size={16} aria-hidden="true" />}
              >
                Tìm kiếm
              </Button>
              {hasActiveFilters && (
                <Button
                  data-testid="btn-reset-filters"
                  size="large"
                  className="public-btn-touch"
                  icon={<RotateCcw size={15} aria-hidden="true" />}
                  onClick={handleResetFilters}
                >
                  Đặt lại
                </Button>
              )}
            </form>

            <div className="public-filters-grid">
              <Cascader
                id="filter-area-location"
                data-testid="filter-area-location"
                aria-label="Khu vực (Tỉnh / Thành phố, Quận / Huyện)"
                size="large"
                style={{ width: '100%' }}
                placeholder="Khu vực"
                allowClear
                changeOnSelect
                expandTrigger="click"
                showSearch={{
                  filter: (inputValue, path) =>
                    path.some((option) =>
                      normalizeText(option?.label ?? '').includes(normalizeText(inputValue))
                    ),
                }}
                notFoundContent="Không tìm thấy khu vực phù hợp"
                options={areaCascaderOptions}
                value={areaCascaderValue}
                onChange={(val) => {
                  const [nextCity, nextDistrict, nextWard] = val || [];
                  setCity(nextCity || undefined);
                  setDistrict(nextDistrict || undefined);
                  setWard(nextWard || undefined);
                }}
              />

              <Popover
                trigger="click"
                placement="bottomLeft"
                open={pricePopoverOpen}
                onOpenChange={setPricePopoverOpen}
                content={
                  <div className="public-range-popover">
                    <div className="public-range-popover-head">
                      <span>Khoảng giá thuê</span>
                      {priceRange && (
                        <button
                          type="button"
                          className="public-range-reset-btn"
                          onClick={() => setPriceRange(null)}
                        >
                          Đặt lại
                        </button>
                      )}
                    </div>
                    <Slider
                      range
                      min={PRICE_MIN}
                      max={PRICE_MAX}
                      step={PRICE_STEP}
                      value={priceRange || [PRICE_MIN, PRICE_MAX]}
                      tooltip={{ formatter: (v) => (v >= PRICE_MAX ? `${formatVND(PRICE_MAX)}+` : formatVND(v)) }}
                      onChange={(val) => {
                        const [lo, hi] = val;
                        setPriceRange(lo === PRICE_MIN && hi === PRICE_MAX ? null : [lo, hi]);
                      }}
                    />
                    <div className="public-range-popover-values">
                      <span>{formatVND(priceRange ? priceRange[0] : PRICE_MIN)}</span>
                      <span>
                        {(priceRange ? priceRange[1] : PRICE_MAX) >= PRICE_MAX
                          ? `${formatVND(PRICE_MAX)}+`
                          : formatVND(priceRange[1])}
                      </span>
                    </div>
                  </div>
                }
              >
                <Input
                  id="filter-price-range"
                  data-testid="filter-price-range"
                  aria-label="Khoảng giá"
                  size="large"
                  readOnly
                  allowClear
                  className="public-range-input"
                  placeholder="Khoảng giá"
                  value={formatPriceRangeInput(priceRange)}
                  onChange={(e) => {
                    if (!e.target.value) setPriceRange(null);
                  }}
                />
              </Popover>

              <Select
                id="filter-capacity"
                data-testid="filter-capacity"
                aria-label="Sức chứa"
                size="large"
                style={{ width: '100%' }}
                allowClear
                placeholder="Sức chứa"
                value={capacity}
                onChange={setCapacity}
                options={[
                  { label: 'Từ 1 người', value: '1' },
                  { label: 'Từ 2 người', value: '2' },
                  { label: 'Từ 3 người trở lên', value: '3' },
                ]}
              />

              <Popover
                trigger="click"
                placement="bottomLeft"
                open={areaPopoverOpen}
                onOpenChange={setAreaPopoverOpen}
                content={
                  <div className="public-range-popover">
                    <div className="public-range-popover-head">
                      <span>Khoảng diện tích</span>
                      {areaRange && (
                        <button
                          type="button"
                          className="public-range-reset-btn"
                          onClick={() => setAreaRange(null)}
                        >
                          Đặt lại
                        </button>
                      )}
                    </div>
                    <Slider
                      range
                      min={AREA_MIN}
                      max={AREA_MAX}
                      step={AREA_STEP}
                      value={areaRange || [AREA_MIN, AREA_MAX]}
                      tooltip={{ formatter: (v) => (v >= AREA_MAX ? `${AREA_MAX}+ m²` : `${v} m²`) }}
                      onChange={(val) => {
                        const [lo, hi] = val;
                        setAreaRange(lo === AREA_MIN && hi === AREA_MAX ? null : [lo, hi]);
                      }}
                    />
                    <div className="public-range-popover-values">
                      <span>{areaRange ? areaRange[0] : AREA_MIN} m²</span>
                      <span>
                        {(areaRange ? areaRange[1] : AREA_MAX) >= AREA_MAX
                          ? `${AREA_MAX}+ m²`
                          : `${areaRange[1]} m²`}
                      </span>
                    </div>
                  </div>
                }
              >
                <Input
                  id="filter-area-range"
                  data-testid="filter-area-range"
                  aria-label="Khoảng diện tích"
                  size="large"
                  readOnly
                  allowClear
                  className="public-range-input"
                  placeholder="Khoảng diện tích"
                  value={formatAreaRangeInput(areaRange)}
                  onChange={(e) => {
                    if (!e.target.value) setAreaRange(null);
                  }}
                />
              </Popover>

              <Select
                id="filter-amenities"
                data-testid="filter-amenities"
                aria-label="Tiện ích phòng"
                mode="multiple"
                size="large"
                style={{ width: '100%' }}
                allowClear
                maxTagCount="responsive"
                placeholder="Tiện ích"
                value={selectedAmenities}
                onChange={setSelectedAmenities}
                options={ROOM_AMENITY_OPTIONS.map((a) => ({ label: a, value: a }))}
              />
            </div>
          </div>
        </div>
      </section>

      <main className="public-container">
        <div className="public-results-toolbar">
          <div className="public-results-count">
            Tìm thấy <strong>{totalRooms}</strong> phòng trống sẵn sàng cho thuê
          </div>
          <div className="public-results-sort">
            <Select
              id="filter-sort"
              data-testid="filter-sort"
              aria-label="Sắp xếp theo"
              size="middle"
              style={{ minWidth: 185 }}
              value={sort}
              onChange={setSort}
              options={[
                { label: 'Phòng mới đăng', value: 'newest' },
                { label: 'Giá thấp đến cao', value: 'price_asc' },
                { label: 'Giá cao đến thấp', value: 'price_desc' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ padding: '72px 0', textAlign: 'center' }}>
            <Spin size="large" />
            <div style={{ marginTop: 12, color: '#475569' }}>Đang tải danh sách phòng...</div>
          </div>
        ) : fetchError ? (
          <div style={{ background: '#ffffff', borderRadius: 16, padding: 32, border: '1px solid #e2e8f0', marginBottom: 48 }}>
            <Result
              status="error"
              title="Không thể tải danh sách phòng"
              subTitle={fetchError}
              extra={
                <Button type="primary" className="public-btn-touch" onClick={fetchRooms}>
                  Thử lại
                </Button>
              }
            />
          </div>
        ) : displayedRooms.length === 0 ? (
          <div style={{ background: '#ffffff', borderRadius: 16, padding: 48, border: '1px solid #e2e8f0', marginBottom: 48 }}>
            <Empty
              description="Chưa có phòng trống nào khớp với bộ lọc vị trí và tiêu chí hiện tại."
            >
              <Button type="primary" className="public-btn-touch" onClick={handleResetFilters}>
                Xem tất cả phòng trống
              </Button>
            </Empty>
          </div>
        ) : (
          <div className="public-grid">
            {displayedRooms.map((room) => {
              const b = room.building || {};
              const coverSrc =
                room.images && room.images.length > 0
                  ? buildRoomImageUrl(room.images[0])
                  : ROOM_PLACEHOLDER_SVG;
              const fullAddress = [b.address, b.ward, b.district, b.city].filter(Boolean).join(', ');
              const amenitiesList = room.amenities || [];
              const visibleAmenities = amenitiesList.slice(0, 4);
              const extraCount = amenitiesList.length - visibleAmenities.length;

              return (
                <article key={room.id} className="public-room-card" data-testid={`room-card-${room.id}`}>
                  <div className="public-room-media">
                    <img
                      src={coverSrc}
                      alt={`Phòng ${room.roomNumber} tại ${b.name || 'HomeSync'}`}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = ROOM_PLACEHOLDER_SVG;
                      }}
                    />
                    <div className="public-room-media-badges">
                      <span className="public-badge-status">Còn trống</span>
                    </div>
                  </div>

                  <div className="public-room-body">
                    <div className="public-room-price-row">
                      <span className="public-room-price">{formatVND(room.price)}/tháng</span>
                      <span className="public-room-deposit">Cọc {formatVND(room.depositAmount || room.price)}</span>
                    </div>

                    <h2 className="public-room-title">
                      Phòng {room.roomNumber} · {b.name || 'Tòa nhà HomeSync'}
                    </h2>

                    <div className="public-room-address">
                      <MapPin size={15} color="#0F766E" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                      <span>{fullAddress || 'Đang cập nhật địa chỉ'}</span>
                    </div>

                    <div className="public-room-specs">
                      <span className="public-room-spec-item">
                        <Maximize2 size={14} aria-hidden="true" />
                        {room.area || 20} m²
                      </span>
                      <span className="public-room-spec-item">
                        <Users size={14} aria-hidden="true" />
                        Tối đa {room.capacity || 2} người
                      </span>
                    </div>

                    {visibleAmenities.length > 0 && (
                      <div className="public-room-amenities">
                        {visibleAmenities.map((item) => (
                          <span key={item} className="public-amenity-tag">
                            {item}
                          </span>
                        ))}
                        {extraCount > 0 && <span className="public-amenity-tag">+{extraCount}</span>}
                      </div>
                    )}

                    <div className="public-room-footer">
                      <Button
                        type="primary"
                        block
                        className="public-btn-touch"
                        icon={<ArrowRight size={16} aria-hidden="true" />}
                        iconPlacement="end"
                        onClick={() => navigate(`/rooms/${room.id}`)}
                      >
                        Xem chi tiết &amp; Đặt phòng
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {!loading && totalRooms > pageSize && (
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 28 }}>
            <Pagination
              current={page}
              pageSize={pageSize}
              total={totalRooms}
              showSizeChanger={false}
              onChange={(nextPage) => {
                setPage(nextPage);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
};

export default PublicRooms;
