import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as leaveService from '../services/leaveService.js';

function assertUuid(id: unknown): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError('Invalid identifier format.', 400);
  return parsed.data;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await leaveService.listLeaves(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Leave records retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await leaveService.getLeaveById(authReq.supabase!, id);
    sendSuccess(res, data, 'Leave record retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await leaveService.createLeave(authReq.supabase!, req.body);
    sendSuccess(res, data, 'Leave record created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await leaveService.updateLeave(authReq.supabase!, id, req.body);
    sendSuccess(res, data, 'Leave record updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await leaveService.cancelOrDeleteLeave(authReq.supabase!, id);
    sendSuccess(res, data, 'Leave record cancelled successfully.');
  } catch (err) {
    next(err);
  }
}
