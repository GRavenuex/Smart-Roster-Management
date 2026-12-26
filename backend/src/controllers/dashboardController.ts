import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import * as dashboardService from '../services/dashboardService.js';

export async function getSummary(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await dashboardService.getDashboardSummary(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Dashboard summary retrieved.');
  } catch (err) {
    next(err);
  }
}
