import { describe, expect, it } from 'vitest';
import {
  mapStopReason,
  safeParseToolArguments,
  toAnthropicMessageResponse,
} from '../src/converters/response.ts';

describe('mapStopReason', () => {
  it('maps OpenAI finish reasons to Anthropic stop_reason values', () => {
    expect(mapStopReason('stop', false)).toBe('end_turn');
    expect(mapStopReason('length', false)).toBe('max_tokens');
    expect(mapStopReason('stop_sequence', false)).toBe('stop_sequence');
    expect(mapStopReason('tool_calls', false)).toBe('tool_use');
    expect(mapStopReason('stop', true)).toBe('tool_use');
    expect(mapStopReason(undefined, false)).toBe('end_turn');
  });
});

describe('safeParseToolArguments', () => {
  it('handles valid JSON objects, empty strings, primitives, and malformed JSON', () => {
    expect(safeParseToolArguments('{"city":"Tokyo"}')).toEqual({ city: 'Tokyo' });
    expect(safeParseToolArguments('')).toEqual({});
    expect(safeParseToolArguments(undefined)).toEqual({});
    expect(safeParseToolArguments('[1,2,3]')).toEqual({ value: [1, 2, 3] });
    expect(safeParseToolArguments('{bad json')).toEqual({ raw: '{bad json' });
  });
});

describe('toAnthropicMessageResponse', () => {
  it('converts reasoning_content, text, and tool_calls safely', () => {
    const response = toAnthropicMessageResponse(
      {
        id: 'chatcmpl_123',
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              reasoning_content: 'Let me check weather.',
              content: 'Checking now.',
              tool_calls: [
                {
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'get_weather', arguments: '{"city":"NYC"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 15, completion_tokens: 25 },
      },
      'minimaxai/minimax-m2.1',
    );

    expect(response).toEqual({
      id: 'chatcmpl_123',
      type: 'message',
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'Let me check weather.' },
        { type: 'text', text: 'Checking now.' },
        { type: 'tool_use', id: 'call_1', name: 'get_weather', input: { city: 'NYC' } },
      ],
      model: 'minimaxai/minimax-m2.1',
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: { input_tokens: 15, output_tokens: 25 },
    });
  });

  it('extracts inline <think> tags in non-streaming content', () => {
    const response = toAnthropicMessageResponse(
      {
        id: 'chatcmpl_456',
        choices: [
          {
            finish_reason: 'stop',
            message: { content: '<think>2+2=4</think>The answer is 4.' },
          },
        ],
      },
      'deepseek-ai/deepseek-r1',
    );

    expect(response.content).toEqual([
      { type: 'thinking', thinking: '2+2=4' },
      { type: 'text', text: 'The answer is 4.' },
    ]);
    expect(response.usage).toEqual({ input_tokens: 0, output_tokens: 0 });
  });

  it('falls back to empty text block and generated id when upstream choice is empty', () => {
    const response = toAnthropicMessageResponse({}, 'z-ai/glm4.7');
    expect(response.id).toMatch(/^msg_/);
    expect(response.content).toEqual([{ type: 'text', text: '' }]);
    expect(response.stop_reason).toBe('end_turn');
  });
});
