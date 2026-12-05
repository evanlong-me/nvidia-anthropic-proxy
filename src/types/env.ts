export const DEFAULT_API_BASE_URL = 'https://integrate.api.nvidia.com/v1';

export interface Env {
  NVIDIA_API_KEY?: string;
  AUTH_TOKEN?: string;
  API_BASE_URL?: string;
}

export function resolveApiBaseUrl(env: Env): string {
  const configured = env.API_BASE_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}
