import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal, Space, Tag } from 'antd';
import { Camera, CheckCircle2, Flashlight, ImagePlus, QrCode, RefreshCw, RotateCcw, X } from 'lucide-react';
import jsQR from 'jsqr';
import {
  buildCccdSidePrompt,
  computeSharpnessScore,
  isCameraSupported,
  parseCccdQrPayload,
  shouldStopAutoScan,
} from '../utils/scannerUtils';
import { playNotificationSound } from '../utils/audioAlert';

const AUTO_METER_MAX_ATTEMPTS = 3;
const METER_SCAN_INTERVAL_MS = 1200;
const QR_SCAN_INTERVAL_MS = 180;
const SHARPNESS_THRESHOLD = 35;

/**
 * Modal quét Camera trực tiếp:
 * - mode="cccd-qr": tự động đọc mã QR CCCD gắn chip trên luồng video (không cần chụp, không tốn AI quota),
 *   kèm nút chụp ảnh / chọn ảnh dự phòng nếu QR mờ.
 * - mode="meter-ocr": tự động kiểm tra độ nét vùng khung ngắm và gửi AI OCR tối đa 3 lần,
 *   nếu chưa đọc được sẽ dừng và gợi ý chụp thủ công / tải ảnh.
 */
const LiveScannerModal = ({
  open,
  mode = 'meter-ocr',
  title,
  enableTwoSideCccd = false,
  onClose,
  onQrSuccess,
  onBackCaptured,
  onCaptureFile,
}) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const busyRef = useRef(false);
  const attemptsRef = useRef(0);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;
  const onCaptureFileRef = useRef(onCaptureFile);
  onCaptureFileRef.current = onCaptureFile;
  const onQrSuccessRef = useRef(onQrSuccess);
  onQrSuccessRef.current = onQrSuccess;
  const onBackCapturedRef = useRef(onBackCaptured);
  onBackCapturedRef.current = onBackCaptured;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [cameraError, setCameraError] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [autoPaused, setAutoPaused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [attemptCount, setAttemptCount] = useState(0);
  const [cccdSide, setCccdSide] = useState('front');
  const cccdSideRef = useRef('front');
  cccdSideRef.current = cccdSide;
  const [capturedPreview, setCapturedPreview] = useState(null);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const triggerSuccessFeedback = useCallback(() => {
    playNotificationSound();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(50);
      }
    } catch {
      // ignore
    }
  }, []);

  const captureCropBlob = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      return null;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Vùng khung ngắm ở giữa khung hình
    const cropW = mode === 'meter-ocr' ? Math.round(vw * 0.78) : Math.round(vw * 0.85);
    const cropH = mode === 'meter-ocr' ? Math.round(vh * 0.36) : Math.round(vh * 0.65);
    const sx = Math.max(0, Math.round((vw - cropW) / 2));
    const sy = Math.max(0, Math.round((vh - cropH) / 2));

    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
    const imgData = ctx.getImageData(0, 0, cropW, cropH);
    const sharpness = computeSharpnessScore(imgData.data, cropW, cropH);

    return { canvas, imgData, sharpness };
  }, [mode]);

  const sendCanvasToOcr = useCallback(
    async (canvas, { isAuto = false } = {}) => {
      if (!onCaptureFileRef.current) return;
      busyRef.current = true;
      setSubmitting(true);
      if (isAuto) {
        setStatusText('Đã bắt được khung hình nét, AI đang đọc...');
      }

      try {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
        if (!blob) return;
        const file = new File([blob], `camera-scan-${Date.now()}.jpg`, { type: 'image/jpeg' });

        const res = await onCaptureFileRef.current(file, { isAuto });
        if (res === true || res?.ok) {
          triggerSuccessFeedback();
          stopCamera();
          onCloseRef.current?.();
          return;
        }

        const status = res?.status || 422;
        if (isAuto) {
          attemptsRef.current += 1;
          setAttemptCount(attemptsRef.current);
          const decision = shouldStopAutoScan(status, attemptsRef.current, AUTO_METER_MAX_ATTEMPTS);
          if (decision.stop) {
            setAutoPaused(true);
            if (decision.reason === 'limit_or_auth') {
              setStatusText('Đã hết lượt AI hoặc không có quyền thực hiện. Vui lòng nhập thủ công.');
            } else if (decision.reason === 'rate_limit') {
              setStatusText('Thao tác quá nhanh. Vui lòng đợi hoặc dùng nút chụp thủ công.');
            } else {
              setStatusText('Chưa đọc được rõ số. Hãy bật đèn flash hoặc bấm Chụp thủ công.');
            }
          } else {
            setStatusText(`Chưa đọc rõ (lần ${attemptsRef.current}/${AUTO_METER_MAX_ATTEMPTS}), giữ máy ổn định hơn...`);
          }
        }
      } finally {
        busyRef.current = false;
        setSubmitting(false);
      }
    },
    [stopCamera, triggerSuccessFeedback],
  );

  const clearPreview = useCallback(() => {
    setCapturedPreview((prev) => {
      if (prev?.previewUrl) {
        try {
          URL.revokeObjectURL(prev.previewUrl);
        } catch {
          // ignore
        }
      }
      return null;
    });
  }, []);

  const captureFullFrameFile = useCallback(
    async (side = 'front') => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        return null;
      }
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      if (!blob) return null;
      return new File([blob], `cccd-${side}-${Date.now()}.jpg`, { type: 'image/jpeg' });
    },
    [],
  );

  const startCamera = useCallback(async (overrideSide) => {
    stopCamera();
    setCameraError(null);
    setAutoPaused(false);
    attemptsRef.current = 0;
    setAttemptCount(0);
    const activeSide = overrideSide || cccdSideRef.current;
    setStatusText(
      mode === 'cccd-qr'
        ? buildCccdSidePrompt(activeSide).statusText
        : 'Đưa dãy số đồng hồ vào khung chữ nhật ở giữa...',
    );

    if (!isCameraSupported()) {
      setCameraError('Trình duyệt không hỗ trợ mở camera trực tiếp (cần HTTPS hoặc localhost). Bạn có thể chụp ảnh bằng máy ảnh thiết bị bên dưới.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (!openRef.current) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
        return;
      }

      streamRef.current = stream;

      // Đợi phần tử <video> mount xong trong Antd Modal portal
      let video = videoRef.current;
      if (!video) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        video = videoRef.current;
      }
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      const [track] = stream.getVideoTracks();
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities();
        if (caps?.torch) setTorchSupported(true);
      }

      setCameraReady(true);
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Bạn chưa cấp quyền truy cập Camera. Vui lòng cho phép quyền Camera hoặc dùng nút chụp ảnh bên dưới.'
          : err?.name === 'NotReadableError'
            ? 'Camera đang được sử dụng hoặc chưa kịp giải phóng. Vui lòng thử bấm Thử lại hoặc chụp ảnh bên dưới.'
            : 'Không thể khởi động Camera trực tiếp trên thiết bị này. Bạn vẫn có thể chụp hoặc chọn ảnh thủ công.';
      setCameraError(msg);
    }
  }, [mode, stopCamera]);

  useEffect(() => {
    if (open) {
      cccdSideRef.current = 'front';
      setCccdSide('front');
      clearPreview();
      startCamera('front');
    } else {
      stopCamera();
      clearPreview();
    }
    return () => {
      stopCamera();
    };
  }, [open, startCamera, stopCamera, clearPreview]);

  // Vòng lặp quét tự động khi camera đã sẵn sàng
  useEffect(() => {
    if (!open || !cameraReady || autoPaused || capturedPreview) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return undefined;
    }

    const intervalMs = mode === 'cccd-qr' ? QR_SCAN_INTERVAL_MS : METER_SCAN_INTERVAL_MS;
    timerRef.current = setInterval(async () => {
      if (busyRef.current) return;

      if (mode === 'cccd-qr') {
        if (cccdSide !== 'front') return;
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.readyState < 2 || !video.videoWidth) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
        if (code?.data) {
          const parsed = parseCccdQrPayload(code.data);
          if (parsed) {
            busyRef.current = true;
            try {
              const capturedFile = await captureFullFrameFile('front');
              triggerSuccessFeedback();
              stopCamera();
              if (enableTwoSideCccd && capturedFile) {
                setCapturedPreview({
                  side: 'front',
                  file: capturedFile,
                  previewUrl: URL.createObjectURL(capturedFile),
                  parsed,
                });
              } else {
                onQrSuccessRef.current?.(parsed, capturedFile);
                onCloseRef.current?.();
              }
            } finally {
              busyRef.current = false;
            }
          }
        }
        return;
      }

      // mode === 'meter-ocr'
      const cap = captureCropBlob();
      if (!cap) return;
      if (cap.sharpness < SHARPNESS_THRESHOLD) {
        setStatusText('Khung hình hơi mờ hoặc thiếu sáng, hãy giữ yên điện thoại...');
        return;
      }
      sendCanvasToOcr(cap.canvas, { isAuto: true });
    }, intervalMs);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [
    open,
    cameraReady,
    autoPaused,
    capturedPreview,
    mode,
    cccdSide,
    enableTwoSideCccd,
    captureFullFrameFile,
    captureCropBlob,
    sendCanvasToOcr,
    triggerSuccessFeedback,
    stopCamera,
  ]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()?.[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch runtime error
    }
  };

  const handleManualCapture = async () => {
    if (busyRef.current) return;
    if (mode === 'cccd-qr' && cccdSide === 'back') {
      const file = await captureFullFrameFile('back');
      if (!file) return;
      triggerSuccessFeedback();
      stopCamera();
      setCapturedPreview({
        side: 'back',
        file,
        previewUrl: URL.createObjectURL(file),
      });
      return;
    }
    if (mode === 'cccd-qr' && enableTwoSideCccd) {
      const file = await captureFullFrameFile('front');
      if (!file) return;
      if (onCaptureFileRef.current) {
        setSubmitting(true);
        try {
          const res = await onCaptureFileRef.current(file, { isAuto: false, side: 'front', deferClose: true });
          if (res === true || res?.ok) {
            triggerSuccessFeedback();
            stopCamera();
            setCapturedPreview({
              side: 'front',
              file,
              previewUrl: URL.createObjectURL(file),
              parsed: res?.parsed || null,
            });
          }
        } finally {
          setSubmitting(false);
        }
      }
      return;
    }
    const cap = captureCropBlob();
    if (!cap) return;
    await sendCanvasToOcr(cap.canvas, { isAuto: false });
  };

  const handleFallbackFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (mode === 'cccd-qr' && cccdSide === 'back') {
      triggerSuccessFeedback();
      stopCamera();
      setCapturedPreview({
        side: 'back',
        file,
        previewUrl: URL.createObjectURL(file),
      });
      return;
    }
    if (!onCaptureFileRef.current) return;
    setSubmitting(true);
    try {
      const res = await onCaptureFileRef.current(file, { isAuto: false, side: cccdSide, deferClose: enableTwoSideCccd });
      if (res === true || res?.ok) {
        triggerSuccessFeedback();
        stopCamera();
        if (enableTwoSideCccd && mode === 'cccd-qr') {
          setCapturedPreview({
            side: 'front',
            file,
            previewUrl: URL.createObjectURL(file),
            parsed: res?.parsed || null,
          });
        } else {
          onCloseRef.current?.();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmFront = (goToBack) => {
    if (!capturedPreview) return;
    const { parsed, file } = capturedPreview;
    if (parsed) {
      onQrSuccessRef.current?.(parsed, file);
    }
    clearPreview();
    if (goToBack) {
      cccdSideRef.current = 'back';
      setCccdSide('back');
      startCamera('back');
    } else {
      onCloseRef.current?.();
    }
  };

  const handleConfirmBack = () => {
    if (!capturedPreview) return;
    const { file } = capturedPreview;
    onBackCapturedRef.current?.(file);
    clearPreview();
    onCloseRef.current?.();
  };

  const handleRetake = () => {
    const side = capturedPreview?.side || cccdSide;
    clearPreview();
    startCamera(side);
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      width={520}
      destroyOnClose
      closeIcon={<X size={20} aria-label="Đóng máy quét" />}
      title={
        <Space size={8}>
          {mode === 'cccd-qr' ? <QrCode size={18} color="#0F766E" /> : <Camera size={18} color="#0F766E" />}
          <span>
            {mode === 'cccd-qr' && enableTwoSideCccd
              ? (cccdSide === 'back' ? 'Chụp mặt sau CCCD' : (title || 'Quét & Chụp mặt trước CCCD'))
              : (title || (mode === 'cccd-qr' ? 'Quét CCCD bằng Camera' : 'Quét chỉ số đồng hồ bằng Camera'))}
          </span>
        </Space>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {capturedPreview ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Alert
              type="success"
              showIcon
              icon={<CheckCircle2 size={18} />}
              message={
                capturedPreview.side === 'front'
                  ? 'Đã chụp ảnh mặt trước CCCD — Vui lòng kiểm tra lại'
                  : 'Đã chụp ảnh mặt sau CCCD — Vui lòng kiểm tra lại'
              }
              description={
                capturedPreview.parsed ? (
                  <div style={{ fontSize: 13, marginTop: 2 }}>
                    <strong>{capturedPreview.parsed.name}</strong> · Số CCCD: <strong>{capturedPreview.parsed.cccdNumber}</strong>
                    {capturedPreview.parsed.dob ? ` · Ngày sinh: ${capturedPreview.parsed.dob}` : ''}
                  </div>
                ) : (
                  'Kiểm tra ảnh rõ nét, đầy đủ 4 góc thẻ trước khi xác nhận.'
                )
              }
            />
            <div
              style={{
                width: '100%',
                maxHeight: '46vh',
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid #CBD5E1',
                background: '#0F172A',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <img
                src={capturedPreview.previewUrl}
                alt={capturedPreview.side === 'front' ? 'Xem trước ảnh CCCD mặt trước' : 'Xem trước ảnh CCCD mặt sau'}
                style={{ width: '100%', maxHeight: '46vh', objectFit: 'contain', display: 'block' }}
              />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
              <Button icon={<RotateCcw size={16} />} onClick={handleRetake} style={{ minHeight: 44 }}>
                Chụp lại
              </Button>
              {capturedPreview.side === 'front' ? (
                <Space size={8} wrap>
                  <Button onClick={() => handleConfirmFront(false)} style={{ minHeight: 44 }}>
                    Lấy ảnh này &amp; Xong
                  </Button>
                  <Button
                    type="primary"
                    icon={<Camera size={16} />}
                    onClick={() => handleConfirmFront(true)}
                    style={{ minHeight: 44 }}
                  >
                    Lấy ảnh này &amp; Chụp mặt sau
                  </Button>
                </Space>
              ) : (
                <Button
                  type="primary"
                  icon={<CheckCircle2 size={16} />}
                  onClick={handleConfirmBack}
                  style={{ minHeight: 44 }}
                >
                  Xác nhận lấy ảnh mặt sau
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            {cameraError ? (
              <Alert type="warning" showIcon message="Không dùng được Camera trực tiếp" description={cameraError} />
            ) : (
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: mode === 'meter-ocr' ? '16 / 10' : '4 / 3',
                  maxHeight: '50vh',
                  background: '#0F172A',
                  borderRadius: 12,
                  overflow: 'hidden',
                }}
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
                {/* Viewfinder overlay */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <div
                    style={{
                      width: mode === 'meter-ocr' ? '78%' : '78%',
                      height: mode === 'meter-ocr' ? '36%' : '62%',
                      border: `2.5px solid ${autoPaused ? '#F59E0B' : '#2DD4BF'}`,
                      borderRadius: 12,
                      boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.42)',
                    }}
                  />
                </div>
                {/* Top status pill */}
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    position: 'absolute',
                    left: 12,
                    right: 12,
                    bottom: 12,
                    background: 'rgba(15, 23, 42, 0.82)',
                    color: '#F8FAFC',
                    padding: '8px 12px',
                    borderRadius: 8,
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span>{statusText}</span>
                  {mode === 'meter-ocr' && attemptCount > 0 && (
                    <Tag color={autoPaused ? 'orange' : 'cyan'} style={{ margin: 0 }}>
                      {attemptCount}/{AUTO_METER_MAX_ATTEMPTS}
                    </Tag>
                  )}
                </div>
              </div>
            )}

            <canvas ref={canvasRef} style={{ display: 'none' }} />

            {/* Điều khiển thao tác chạm lớn (>= 44px) cho di động */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
              <Space size={10} wrap>
                {cameraReady && (
                  <Button
                    type={mode === 'cccd-qr' && cccdSide === 'back' ? 'primary' : (autoPaused ? 'primary' : 'default')}
                    icon={<Camera size={16} />}
                    loading={submitting}
                    onClick={handleManualCapture}
                    style={{ minHeight: 44 }}
                  >
                    {mode === 'cccd-qr'
                      ? (cccdSide === 'back' ? 'Chụp mặt sau' : 'Chụp gửi AI')
                      : 'Chụp thủ công'}
                  </Button>
                )}
                {mode === 'cccd-qr' && enableTwoSideCccd && cccdSide === 'back' && (
                  <Button
                    onClick={() => onCloseRef.current?.()}
                    style={{ minHeight: 44 }}
                  >
                    Bỏ qua mặt sau
                  </Button>
                )}
            {autoPaused && cameraReady && (
              <Button
                icon={<RefreshCw size={16} />}
                onClick={() => {
                  attemptsRef.current = 0;
                  setAttemptCount(0);
                  setAutoPaused(false);
                  setStatusText('Đang thử quét tự động lại...');
                }}
                style={{ minHeight: 44 }}
              >
                Quét lại
              </Button>
            )}
            {torchSupported && (
              <Button
                type={torchOn ? 'primary' : 'default'}
                icon={<Flashlight size={16} />}
                onClick={handleToggleTorch}
                aria-label={torchOn ? 'Tắt đèn flash' : 'Bật đèn flash'}
                style={{ minHeight: 44, minWidth: 44 }}
              >
                {torchOn ? 'Tắt đèn' : 'Đèn'}
              </Button>
            )}
          </Space>

          <Space size={10} wrap>
            {cameraError && (
              <Button
                type="primary"
                icon={<Camera size={16} />}
                loading={submitting}
                onClick={() => cameraInputRef.current?.click()}
                style={{ minHeight: 44 }}
              >
                Chụp bằng máy ảnh
              </Button>
            )}
            <Button
              icon={<ImagePlus size={16} />}
              loading={submitting}
              onClick={() => galleryInputRef.current?.click()}
              style={{ minHeight: 44 }}
            >
              Chọn ảnh từ máy
            </Button>
          </Space>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handleFallbackFile}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFallbackFile}
        />
          </>
        )}
      </div>
    </Modal>
  );
};

export default LiveScannerModal;
