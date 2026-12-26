import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as brandProcessService from '../services/brandProcessService.js';

function assertUuid(id: unknown): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError('Invalid identifier format.', 400);
  return parsed.data;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await brandProcessService.listBrandProcesses(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Brand processes retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await brandProcessService.createBrandProcess(authReq.supabase!, req.body);
    sendSuccess(res, data, 'Process added to brand successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await brandProcessService.updateBrandProcess(
      authReq.supabase!,
      id,
      req.body
    );
    sendSuccess(res, data, 'Brand process updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const result = await brandProcessService.removeBrandProcess(authReq.supabase!, id);
    sendSuccess(
      res,
      result.record,
      result.archived
        ? 'Brand process has linked history/assignments and was archived instead.'
        : 'Process removed from brand successfully.'
    );
  } catch (err) {
    next(err);
  }
}
