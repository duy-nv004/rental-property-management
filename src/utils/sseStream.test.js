import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseSseBuffer, consumeSseStream } from './sseStream.js';

describe('parseSseBuffer', () => {
  test('tách đúng các event token, done và giữ lại remainder chưa hoàn chỉnh', () => {
    const raw =
      'event: token\ndata: {"delta":"Xin "}\n\n' +
      'event: token\ndata: {"delta":"chào"}\n\n' +
      'event: done\ndata: {"reply":"Xin ch';

    const { events, remainder } = parseSseBuffer(raw);
    assert.equal(events.length, 2);
    assert.equal(events[0].event, 'token');
    assert.deepEqual(events[0].data, { delta: 'Xin ' });
    assert.equal(events[1].event, 'token');
    assert.deepEqual(events[1].data, { delta: 'chào' });
    assert.equal(remainder, 'event: done\ndata: {"reply":"Xin ch');
  });

  test('consumeSseStream đọc ReadableStream và gọi onToken + trả về done payload', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      encoder.encode('event: token\ndata: {"delta":"Phòng "}\n\n'),
      encoder.encode('event: token\ndata: {"delta":"102"}\n\n'),
      encoder.encode('event: done\ndata: {"reply":"Phòng 102","pendingAction":null}\n\n'),
    ];
    let idx = 0;
    const fakeResponse = {
      body: {
        getReader: () => ({
          read: async () => (idx < chunks.length ? { value: chunks[idx++], done: false } : { done: true }),
        }),
      },
    };

    const tokens = [];
    const done = await consumeSseStream(fakeResponse, { onToken: (t) => tokens.push(t) });
    assert.deepEqual(tokens, ['Phòng ', '102']);
    assert.equal(done.reply, 'Phòng 102');
  });
});
