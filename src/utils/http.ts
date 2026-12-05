import type { AnthropicErrorResponse, AnthropicErrorType } from '../types/anthropic.ts';
import type { Env } from '../types/env.ts';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, x-api-key, anthropic-version, anthropic-beta',
} as const;

const encoder = new TextEncoder();

export function corsPreflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

export function errorResponse(type: AnthropicErrorType, message: string, status: number): Response {
  const payload: AnthropicErrorResponse = {
    type: 'error',
    error: { type, message },
  };
  return jsonResponse(payload, status);
}

export function extractClientApiKey(request: Request): string | null {
  const xApiKey = request.headers.get('x-api-key');
  if (xApiKey !== null && xApiKey.trim().length > 0) {
    return xApiKey.trim();
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  const bearerToken = match?.[1]?.trim();
  return bearerToken && bearerToken.length > 0 ? bearerToken : null;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  const maxLength = Math.max(bytesA.length, bytesB.length);

  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLength; i++) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0);
  }
  return diff === 0;
}

export function authenticateRequest(request: Request, env: Env): Response | null {
  const expectedToken = env.AUTH_TOKEN?.trim();
  if (!expectedToken) {
    return null;
  }

  const providedToken = extractClientApiKey(request);
  if (!providedToken || !timingSafeStringEqual(providedToken, expectedToken)) {
    return errorResponse('authentication_error', 'Invalid API key', 401);
  }

  return null;
}

export function generateMessageId(): string {
  return `msg_${crypto.randomUUID().replace(/-/g, '')}`;
}
