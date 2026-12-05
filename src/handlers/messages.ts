import { createUpstreamClient, type Fetcher } from '../client/upstream.ts';
import { toOpenAIChatRequest, validateMessagesRequest } from '../converters/request.ts';
import { toAnthropicMessageResponse } from '../converters/response.ts';
import { createAnthropicStreamResponse } from '../converters/stream.ts';
import type { AnthropicErrorType } from '../types/anthropic.ts';
import type { Env } from '../types/env.ts';
import type { OpenAIChatCompletionResponse } from '../types/openai.ts';
import { errorResponse, jsonResponse } from '../utils/http.ts';

export function mapUpstreamErrorType(status: number): AnthropicErrorType {
  if (status === 400) return 'invalid_request_error';
  if (status === 401 || status === 403) return 'authentication_error';
  if (status === 404) return 'not_found_error';
  if (status === 429) return 'rate_limit_error';
  if (status === 503 || status === 529) return 'overloaded_error';
  return 'api_error';
}

export async function handleMessages(
  request: Request,
  env: Env,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const client = createUpstreamClient(env, fetcher);
  if (!client) {
    return errorResponse('api_error', 'Server misconfigured: NVIDIA_API_KEY is missing', 500);
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return errorResponse('invalid_request_error', 'Invalid JSON in request body', 400);
  }

  const validation = validateMessagesRequest(rawBody);
  if (!validation.ok) {
    return errorResponse('invalid_request_error', validation.message, 400);
  }

  const anthropicRequest = validation.data;
  const openAIPayload = toOpenAIChatRequest(anthropicRequest);

  const upstreamResponse = await client.createChatCompletion(openAIPayload, request.signal);
  if (!upstreamResponse.ok) {
    const errorMessage = await upstreamResponse.text();
    return errorResponse(
      mapUpstreamErrorType(upstreamResponse.status),
      errorMessage || `Upstream error: ${upstreamResponse.status}`,
      upstreamResponse.status,
    );
  }

  if (anthropicRequest.stream) {
    return createAnthropicStreamResponse(upstreamResponse, anthropicRequest.model);
  }

  const data = (await upstreamResponse.json()) as OpenAIChatCompletionResponse;
  return jsonResponse(toAnthropicMessageResponse(data, anthropicRequest.model));
}
