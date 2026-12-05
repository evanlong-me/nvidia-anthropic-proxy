import type {
  AnthropicMessagesResponse,
  AnthropicResponseContentBlock,
  AnthropicStopReason,
} from '../types/anthropic.ts';
import type { OpenAIChatCompletionResponse } from '../types/openai.ts';
import { generateMessageId } from '../utils/http.ts';
import { extractThinkFromText } from './think.ts';

export function mapStopReason(
  finishReason: string | null | undefined,
  hasToolCalls: boolean,
): AnthropicStopReason {
  if (hasToolCalls || finishReason === 'tool_calls') {
    return 'tool_use';
  }
  if (finishReason === 'length') {
    return 'max_tokens';
  }
  if (finishReason === 'stop_sequence') {
    return 'stop_sequence';
  }
  return 'end_turn';
}

export function safeParseToolArguments(raw: string | undefined): Record<string, unknown> {
  if (!raw || raw.trim().length === 0) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return { raw };
  }
}

export function toAnthropicMessageResponse(
  data: OpenAIChatCompletionResponse,
  model: string,
): AnthropicMessagesResponse {
  const choice = data.choices?.[0];
  const message = choice?.message;
  const content: AnthropicResponseContentBlock[] = [];

  if (message?.reasoning_content) {
    content.push({ type: 'thinking', thinking: message.reasoning_content });
    if (message.content) {
      content.push({ type: 'text', text: message.content });
    }
  } else if (message?.content) {
    const extracted = extractThinkFromText(message.content);
    if (extracted.thinking) {
      content.push({ type: 'thinking', thinking: extracted.thinking });
    }
    if (extracted.text) {
      content.push({ type: 'text', text: extracted.text });
    }
  }

  const toolCalls = message?.tool_calls ?? [];
  for (const tc of toolCalls) {
    content.push({
      type: 'tool_use',
      id: tc.id,
      name: tc.function.name,
      input: safeParseToolArguments(tc.function.arguments),
    });
  }

  return {
    id: data.id || generateMessageId(),
    type: 'message',
    role: 'assistant',
    content: content.length > 0 ? content : [{ type: 'text', text: '' }],
    model,
    stop_reason: mapStopReason(choice?.finish_reason, toolCalls.length > 0),
    stop_sequence: null,
    usage: {
      input_tokens: data.usage?.prompt_tokens ?? 0,
      output_tokens: data.usage?.completion_tokens ?? 0,
    },
  };
}
