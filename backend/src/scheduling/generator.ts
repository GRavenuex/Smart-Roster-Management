import crypto from 'node:crypto';
import {
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  MAX_EMPLOYEE_CAPACITY,
  type CalendarDay,
  type GenerationResult,
  type GeneratedAllocation,
  type GeneratedRosterEntry,
  type ProcessDayDemand,
  type RosterWorkStatus,
  type SchedAssignment,
  type SchedBrandProcess,
  type SchedEmployee,
  type SchedulingInput,
} from './types.js';
import { buildMonthCalendar, getWeekDates, groupDaysByWeek } from './calendar.js';
import { buildAvailabilityMatrix, getEmployeeDayAvailability } from './availability.js';
import {
  isAssignmentEffectiveOnDate,
  resolveAndValidateShift,
} from './constraints.js';
import { buildDemandCalendar } from './coverage.js';
import { validateRoster } from './validator.js';

const MAX_REPAIR_PASSES = 3;

function totalAlloc(allocs: GeneratedAllocation[]): number {
  return allocs.reduce((sum, a) => sum + a.allocation_percentage, 0);
}

/**
 * Deterministic, constraint-aware monthly roster generator.
 * Uses a greedy bottleneck-first allocation pass + bounded repair passes (max 3).
 * Identical inputs always yield identical schedules (with fresh UUID entry IDs).
 */
export function generateMonthlyRoster(input: SchedulingInput): GenerationResult {
  const startedAt = performance.now();
  const defaultShiftStart = input.defaultShiftStart || DEFAULT_SHIFT_START;
  const defaultShiftEnd = input.defaultShiftEnd || DEFAULT_SHIFT_END;

  const activeEmployees = [...input.employees]
    .filter((e) => e.is_active)
    .sort((a, b) => a.employee_code.localeCompare(b.employee_code));

  const activeBps = [...input.brandProcesses]
    .filter((bp) => bp.is_active)
    .sort((a, b) => {
      const cmp = a.brand_code.localeCompare(b.brand_code);
      return cmp !== 0 ? cmp : a.process_code.localeCompare(b.process_code);
    });

  const days = buildMonthCalendar(input.year, input.month, input.holidays);
  const availabilityMatrix = buildAvailabilityMatrix(
    activeEmployees,
    days,
    input.availabilities,
    input.leaves
  );
  const demandMap = buildDemandCalendar(
    activeBps,
    input.workingRules,
    days,
    defaultShiftStart,
    defaultShiftEnd
  );

  // Index active assignments
  const asgnByBp = new Map<string, SchedAssignment[]>();
  const asgnByEmp = new Map<string, SchedAssignment[]>();
  for (const a of input.assignments) {
    if (!a.is_active) continue;
    const bpList = asgnByBp.get(a.brand_process_id) || [];
    bpList.push(a);
    asgnByBp.set(a.brand_process_id, bpList);

    const empList = asgnByEmp.get(a.employee_id) || [];
    empList.push(a);
    asgnByEmp.set(a.employee_id, empList);
  }

  // Preserved manual overrides map
  const manualMap = new Map<string, GeneratedRosterEntry>();
  if (input.preserveManualOverrides && input.manualOverrides) {
    for (const ov of input.manualOverrides) {
      if (ov.is_manual_override) {
        manualMap.set(`${ov.employee_id}:${ov.roster_date}`, ov);
      }
    }
  }

  // Working grid: entryByKey[empId:date]
  const entryByKey = new Map<string, GeneratedRosterEntry>();
  const lockedKeys = new Set<string>(); // manual overrides or mandatory unavailabilities
  const weeklyOffDaysByEmpWeek = new Map<string, Set<string>>();

  const getWoSet = (empId: string, weekKey: string): Set<string> => {
    const key = `${empId}:${weekKey}`;
    let set = weeklyOffDaysByEmpWeek.get(key);
    if (!set) {
      set = new Set<string>();
      weeklyOffDaysByEmpWeek.set(key, set);
    }
    return set;
  };

  // Step 1: Initialize entries with mandatory unavailability & preserved manual overrides
  for (const emp of activeEmployees) {
    for (const day of days) {
      const key = `${emp.id}:${day.date}`;
      const avail = getEmployeeDayAvailability(availabilityMatrix, emp.id, day.date);
      const manual = manualMap.get(key);

      if (manual) {
        // Respect mandatory approved leaves/comp-offs over stale manual WORKING overrides
        if (avail.status !== 'AVAILABLE' && manual.work_status === 'WORKING') {
          const forcedStatus: RosterWorkStatus =
            avail.status === 'COMP_OFF'
              ? 'COMP_OFF'
              : avail.status === 'LEAVE'
                ? 'LEAVE'
                : 'UNAVAILABLE';
          entryByKey.set(key, {
            id: manual.id || crypto.randomUUID(),
            employee_id: emp.id,
            roster_date: day.date,
            work_status: forcedStatus,
            notes: `Updated for ${avail.reason || forcedStatus.toLowerCase()}`,
            is_manual_override: false,
            allocations: [],
          });
          lockedKeys.add(key);
          continue;
        }
        entryByKey.set(key, {
          ...manual,
          id: manual.id || crypto.randomUUID(),
          allocations: manual.allocations.map((a) => ({ ...a })),
        });
        lockedKeys.add(key);
        if (manual.work_status === 'WEEKLY_OFF') {
          getWoSet(emp.id, day.weekKey).add(day.date);
        }
        continue;
      }

      if (avail.status === 'LEAVE') {
        entryByKey.set(key, {
          id: crypto.randomUUID(),
          employee_id: emp.id,
          roster_date: day.date,
          work_status: 'LEAVE',
          notes: avail.reason,
          is_manual_override: false,
          allocations: [],
        });
        lockedKeys.add(key);
      } else if (avail.status === 'COMP_OFF') {
        entryByKey.set(key, {
          id: crypto.randomUUID(),
          employee_id: emp.id,
          roster_date: day.date,
          work_status: 'COMP_OFF',
          notes: avail.reason,
          is_manual_override: false,
          allocations: [],
        });
        lockedKeys.add(key);
      } else if (avail.status === 'MANDATORY_UNAVAILABLE') {
        entryByKey.set(key, {
          id: crypto.randomUUID(),
          employee_id: emp.id,
          roster_date: day.date,
          work_status: 'UNAVAILABLE',
          notes: avail.reason,
          is_manual_override: false,
          allocations: [],
        });
        lockedKeys.add(key);
      } else {
        entryByKey.set(key, {
          id: crypto.randomUUID(),
          employee_id: emp.id,
          roster_date: day.date,
          work_status: 'WORKING',
          notes: null,
          is_manual_override: false,
          allocations: [],
        });
      }
    }
  }

  // Helper: determine if an employee has any operating assigned process on a given day
  const employeeHasOperatingDemand = (empId: string, date: string): boolean => {
    const empAsgns = asgnByEmp.get(empId) || [];
    for (const a of empAsgns) {
      if (!isAssignmentEffectiveOnDate(a, date)) continue;
      const demand = demandMap.get(a.brand_process_id)?.get(date);
      if (demand?.isOperating && demand.requiredStaff > 0) return true;
    }
    return false;
  };

  // Helper: estimate how much shortage risk occurs if emp takes WO on date
  const weeklyOffImpactScore = (emp: SchedEmployee, day: CalendarDay): number => {
    const empAsgns = (asgnByEmp.get(emp.id) || []).filter((a) =>
      isAssignmentEffectiveOnDate(a, day.date)
    );
    let penalty = 0;

    for (const a of empAsgns) {
      const demand = demandMap.get(a.brand_process_id)?.get(day.date);
      if (!demand || !demand.isOperating || demand.requiredStaff <= 0) continue;

      // Count other eligible candidates available (not locked, not already WO) on this date
      const bpAsgns = asgnByBp.get(a.brand_process_id) || [];
      let otherAvailable = 0;
      const seen = new Set<string>();
      for (const other of bpAsgns) {
        if (other.employee_id === emp.id || seen.has(other.employee_id)) continue;
        if (!isAssignmentEffectiveOnDate(other, day.date)) continue;
        const otherEntry = entryByKey.get(`${other.employee_id}:${day.date}`);
        if (otherEntry && otherEntry.work_status === 'WORKING') {
          seen.add(other.employee_id);
          otherAvailable += 1;
        }
      }
      if (otherAvailable < demand.requiredStaff) {
        // Removing this employee would likely leave the process short
        penalty += 1000 * (demand.requiredStaff - otherAvailable);
      } else {
        penalty += 5 * demand.requiredStaff;
      }
    }

    // Small bonus for closed holiday / zero-demand days
    if (!employeeHasOperatingDemand(emp.id, day.date)) {
      penalty -= 50;
    }
    // Preference bonus
    if (emp.preferred_weekly_off === day.weekday) {
      penalty -= 20;
    }
    // Soft unavailability bonus
    const avail = getEmployeeDayAvailability(availabilityMatrix, emp.id, day.date);
    if (avail.softUnavailable) {
      penalty -= 15;
    }
    return penalty;
  };

  // Step 2: Plan weekly offs per Mon–Sun week respecting entitlement & minimizing coverage risk
  const weeks = groupDaysByWeek(days);
  const adjacentMap = new Map(
    (input.adjacentEntries || []).map((a) => [`${a.employee_id}:${a.roster_date}`, a])
  );

  for (const [weekKey, weekDays] of weeks.entries()) {
    const fullWeekDates = getWeekDates(weekKey);
    for (const emp of activeEmployees) {
      if (emp.weekly_offs_per_week <= 0) continue;

      const woSet = getWoSet(emp.id, weekKey);
      // Count any weekly offs already recorded in adjacent roster entries for boundary weeks
      let adjacentWos = 0;
      for (const fd of fullWeekDates) {
        if (!weekDays.some((wd) => wd.date === fd)) {
          if (adjacentMap.get(`${emp.id}:${fd}`)?.work_status === 'WEEKLY_OFF') {
            adjacentWos += 1;
          }
        }
      }

      // Skip adding extra WO if employee already met entitlement via manual or adjacent records
      let needed = Math.max(0, emp.weekly_offs_per_week - woSet.size - adjacentWos);
      if (needed === 0) continue;

      // For partial boundary weeks missing adjacent data, prorate? No — only assign if at least
      // their preferred off falls in the month or if the week has >= 4 days in this month.
      const eligibleDays = weekDays.filter((d) => {
        const key = `${emp.id}:${d.date}`;
        if (lockedKeys.has(key)) return false;
        const entry = entryByKey.get(key);
        return entry?.work_status === 'WORKING';
      });

      if (eligibleDays.length === 0) continue;

      // For partial boundary weeks missing adjacent data, avoid forcing a WO on a day
      // that would create a coverage shortage (the employee's WO may fall in the adjacent month).
      const isFullWeek = weekDays.length === 7;
      if (!isFullWeek && weekDays.length <= 3) {
        const zeroDemandDays = eligibleDays.filter((d) => !employeeHasOperatingDemand(emp.id, d.date));
        const pick =
          zeroDemandDays.find((d) => d.weekday === emp.preferred_weekly_off) ||
          zeroDemandDays[0];
        if (pick && needed > 0) {
          const key = `${emp.id}:${pick.date}`;
          entryByKey.get(key)!.work_status = 'WEEKLY_OFF';
          entryByKey.get(key)!.notes =
            emp.preferred_weekly_off === pick.weekday
              ? 'Preferred weekly off'
              : 'Assigned weekly off (boundary week)';
          woSet.add(pick.date);
        }
        continue;
      }

      // Never leave an employee with 0 working days if they were only available on 1 day due to leaves
      // (only enforce if we can keep them off without violating approved leaves)
      const rankedDays = [...eligibleDays].sort((a, b) => {
        const scoreA = weeklyOffImpactScore(emp, a);
        const scoreB = weeklyOffImpactScore(emp, b);
        if (scoreA !== scoreB) return scoreA - scoreB;
        // Stable tie-breaker: prefer Sunday (7) then Saturday (6) then earlier day
        const prefA = a.weekday === 7 ? -2 : a.weekday === 6 ? -1 : a.weekday;
        const prefB = b.weekday === 7 ? -2 : b.weekday === 6 ? -1 : b.weekday;
        return prefA - prefB;
      });

      for (const chosen of rankedDays) {
        if (needed <= 0) break;
        const key = `${emp.id}:${chosen.date}`;
        const entry = entryByKey.get(key)!;
        entry.work_status = 'WEEKLY_OFF';
        entry.notes =
          emp.preferred_weekly_off === chosen.weekday
            ? 'Preferred weekly off'
            : 'Assigned weekly off';
        woSet.add(chosen.date);
        needed -= 1;
      }
    }
  }

  // Track cumulative monthly allocated working days for fair tie-breaking
  const monthlyAssignedCount = new Map<string, number>();

  const tryAllocateEmployeeToProcess = (
    empId: string,
    bp: SchedBrandProcess,
    demand: ProcessDayDemand,
    asgn: SchedAssignment
  ): boolean => {
    const key = `${empId}:${demand.date}`;
    const entry = entryByKey.get(key);
    if (!entry || entry.work_status !== 'WORKING') return false;
    if (entry.is_manual_override) return false; // do not mutate manual overrides automatically
    if (entry.allocations.some((a) => a.brand_process_id === bp.id)) return false;

    const shift = resolveAndValidateShift(
      asgn.shift_start || demand.shiftStart,
      asgn.shift_end || demand.shiftEnd,
      defaultShiftStart,
      defaultShiftEnd
    );
    if (!shift.valid) return false;

    const used = totalAlloc(entry.allocations);
    const remaining = MAX_EMPLOYEE_CAPACITY - used;
    if (remaining <= 0) return false;

    // Fit full configured allocation if possible; otherwise allow remaining positive capacity
    // so compatible backup coverage can still be satisfied up to 100%.
    const allocPct = Math.min(asgn.allocation_percentage, remaining);
    if (allocPct <= 0) return false;

    entry.allocations.push({
      employee_assignment_id: asgn.id,
      brand_process_id: bp.id,
      allocation_percentage: allocPct,
      shift_start: shift.start,
      shift_end: shift.end,
    });
    monthlyAssignedCount.set(empId, (monthlyAssignedCount.get(empId) || 0) + 1);
    return true;
  };

  // Helper: count distinct valid allocated employees for a brand-process on a date
  const countAllocatedForBpDate = (bpId: string, date: string): number => {
    let count = 0;
    for (const emp of activeEmployees) {
      const entry = entryByKey.get(`${emp.id}:${date}`);
      if (
        entry?.work_status === 'WORKING' &&
        entry.allocations.some((a) => a.brand_process_id === bpId)
      ) {
        count += 1;
      }
    }
    return count;
  };

  const getEligibleCandidatesForBpDate = (bpId: string, date: string) => {
    const raw = (asgnByBp.get(bpId) || []).filter((a) =>
      isAssignmentEffectiveOnDate(a, date)
    );
    const empById = new Map(activeEmployees.map((e) => [e.id, e]));
    return raw
      .map((a) => ({ asgn: a, emp: empById.get(a.employee_id) }))
      .filter((x): x is { asgn: SchedAssignment; emp: SchedEmployee } => Boolean(x.emp))
      .filter(({ emp }) => {
        const entry = entryByKey.get(`${emp.id}:${date}`);
        return entry?.work_status === 'WORKING';
      });
  };

  // Step 3: Allocate required process coverage day-by-day (bottleneck processes first)
  for (const day of days) {
    const operatingItems = activeBps
      .map((bp) => ({ bp, demand: demandMap.get(bp.id)?.get(day.date) }))
      .filter((item): item is { bp: SchedBrandProcess; demand: ProcessDayDemand } =>
        Boolean(item.demand && item.demand.isOperating && item.demand.requiredStaff > 0)
      );

    operatingItems.sort((a, b) => {
      const eligA = getEligibleCandidatesForBpDate(a.bp.id, day.date).length;
      const eligB = getEligibleCandidatesForBpDate(b.bp.id, day.date).length;
      if (eligA !== eligB) return eligA - eligB; // fewest eligible first
      if (b.demand.requiredStaff !== a.demand.requiredStaff) {
        return b.demand.requiredStaff - a.demand.requiredStaff;
      }
      const bCmp = a.bp.brand_code.localeCompare(b.bp.brand_code);
      return bCmp !== 0 ? bCmp : a.bp.process_code.localeCompare(b.bp.process_code);
    });

    for (const { bp, demand } of operatingItems) {
      let current = countAllocatedForBpDate(bp.id, day.date);
      if (current >= demand.requiredStaff) continue;

      const candidates = getEligibleCandidatesForBpDate(bp.id, day.date).sort((a, b) => {
        // Primary before backup
        if (a.asgn.assignment_type !== b.asgn.assignment_type) {
          return a.asgn.assignment_type === 'primary' ? -1 : 1;
        }
        // Prefer candidate who has full capacity for the assignment
        const usedA = totalAlloc(entryByKey.get(`${a.emp.id}:${day.date}`)!.allocations);
        const usedB = totalAlloc(entryByKey.get(`${b.emp.id}:${day.date}`)!.allocations);
        const remA = MAX_EMPLOYEE_CAPACITY - usedA;
        const remB = MAX_EMPLOYEE_CAPACITY - usedB;
        const fitsA = remA >= a.asgn.allocation_percentage ? 0 : 1;
        const fitsB = remB >= b.asgn.allocation_percentage ? 0 : 1;
        if (fitsA !== fitsB) return fitsA - fitsB;
        // Lower current day allocation
        if (usedA !== usedB) return usedA - usedB;
        // Lower monthly workload
        const loadA = monthlyAssignedCount.get(a.emp.id) || 0;
        const loadB = monthlyAssignedCount.get(b.emp.id) || 0;
        if (loadA !== loadB) return loadA - loadB;
        return a.emp.employee_code.localeCompare(b.emp.employee_code);
      });

      for (const { emp, asgn } of candidates) {
        if (current >= demand.requiredStaff) break;
        if (tryAllocateEmployeeToProcess(emp.id, bp, demand, asgn)) {
          current += 1;
        }
      }
    }
  }

  // Step 4: Bounded repair passes (max 3)
  // Attempts to swap an eligible employee's non-mandatory WEEKLY_OFF within the same
  // Mon–Sun week to another day without creating a new shortage.
  let repairPassesExecuted = 0;

  for (let pass = 0; pass < MAX_REPAIR_PASSES; pass++) {
    let improved = false;
    repairPassesExecuted += 1;

    for (const day of days) {
      for (const bp of activeBps) {
        const demand = demandMap.get(bp.id)?.get(day.date);
        if (!demand || !demand.isOperating || demand.requiredStaff <= 0) continue;

        let current = countAllocatedForBpDate(bp.id, day.date);
        if (current >= demand.requiredStaff) continue;

        const bpAsgns = (asgnByBp.get(bp.id) || []).filter((a) =>
          isAssignmentEffectiveOnDate(a, day.date)
        );
        const empById = new Map(activeEmployees.map((e) => [e.id, e]));

        for (const asgn of bpAsgns) {
          if (current >= demand.requiredStaff) break;
          const emp = empById.get(asgn.employee_id);
          if (!emp) continue;
          const targetKey = `${emp.id}:${day.date}`;
          const targetEntry = entryByKey.get(targetKey);
          if (!targetEntry || targetEntry.work_status !== 'WEEKLY_OFF') continue;
          if (lockedKeys.has(targetKey)) continue;

          // Look for another day in the SAME week where emp is WORKING with 0 critical allocations
          const weekDays = weeks.get(day.weekKey) || [];
          const swapDay = weekDays.find((alt) => {
            if (alt.date === day.date) return false;
            const altKey = `${emp.id}:${alt.date}`;
            if (lockedKeys.has(altKey)) return false;
            const altEntry = entryByKey.get(altKey);
            if (!altEntry || altEntry.work_status !== 'WORKING') return false;
            // Only move WO onto a day with zero allocations (guaranteed no new coverage shortage!)
            return altEntry.allocations.length === 0;
          });

          if (swapDay) {
            const altEntry = entryByKey.get(`${emp.id}:${swapDay.date}`)!;
            altEntry.work_status = 'WEEKLY_OFF';
            altEntry.notes = `Moved weekly off to cover ${bp.brand_name} (${day.date})`;
            targetEntry.work_status = 'WORKING';
            targetEntry.notes = `Shifted from weekly off to cover ${bp.brand_name} ${bp.process_code}`;

            if (tryAllocateEmployeeToProcess(emp.id, bp, demand, asgn)) {
              current += 1;
              improved = true;
            }
          }
        }
      }
    }

    if (!improved) break;
  }

  // Step 5: Public holiday refinement — mark HOLIDAY only when the employee has NO
  // operating assigned processes on that holiday (never auto-close 365-day staff!)
  for (const day of days) {
    if (!day.isHoliday) continue;
    for (const emp of activeEmployees) {
      const key = `${emp.id}:${day.date}`;
      if (lockedKeys.has(key)) continue;
      const entry = entryByKey.get(key)!;
      if (entry.work_status !== 'WORKING') continue;
      if (entry.allocations.length > 0) continue;
      if (!employeeHasOperatingDemand(emp.id, day.date)) {
        entry.work_status = 'HOLIDAY';
        entry.notes = day.holidayName || 'Public holiday';
      }
    }
  }

  const entries = Array.from(entryByKey.values()).sort((a, b) => {
    const dCmp = a.roster_date.localeCompare(b.roster_date);
    return dCmp !== 0 ? dCmp : a.employee_id.localeCompare(b.employee_id);
  });

  // Step 6: Validate complete generated roster
  const validation = validateRoster({
    days,
    employees: activeEmployees,
    brandProcesses: activeBps,
    assignments: input.assignments,
    demandMap,
    availabilityMatrix,
    entries,
    adjacentEntries: input.adjacentEntries,
    defaultShiftStart,
    defaultShiftEnd,
  });

  const durationMs = Number((performance.now() - startedAt).toFixed(2));

  return {
    month: input.month,
    year: input.year,
    days,
    entries,
    coverage: validation.coverage,
    conflicts: validation.conflicts,
    metrics: {
      totalEmployees: activeEmployees.length,
      totalDays: days.length,
      totalRosterEntries: entries.length,
      coveragePercentage: validation.coverage.processDayCoveragePercent,
      staffingFillPercentage: validation.coverage.staffingFillPercent,
      criticalConflicts: validation.criticalCount,
      warnings: validation.warningCount,
      durationMs,
      repairPassesExecuted,
    },
    boundaryWeekNote: validation.boundaryWeekNote,
  };
}
