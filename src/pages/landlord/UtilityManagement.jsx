import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Table, Select, InputNumber, Input, Checkbox, Button, Space, message, Modal, Tag, Alert, Card, Tooltip, DatePicker } from 'antd';
import dayjs from 'dayjs';
import { Calculator, Save, Camera, ArrowRight, AlertTriangle, Send, Mic, Square } from 'lucide-react';
import buildingService from '../../services/buildingService';
import invoiceService from '../../services/invoiceService';
import aiService from '../../services/aiService';
import PageHeader from '../../components/admin/PageHeader';
import LiveScannerModal from '../../components/LiveScannerModal';
import useVoiceRecorder from '../../hooks/useVoiceRecorder';
import { computeMeterUsage, buildMeterSyncPayload } from '../../utils/contracts';
import { getLatestReading as getLatestReadingUtil, computeUsageAnomaly } from '../../utils/utilityAnomaly';
import { parseVoiceMeterTranscript, collectVoiceChunks } from '../../utils/voiceMeterParser';

const MeterCell = ({
  room,
  type,
  prevValue,
  unit,
  roomInput = {},
  scanning = false,
  closed = false,
  currentReading,
  currentPeriod,
  onInputChange,
  onOpenScanner,
}) => {
  const currentVal = roomInput[type];
  const resetField = type === 'electricity' ? 'electricityReset' : 'waterReset';
  const isTypeReset = Boolean(roomInput[resetField]);
  const used = computeMeterUsage(currentVal, prevValue, isTypeReset);
  const label = type === 'electricity' ? 'điện' : 'nước';
  const anomaly = computeUsageAnomaly({
    currentReadingVal: currentVal,
    roomReadings: room?.readings,
    type,
    currentPeriod,
  });

  if (closed) {
    return (
      <Space direction="vertical" size={4}>
        <Tag color="green">Đã chốt kỳ này</Tag>
        <span style={{ fontSize: 13 }}><b>{prevValue} → {currentReading ?? '?'}</b> {unit}</span>
      </Space>
    );
  }

  return (
    <Space direction="vertical" size={4} style={{ width: '100%' }}>
      <div style={{ fontSize: 12, color: '#64748B', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span>Số cũ: <b style={{ color: '#0F172A' }}>{prevValue}</b></span>
        <Checkbox
          checked={isTypeReset}
          onChange={(e) => onInputChange(room.id, resetField, e.target.checked)}
        >
          <span style={{ fontSize: 11 }}>Thay đồng hồ</span>
        </Checkbox>
      </div>
      <Space size={6}>
        <InputNumber
          min={isTypeReset ? 0 : prevValue}
          placeholder="Chỉ số mới"
          aria-label={`Chỉ số ${label} mới của phòng ${room.roomNumber}`}
          value={currentVal}
          onChange={(val) => onInputChange(room.id, type, val)}
          style={{ width: 120 }}
        />
        <Tooltip title={`Mở camera quét số ${label} trực tiếp (có chọn ảnh dự phòng)`}>
          <Button
            shape="circle"
            aria-label={`Quét số ${label} phòng ${room.roomNumber}`}
            icon={<Camera size={15} />}
            loading={scanning}
            onClick={() => onOpenScanner({ roomId: room.id, roomNumber: room.roomNumber, type, label })}
          />
        </Tooltip>
      </Space>
      <Space size={4} wrap>
        {used !== null && used >= 0 && (
          <Tag color="cyan">
            Dùng {used} {unit}
          </Tag>
        )}
        {anomaly && (
          <Tooltip title={`Tiêu thụ ${anomaly.used} ${unit}, tăng ${anomaly.percent}% so với mức trung bình (${anomaly.avg} ${unit}). Vui lòng kiểm tra lại đồng hồ hoặc xem có sự cố rò rỉ không!`}>
            <Tag color="warning" style={{ fontSize: 11, cursor: 'help', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={12} aria-hidden="true" />
              {anomaly.msg}
            </Tag>
          </Tooltip>
        )}
      </Space>
    </Space>
  );
};

const UtilityManagement = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(true);
  const [buildings, setBuildings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [selectedBuildingId, setSelectedBuildingId] = useState(null);

  // State quản lý giá trị nhập chỉ số cho từng phòng:
  // { [roomId]: { electricity, water } }
  const [readingsInput, setReadingsInput] = useState({});
  const [savingRoomId, setSavingRoomId] = useState(null);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkInvoiceLoading, setBulkInvoiceLoading] = useState(false);
  const [telegramNotifying, setTelegramNotifying] = useState(false);
  const [bulkInvoiceSummary, setBulkInvoiceSummary] = useState(null);

  const [scanningStates, setScanningStates] = useState({});
  const [scannerTarget, setScannerTarget] = useState(null);

  // Nhập chỉ số bằng giọng nói (điền nháp vào bảng để kiểm tra lại)
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceTranscribing, setVoiceTranscribing] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState(null);
  const [voiceFilledRoomIds, setVoiceFilledRoomIds] = useState(() => new Set());
  const speechRef = useRef(null);
  const latestTranscriptRef = useRef('');
  const latestInterimRef = useRef('');
  const processedFinalIndicesRef = useRef(new Set());
  const interimDebounceRef = useRef(null);

  useEffect(() => () => {
    if (interimDebounceRef.current) clearTimeout(interimDebounceRef.current);
    try {
      speechRef.current?.stop();
    } catch {}
  }, []);
  const {
    recording: audioRecording,
    supported: audioRecorderSupported,
    startRecording,
    stopRecording,
  } = useVoiceRecorder();

  // Kỳ chốt số do chủ nhà chọn. Mặc định: ngày 1-5 là chốt cho tháng trước, sau đó là tháng hiện tại.
  const [periodDate, setPeriodDate] = useState(() =>
    (dayjs().date() <= 5 ? dayjs().subtract(1, 'month') : dayjs()).startOf('month'));
  const currentMonth = periodDate.month() + 1;
  const currentYear = periodDate.year();
  // Kỳ chốt số dạng YYYY-MM, gửi kèm khi chốt số để khớp với kỳ của hóa đơn
  const currentPeriod = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;

  const fetchData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const [buildingsData, roomsData] = await Promise.all([
        buildingService.getBuildings(),
        buildingService.getRooms()
      ]);
      setBuildings(buildingsData);
      setRooms(roomsData);

      if (location.state?.buildingId) {
        setSelectedBuildingId(location.state.buildingId);
      } else if (buildingsData.length > 0) {
        setSelectedBuildingId((prev) => prev ?? buildingsData[0].id);
      }
    } catch (err) {
      console.error('Error fetching utility data:', err);
      if (!isSilent) message.error('Không thể tải danh sách dữ liệu.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [location.state]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => {
      fetchData(true);
    }, 15000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchData(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
    };
  }, [fetchData]);

  // Lấy chỉ số cũ = bản ghi của kỳ gần nhất TRƯỚC kỳ hiện tại, giống cách backend tính hóa đơn.
  const getLatestReading = (roomReadings, type) => getLatestReadingUtil(roomReadings, type, currentPeriod);

  // Kiểm tra bất thường tiêu thụ so với trung bình các kỳ trước (Mục 7)
  const checkUsageAnomaly = (room, type, currentReadingVal) => {
    return computeUsageAnomaly({
      currentReadingVal,
      roomReadings: room?.readings,
      type,
      currentPeriod
    });
  };

  // Phòng đã xuất hóa đơn kỳ này thì coi là đã chốt: hiện số cũ -> số mới, không cho chốt lại
  const isClosed = (room) => (room.invoices || []).some(i => Number(i.month) === currentMonth && Number(i.year) === currentYear);
  const getCurrentReading = (roomReadings, type) =>
    (roomReadings || []).find(r => r.type === type && r.period === currentPeriod)?.readingValue;

  // Cập nhật giá trị nhập vào ô Input của từng phòng
  const handleInputChange = (roomId, field, value) => {
    setReadingsInput(prev => ({
      ...prev,
      [roomId]: {
        ...prev[roomId],
        [field]: value
      }
    }));
    setVoiceFilledRoomIds((prev) => {
      if (!prev.has(roomId)) return prev;
      const next = new Set(prev);
      next.delete(roomId);
      return next;
    });
  };

  const handleMeterUpload = async (roomId, type, file, opts = {}) => {
    const stateKey = `${roomId}-${type}`;
    setScanningStates(prev => ({ ...prev, [stateKey]: true }));
    const formData = new FormData();
    formData.append('meterImage', file);

    try {
      const res = await aiService.readMeter(formData);
      if (res && res.readingValue !== undefined) {
        const val = res.readingValue;
        handleInputChange(roomId, type, val);
        message.success(`AI quét chỉ số ${type === 'electricity' ? 'Điện' : 'Nước'} thành công: ${val}`);
        return { ok: true };
      }
      if (!opts.isAuto) {
        message.warning('AI không tìm thấy chỉ số phù hợp, vui lòng nhập thủ công.');
      }
      return { ok: false, status: 422 };
    } catch (err) {
      const status = err?.response?.status || 500;
      console.error('Meter scan error:', err);
      if (!opts.isAuto || status === 403 || status === 429) {
        message.error(err.response?.data?.message || 'Có lỗi xảy ra khi quét chỉ số đồng hồ.');
      }
      return { ok: false, status };
    } finally {
      setScanningStates(prev => ({ ...prev, [stateKey]: false }));
    }
  };

  const validateRoomInput = (room, input) => {
    const elecVal = input?.electricity;
    const waterVal = input?.water;
    if (elecVal === undefined || elecVal === null || waterVal === undefined || waterVal === null) {
      return `Vui lòng nhập cả số điện và nước cho Phòng ${room.roomNumber}!`;
    }
    const prevElec = getLatestReading(room.readings, 'electricity');
    const prevWater = getLatestReading(room.readings, 'water');

    if (elecVal < prevElec && !input?.electricityReset) {
      return `Phòng ${room.roomNumber}: Chỉ số ĐIỆN mới (${elecVal}) không được nhỏ hơn chỉ số cũ (${prevElec})! Nếu thay đồng hồ, hãy tích "Thay đồng hồ".`;
    }
    if (waterVal < prevWater && !input?.waterReset) {
      return `Phòng ${room.roomNumber}: Chỉ số NƯỚC mới (${waterVal}) không được nhỏ hơn chỉ số cũ (${prevWater})! Nếu thay đồng hồ, hãy tích "Thay đồng hồ".`;
    }
    return null;
  };

  const proceedSave = async (room, input) => {
    setSavingRoomId(room.id);
    try {
      // B1: Ghi số điện nước (kèm cờ thay đồng hồ nếu có - T2.4)
      await buildingService.syncMeterReadings(
        buildMeterSyncPayload(room.id, input, currentPeriod)
      );

      // B2: Tạo hóa đơn tháng
      await invoiceService.generateInvoice({
        roomId: room.id,
        month: currentMonth,
        year: currentYear
      });

      message.success(`Đã xuất hóa đơn phòng ${room.roomNumber} và gửi Telegram cho khách thuê!`);

      await fetchData();
    } catch (err) {
      console.error(err);
      const errMsg = err.response?.data?.message || `Lỗi chốt số hóa đơn phòng ${room.roomNumber}.`;
      message.error(errMsg);
    } finally {
      setSavingRoomId(null);
    }
  };

  // 1. Chốt số & Xuất Hóa Đơn cho Từng Phòng
  const handleSaveAndGenerateInvoice = async (room) => {
    const input = readingsInput[room.id];
    const validationErr = validateRoomInput(room, input);
    if (validationErr) {
      message.error(validationErr);
      return;
    }

    const elecAnomaly = checkUsageAnomaly(room, 'electricity', input?.electricity);
    const waterAnomaly = checkUsageAnomaly(room, 'water', input?.water);
    if (elecAnomaly || waterAnomaly) {
      Modal.confirm({
        title: `Cảnh báo chỉ số tăng vọt - Phòng ${room.roomNumber}`,
        content: `Chỉ số tiêu thụ kỳ này tăng đột biến: ${elecAnomaly ? `Điện tăng ${elecAnomaly.percent}%. ` : ''}${waterAnomaly ? `Nước tăng ${waterAnomaly.percent}%. ` : ''}Bạn có chắc chắn chỉ số đã chính xác và muốn tiếp tục xuất hóa đơn?`,
        okText: 'Tiếp tục xuất HĐ',
        cancelText: 'Kiểm tra lại',
        onOk: () => proceedSave(room, input)
      });
      return;
    }

    await proceedSave(room, input);
  };

  // 2. Chốt số & Xuất Hóa Đơn Hàng loạt (Toàn bộ tòa nhà)
  const handleBulkGenerate = async () => {
    const activeRooms = rooms.filter(r => r.buildingId === selectedBuildingId && r.status === 'occupied' && !isClosed(r));

    const roomsToProcess = activeRooms.filter(r => {
      const input = readingsInput[r.id];
      return input?.electricity !== undefined && input?.electricity !== null &&
             input?.water !== undefined && input?.water !== null;
    });

    if (roomsToProcess.length === 0) {
      message.warning('Không có phòng nào được nhập chỉ số mới để chốt số!');
      return;
    }

    for (const room of roomsToProcess) {
      const validationErr = validateRoomInput(room, readingsInput[room.id]);
      if (validationErr) {
        message.error(validationErr);
        return;
      }
    }

    setBulkSaving(true);
    let successCount = 0;
    const failed = [];

    for (const room of roomsToProcess) {
      const input = readingsInput[room.id];
      try {
        await buildingService.syncMeterReadings(
          buildMeterSyncPayload(room.id, input, currentPeriod)
        );
        await invoiceService.generateInvoice({
          roomId: room.id,
          month: currentMonth,
          year: currentYear
        });
        successCount++;
      } catch (err) {
        console.error(`Lỗi chốt số phòng ${room.roomNumber}:`, err);
        failed.push({
          room: room.roomNumber,
          message: err.response?.data?.message || 'Lỗi không xác định'
        });
      }
    }

    try {
      if (failed.length === 0) {
        message.success(`Đã chốt số & xuất hóa đơn cho ${successCount} phòng!`);
        setReadingsInput({});
      } else if (successCount === 0) {
        message.error(`Không chốt được phòng nào. ${failed[0].room}: ${failed[0].message}`);
      } else {
        message.warning(
          `Đã xử lý ${successCount}/${roomsToProcess.length} phòng. ` +
          `Chưa xong: ${failed.map(f => `P.${f.room} (${f.message})`).join('; ')}`
        );
        const failedRooms = roomsToProcess
          .filter(r => failed.some(f => f.room === r.roomNumber))
          .map(r => r.id);
        setReadingsInput(prev => {
          const kept = {};
          failedRooms.forEach(id => { if (prev[id]) kept[id] = prev[id]; });
          return kept;
        });
      }
      await fetchData();
    } finally {
      setBulkSaving(false);
    }
  };

  const handleBulkGenerateInvoices = async () => {
    if (!selectedBuildingId) {
      message.warning('Vui lòng chọn tòa nhà trước khi xuất hóa đơn hàng loạt.');
      return;
    }
    setBulkInvoiceLoading(true);
    try {
      const res = await invoiceService.generateBulkInvoices({
        buildingId: selectedBuildingId,
        month: currentMonth,
        year: currentYear,
      });
      setBulkInvoiceSummary(res);
      const summary = res?.summary || {};
      if ((summary.createdCount || 0) > 0) {
        message.success(res?.message || `Đã xuất ${summary.createdCount} hóa đơn cho tháng ${currentMonth}/${currentYear}!`);
      } else {
        message.info(res?.message || 'Không có hóa đơn mới nào cần xuất trong kỳ này.');
      }
      await fetchData();
    } catch (err) {
      message.error(err.response?.data?.message || 'Không thể xuất hóa đơn hàng loạt.');
    } finally {
      setBulkInvoiceLoading(false);
    }
  };

  const formatVND = (value) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value || 0);

  // Danh sách phòng đang thuê của tòa nhà được chọn
  const filteredRooms = rooms.filter(r => r.buildingId === selectedBuildingId && r.status === 'occupied');

  const isVoiceActive = voiceListening || audioRecording;

  const applyVoiceTranscript = useCallback(
    (rawText, { isLive = false } = {}) => {
      const text = String(rawText || '').trim();
      if (!text) {
        if (!isLive) {
          setVoiceFeedback({
            type: 'warning',
            message: 'Chưa nghe rõ nội dung. Vui lòng thử đọc lại, ví dụ: "Phòng 101 điện 1520 nước 84".',
            transcript: '',
          });
        }
        return false;
      }

      const closedIds = new Set(filteredRooms.filter(isClosed).map((r) => r.id));
      const { updates, skippedClosed, unmatchedRooms } = parseVoiceMeterTranscript(
        text,
        filteredRooms,
        closedIds
      );

      if (updates.length > 0) {
        setReadingsInput((prev) => {
          const next = { ...prev };
          for (const item of updates) {
            next[item.roomId] = {
              ...next[item.roomId],
              ...(item.electricity !== undefined ? { electricity: item.electricity } : {}),
              ...(item.water !== undefined ? { water: item.water } : {}),
            };
          }
          return next;
        });
        setVoiceFilledRoomIds((prev) => {
          const next = new Set(prev);
          updates.forEach((u) => next.add(u.roomId));
          return next;
        });
      }

      const notes = [];
      if (skippedClosed.length > 0) {
        notes.push(`Bỏ qua phòng đã chốt kỳ này: ${skippedClosed.join(', ')}`);
      }
      if (unmatchedRooms.length > 0) {
        notes.push(`Không tìm thấy phòng: ${unmatchedRooms.join(', ')}`);
      }

      if (updates.length > 0) {
        const filledLabels = updates.map((u) => `P.${u.roomNumber}`).join(', ');
        setVoiceFeedback({
          type: notes.length > 0 ? 'warning' : 'success',
          message: `Đã điền nháp ${filledLabels}. Vui lòng kiểm tra lại chỉ số trước khi bấm chốt / xuất hóa đơn.`,
          detail: notes.join(' · '),
          transcript: text,
        });
        return true;
      }

      if (!isLive) {
        setVoiceFeedback({
          type: 'warning',
          message: 'Không nhận diện được phòng và chỉ số hợp lệ. Hãy đọc theo mẫu: "Phòng 101 điện 1520 nước 84".',
          detail: notes.join(' · '),
          transcript: text,
        });
      }
      return false;
    },
    [filteredRooms, currentMonth, currentYear]
  );

  const handleToggleVoice = async () => {
    const SpeechRec = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (voiceListening) {
      if (interimDebounceRef.current) clearTimeout(interimDebounceRef.current);
      speechRef.current?.stop();
      setVoiceListening(false);
      return;
    }

    if (audioRecording) {
      setVoiceTranscribing(true);
      try {
        const blob = await stopRecording();
        if (blob) {
          const fd = new FormData();
          fd.append('audio', blob, 'meter-voice.webm');
          const res = await aiService.transcribeAudio(fd);
          const text = res?.text || res?.transcript || '';
          setVoiceTranscript(text);
          applyVoiceTranscript(text);
        }
      } catch (err) {
        message.error(err?.response?.data?.message || 'Không thể chuyển giọng nói thành chữ lúc này.');
      } finally {
        setVoiceTranscribing(false);
      }
      return;
    }

    if (SpeechRec) {
      setVoiceFeedback(null);
      setVoiceTranscript('');
      latestTranscriptRef.current = '';
      latestInterimRef.current = '';
      processedFinalIndicesRef.current = new Set();
      if (interimDebounceRef.current) clearTimeout(interimDebounceRef.current);

      const recognition = new SpeechRec();
      recognition.lang = 'vi-VN';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        const { newFinalText, interimText, fullTranscript, newIndices } = collectVoiceChunks(
          event.results,
          processedFinalIndicesRef.current
        );
        latestTranscriptRef.current = fullTranscript;
        latestInterimRef.current = interimText;
        setVoiceTranscript(fullTranscript);

        if (newFinalText) {
          newIndices.forEach((idx) => processedFinalIndicesRef.current.add(idx));
          applyVoiceTranscript(newFinalText, { isLive: true });
        }

        if (interimDebounceRef.current) clearTimeout(interimDebounceRef.current);
        if (interimText) {
          interimDebounceRef.current = setTimeout(() => {
            applyVoiceTranscript(interimText, { isLive: true });
          }, 450);
        }
      };

      recognition.onerror = (event) => {
        if (interimDebounceRef.current) clearTimeout(interimDebounceRef.current);
        setVoiceListening(false);
        if (event?.error === 'not-allowed') {
          message.error('Vui lòng cấp quyền micro để sử dụng nhập số bằng giọng nói.');
        } else if (event?.error !== 'aborted') {
          message.error('Không thể nhận diện giọng nói lúc này.');
        }
      };

      recognition.onend = () => {
        if (interimDebounceRef.current) clearTimeout(interimDebounceRef.current);
        setVoiceListening(false);
        if (latestInterimRef.current) {
          applyVoiceTranscript(latestInterimRef.current, { isLive: false });
          latestInterimRef.current = '';
        } else if (processedFinalIndicesRef.current.size === 0 && latestTranscriptRef.current) {
          applyVoiceTranscript(latestTranscriptRef.current, { isLive: false });
        }
      };

      speechRef.current = recognition;
      setVoiceListening(true);
      recognition.start();
      return;
    }

    if (audioRecorderSupported) {
      setVoiceFeedback(null);
      setVoiceTranscript('');
      await startRecording();
      return;
    }

    message.warning('Trình duyệt hiện tại chưa hỗ trợ nhập giọng nói.');
  };

  const columns = [
    {
      title: 'Phòng & Khách',
      key: 'roomTenant',
      width: 140,
      render: (_, record) => {
        const contract = record.contracts?.[0];
        const isVoiceFilled = voiceFilledRoomIds.has(record.id);
        return (
          <div>
            <div style={{ fontWeight: 600, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>Phòng {record.roomNumber}</span>
              {isVoiceFilled && <Tag color="cyan" style={{ margin: 0, fontSize: 11 }}>Giọng nói</Tag>}
            </div>
            <div style={{ fontSize: 12, color: '#0F766E' }}>{contract?.tenant ? contract.tenant.name : '—'}</div>
          </div>
        );
      }
    },
    {
      title: 'Điện tiêu thụ (kWh)',
      key: 'electricity',
      width: 210,
      render: (_, record) => (
        <MeterCell
          room={record}
          type="electricity"
          prevValue={getLatestReading(record.readings, 'electricity')}
          unit="kWh"
          roomInput={readingsInput[record.id]}
          scanning={Boolean(scanningStates[`${record.id}-electricity`])}
          closed={isClosed(record)}
          currentReading={getCurrentReading(record.readings, 'electricity')}
          currentPeriod={currentPeriod}
          onInputChange={handleInputChange}
          onOpenScanner={setScannerTarget}
        />
      )
    },
    {
      title: 'Nước tiêu thụ (m³)',
      key: 'water',
      width: 210,
      render: (_, record) => (
        <MeterCell
          room={record}
          type="water"
          prevValue={getLatestReading(record.readings, 'water')}
          unit="m³"
          roomInput={readingsInput[record.id]}
          scanning={Boolean(scanningStates[`${record.id}-water`])}
          closed={isClosed(record)}
          currentReading={getCurrentReading(record.readings, 'water')}
          currentPeriod={currentPeriod}
          onInputChange={handleInputChange}
          onOpenScanner={setScannerTarget}
        />
      )
    },
    {
      title: 'Tiền phòng',
      dataIndex: 'price',
      key: 'price',
      width: 120,
      responsive: ['md'],
      render: (price) => <b>{formatVND(price)}</b>
    },
    {
      title: 'Hành động',
      key: 'action',
      width: 120,
      fixed: 'right',
      render: (_, record) => (
        <Button
          type="primary"
          icon={<Calculator size={15} />}
          loading={savingRoomId === record.id}
          disabled={isClosed(record)}
          onClick={() => handleSaveAndGenerateInvoice(record)}
        >
          {isClosed(record) ? 'Đã xuất' : 'Xuất HĐ'}
        </Button>
      )
    }
  ];

  return (
    <div>
      <PageHeader
        title="Chốt số điện nước"
        description={`Chu kỳ hóa đơn tháng ${currentMonth}/${currentYear}. Chỉ hiển thị các phòng đang có khách thuê.`}
        extra={
          <div className="toolbar-wrap">
            <DatePicker
              picker="month"
              format="MM/YYYY"
              aria-label="Kỳ chốt số"
              allowClear={false}
              value={periodDate}
              onChange={(d) => {
                if (!d) return;
                setPeriodDate(d.startOf('month'));
                setReadingsInput({});
                setVoiceFilledRoomIds(new Set());
                setVoiceFeedback(null);
              }}
            />
            <Select
              aria-label="Chọn tòa nhà"
              value={selectedBuildingId}
              style={{ minWidth: 220 }}
              loading={loading}
              onChange={(val) => {
                setSelectedBuildingId(val);
                setReadingsInput({});
                setVoiceFilledRoomIds(new Set());
                setVoiceFeedback(null);
              }}
              placeholder="Chọn tòa nhà"
              options={buildings.map(b => ({ value: b.id, label: b.name }))}
            />
            <Button
              data-testid="btn-voice-meter"
              danger={isVoiceActive}
              type={isVoiceActive ? 'primary' : 'default'}
              icon={isVoiceActive ? <Square size={16} /> : <Mic size={16} />}
              loading={voiceTranscribing}
              disabled={!selectedBuildingId || filteredRooms.length === 0}
              onClick={handleToggleVoice}
            >
              {isVoiceActive ? 'Dừng đọc' : voiceTranscribing ? 'Đang xử lý...' : 'Đọc số điện nước'}
            </Button>
            <Button
              type="primary"
              icon={<Save size={16} />}
              loading={bulkSaving}
              disabled={filteredRooms.length === 0}
              onClick={handleBulkGenerate}
            >
              Chốt toàn bộ tòa nhà
            </Button>
            <Button
              icon={<Calculator size={16} />}
              loading={bulkInvoiceLoading}
              disabled={!selectedBuildingId || filteredRooms.length === 0}
              onClick={handleBulkGenerateInvoices}
            >
              Xuất hóa đơn hàng loạt
            </Button>
            <Button
              icon={<Send size={16} />}
              loading={telegramNotifying}
              disabled={!selectedBuildingId || filteredRooms.length === 0}
              onClick={async () => {
                setTelegramNotifying(true);
                try {
                  const res = await buildingService.notifyMeterTelegram({
                    buildingId: selectedBuildingId,
                    period: currentPeriod,
                  });
                  message.success(res.message || `Đã gửi nhắc chốt số qua Telegram cho ${res.sentCount || 0} phòng.`);
                } catch (err) {
                  message.error(err.response?.data?.message || 'Không thể gửi thông báo Telegram.');
                } finally {
                  setTelegramNotifying(false);
                }
              }}
            >
              Nhắc chốt số Telegram
            </Button>
          </div>
        }
      />

      {(isVoiceActive || voiceTranscribing || voiceFeedback) && (
        <Alert
          data-testid="voice-meter-banner"
          style={{ marginBottom: 12 }}
          showIcon
          closable={!isVoiceActive && !voiceTranscribing}
          onClose={() => setVoiceFeedback(null)}
          type={isVoiceActive || voiceTranscribing ? 'info' : voiceFeedback?.type || 'info'}
          message={
            isVoiceActive
              ? 'Đang nghe... Hãy đọc: "Phòng 101 điện 1520 nước 84, phòng 102 điện 2310 nước 105", bấm "Dừng đọc" khi xong.'
              : voiceTranscribing
                ? 'Đang chuyển giọng nói thành chữ...'
                : voiceFeedback?.message
          }
          description={
            <>
              {(isVoiceActive ? voiceTranscript : voiceFeedback?.transcript) && (
                <div style={{ fontSize: 12, color: '#334155' }}>
                  Nội dung nghe được: <em>&ldquo;{isVoiceActive ? voiceTranscript : voiceFeedback?.transcript}&rdquo;</em>
                </div>
              )}
              {!isVoiceActive && voiceFeedback?.detail && (
                <div style={{ fontSize: 12, color: '#B45309', marginTop: 2 }}>{voiceFeedback.detail}</div>
              )}
            </>
          }
        />
      )}

      <Card styles={{ body: { padding: filteredRooms.length > 0 ? 0 : 24 } }}>
        {filteredRooms.length > 0 ? (
          <Table
            columns={columns}
            dataSource={filteredRooms}
            rowKey="id"
            loading={loading}
            pagination={false}
            scroll={{ x: 800 }}
            onRow={(record) =>
              voiceFilledRoomIds.has(record.id)
                ? { style: { backgroundColor: '#F0FDFA' } }
                : {}
            }
          />
        ) : (
          <Alert
            type="warning"
            showIcon
            message="Không có phòng đang được thuê"
            description="Tòa nhà này chưa có phòng nào được thuê hoặc không có hợp đồng đang hoạt động."
          />
        )}
      </Card>

      {/* MODAL KẾT QUẢ XUẤT HÓA ĐƠN HÀNG LOẠT */}
      <Modal
        title={`Kết quả xuất hóa đơn hàng loạt — Tháng ${currentMonth}/${currentYear}`}
        open={!!bulkInvoiceSummary}
        onCancel={() => setBulkInvoiceSummary(null)}
        footer={[
          <Button key="invoices" icon={<ArrowRight size={15} />} onClick={() => { setBulkInvoiceSummary(null); navigate('/landlord/invoices'); }}>
            Xem danh sách hóa đơn
          </Button>,
          <Button key="close" type="primary" onClick={() => setBulkInvoiceSummary(null)}>
            Đóng
          </Button>,
        ]}
        width={760}
        centered
        styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      >
        {bulkInvoiceSummary && (
          <div style={{ display: 'grid', gap: 12 }}>
            <Space wrap>
              <Tag color="green">Đã xuất mới: {bulkInvoiceSummary.summary?.createdCount || 0}</Tag>
              <Tag color="blue">Đã bỏ qua (đã có / thiếu chỉ số): {bulkInvoiceSummary.summary?.skippedCount || 0}</Tag>
              <Tag color="red">Thất bại: {bulkInvoiceSummary.summary?.failedCount || 0}</Tag>
            </Space>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
              {Array.isArray(bulkInvoiceSummary.created) && bulkInvoiceSummary.created.length > 0 && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>Hóa đơn vừa tạo</div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                    {bulkInvoiceSummary.created.map((item) => (
                      <div key={item.invoiceId || item.roomId} style={{ fontSize: 13, color: '#0f172a', padding: '6px 10px', background: '#f0fdf4', borderRadius: 6 }}>
                        Phòng {item.roomNumber || item.roomId} — {formatVND(item.totalAmount ?? item.total)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(bulkInvoiceSummary.skipped) && bulkInvoiceSummary.skipped.length > 0 && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>Phòng được bỏ qua</div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                    {bulkInvoiceSummary.skipped.map((item) => (
                      <div key={`${item.roomId}-${item.reason}`} style={{ fontSize: 13, color: '#334155', padding: '6px 10px', background: '#f8fafc', borderRadius: 6 }}>
                        Phòng {item.roomNumber || item.roomId}: {item.reason}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(bulkInvoiceSummary.failed) && bulkInvoiceSummary.failed.length > 0 && (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 6, color: '#b91c1c' }}>Phòng lỗi</div>
                  <div style={{ display: 'grid', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
                    {bulkInvoiceSummary.failed.map((item) => (
                      <div key={`${item.roomId}-${item.reason || item.message}`} style={{ fontSize: 13, color: '#991b1b', padding: '6px 10px', background: '#fef2f2', borderRadius: 6 }}>
                        Phòng {item.roomNumber || item.roomId}: {item.reason || item.message || 'Lỗi không xác định'}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <LiveScannerModal
        open={Boolean(scannerTarget)}
        mode="meter-ocr"
        title={
          scannerTarget
            ? `Quét chỉ số ${scannerTarget.label} — Phòng ${scannerTarget.roomNumber}`
            : 'Quét chỉ số đồng hồ'
        }
        onClose={() => setScannerTarget(null)}
        onCaptureFile={(file, opts) => {
          if (!scannerTarget) return { ok: false, status: 400 };
          return handleMeterUpload(scannerTarget.roomId, scannerTarget.type, file, opts);
        }}
      />
    </div>
  );
};

export default UtilityManagement;
