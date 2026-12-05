import { describe, expect, it, vi } from 'vitest';
import worker, { handleRequest } from '../src/index.ts';
import { DEFAULT_API_BASE_URL, type Env } from '../src/types/env.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Worker HTTP handler', () => {
  it('handles CORS OPTIONS preflight requests', async () => {
    const res = await handleRequest(
      new Request('https://proxy.example.com/v1/messages', { method: 'OPTIONS' }),
      {},
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('x-api-key');
  });

  it('serves /health and / without requiring AUTH_TOKEN', async () => {
    const env: Env = { AUTH_TOKEN: 'secret-token' };

    const healthRes = await handleRequest(new Request('https://proxy.example.com/health'), env);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ status: 'ok' });

    const rootRes = await handleRequest(new Request('https://proxy.example.com/'), env);
    expect(rootRes.status).toBe(200);
    expect(await rootRes.json()).toEqual({ status: 'ok' });
  });

  it('enforces AUTH_TOKEN via x-api-key or case-insensitive Bearer token', async () => {
    const env: Env = { AUTH_TOKEN: 'top-secret', NVIDIA_API_KEY: 'nvapi-123' };

    const missing = await handleRequest(new Request('https://proxy.example.com/v1/models'), env);
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({
      type: 'error',
      error: { type: 'authentication_error', message: 'Invalid API key' },
    });

    const wrong = await handleRequest(
      new Request('https://proxy.example.com/v1/models', {
        headers: { 'x-api-key': 'wrong' },
      }),
      env,
    );
    expect(wrong.status).toBe(401);

    const fetcher = vi.fn(async () => jsonResponse({ data: [] }));
    const okXApiKey = await handleRequest(
      new Request('https://proxy.example.com/v1/models', {
        headers: { 'x-api-key': 'top-secret' },
      }),
      env,
      fetcher,
    );
    expect(okXApiKey.status).toBe(200);

    const okBearer = await handleRequest(
      new Request('https://proxy.example.com/v1/models', {
        headers: { Authorization: 'bearer top-secret' },
      }),
      env,
      fetcher,
    );
    expect(okBearer.status).toBe(200);
  });

  it('returns 404 for unknown routes or unsupported methods', async () => {
    const res = await handleRequest(new Request('https://proxy.example.com/unknown'), {});
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      type: 'error',
      error: { type: 'not_found_error', message: 'Not found' },
    });
  });

  it('returns 500 when NVIDIA_API_KEY is missing on POST /v1/messages', async () => {
    const res = await handleRequest(
      new Request('https://proxy.example.com/v1/messages', {
        method: 'POST',
        body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }),
      }),
      {},
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      type: 'error',
      error: { type: 'api_error', message: 'Server misconfigured: NVIDIA_API_KEY is missing' },
    });
  });

  it('returns 400 for invalid JSON or invalid request payload', async () => {
    const env: Env = { NVIDIA_API_KEY: 'nvapi-123' };

    const badJson = await handleRequest(
      new Request('https://proxy.example.com/v1/messages', {
        method: 'POST',
        body: '{invalid',
      }),
      env,
    );
    expect(badJson.status).toBe(400);

    const badBody = await handleRequest(
      new Request('https://proxy.example.com/v1/messages', {
        method: 'POST',
        body: JSON.stringify({ model: '', messages: [] }),
      }),
      env,
    );
    expect(badBody.status).toBe(400);
    const bodyJson = (await badBody.json()) as { error: { type: string } };
    expect(bodyJson.error.type).toBe('invalid_request_error');
  });

  it('maps upstream HTTP errors to Anthropic error types', async () => {
    const env: Env = { NVIDIA_API_KEY: 'nvapi-123' };
    const cases: Array<[number, string]> = [
      [400, 'invalid_request_error'],
      [401, 'authentication_error'],
      [404, 'not_found_error'],
      [429, 'rate_limit_error'],
      [503, 'overloaded_error'],
      [502, 'api_error'],
    ];

    for (const [status, expectedType] of cases) {
      const fetcher = vi.fn(async () => new Response(`err-${status}`, { status }));
      const res = await handleRequest(
        new Request('https://proxy.example.com/v1/messages', {
          method: 'POST',
          body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }),
        }),
        env,
        fetcher,
      );
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({
        type: 'error',
        error: { type: expectedType, message: `err-${status}` },
      });
    }
  });

  it('proxies non-streaming POST /v1/messages to default or custom API_BASE_URL', async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({
        id: 'chatcmpl_999',
        choices: [{ finish_reason: 'stop', message: { content: 'Pong' } }],
        usage: { prompt_tokens: 4, completion_tokens: 1 },
      }),
    );

    const defaultRes = await handleRequest(
      new Request('https://proxy.example.com/v1/messages', {
        method: 'POST',
        body: JSON.stringify({
          model: 'z-ai/glm4.7',
          messages: [{ role: 'user', content: 'Ping' }],
        }),
      }),
      { NVIDIA_API_KEY: 'nvapi-key' },
      fetcher,
    );

    expect(defaultRes.status).toBe(200);
    expect(fetcher).toHaveBeenCalledWith(
      `${DEFAULT_API_BASE_URL}/chat/completions`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer nvapi-key' }),
      }),
    );
    expect(await defaultRes.json()).toEqual({
      id: 'chatcmpl_999',
      type: 'message',
      role: 'assistant',
      content: [{ type: 'text', text: 'Pong' }],
      model: 'z-ai/glm4.7',
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 4, output_tokens: 1 },
    });

    await handleRequest(
      new Request('https://proxy.example.com/v1/messages', {
        method: 'POST',
        body: JSON.stringify({
          model: 'z-ai/glm4.7',
          messages: [{ role: 'user', content: 'Ping' }],
        }),
      }),
      { NVIDIA_API_KEY: 'nvapi-key', API_BASE_URL: 'https://custom.example.com/v1///' },
      fetcher,
    );
    expect(fetcher).toHaveBeenLastCalledWith(
      'https://custom.example.com/v1/chat/completions',
      expect.anything(),
    );
  });

  it('proxies streaming POST /v1/messages end-to-end', async () => {
    const encoder = new TextEncoder();
    const fetcher = vi.fn(async () => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
            ),
          );
          controller.close();
        },
      });
      return new Response(body, { status: 200 });
    });

    const res = await handleRequest(
      new Request('https://proxy.example.com/v1/messages', {
        method: 'POST',
        body: JSON.stringify({
          model: 'minimaxai/minimax-m2.1',
          messages: [{ role: 'user', content: 'Say OK' }],
          stream: true,
        }),
      }),
      { NVIDIA_API_KEY: 'nvapi-key' },
      fetcher,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    const sseText = await res.text();
    expect(sseText).toContain('event: message_start');
    expect(sseText).toContain('"text":"OK"');
    expect(sseText).toContain('event: message_stop');
  });

  it('proxies GET /v1/models and falls back gracefully on errors', async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({
        data: [{ id: 'minimaxai/minimax-m2.1', created: 1704067200 }, { id: 'z-ai/glm4.7' }],
      }),
    );

    const res = await handleRequest(
      new Request('https://proxy.example.com/v1/models'),
      { NVIDIA_API_KEY: 'nvapi-key' },
      fetcher,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: [
        {
          id: 'minimaxai/minimax-m2.1',
          type: 'model',
          display_name: 'minimaxai/minimax-m2.1',
          created_at: '2024-01-01T00:00:00.000Z',
        },
        {
          id: 'z-ai/glm4.7',
          type: 'model',
          display_name: 'z-ai/glm4.7',
          created_at: '1970-01-01T00:00:00.000Z',
        },
      ],
      has_more: false,
      first_id: 'minimaxai/minimax-m2.1',
      last_id: 'z-ai/glm4.7',
    });

    const missingKeyRes = await handleRequest(
      new Request('https://proxy.example.com/v1/models'),
      {},
    );
    expect(await missingKeyRes.json()).toEqual({
      data: [],
      has_more: false,
      first_id: null,
      last_id: null,
    });

    const failedRes = await handleRequest(
      new Request('https://proxy.example.com/v1/models'),
      { NVIDIA_API_KEY: 'nvapi-key' },
      vi.fn(async () => {
        throw new Error('network error');
      }),
    );
    expect(failedRes.status).toBe(200);
    expect(await failedRes.json()).toEqual({
      data: [],
      has_more: false,
      first_id: null,
      last_id: null,
    });
  });

  it('exposes default Cloudflare Worker fetch handler', async () => {
    const res = await worker.fetch(new Request('https://proxy.example.com/health'), {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});
