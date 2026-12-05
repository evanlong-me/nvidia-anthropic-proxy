import { type Env, resolveApiBaseUrl } from '../types/env.ts';
import type { OpenAIChatCompletionRequest } from '../types/openai.ts';

export type Fetcher = typeof fetch;

export class UpstreamClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetcher: Fetcher;

  constructor(baseUrl: string, apiKey: string, fetcher: Fetcher = fetch) {
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.fetcher = fetcher;
  }

  async createChatCompletion(
    payload: OpenAIChatCompletionRequest,
    signal?: AbortSignal,
  ): Promise<Response> {
    return this.fetcher(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
  }

  async listModels(signal?: AbortSignal): Promise<Response> {
    return this.fetcher(`${this.baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal,
    });
  }
}

export function createUpstreamClient(env: Env, fetcher: Fetcher = fetch): UpstreamClient | null {
  const apiKey = env.NVIDIA_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  return new UpstreamClient(resolveApiBaseUrl(env), apiKey, fetcher);
}
