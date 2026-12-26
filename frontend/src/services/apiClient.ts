import { supabase } from './supabaseClient';
import type { ApiPaginationMeta, ApiResponse } from '../types';

const DEFAULT_API_URL = import.meta.env.PROD
  ? '/api'
  : 'http://localhost:5000/api';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_URL
).replace(/\/+$/, '');

export class ApiError extends Error {
  public readonly status: number;
  public readonly errors?: Array<{ field?: string; message: string }>;

  constructor(
    message: string,
    status: number,
    errors?: Array<{ field?: string; message: string }>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
  }
}

export interface PaginatedResult<T> {
  items: T[];
  meta: ApiPaginationMeta;
}

type QueryParams = Record<string, string | number | boolean | undefined | null>;

function buildQuery(params?: QueryParams): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value) !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  params?: QueryParams
): Promise<ApiResponse<T>> {
  let token: string | undefined;
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}${buildQuery(params)}`, {
    ...options,
    headers,
  });

  let payload: ApiResponse<T> | null = null;
  try {
    payload = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(
      'Unable to parse server response. Check that the backend API is running.',
      res.status
    );
  }

  if (!res.ok || !payload.success) {
    throw new ApiError(
      payload?.message || `Request failed with status ${res.status}.`,
      res.status,
      payload?.errors
    );
  }

  return payload;
}

export const api = {
  get: <T>(path: string, params?: QueryParams) =>
    request<T>(path, { method: 'GET' }, params),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
