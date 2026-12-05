import type {
  AnthropicImageBlock,
  AnthropicMessage,
  AnthropicMessagesRequest,
  AnthropicTool,
  AnthropicToolChoice,
  AnthropicToolResultBlock,
} from '../types/anthropic.ts';
import type {
  OpenAIChatCompletionRequest,
  OpenAIContentPart,
  OpenAIMessage,
  OpenAITool,
  OpenAIToolCall,
  OpenAIToolChoice,
} from '../types/openai.ts';

export type RequestValidationResult =
  | { ok: true; data: AnthropicMessagesRequest }
  | { ok: false; message: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function validateMessagesRequest(body: unknown): RequestValidationResult {
  if (!isPlainObject(body)) {
    return { ok: false, message: 'Request body must be a JSON object' };
  }

  if (typeof body.model !== 'string' || body.model.trim().length === 0) {
    return { ok: false, message: 'model is required and must be a non-empty string' };
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return { ok: false, message: 'messages is required and must be a non-empty array' };
  }

  for (let i = 0; i < body.messages.length; i++) {
    const msg = body.messages[i];
    if (!isPlainObject(msg)) {
      return { ok: false, message: `messages[${i}] must be an object` };
    }
    if (msg.role !== 'user' && msg.role !== 'assistant') {
      return { ok: false, message: `messages[${i}].role must be "user" or "assistant"` };
    }
    if (typeof msg.content !== 'string' && !Array.isArray(msg.content)) {
      return { ok: false, message: `messages[${i}].content must be a string or an array` };
    }
  }

  if (body.system !== undefined && typeof body.system !== 'string' && !Array.isArray(body.system)) {
    return { ok: false, message: 'system must be a string or an array of text blocks' };
  }

  return { ok: true, data: body as unknown as AnthropicMessagesRequest };
}

export function convertSystemPrompt(system: AnthropicMessagesRequest['system']): string | null {
  if (!system) {
    return null;
  }

  if (typeof system === 'string') {
    return system.length > 0 ? system : null;
  }

  const text = system
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n');

  return text.length > 0 ? text : null;
}

function convertImageBlock(block: AnthropicImageBlock): OpenAIContentPart {
  const url =
    block.source.type === 'base64'
      ? `data:${block.source.media_type};base64,${block.source.data}`
      : block.source.url;

  return {
    type: 'image_url',
    image_url: { url },
  };
}

function convertToolResultContent(content: AnthropicToolResultBlock['content']): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((item) => (item.type === 'text' ? item.text : JSON.stringify(item)))
      .join('\n');
  }
  return '';
}

function buildOpenAIContent(parts: OpenAIContentPart[]): string | OpenAIContentPart[] | null {
  if (parts.length === 0) {
    return null;
  }

  if (parts.every((part) => part.type === 'text')) {
    return parts.map((part) => part.text).join('');
  }

  return parts;
}

export function convertMessage(msg: AnthropicMessage): OpenAIMessage[] {
  if (typeof msg.content === 'string') {
    return [{ role: msg.role, content: msg.content }];
  }

  const parts: OpenAIContentPart[] = [];
  const toolCalls: OpenAIToolCall[] = [];
  const toolResults: OpenAIMessage[] = [];

  for (const block of msg.content) {
    switch (block.type) {
      case 'text':
        parts.push({ type: 'text', text: block.text });
        break;
      case 'thinking':
        break;
      case 'image':
        parts.push(convertImageBlock(block));
        break;
      case 'tool_use':
        toolCalls.push({
          id: block.id,
          type: 'function',
          function: {
            name: block.name,
            arguments: JSON.stringify(block.input ?? {}),
          },
        });
        break;
      case 'tool_result':
        toolResults.push({
          role: 'tool',
          tool_call_id: block.tool_use_id,
          content: convertToolResultContent(block.content),
        });
        break;
    }
  }

  if (toolResults.length > 0) {
    const messages: OpenAIMessage[] = [...toolResults];
    const trailing = buildOpenAIContent(parts);
    if (trailing !== null && (typeof trailing !== 'string' || trailing.length > 0)) {
      messages.push({ role: 'user', content: trailing });
    }
    return messages;
  }

  if (msg.role === 'assistant' && toolCalls.length > 0) {
    const content = buildOpenAIContent(parts);
    return [
      {
        role: 'assistant',
        content: typeof content === 'string' && content.length === 0 ? null : content,
        tool_calls: toolCalls,
      },
    ];
  }

  return [
    {
      role: msg.role,
      content: buildOpenAIContent(parts) ?? '',
    },
  ];
}

export function convertTools(tools: AnthropicTool[]): OpenAITool[] {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      ...(tool.description !== undefined ? { description: tool.description } : {}),
      parameters: tool.input_schema ?? { type: 'object', properties: {} },
    },
  }));
}

export function convertToolChoice(toolChoice: AnthropicToolChoice): OpenAIToolChoice {
  switch (toolChoice.type) {
    case 'auto':
      return 'auto';
    case 'any':
      return 'required';
    case 'none':
      return 'none';
    case 'tool':
      return {
        type: 'function',
        function: { name: toolChoice.name },
      };
  }
}

export function toOpenAIChatRequest(body: AnthropicMessagesRequest): OpenAIChatCompletionRequest {
  const messages: OpenAIMessage[] = [];

  const systemContent = convertSystemPrompt(body.system);
  if (systemContent !== null) {
    messages.push({ role: 'system', content: systemContent });
  }

  for (const msg of body.messages) {
    messages.push(...convertMessage(msg));
  }

  const payload: OpenAIChatCompletionRequest = {
    model: body.model,
    messages,
    stream: Boolean(body.stream),
  };

  if (body.max_tokens !== undefined) payload.max_tokens = body.max_tokens;
  if (body.temperature !== undefined) payload.temperature = body.temperature;
  if (body.top_p !== undefined) payload.top_p = body.top_p;
  if (body.stop_sequences !== undefined) payload.stop = body.stop_sequences;

  if (body.tools && body.tools.length > 0) {
    payload.tools = convertTools(body.tools);
    if (body.tool_choice) {
      payload.tool_choice = convertToolChoice(body.tool_choice);
    }
  }

  return payload;
}
