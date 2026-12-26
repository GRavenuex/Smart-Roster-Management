import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as availabilityService from '../services/availabilityService.js';

function assertUuid(id: unknown): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError('Invalid identifier format.', 400);
  return parsed.data;
}

export async function listForEmployee(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const employeeId = assertUuid(req.params.id);
    const data = await availabilityService.listEmployeeAvailability(
      authReq.supabase!,
      employeeId
    );
    sendSuccess(res, data, 'Employee availability retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function createForEmployee(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const employeeId = assertUuid(req.params.id);
    const data = await availabilityService.createEmployeeAvailability(
      authReq.supabase!,
      employeeId,
      req.body
    );
    sendSuccess(res, data, 'Availability rule added successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await availabilityService.updateAvailability(
      authReq.supabase!,
      id,
      req.body
    );
    sendSuccess(res, data, 'Availability rule updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await availabilityService.deleteAvailability(authReq.supabase!, id);
    sendSuccess(res, data, 'Availability rule deleted successfully.');
  } catch (err) {
    next(err);
  }
}
