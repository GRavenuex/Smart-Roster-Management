import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as assignmentService from '../services/assignmentService.js';

function assertUuid(id: unknown): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError('Invalid identifier format.', 400);
  return parsed.data;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const result = await assignmentService.listAssignments(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, result.items, 'Resource assignments retrieved.', 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await assignmentService.getAssignmentById(authReq.supabase!, id);
    sendSuccess(res, data, 'Resource assignment retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const { assignment, warning } = await assignmentService.createAssignment(
      authReq.supabase!,
      req.body
    );
    sendSuccess(
      res,
      { ...assignment, warning },
      warning
        ? `Assignment created. ${warning}`
        : 'Resource assignment created successfully.',
      201
    );
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const { assignment, warning } = await assignmentService.updateAssignment(
      authReq.supabase!,
      id,
      req.body
    );
    sendSuccess(
      res,
      { ...assignment, warning },
      warning
        ? `Assignment updated. ${warning}`
        : 'Resource assignment updated successfully.'
    );
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await assignmentService.archiveAssignment(authReq.supabase!, id);
    sendSuccess(res, data, 'Resource assignment archived successfully.');
  } catch (err) {
    next(err);
  }
}
