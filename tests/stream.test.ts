import { describe, expect, it } from 'vitest';
import { createAnthropicStreamResponse } from '../src/converters/stream.ts';
import type { AnthropicStreamEvent } from '../src/types/anthropic.ts';

function makeUpstreamSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

async function readAnthropicEvents(
  response: Response,
): Promise<Array<{ event: string; data: AnthropicStreamEvent }>> {
  const text = await response.text();
  const blocks = text.trim().split('\n\n').filter(Boolean);

  return blocks.map((block) => {
    const lines = block.split('\n');
    const eventLine = lines.find((l) => l.startsWith('event: ')) ?? '';
    const dataLine = lines.find((l) => l.startsWith('data: ')) ?? '';
    return {
      event: eventLine.slice(7),
      data: JSON.parse(dataLine.slice(6)) as AnthropicStreamEvent,
    };
  });
}

describe('createAnthropicStreamResponse', () => {
  it('streams plain text chunks cleanly', async () => {
    const upstream = makeUpstreamSseResponse([
      'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"world"},"finish_reason":"stop"}],"usage":{"completion_tokens":12}}\n\n',
      'data: [DONE]\n\n',
    ]);

    const res = createAnthropicStreamResponse(upstream, 'z-ai/glm4.7');
    const events = await readAnthropicEvents(res);

    expect(events.map((e) => e.event)).toEqual([
      'message_start',
      'content_block_start',
      'content_block_delta',
      'content_block_delta',
      'content_block_stop',
      'message_delta',
      'message_stop',
    ]);

    expect(events[1]?.data).toEqual({
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    });
    expect(events[5]?.data).toEqual({
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 12 },
    });
  });

  it('closes thinking block before starting tool_use with monotonic block indices', async () => {
    const upstream = makeUpstreamSseResponse([
      'data: {"choices":[{"delta":{"reasoning_content":"Need weather tool"}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"get_weather","arguments":"{\\"city\\":"}}]}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"NYC\\"}"}}]}}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n',
      'data: {"choices":[],"usage":{"completion_tokens":42}}\n\n',
      'data: [DONE]\n\n',
    ]);

    const res = createAnthropicStreamResponse(upstream, 'minimaxai/minimax-m2.1');
    const events = await readAnthropicEvents(res);

    expect(events.map((e) => e.data)).toEqual([
      expect.objectContaining({ type: 'message_start' }),
      {
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'thinking', thinking: '' },
      },
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'thinking_delta', thinking: 'Need weather tool' },
      },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'content_block_start',
        index: 1,
        content_block: { type: 'tool_use', id: 'call_1', name: 'get_weather', input: {} },
      },
      {
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'input_json_delta', partial_json: '{"city":' },
      },
      {
        type: 'content_block_delta',
        index: 1,
        delta: { type: 'input_json_delta', partial_json: '"NYC"}' },
      },
      { type: 'content_block_stop', index: 1 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'tool_use', stop_sequence: null },
        usage: { output_tokens: 42 },
      },
      { type: 'message_stop' },
    ]);
  });

  it('handles inline <think> tags, text, and parallel tool calls with unique block indices', async () => {
    const upstream = makeUpstreamSseResponse([
      'data: {"choices":[{"delta":{"content":"<think>plan"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"ning</think>Working on it"}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"a","arguments":"{}"}},{"index":1,"id":"c2","function":{"name":"b","arguments":"{}"}}]}}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n',
      'data: [DONE]\n\n',
    ]);

    const res = createAnthropicStreamResponse(upstream, 'deepseek-ai/deepseek-r1');
    const events = await readAnthropicEvents(res);

    const starts = events.map((e) => e.data).filter((d) => d.type === 'content_block_start');
    const stops = events.map((e) => e.data).filter((d) => d.type === 'content_block_stop');

    expect(starts.map((s) => ({ index: s.index, type: s.content_block.type }))).toEqual([
      { index: 0, type: 'thinking' },
      { index: 1, type: 'text' },
      { index: 2, type: 'tool_use' },
      { index: 3, type: 'tool_use' },
    ]);
    expect(stops.map((s) => s.index)).toEqual([0, 1, 2, 3]);
  });

  it('handles CRLF, data without space, split SSE lines, and EOF without [DONE]', async () => {
    const upstream = makeUpstreamSseResponse([
      'data:{"choices":[{"delta":{"content":"Hi"}}]}\r\n\r\n',
      'data: {"choices":[{"delta":{"content":"!"},"finish_reason":"length"}],"usage":{"completion_tokens":7}}',
    ]);

    const res = createAnthropicStreamResponse(upstream, 'z-ai/glm4.7');
    const events = await readAnthropicEvents(res);

    const textDeltas = events.flatMap((e) =>
      e.data.type === 'content_block_delta' && e.data.delta.type === 'text_delta'
        ? [e.data.delta.text]
        : [],
    );

    expect(textDeltas).toEqual(['Hi', '!']);

    const msgDelta = events.map((e) => e.data).find((d) => d.type === 'message_delta');
    expect(msgDelta).toEqual({
      type: 'message_delta',
      delta: { stop_reason: 'max_tokens', stop_sequence: null },
      usage: { output_tokens: 7 },
    });
  });

  it('handles upstream response with null body gracefully', async () => {
    const upstream = new Response(null, { status: 200 });
    const res = createAnthropicStreamResponse(upstream, 'z-ai/glm4.7');
    const events = await readAnthropicEvents(res);

    expect(events.map((e) => e.event)).toEqual(['message_start', 'message_delta', 'message_stop']);
  });
});
