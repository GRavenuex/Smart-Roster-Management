import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodTypeAny } from 'zod';
import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/apiResponse.js';

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors = result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      next(new AppError('Validation failed. Please check the submitted fields.', 400, errors));
      return;
    }
    req.body = result.data;
    next();
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    sendError(res, err.message, err.statusCode, err.errors);
    return;
  }

  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    sendError(res, 'Validation failed.', 400, errors);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 'Invalid JSON request body.', 400);
    return;
  }

  console.error('Unhandled API error:', err);
  sendError(res, 'An unexpected server error occurred.', 500);
}

export function notFoundHandler(_req: Request, res: Response): void {
  sendError(res, 'API endpoint not found.', 404);
}
