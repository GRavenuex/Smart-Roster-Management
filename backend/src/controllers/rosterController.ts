import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { uuidSchema } from '../validators/common.js';
import * as schedulerService from '../scheduling/scheduler.service.js';

function assertUuid(id: unknown, label = 'identifier'): string {
  const parsed = uuidSchema.safeParse(id);
  if (!parsed.success) throw new AppError(`Invalid ${label} format.`, 400);
  return parsed.data;
}

export async function list(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const data = await schedulerService.listRosters(
      authReq.supabase!,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Rosters retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.getRosterDetail(authReq.supabase!, id);
    sendSuccess(res, data, 'Roster retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function generate(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const { month, year } = req.body;
    const data = await schedulerService.generateRosterForMonth(
      authReq.supabase!,
      authReq.user!.id,
      month,
      year
    );
    sendSuccess(res, data, 'Monthly roster generated successfully.', 201);
  } catch (err) {
    next(err);
  }
}

export async function regenerate(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.regenerateDraftRoster(
      authReq.supabase!,
      id,
      Boolean(req.body.preserve_manual_overrides)
    );
    sendSuccess(res, data, 'Draft roster regenerated successfully.');
  } catch (err) {
    next(err);
  }
}

export async function validate(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.validateExistingRoster(authReq.supabase!, id);
    sendSuccess(res, data, 'Roster validation completed.');
  } catch (err) {
    next(err);
  }
}

export async function publish(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.publishRoster(
      authReq.supabase!,
      authReq.user!.id,
      id,
      Boolean(req.body.acknowledge_warnings)
    );
    sendSuccess(res, data, 'Roster published successfully.');
  } catch (err) {
    next(err);
  }
}

export async function revise(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.revisePublishedRoster(
      authReq.supabase!,
      authReq.user!.id,
      id
    );
    sendSuccess(res, data, 'Draft revision created from published roster.', 201);
  } catch (err) {
    next(err);
  }
}

export async function listEntries(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const detail = await schedulerService.getRosterDetail(authReq.supabase!, id);
    let entries = detail.entries;
    if (typeof req.query.employee_id === 'string' && req.query.employee_id) {
      entries = entries.filter((e) => e.employee_id === req.query.employee_id);
    }
    if (typeof req.query.date === 'string' && req.query.date) {
      entries = entries.filter((e) => e.roster_date === req.query.date);
    }
    sendSuccess(res, entries, 'Roster entries retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getEntry(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const entryId = assertUuid(req.params.entryId, 'entry ID');
    const data = await schedulerService.getRosterEntryDetail(
      authReq.supabase!,
      id,
      entryId
    );
    sendSuccess(res, data, 'Roster entry retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function previewEntry(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const entryId = assertUuid(req.params.entryId, 'entry ID');
    const data = await schedulerService.previewOrApplyEntryEdit(
      authReq.supabase!,
      id,
      entryId,
      req.body,
      false
    );
    sendSuccess(res, data, 'Edit impact preview calculated.');
  } catch (err) {
    next(err);
  }
}

export async function updateEntry(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const entryId = assertUuid(req.params.entryId, 'entry ID');
    const data = await schedulerService.previewOrApplyEntryEdit(
      authReq.supabase!,
      id,
      entryId,
      req.body,
      true
    );
    sendSuccess(res, data, 'Roster entry updated and revalidated.');
  } catch (err) {
    next(err);
  }
}

export async function listAllocations(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const detail = await schedulerService.getRosterDetail(authReq.supabase!, id);
    const items = detail.entries.flatMap((e) =>
      e.allocations.map((a) => ({
        ...a,
        roster_entry_id: e.id,
        employee_id: e.employee_id,
        roster_date: e.roster_date,
      }))
    );
    sendSuccess(res, items, 'Roster allocations retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function createAllocation(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const rosterId = assertUuid(req.params.id, 'roster ID');
    const { roster_entry_id, brand_process_id, allocation_percentage, shift_start, shift_end, employee_assignment_id } = req.body;
    const detail = await schedulerService.getRosterEntryDetail(
      authReq.supabase!,
      rosterId,
      roster_entry_id
    );
    const existing = detail.entry.allocations.map((a: {
      employee_assignment_id: string | null;
      brand_process_id: string;
      allocation_percentage: number;
      shift_start: string | null;
      shift_end: string | null;
    }) => ({
      employee_assignment_id: a.employee_assignment_id,
      brand_process_id: a.brand_process_id,
      allocation_percentage: a.allocation_percentage,
      shift_start: a.shift_start ? String(a.shift_start).slice(0, 5) : null,
      shift_end: a.shift_end ? String(a.shift_end).slice(0, 5) : null,
    }));
    const data = await schedulerService.previewOrApplyEntryEdit(
      authReq.supabase!,
      rosterId,
      roster_entry_id,
      {
        work_status: 'WORKING',
        allocations: [
          ...existing,
          {
            employee_assignment_id: employee_assignment_id ?? null,
            brand_process_id,
            allocation_percentage,
            shift_start: shift_start ?? null,
            shift_end: shift_end ?? null,
          },
        ],
        acknowledge_impact: true,
      },
      true
    );
    sendSuccess(res, data, 'Allocation added and roster revalidated.', 201);
  } catch (err) {
    next(err);
  }
}

export async function updateAllocation(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const rosterId = assertUuid(req.params.id, 'roster ID');
    const allocationId = assertUuid(req.params.allocationId, 'allocation ID');
    const { data: alloc, error } = await authReq.supabase!
      .from('roster_allocations')
      .select('*, entry:roster_entries!inner(id, roster_id)')
      .eq('id', allocationId)
      .single();
    if (error || !alloc) throw new AppError('Allocation not found.', 404);
    const entryObj = Array.isArray(alloc.entry) ? alloc.entry[0] : alloc.entry;
    if (entryObj?.roster_id !== rosterId) throw new AppError('Allocation does not belong to this roster.', 404);

    const detail = await schedulerService.getRosterEntryDetail(
      authReq.supabase!,
      rosterId,
      alloc.roster_entry_id
    );
    const nextAllocs = detail.entry.allocations.map((a: {
      id: string;
      employee_assignment_id: string | null;
      brand_process_id: string;
      allocation_percentage: number;
      shift_start: string | null;
      shift_end: string | null;
    }) => ({
      employee_assignment_id: a.employee_assignment_id,
      brand_process_id: a.brand_process_id,
      allocation_percentage:
        a.id === allocationId && req.body.allocation_percentage !== undefined
          ? req.body.allocation_percentage
          : a.allocation_percentage,
      shift_start:
        a.id === allocationId && req.body.shift_start !== undefined
          ? req.body.shift_start
          : a.shift_start ? String(a.shift_start).slice(0, 5) : null,
      shift_end:
        a.id === allocationId && req.body.shift_end !== undefined
          ? req.body.shift_end
          : a.shift_end ? String(a.shift_end).slice(0, 5) : null,
    }));

    const data = await schedulerService.previewOrApplyEntryEdit(
      authReq.supabase!,
      rosterId,
      alloc.roster_entry_id,
      { work_status: 'WORKING', allocations: nextAllocs, acknowledge_impact: true },
      true
    );
    sendSuccess(res, data, 'Allocation updated and roster revalidated.');
  } catch (err) {
    next(err);
  }
}

export async function deleteAllocation(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const rosterId = assertUuid(req.params.id, 'roster ID');
    const allocationId = assertUuid(req.params.allocationId, 'allocation ID');
    const { data: alloc, error } = await authReq.supabase!
      .from('roster_allocations')
      .select('id, roster_entry_id, entry:roster_entries!inner(roster_id)')
      .eq('id', allocationId)
      .single();
    if (error || !alloc) throw mapSupabaseError(error, 'Allocation not found.');
    const entryObj = Array.isArray(alloc.entry) ? alloc.entry[0] : alloc.entry;
    if (entryObj?.roster_id !== rosterId) throw new AppError('Allocation does not belong to this roster.', 404);

    const detail = await schedulerService.getRosterEntryDetail(
      authReq.supabase!,
      rosterId,
      alloc.roster_entry_id
    );
    const nextAllocs = detail.entry.allocations
      .filter((a: { id: string }) => a.id !== allocationId)
      .map((a: {
        employee_assignment_id: string | null;
        brand_process_id: string;
        allocation_percentage: number;
        shift_start: string | null;
        shift_end: string | null;
      }) => ({
        employee_assignment_id: a.employee_assignment_id,
        brand_process_id: a.brand_process_id,
        allocation_percentage: a.allocation_percentage,
        shift_start: a.shift_start ? String(a.shift_start).slice(0, 5) : null,
        shift_end: a.shift_end ? String(a.shift_end).slice(0, 5) : null,
      }));

    const data = await schedulerService.previewOrApplyEntryEdit(
      authReq.supabase!,
      rosterId,
      alloc.roster_entry_id,
      { work_status: detail.entry.work_status, allocations: nextAllocs, acknowledge_impact: true },
      true
    );
    sendSuccess(res, data, 'Allocation removed and roster revalidated.');
  } catch (err) {
    next(err);
  }
}

export async function getCoverage(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const detail = await schedulerService.getRosterDetail(authReq.supabase!, id);
    sendSuccess(res, detail.coverage, 'Roster coverage retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getBrandCoverage(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const detail = await schedulerService.getRosterDetail(authReq.supabase!, id);
    const brandId = typeof req.query.brand_id === 'string' ? req.query.brand_id : '';
    const items = brandId
      ? detail.coverage.byProcessDay.filter((c) => c.brandId === brandId)
      : detail.coverage.byProcessDay;
    sendSuccess(res, items, 'Brand coverage retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getProcessCoverage(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const detail = await schedulerService.getRosterDetail(authReq.supabase!, id);
    const processId = typeof req.query.process_id === 'string' ? req.query.process_id : '';
    const items = processId
      ? detail.coverage.byProcessDay.filter((c) => c.processId === processId)
      : detail.coverage.byProcessDay;
    sendSuccess(res, items, 'Process coverage retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getSummary(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const detail = await schedulerService.getRosterDetail(authReq.supabase!, id);
    sendSuccess(res, { roster: detail.roster, summary: detail.summary }, 'Roster summary retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getReports(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.getRosterReports(
      authReq.supabase!,
      id,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Roster reports generated.');
  } catch (err) {
    next(err);
  }
}

export async function listConflicts(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'roster ID');
    const data = await schedulerService.listRosterConflicts(
      authReq.supabase!,
      id,
      req.query as Record<string, unknown>
    );
    sendSuccess(res, data, 'Conflicts retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getConflict(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'conflict ID');
    const data = await schedulerService.getConflictDetailAndRecommendations(
      authReq.supabase!,
      id
    );
    sendSuccess(res, data.conflict, 'Conflict retrieved.');
  } catch (err) {
    next(err);
  }
}

export async function getRecommendations(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'conflict ID');
    const data = await schedulerService.getConflictDetailAndRecommendations(
      authReq.supabase!,
      id
    );
    sendSuccess(res, data, 'Backup recommendations calculated.');
  } catch (err) {
    next(err);
  }
}

export async function applyRecommendation(req: Request, res: Response, next: NextFunction) {
  try {
    const authReq = req as AuthenticatedRequest;
    const id = assertUuid(req.params.id, 'conflict ID');
    const data = await schedulerService.applyConflictRecommendation(
      authReq.supabase!,
      id,
      req.body.employee_id
    );
    sendSuccess(
      res,
      data,
      `${data.appliedEmployee.fullName} assigned as backup and roster revalidated.`
    );
  } catch (err) {
    next(err);
  }
}
