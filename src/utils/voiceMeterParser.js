/**
 * Bộ phân tích câu nói tiếng Việt thành dữ liệu chỉ số điện/nước theo từng phòng.
 * Chỉ dùng để điền nháp vào bảng trên UI để chủ nhà kiểm tra lại trước khi chốt.
 */

const normalizeRoomKey = (val) =>
  String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/^(phong|p\.?)\s*/i, '')
    .replace(/[^a-z0-9]/g, '');

const collapseSpacedDigits = (text) =>
  String(text || '')
    .replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2')
    .replace(/(?<!\d)(\d(?:\s+\d){1,5})(?!\d)/g, (m) => m.replace(/\s+/g, ''));

export const parseVoiceMeterTranscript = (transcript, rooms = [], closedRoomIds = new Set()) => {
  const raw = String(transcript || '').trim();
  if (!raw || !Array.isArray(rooms) || rooms.length === 0) {
    return { updates: [], skippedClosed: [], unmatchedRooms: [] };
  }

  const cleaned = collapseSpacedDigits(
    raw
      .replace(/\s+/g, ' ')
      .trim()
  );

  // Map chuẩn hóa tên phòng -> đối tượng phòng
  const roomLookup = new Map();
  for (const r of rooms) {
    const key = normalizeRoomKey(r.roomNumber);
    if (key) roomLookup.set(key, r);
  }

  const roomMarkerRe = /(?:^|[\s,;.])(?:phòng|phong|p\.?)\s*([a-zA-Z0-9.\-]+)/gi;
  const matches = [];
  let m;
  while ((m = roomMarkerRe.exec(cleaned)) !== null) {
    matches.push({
      token: m[1],
      startIndex: m.index + m[0].length,
      markerIndex: m.index,
    });
  }

  if (matches.length === 0) {
    return { updates: [], skippedClosed: [], unmatchedRooms: [] };
  }

  const updatesMap = new Map();
  const skippedClosed = [];
  const unmatchedRooms = [];

  for (let i = 0; i < matches.length; i += 1) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].markerIndex : cleaned.length;
    const segment = cleaned.slice(cur.startIndex, nextStart);

    const elecMatch = segment.match(
      /(?:chỉ\s*số\s*|công\s*tơ\s*|số\s*)?(?:điện|dien)(?:\s*(?:là|la|mới|moi))?\s*[:\-]?\s*(\d+)/i
    );
    const waterMatch = segment.match(
      /(?:chỉ\s*số\s*|công\s*tơ\s*|số\s*)?(?:nước|nuoc)(?:\s*(?:là|la|mới|moi))?\s*[:\-]?\s*(\d+)/i
    );

    if (!elecMatch && !waterMatch) continue;

    const roomKey = normalizeRoomKey(cur.token);
    const matchedRoom = roomLookup.get(roomKey);

    if (!matchedRoom) {
      if (!unmatchedRooms.includes(cur.token)) unmatchedRooms.push(cur.token);
      continue;
    }

    if (closedRoomIds instanceof Set && closedRoomIds.has(matchedRoom.id)) {
      if (!skippedClosed.includes(matchedRoom.roomNumber)) {
        skippedClosed.push(matchedRoom.roomNumber);
      }
      continue;
    }

    const existing = updatesMap.get(matchedRoom.id) || {
      roomId: matchedRoom.id,
      roomNumber: matchedRoom.roomNumber,
    };
    if (elecMatch) existing.electricity = Number(elecMatch[1]);
    if (waterMatch) existing.water = Number(waterMatch[1]);
    updatesMap.set(matchedRoom.id, existing);
  }

  return {
    updates: Array.from(updatesMap.values()),
    skippedClosed,
    unmatchedRooms,
  };
};

export const collectVoiceChunks = (results, processedFinalIndices = new Set()) => {
  const newFinalParts = [];
  const interimParts = [];
  const allParts = [];
  const newIndices = [];

  if (!results || typeof results.length !== 'number') {
    return { newFinalText: '', interimText: '', fullTranscript: '', newIndices: [] };
  }

  for (let i = 0; i < results.length; i += 1) {
    const item = results[i];
    const text = String(item?.[0]?.transcript || '').trim();
    if (!text) continue;
    allParts.push(text);
    if (item?.isFinal) {
      if (!processedFinalIndices.has(i)) {
        newFinalParts.push(text);
        newIndices.push(i);
      }
    } else {
      interimParts.push(text);
    }
  }

  return {
    newFinalText: newFinalParts.join(' ').trim(),
    interimText: interimParts.join(' ').trim(),
    fullTranscript: allParts.join(' ').trim(),
    newIndices,
  };
};
