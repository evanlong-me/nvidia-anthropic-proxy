import type { AnthropicStreamEvent } from '../types/anthropic.ts';
import type { OpenAIStreamChunk } from '../types/openai.ts';
import { generateMessageId } from '../utils/http.ts';
import { mapStopReason } from './response.ts';
import { ThinkTagParser } from './think.ts';

interface TrackedToolCall {
  blockIndex: number;
  id: string;
  name: string;
}

export class AnthropicStreamEncoder {
  private readonly model: string;
  private readonly emit: (event: AnthropicStreamEvent) => Promise<void>;
  private readonly thinkParser = new ThinkTagParser();
  private readonly toolCalls = new Map<number, TrackedToolCall>();

  private nextBlockIndex = 0;
  private activeBlock: { type: 'thinking' | 'text'; index: number } | null = null;
  private finishReason: string | null = null;
  private outputTokens = 0;
  private started = false;
  private finished = false;

  constructor(model: string, emit: (event: AnthropicStreamEvent) => Promise<void>) {
    this.model = model;
    this.emit = emit;
  }

  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;

    await this.emit({
      type: 'message_start',
      message: {
        id: generateMessageId(),
        type: 'message',
        role: 'assistant',
        content: [],
        model: this.model,
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 0, output_tokens: 0 },
      },
    });
  }

  async processChunk(chunk: OpenAIStreamChunk): Promise<void> {
    if (this.finished) {
      return;
    }
    if (!this.started) {
      await this.start();
    }

    if (chunk.usage?.completion_tokens !== undefined) {
      this.outputTokens = chunk.usage.completion_tokens;
    }

    const choice = chunk.choices?.[0];
    if (!choice) {
      return;
    }

    const delta = choice.delta;

    if (delta?.reasoning_content) {
      await this.emitThinking(delta.reasoning_content);
    }

    if (delta?.content) {
      for (const segment of this.thinkParser.push(delta.content)) {
        if (segment.type === 'thinking') {
          await this.emitThinking(segment.text);
        } else {
          await this.emitText(segment.text);
        }
      }
    }

    if (delta?.tool_calls) {
      await this.flushThinkParser();
      await this.closeActiveBlock();

      for (const tc of delta.tool_calls) {
        const tcIndex = tc.index ?? 0;
        let tracked = this.toolCalls.get(tcIndex);
        if (!tracked) {
          const blockIndex = this.nextBlockIndex++;
          const id = tc.id ?? `toolu_${tcIndex}_${blockIndex}`;
          const name = tc.function?.name ?? '';
          tracked = { blockIndex, id, name };
          this.toolCalls.set(tcIndex, tracked);

          await this.emit({
            type: 'content_block_start',
            index: blockIndex,
            content_block: {
              type: 'tool_use',
              id,
              name,
              input: {},
            },
          });
        } else if (tc.function?.name && !tracked.name) {
          tracked.name = tc.function.name;
        }

        if (tc.function?.arguments) {
          await this.emit({
            type: 'content_block_delta',
            index: tracked.blockIndex,
            delta: {
              type: 'input_json_delta',
              partial_json: tc.function.arguments,
            },
          });
        }
      }
    }

    if (choice.finish_reason) {
      this.finishReason = choice.finish_reason;
    }
  }

  async finish(): Promise<void> {
    if (this.finished) {
      return;
    }
    this.finished = true;

    if (!this.started) {
      await this.start();
    }

    await this.flushThinkParser();
    await this.closeActiveBlock();

    for (const tracked of this.toolCalls.values()) {
      await this.emit({
        type: 'content_block_stop',
        index: tracked.blockIndex,
      });
    }

    const stopReason = mapStopReason(this.finishReason, this.toolCalls.size > 0);
    await this.emit({
      type: 'message_delta',
      delta: {
        stop_reason: stopReason,
        stop_sequence: null,
      },
      usage: {
        output_tokens: this.outputTokens,
      },
    });

    await this.emit({ type: 'message_stop' });
  }

  private async closeActiveBlock(): Promise<void> {
    if (!this.activeBlock) {
      return;
    }
    const { index } = this.activeBlock;
    this.activeBlock = null;
    await this.emit({
      type: 'content_block_stop',
      index,
    });
  }

  private async emitThinking(text: string): Promise<void> {
    if (!text) {
      return;
    }

    if (this.activeBlock && this.activeBlock.type !== 'thinking') {
      await this.closeActiveBlock();
    }

    if (!this.activeBlock) {
      const index = this.nextBlockIndex++;
      this.activeBlock = { type: 'thinking', index };
      await this.emit({
        type: 'content_block_start',
        index,
        content_block: { type: 'thinking', thinking: '' },
      });
    }

    await this.emit({
      type: 'content_block_delta',
      index: this.activeBlock.index,
      delta: { type: 'thinking_delta', thinking: text },
    });
  }

  private async emitText(text: string): Promise<void> {
    if (!text) {
      return;
    }

    if (this.activeBlock && this.activeBlock.type !== 'text') {
      await this.closeActiveBlock();
    }

    if (!this.activeBlock) {
      const index = this.nextBlockIndex++;
      this.activeBlock = { type: 'text', index };
      await this.emit({
        type: 'content_block_start',
        index,
        content_block: { type: 'text', text: '' },
      });
    }

    await this.emit({
      type: 'content_block_delta',
      index: this.activeBlock.index,
      delta: { type: 'text_delta', text },
    });
  }

  private async flushThinkParser(): Promise<void> {
    for (const segment of this.thinkParser.flush()) {
      if (segment.type === 'thinking') {
        await this.emitThinking(segment.text);
      } else {
        await this.emitText(segment.text);
      }
    }
  }
}

export function formatSseEvent(event: AnthropicStreamEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export function createAnthropicStreamResponse(upstreamResponse: Response, model: string): Response {
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();

  const encoder = new AnthropicStreamEncoder(model, async (event) => {
    await writer.write(textEncoder.encode(formatSseEvent(event)));
  });

  const pump = async (): Promise<void> => {
    const reader = upstreamResponse.body?.getReader();

    try {
      await encoder.start();

      if (!reader) {
        await encoder.finish();
        return;
      }

      let buffer = '';

      const processLine = async (rawLine: string): Promise<boolean> => {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        if (!line.startsWith('data:')) {
          return false;
        }

        const data = line.slice(5).trim();
        if (!data) {
          return false;
        }
        if (data === '[DONE]') {
          return true;
        }

        let parsed: OpenAIStreamChunk;
        try {
          parsed = JSON.parse(data) as OpenAIStreamChunk;
        } catch {
          console.error('JSON parse error in upstream stream:', data);
          return false;
        }

        await encoder.processChunk(parsed);
        return false;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        buffer += textDecoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const isDone = await processLine(line);
          if (isDone) {
            await encoder.finish();
            await reader.cancel().catch(() => {});
            return;
          }
        }
      }

      buffer += textDecoder.decode();
      if (buffer.length > 0) {
        for (const line of buffer.split('\n')) {
          const isDone = await processLine(line);
          if (isDone) {
            break;
          }
        }
      }

      await encoder.finish();
    } catch (error) {
      console.error('Stream processing error:', error);
    } finally {
      reader?.releaseLock();
      await writer.close().catch(() => {});
    }
  };

  void pump();

  return new Response(readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
