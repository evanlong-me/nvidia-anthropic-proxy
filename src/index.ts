import type { Fetcher } from './client/upstream.ts';
import { handleMessages } from './handlers/messages.ts';
import { handleModels } from './handlers/models.ts';
import type { Env } from './types/env.ts';
import {
  authenticateRequest,
  corsPreflightResponse,
  errorResponse,
  jsonResponse,
} from './utils/http.ts';

export async function handleRequest(
  request: Request,
  env: Env,
  fetcher: Fetcher = fetch,
): Promise<Response> {
  try {
    if (request.method === 'OPTIONS') {
      return corsPreflightResponse();
    }

    const url = new URL(request.url);

    if ((url.pathname === '/health' || url.pathname === '/') && request.method === 'GET') {
      return jsonResponse({ status: 'ok' });
    }

    const authFailure = authenticateRequest(request, env);
    if (authFailure) {
      return authFailure;
    }

    if (url.pathname === '/v1/messages' && request.method === 'POST') {
      return await handleMessages(request, env, fetcher);
    }

    if (url.pathname === '/v1/models' && request.method === 'GET') {
      return await handleModels(request, env, fetcher);
    }

    return errorResponse('not_found_error', 'Not found', 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    return errorResponse('api_error', message, 500);
  }
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
