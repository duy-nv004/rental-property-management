/**
 * Phân tích các frame SSE (Server-Sent Events) từ một buffer text.
 * Trả về danh sách event đã hoàn chỉnh và phần buffer dư chưa kết thúc bằng \n\n.
 */
export const parseSseBuffer = (buffer) => {
  const events = [];
  const normalized = String(buffer || '').replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = 'message';
    const dataLines = [];

    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    const rawData = dataLines.join('\n');
    let parsedData = rawData;
    if (rawData) {
      try {
        parsedData = JSON.parse(rawData);
      } catch {
        // Giữ nguyên chuỗi nếu không phải JSON
      }
    }
    events.push({ event: eventName, data: parsedData });
  }

  return { events, remainder };
};

/**
 * Đọc luồng SSE từ Response.body (ReadableStream) và gọi callback theo từng event.
 */
export const consumeSseStream = async (response, { onToken, onDone, onError } = {}) => {
  if (!response?.body?.getReader) {
    throw new Error('Trình duyệt không hỗ trợ đọc luồng dữ liệu.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let donePayload = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const { events, remainder } = parseSseBuffer(buffer);
    buffer = remainder;

    for (const evt of events) {
      if (evt.event === 'token' && evt.data?.delta) {
        if (typeof onToken === 'function') onToken(evt.data.delta);
      } else if (evt.event === 'done') {
        donePayload = evt.data;
        if (typeof onDone === 'function') onDone(evt.data);
      } else if (evt.event === 'error') {
        const msg = evt.data?.message || 'Có lỗi xảy ra khi trò chuyện.';
        if (typeof onError === 'function') onError(msg);
        throw new Error(msg);
      }
    }
  }

  return donePayload;
};
