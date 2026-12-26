import type { Response } from 'express';
import type { ApiPaginationMeta, ApiResponse } from '../types/index.js';

export function sendSuccess<T>(
  res: Response,
  data: T,
  message = 'Success',
  statusCode = 200,
  meta?: ApiPaginationMeta
): Response {
  const payload: ApiResponse<T> = {
    success: true,
    data,
    message,
    ...(meta ? { meta } : {}),
  };
  return res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  message: string,
  statusCode = 400,
  errors?: Array<{ field?: string; message: string }>
): Response {
  const payload: ApiResponse<null> = {
    success: false,
    data: null,
    message,
    ...(errors && errors.length > 0 ? { errors } : {}),
  };
  return res.status(statusCode).json(payload);
}
