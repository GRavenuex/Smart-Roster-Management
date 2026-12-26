import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as employeeService from '../services/employeeService.js';

function assertUuid(id: unknown): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError('Invalid identifier format.', 400);
  return parsed.data;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const result = await employeeService.listEmployees(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, result.items, 'Employees retrieved.', 200, result.meta);
  } catch (err) {
    next(err);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await employeeService.getEmployeeById(authReq.supabase!, id);
    sendSuccess(res, data, 'Employee retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function create(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await employeeService.createEmployee(authReq.supabase!, req.body);
    sendSuccess(res, data, 'Employee created successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await employeeService.updateEmployee(authReq.supabase!, id, req.body);
    sendSuccess(res, data, 'Employee updated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id);
    const data = await employeeService.archiveEmployee(authReq.supabase!, id);
    sendSuccess(res, data, 'Employee archived successfully.');
  } catch (err) {
    next(err);
  }
}
