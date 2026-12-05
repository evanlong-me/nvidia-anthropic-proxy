import { describe, expect, it } from 'vitest';
import {
  convertMessage,
  convertSystemPrompt,
  convertToolChoice,
  convertTools,
  toOpenAIChatRequest,
  validateMessagesRequest,
} from '../src/converters/request.ts';
import type { AnthropicMessagesRequest } from '../src/types/anthropic.ts';

describe('validateMessagesRequest', () => {
  it('rejects non-object bodies', () => {
    expect(validateMessagesRequest(null).ok).toBe(false);
    expect(validateMessagesRequest([]).ok).toBe(false);
    expect(validateMessagesRequest('hello').ok).toBe(false);
  });

  it('rejects missing or empty model and messages', () => {
    expect(
      validateMessagesRequest({ model: '', messages: [{ role: 'user', content: 'hi' }] }).ok,
    ).toBe(false);
    expect(validateMessagesRequest({ model: 'm', messages: [] }).ok).toBe(false);
    expect(
      validateMessagesRequest({ model: 'm', messages: [{ role: 'system', content: 'hi' }] }).ok,
    ).toBe(false);
  });

  it('accepts a valid Anthropic messages request', () => {
    const res = validateMessagesRequest({
      model: 'minimaxai/minimax-m2.1',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(res.ok).toBe(true);
  });
});

describe('convertSystemPrompt', () => {
  it('handles string and array system prompts', () => {
    expect(convertSystemPrompt('Be helpful.')).toBe('Be helpful.');
    expect(
      convertSystemPrompt([
        { type: 'text', text: 'Line 1' },
        { type: 'text', text: 'Line 2' },
      ]),
    ).toBe('Line 1\nLine 2');
    expect(convertSystemPrompt('')).toBeNull();
    expect(convertSystemPrompt([])).toBeNull();
  });
});

describe('convertMessage', () => {
  it('converts mixed text and base64/url image blocks into OpenAI content parts', () => {
    const converted = convertMessage({
      role: 'user',
      content: [
        { type: 'text', text: 'Describe this:' },
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
        },
        {
          type: 'image',
          source: { type: 'url', url: 'https://example.com/pic.jpg' },
        },
      ],
    });

    expect(converted).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Describe this:' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
          { type: 'image_url', image_url: { url: 'https://example.com/pic.jpg' } },
        ],
      },
    ]);
  });

  it('skips thinking blocks and converts assistant tool_use blocks', () => {
    const converted = convertMessage({
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'internal thought' },
        { type: 'tool_use', id: 'toolu_1', name: 'read_file', input: { path: 'a.ts' } },
      ],
    });

    expect(converted).toEqual([
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'toolu_1',
            type: 'function',
            function: { name: 'read_file', arguments: '{"path":"a.ts"}' },
          },
        ],
      },
    ]);
  });

  it('preserves trailing user text and images after tool_result blocks', () => {
    const converted = convertMessage({
      role: 'user',
      content: [
        { type: 'tool_result', tool_use_id: 'toolu_1', content: 'ok' },
        {
          type: 'tool_result',
          tool_use_id: 'toolu_2',
          content: [
            { type: 'text', text: 'line a' },
            { type: 'text', text: 'line b' },
          ],
        },
        { type: 'text', text: 'Now summarize both results.' },
      ],
    });

    expect(converted).toEqual([
      { role: 'tool', tool_call_id: 'toolu_1', content: 'ok' },
      { role: 'tool', tool_call_id: 'toolu_2', content: 'line a\nline b' },
      { role: 'user', content: 'Now summarize both results.' },
    ]);
  });
});

describe('tools and full request conversion', () => {
  it('converts tools and all tool_choice modes', () => {
    expect(convertTools([{ name: 'ping' }])).toEqual([
      {
        type: 'function',
        function: {
          name: 'ping',
          parameters: { type: 'object', properties: {} },
        },
      },
    ]);

    expect(convertToolChoice({ type: 'auto' })).toBe('auto');
    expect(convertToolChoice({ type: 'any' })).toBe('required');
    expect(convertToolChoice({ type: 'none' })).toBe('none');
    expect(convertToolChoice({ type: 'tool', name: 'ping' })).toEqual({
      type: 'function',
      function: { name: 'ping' },
    });
  });

  it('builds OpenAI chat completion payload with optional params', () => {
    const req: AnthropicMessagesRequest = {
      model: 'z-ai/glm4.7',
      system: 'You are concise.',
      messages: [{ role: 'user', content: 'Hi' }],
      max_tokens: 1024,
      temperature: 0.2,
      top_p: 0.9,
      stop_sequences: ['STOP'],
      stream: true,
      tools: [
        {
          name: 'weather',
          description: 'Get weather',
          input_schema: { type: 'object', properties: { city: { type: 'string' } } },
        },
      ],
      tool_choice: { type: 'any' },
    };

    expect(toOpenAIChatRequest(req)).toEqual({
      model: 'z-ai/glm4.7',
      messages: [
        { role: 'system', content: 'You are concise.' },
        { role: 'user', content: 'Hi' },
      ],
      max_tokens: 1024,
      temperature: 0.2,
      top_p: 0.9,
      stop: ['STOP'],
      stream: true,
      tools: [
        {
          type: 'function',
          function: {
            name: 'weather',
            description: 'Get weather',
            parameters: { type: 'object', properties: { city: { type: 'string' } } },
          },
        },
      ],
      tool_choice: 'required',
    });
  });
});
