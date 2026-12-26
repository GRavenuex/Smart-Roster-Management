import {
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  MAX_EMPLOYEE_CAPACITY,
  type AdjacentEntry,
  type BackupRecommendation,
  type CalendarDay,
  type DailyEmployeeAvailability,
  type GeneratedRosterEntry,
  type ProcessDayDemand,
  type SchedAssignment,
  type SchedBrandProcess,
  type SchedEmployee,
} from './types.js';
import { getWeekDates, getWeekStartMonday } from './calendar.js';
import { getEmployeeDayAvailability } from './availability.js';
import {
  isAssignmentEffectiveOnDate,
  resolveAndValidateShift,
} from './constraints.js';

export interface RecommendationContext {
  targetDate: string;
  targetBrandProcessId: string;
  days: CalendarDay[];
  employees: SchedEmployee[];
  brandProcesses: SchedBrandProcess[];
  assignments: SchedAssignment[];
  demandMap: Map<string, Map<string, ProcessDayDemand>>;
  availabilityMatrix: Map<string, Map<string, DailyEmployeeAvailability>>;
  entries: GeneratedRosterEntry[];
  adjacentEntries?: AdjacentEntry[];
  maxResults?: number;
}

/**
 * Deterministic, rule-based backup employee recommendation engine.
 * Returns up to 3 strictly legally eligible candidates (never fabricates
 * or suggests candidates who would violate mandatory constraints).
 */
export function getBackupRecommendations(
  ctx: RecommendationContext
): BackupRecommendation[] {
  const {
    targetDate,
    targetBrandProcessId,
    employees,
    brandProcesses,
    assignments,
    demandMap,
    availabilityMatrix,
    entries,
    adjacentEntries = [],
    maxResults = 3,
  } = ctx;

  const targetBp = brandProcesses.find((bp) => bp.id === targetBrandProcessId);
  if (!targetBp || !targetBp.is_active) return [];

  const targetDemand = demandMap.get(targetBrandProcessId)?.get(targetDate);
  if (!targetDemand || !targetDemand.isOperating) return [];

  const empById = new Map(employees.map((e) => [e.id, e]));
  const entryMap = new Map<string, GeneratedRosterEntry>();
  const monthlyWorkingDays = new Map<string, number>();

  for (const e of entries) {
    entryMap.set(`${e.employee_id}:${e.roster_date}`, e);
    if (e.work_status === 'WORKING') {
      monthlyWorkingDays.set(
        e.employee_id,
        (monthlyWorkingDays.get(e.employee_id) || 0) + 1
      );
    }
  }
  const adjMap = new Map(
    adjacentEntries.map((a) => [`${a.employee_id}:${a.roster_date}`, a])
  );

  // Determine target pod affinity (pods of already-assigned employees for this brand-process)
  const targetPods = new Set<string>();
  const bpAssignments = assignments.filter(
    (a) =>
      a.brand_process_id === targetBrandProcessId &&
      isAssignmentEffectiveOnDate(a, targetDate)
  );
  for (const a of bpAssignments) {
    const emp = empById.get(a.employee_id);
    if (emp) targetPods.add(emp.pod_id);
  }

  const weekDates = getWeekDates(getWeekStartMonday(targetDate));
  const candidates: BackupRecommendation[] = [];

  for (const asgn of bpAssignments) {
    const emp = empById.get(asgn.employee_id);
    if (!emp || !emp.is_active) continue;

    const entry = entryMap.get(`${emp.id}:${targetDate}`);
    const avail = getEmployeeDayAvailability(availabilityMatrix, emp.id, targetDate);

    // Must not be on approved leave, comp-off, or mandatory unavailability
    if (avail.status !== 'AVAILABLE') continue;

    // Must not already be allocated to THIS exact brand-process on targetDate
    if (
      entry?.work_status === 'WORKING' &&
      entry.allocations.some((a) => a.brand_process_id === targetBrandProcessId)
    ) {
      continue;
    }

    // If employee is currently on WEEKLY_OFF, verify removing that WO won't violate weekly_offs_per_week
    if (entry?.work_status === 'WEEKLY_OFF') {
      let weeklyOffs = 0;
      for (const wd of weekDates) {
        const st =
          entryMap.get(`${emp.id}:${wd}`)?.work_status ||
          adjMap.get(`${emp.id}:${wd}`)?.work_status;
        if (st === 'WEEKLY_OFF') weeklyOffs += 1;
      }
      if (weeklyOffs - 1 < emp.weekly_offs_per_week) {
        continue; // cannot sacrifice mandatory weekly off
      }
    }

    // Reject if marked LEAVE, COMP_OFF, or UNAVAILABLE in roster entry
    if (
      entry &&
      (entry.work_status === 'LEAVE' ||
        entry.work_status === 'COMP_OFF' ||
        entry.work_status === 'UNAVAILABLE')
    ) {
      continue;
    }

    // Shift compatibility check
    const shiftCheck = resolveAndValidateShift(
      asgn.shift_start || targetDemand.shiftStart,
      asgn.shift_end || targetDemand.shiftEnd,
      DEFAULT_SHIFT_START,
      DEFAULT_SHIFT_END
    );
    if (!shiftCheck.valid) continue;

    // Capacity check
    const currentAllocation =
      entry?.work_status === 'WORKING'
        ? entry.allocations.reduce((sum, a) => sum + a.allocation_percentage, 0)
        : 0;
    const remainingCapacity = MAX_EMPLOYEE_CAPACITY - currentAllocation;
    if (remainingCapacity <= 0) continue;

    // Use the assignment's configured allocation if it fits; otherwise use remaining capacity
    const proposedAllocation = Math.min(asgn.allocation_percentage, remainingCapacity);
    if (proposedAllocation <= 0) continue;

    // If employee currently had a WORKING entry with incompatible shift windows, check
    if (entry?.work_status === 'WORKING') {
      const hasInvalidExisting = entry.allocations.some(
        (existing) =>
          !resolveAndValidateShift(
            existing.shift_start,
            existing.shift_end,
            DEFAULT_SHIFT_START,
            DEFAULT_SHIFT_END
          ).valid
      );
      if (hasInvalidExisting) continue;
    }

    // Compute deterministic ranking score
    const samePod = targetPods.has(emp.pod_id);
    const isBackup = asgn.assignment_type === 'backup';
    const workload = monthlyWorkingDays.get(emp.id) || 0;
    const score =
      (isBackup ? 20 : 15) +
      (remainingCapacity >= asgn.allocation_percentage ? 25 : 10) +
      (samePod ? 15 : 0) +
      Math.round(remainingCapacity / 5) -
      Math.min(workload, 31) * 0.5;

    const reasonParts = [
      `Eligible ${asgn.assignment_type} for ${targetBp.brand_name} ${targetBp.process_name}`,
      'available on this date',
      `${remainingCapacity}% capacity free`,
    ];
    if (entry?.work_status === 'WEEKLY_OFF') {
      reasonParts.push('can reschedule extra weekly off');
    }

    candidates.push({
      employeeId: emp.id,
      employeeCode: emp.employee_code,
      fullName: emp.full_name,
      podId: emp.pod_id,
      podName: emp.pod_name || '—',
      assignmentId: asgn.id,
      assignmentType: asgn.assignment_type,
      currentAllocation,
      remainingCapacity,
      proposedAllocation,
      shiftStart: shiftCheck.start,
      shiftEnd: shiftCheck.end,
      score: Number(score.toFixed(2)),
      reason: `${reasonParts.join(', ')}.`,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.employeeCode.localeCompare(b.employeeCode);
  });

  return candidates.slice(0, maxResults);
}
