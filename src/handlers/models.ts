import { createUpstreamClient, type Fetcher } from '../client/upstream.ts';
import type { AnthropicModelInfo, AnthropicModelsListResponse } from '../types/anthropic.ts';
import type { Env } from '../types/env.ts';
import type { OpenAIModelsResponse } from '../types/openai.ts';
import { jsonResponse } from '../utils/http.ts';

const EMPTY_MODELS_RESPONSE: AnthropicModelsListResponse = {
  data: [],
  has_more: false,
  first_id: null,
  last_id: null,
};

const FALLBACK_CREATED_AT = '1970-01-01T00:00:00.000Z';

function toCreatedAtIso(created: number | undefined): string {
  if (typeof created !== 'number' || !Number.isFinite(created)) {
    return FALLBACK_CREATED_AT;
  }
  return new Date(created * 1000).toISOString();
}

export async function handleModels(
  request: Request,
  env: Env,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  const client = createUpstreamClient(env, fetcher);
  if (!client) {
    return jsonResponse(EMPTY_MODELS_RESPONSE);
  }

  try {
    const upstreamResponse = await client.listModels(request.signal);
    if (!upstreamResponse.ok) {
      return jsonResponse(EMPTY_MODELS_RESPONSE);
    }

    const payload = (await upstreamResponse.json()) as OpenAIModelsResponse;
    const rawModels = Array.isArray(payload.data) ? payload.data : [];

    const models: AnthropicModelInfo[] = rawModels.map((model) => ({
      id: model.id,
      type: 'model',
      display_name: model.id,
      created_at: toCreatedAtIso(model.created),
    }));

    const response: AnthropicModelsListResponse = {
      data: models,
      has_more: false,
      first_id: models[0]?.id ?? null,
      last_id: models.at(-1)?.id ?? null,
    };

    return jsonResponse(response);
  } catch {
    return jsonResponse(EMPTY_MODELS_RESPONSE);
  }
}
