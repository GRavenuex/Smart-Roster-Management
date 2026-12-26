import {
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  type CalendarDay,
  type CoverageStatus,
  type CoverageSummary,
  type GeneratedRosterEntry,
  type ProcessDayCoverage,
  type ProcessDayDemand,
  type SchedAssignment,
  type SchedBrandProcess,
  type SchedEmployee,
  type SchedWorkingRule,
} from './types.js';
import {
  evaluateEmployeeAllocations,
  isAssignmentEffectiveOnDate,
  normalizeHHMM,
} from './constraints.js';

/**
 * Evaluates operational demand for a single brand-process on a single date.
 * Precedence:
 *   1. Explicit date-specific staffing override (does NOT reopen a closed day unless reopen_closed_day === true)
 *   2. Operating weekday & public holiday rules
 *   3. Weekday-specific staffing override
 *   4. Default minimum_staff
 */
export function evaluateProcessDayDemand(
  brandProcess: SchedBrandProcess,
  rule: SchedWorkingRule | undefined,
  day: CalendarDay,
  defaultShiftStart = DEFAULT_SHIFT_START,
  defaultShiftEnd = DEFAULT_SHIFT_END
): ProcessDayDemand {
  // If no working rule configured yet, treat as closed with clear note so scheduler doesn't invent requirements
  if (!rule || !brandProcess.is_active) {
    return {
      brandProcessId: brandProcess.id,
      date: day.date,
      isOperating: false,
      isHoliday: day.isHoliday,
      requiredStaff: 0,
      closedReason: !brandProcess.is_active
        ? 'Brand process inactive'
        : 'No working rule configured',
      shiftStart: defaultShiftStart,
      shiftEnd: defaultShiftEnd,
      overrideReason: null,
    };
  }

  const shiftStart = normalizeHHMM(rule.shift_start) || defaultShiftStart;
  const shiftEnd = normalizeHHMM(rule.shift_end) || defaultShiftEnd;

  const isWorkingWeekday = rule.working_days.includes(day.weekday);
  const closedByHoliday = day.isHoliday && !rule.works_on_public_holidays;

  const dateOverride = (rule.date_staffing_overrides || []).find(
    (ov) => ov.date === day.date
  );

  // Explicit date override can only reopen a closed day when reopen_closed_day === true
  const baseOpen = isWorkingWeekday && !closedByHoliday;
  const isOperating = dateOverride?.reopen_closed_day ? true : baseOpen;

  if (!isOperating) {
    return {
      brandProcessId: brandProcess.id,
      date: day.date,
      isOperating: false,
      isHoliday: day.isHoliday,
      requiredStaff: 0,
      closedReason: closedByHoliday
        ? `Closed for public holiday (${day.holidayName})`
        : `Closed on ${day.weekdayShort}`,
      shiftStart,
      shiftEnd,
      overrideReason: null,
    };
  }

  // Precedence: date override > weekday override > default minimum_staff
  const weekdayOverride =
    rule.weekday_staffing_overrides?.[String(day.weekday)] ?? undefined;

  let requiredStaff = rule.minimum_staff;
  let overrideReason: string | null = null;

  if (typeof weekdayOverride === 'number' && weekdayOverride >= 1) {
    requiredStaff = weekdayOverride;
    overrideReason = `Weekday override (${day.weekdayShort}: min ${weekdayOverride})`;
  }
  if (dateOverride && typeof dateOverride.minimum_staff === 'number' && dateOverride.minimum_staff >= 1) {
    requiredStaff = dateOverride.minimum_staff;
    overrideReason = dateOverride.reason || `Date override (${day.date}: min ${dateOverride.minimum_staff})`;
  }

  return {
    brandProcessId: brandProcess.id,
    date: day.date,
    isOperating: true,
    isHoliday: day.isHoliday,
    requiredStaff,
    closedReason: null,
    shiftStart,
    shiftEnd,
    overrideReason,
  };
}

export function buildDemandCalendar(
  brandProcesses: SchedBrandProcess[],
  workingRules: SchedWorkingRule[],
  days: CalendarDay[],
  defaultShiftStart = DEFAULT_SHIFT_START,
  defaultShiftEnd = DEFAULT_SHIFT_END
): Map<string, Map<string, ProcessDayDemand>> {
  const ruleByBp = new Map<string, SchedWorkingRule>();
  for (const r of workingRules) {
    ruleByBp.set(r.brand_process_id, r);
  }

  const demandMap = new Map<string, Map<string, ProcessDayDemand>>();
  for (const bp of brandProcesses) {
    if (!bp.is_active) continue;
    const rule = ruleByBp.get(bp.id);
    const dayMap = new Map<string, ProcessDayDemand>();
    for (const day of days) {
      dayMap.set(
        day.date,
        evaluateProcessDayDemand(bp, rule, day, defaultShiftStart, defaultShiftEnd)
      );
    }
    demandMap.set(bp.id, dayMap);
  }
  return demandMap;
}

/**
 * Reusable coverage calculator:
 * Counts DISTINCT valid working employees allocated to each brand-process on each date.
 * Rejects allocations where employee is not WORKING, lacks effective assignment,
 * exceeds capacity (>100%), or has an invalid/overnight shift.
 */
export function calculateCoverage(
  days: CalendarDay[],
  employees: SchedEmployee[],
  brandProcesses: SchedBrandProcess[],
  assignments: SchedAssignment[],
  demandMap: Map<string, Map<string, ProcessDayDemand>>,
  entries: GeneratedRosterEntry[],
  defaultShiftStart = DEFAULT_SHIFT_START,
  defaultShiftEnd = DEFAULT_SHIFT_END
): CoverageSummary {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const asgnByEmpAndBp = new Map<string, SchedAssignment[]>();
  for (const a of assignments) {
    const key = `${a.employee_id}:${a.brand_process_id}`;
    const list = asgnByEmpAndBp.get(key);
    if (list) list.push(a);
    else asgnByEmpAndBp.set(key, [a]);
  }

  // Group entries by date & validate each employee's daily allocation capacity/shift once
  const validAllocatedByDateBp = new Map<
    string,
    Array<{
      employeeId: string;
      employeeCode: string;
      fullName: string;
      allocationPercentage: number;
      assignmentType: 'primary' | 'backup' | 'manual';
    }>
  >();

  for (const entry of entries) {
    if (entry.work_status !== 'WORKING') continue;
    if (entry.allocations.length === 0) continue;

    const emp = empById.get(entry.employee_id);
    if (!emp || !emp.is_active) continue;

    const evalRes = evaluateEmployeeAllocations(
      entry.allocations,
      defaultShiftStart,
      defaultShiftEnd
    );
    if (evalRes.capacityExceeded || evalRes.incompatibleShift) {
      // Invalid allocations must NOT count toward valid staffing coverage
      continue;
    }

    const seenBp = new Set<string>();
    for (const alloc of entry.allocations) {
      if (alloc.allocation_percentage <= 0) continue;
      if (seenBp.has(alloc.brand_process_id)) continue; // distinct employees only

      const eligibleAsgn = (
        asgnByEmpAndBp.get(`${entry.employee_id}:${alloc.brand_process_id}`) || []
      ).find((a) => isAssignmentEffectiveOnDate(a, entry.roster_date));

      if (!eligibleAsgn) continue; // invalid assignment doesn't count as coverage

      seenBp.add(alloc.brand_process_id);
      const bucketKey = `${entry.roster_date}:${alloc.brand_process_id}`;
      const list = validAllocatedByDateBp.get(bucketKey) || [];
      list.push({
        employeeId: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        allocationPercentage: alloc.allocation_percentage,
        assignmentType: eligibleAsgn.assignment_type,
      });
      validAllocatedByDateBp.set(bucketKey, list);
    }
  }

  const byProcessDay: ProcessDayCoverage[] = [];
  let totalRequiredProcessDays = 0;
  let coveredProcessDays = 0;
  let understaffedProcessDays = 0;
  let uncoveredProcessDays = 0;
  let closedProcessDays = 0;
  let totalRequiredPositions = 0;
  let filledPositions = 0;
  let totalShortages = 0;

  for (const bp of brandProcesses) {
    if (!bp.is_active) continue;
    const bpDemand = demandMap.get(bp.id);

    for (const day of days) {
      const demand = bpDemand?.get(day.date);
      if (!demand || !demand.isOperating || demand.requiredStaff <= 0) {
        closedProcessDays += 1;
        byProcessDay.push({
          brandProcessId: bp.id,
          brandId: bp.brand_id,
          brandName: bp.brand_name,
          processId: bp.process_id,
          processCode: bp.process_code,
          processName: bp.process_name,
          date: day.date,
          isOperating: false,
          requiredStaff: 0,
          allocatedStaff: 0,
          shortage: 0,
          status: 'CLOSED',
          shiftStart: demand?.shiftStart || defaultShiftStart,
          shiftEnd: demand?.shiftEnd || defaultShiftEnd,
          allocatedEmployees: [],
        });
        continue;
      }

      const allocatedList = (
        validAllocatedByDateBp.get(`${day.date}:${bp.id}`) || []
      ).sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));

      const allocatedStaff = allocatedList.length;
      const shortage = Math.max(0, demand.requiredStaff - allocatedStaff);
      let status: CoverageStatus;
      if (allocatedStaff === 0) status = 'UNCOVERED';
      else if (allocatedStaff < demand.requiredStaff) status = 'UNDERSTAFFED';
      else status = 'COVERED';

      totalRequiredProcessDays += 1;
      totalRequiredPositions += demand.requiredStaff;
      filledPositions += Math.min(allocatedStaff, demand.requiredStaff);
      totalShortages += shortage;

      if (status === 'COVERED') coveredProcessDays += 1;
      else if (status === 'UNDERSTAFFED') understaffedProcessDays += 1;
      else uncoveredProcessDays += 1;

      byProcessDay.push({
        brandProcessId: bp.id,
        brandId: bp.brand_id,
        brandName: bp.brand_name,
        processId: bp.process_id,
        processCode: bp.process_code,
        processName: bp.process_name,
        date: day.date,
        isOperating: true,
        requiredStaff: demand.requiredStaff,
        allocatedStaff,
        shortage,
        status,
        shiftStart: demand.shiftStart,
        shiftEnd: demand.shiftEnd,
        allocatedEmployees: allocatedList,
      });
    }
  }

  const processDayCoveragePercent =
    totalRequiredProcessDays > 0
      ? Number(((coveredProcessDays / totalRequiredProcessDays) * 100).toFixed(1))
      : null;

  const staffingFillPercent =
    totalRequiredPositions > 0
      ? Number(((filledPositions / totalRequiredPositions) * 100).toFixed(1))
      : null;

  return {
    totalRequiredProcessDays,
    coveredProcessDays,
    understaffedProcessDays,
    uncoveredProcessDays,
    closedProcessDays,
    totalRequiredPositions,
    filledPositions,
    totalShortages,
    processDayCoveragePercent,
    staffingFillPercent,
    byProcessDay,
  };
}
