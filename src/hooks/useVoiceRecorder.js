import { useState, useRef, useCallback, useEffect } from 'react';

const PREFERRED_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

const pickSupportedMime = () => {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  return PREFERRED_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
};

/**
 * Hook thu âm giọng nói từ micro trình duyệt để gửi lên Whisper API.
 * Tự động dừng sau maxDurationMs (mặc định 30s) và giải phóng stream khi unmount.
 */
export const useVoiceRecorder = ({ maxDurationMs = 30000, onRecorded } = {}) => {
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState(null);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const onRecordedRef = useRef(onRecorded);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
  }, [onRecorded]);

  const cleanupStream = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  }, []);

  useEffect(() => cleanupStream, [cleanupStream]);

  const stop = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      const msg = 'Trình duyệt không hỗ trợ ghi âm giọng nói.';
      setError(msg);
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        setRecording(false);
        cleanupStream();
        if (blob.size > 0 && typeof onRecordedRef.current === 'function') {
          onRecordedRef.current(blob, finalMime);
        }
      };

      recorder.start();
      setRecording(true);
      timerRef.current = setTimeout(() => {
        stop();
      }, maxDurationMs);
      return true;
    } catch {
      cleanupStream();
      setRecording(false);
      setError('Không thể truy cập micro. Vui lòng cấp quyền micro cho trình duyệt.');
      return false;
    }
  }, [cleanupStream, maxDurationMs, stop]);

  return { recording, error, start, stop };
};

export default useVoiceRecorder;
