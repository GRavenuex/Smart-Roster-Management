import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as holidayService from '../services/holidayService.js';

function assertUuid(id: unknown): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError('Invalid identifier format.', 400);
  return parsed.data;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await holidayService.listHolidays(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Holidays retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await holidayService.createHoliday(authReq.supabase!, req.body);
    sendSuccess(res, data, 'Public holiday added successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await holidayService.updateHoliday(authReq.supabase!, id, req.body);
    sendSuccess(res, data, 'Public holiday updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await holidayService.deleteHoliday(authReq.supabase!, id);
    sendSuccess(res, data, 'Public holiday deleted successfully.');
  } catch (err) {
    next(err);
  }
}
