import {
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  type AdjacentEntry,
  type CalendarDay,
  type CoverageSummary,
  type DailyEmployeeAvailability,
  type DetectedConflict,
  type GeneratedRosterEntry,
  type ProcessDayDemand,
  type SchedAssignment,
  type SchedBrandProcess,
  type SchedEmployee,
} from './types.js';
import { getWeekDates, groupDaysByWeek } from './calendar.js';
import { getEmployeeDayAvailability } from './availability.js';
import {
  evaluateEmployeeAllocations,
  isAssignmentEffectiveOnDate,
} from './constraints.js';
import { calculateCoverage } from './coverage.js';

export interface ValidationInput {
  days: CalendarDay[];
  employees: SchedEmployee[];
  brandProcesses: SchedBrandProcess[];
  assignments: SchedAssignment[];
  demandMap: Map<string, Map<string, ProcessDayDemand>>;
  availabilityMatrix: Map<string, Map<string, DailyEmployeeAvailability>>;
  entries: GeneratedRosterEntry[];
  adjacentEntries?: AdjacentEntry[];
  defaultShiftStart?: string;
  defaultShiftEnd?: string;
}

export interface ValidationResult {
  coverage: CoverageSummary;
  conflicts: DetectedConflict[];
  criticalCount: number;
  warningCount: number;
  boundaryWeekNote: string;
}

export function validateRoster(input: ValidationInput): ValidationResult {
  const {
    days,
    employees,
    brandProcesses,
    assignments,
    demandMap,
    availabilityMatrix,
    entries,
    adjacentEntries = [],
    defaultShiftStart = DEFAULT_SHIFT_START,
    defaultShiftEnd = DEFAULT_SHIFT_END,
  } = input;

  const empById = new Map(employees.map((e) => [e.id, e]));
  const bpById = new Map(brandProcesses.map((bp) => [bp.id, bp]));
  const asgnByEmpAndBp = new Map<string, SchedAssignment[]>();
  const asgnByBp = new Map<string, SchedAssignment[]>();

  for (const a of assignments) {
    const key = `${a.employee_id}:${a.brand_process_id}`;
    const list = asgnByEmpAndBp.get(key) || [];
    list.push(a);
    asgnByEmpAndBp.set(key, list);

    const bpList = asgnByBp.get(a.brand_process_id) || [];
    bpList.push(a);
    asgnByBp.set(a.brand_process_id, bpList);
  }

  // Index entries by employeeId:date
  const entryMap = new Map<string, GeneratedRosterEntry>();
  for (const entry of entries) {
    entryMap.set(`${entry.employee_id}:${entry.roster_date}`, entry);
  }

  const adjacentMap = new Map<string, AdjacentEntry>();
  for (const adj of adjacentEntries) {
    adjacentMap.set(`${adj.employee_id}:${adj.roster_date}`, adj);
  }

  const coverage = calculateCoverage(
    days,
    employees,
    brandProcesses,
    assignments,
    demandMap,
    entries,
    defaultShiftStart,
    defaultShiftEnd
  );

  const conflictsByKey = new Map<string, DetectedConflict>();
  const addConflict = (c: DetectedConflict) => {
    if (!conflictsByKey.has(c.conflict_key)) {
      conflictsByKey.set(c.conflict_key, c);
    }
  };

  // Track absent employees affecting multiple brands on the same day
  const impactedBrandsByEmpDate = new Map<
    string,
    { emp: SchedEmployee; date: string; reason: string; brands: Set<string>; processes: string[] }
  >();

  // 1. Validate individual roster entries (unavailability, capacity, shifts, assignments, operating rules, soft preferences)
  for (const entry of entries) {
    const emp = empById.get(entry.employee_id);
    if (!emp || !emp.is_active) continue;

    const avail = getEmployeeDayAvailability(
      availabilityMatrix,
      entry.employee_id,
      entry.roster_date
    );

    const isUnavailableStatus = avail.status !== 'AVAILABLE';

    // Mandatory unavailability / leave violated by WORKING status or active allocations
    if (isUnavailableStatus && (entry.work_status === 'WORKING' || entry.allocations.length > 0)) {
      const label =
        avail.status === 'COMP_OFF'
          ? 'approved comp-off'
          : avail.status === 'LEAVE'
            ? 'approved leave'
            : 'mandatory unavailability';
      addConflict({
        conflict_key: `EMPLOYEE_UNAVAILABLE:${entry.roster_date}:${emp.id}`,
        conflict_date: entry.roster_date,
        employee_id: emp.id,
        brand_process_id: null,
        affected_brand_id: null,
        affected_process_id: null,
        conflict_type: 'EMPLOYEE_UNAVAILABLE',
        severity: 'critical',
        title: `Unavailable employee scheduled`,
        description: `${emp.full_name} (${emp.employee_code}) is scheduled as ${entry.work_status} on ${entry.roster_date} during ${label}${avail.reason ? ` (${avail.reason})` : ''}.`,
        required_staff: null,
        available_staff: null,
        shortage: null,
        suggested_resolution: `Change ${emp.full_name}'s status to ${avail.status === 'COMP_OFF' ? 'COMP_OFF' : avail.status === 'LEAVE' ? 'LEAVE' : 'UNAVAILABLE'} and assign an eligible backup.`,
        status: 'open',
      });
    }

    // Non-working entries must NOT have active allocations
    if (entry.work_status !== 'WORKING' && entry.allocations.length > 0) {
      addConflict({
        conflict_key: `EMPLOYEE_UNAVAILABLE:${entry.roster_date}:${emp.id}:alloc`,
        conflict_date: entry.roster_date,
        employee_id: emp.id,
        brand_process_id: null,
        affected_brand_id: null,
        affected_process_id: null,
        conflict_type: 'EMPLOYEE_UNAVAILABLE',
        severity: 'critical',
        title: `Active allocation on non-working day`,
        description: `${emp.full_name} is marked ${entry.work_status} on ${entry.roster_date} but still has ${entry.allocations.length} active process allocation(s).`,
        required_staff: null,
        available_staff: null,
        shortage: null,
        suggested_resolution: 'Remove working allocations on leave, weekly-off, holiday, or unavailable days.',
        status: 'open',
      });
    }

    if (entry.work_status === 'WORKING') {
      // Soft unavailability preference warning
      if (avail.softUnavailable) {
        addConflict({
          conflict_key: `PREFERENCE_VIOLATION:${entry.roster_date}:${emp.id}:soft_unavail`,
          conflict_date: entry.roster_date,
          employee_id: emp.id,
          brand_process_id: null,
          affected_brand_id: null,
          affected_process_id: null,
          conflict_type: 'PREFERENCE_VIOLATION',
          severity: 'warning',
          title: `Preferred unavailability overridden`,
          description: `${emp.full_name} is scheduled WORKING on ${entry.roster_date} despite a soft preference${avail.softReason ? ` (${avail.softReason})` : ''}.`,
          required_staff: null,
          available_staff: null,
          shortage: null,
          suggested_resolution: 'Move this employee’s weekly off to this date if coverage permits.',
          status: 'open',
        });
      }

      if (entry.allocations.length > 0) {
        const evalAlloc = evaluateEmployeeAllocations(
          entry.allocations,
          defaultShiftStart,
          defaultShiftEnd
        );

        if (evalAlloc.capacityExceeded) {
          addConflict({
            conflict_key: `CAPACITY_EXCEEDED:${entry.roster_date}:${emp.id}`,
            conflict_date: entry.roster_date,
            employee_id: emp.id,
            brand_process_id: null,
            affected_brand_id: null,
            affected_process_id: null,
            conflict_type: 'CAPACITY_EXCEEDED',
            severity: 'critical',
            title: `Employee capacity exceeded`,
            description: `${emp.full_name} has ${evalAlloc.totalAllocation}% total allocation on ${entry.roster_date}, exceeding 100% working capacity.`,
            required_staff: null,
            available_staff: null,
            shortage: null,
            suggested_resolution: 'Reduce overlapping allocation percentages to 100% or reassign a process to an eligible backup.',
            status: 'open',
          });
        }

        if (evalAlloc.incompatibleShift) {
          addConflict({
            conflict_key: `INCOMPATIBLE_SHIFT:${entry.roster_date}:${emp.id}`,
            conflict_date: entry.roster_date,
            employee_id: emp.id,
            brand_process_id: null,
            affected_brand_id: null,
            affected_process_id: null,
            conflict_type: 'INCOMPATIBLE_SHIFT',
            severity: 'critical',
            title: `Incompatible or unsupported shift`,
            description: `${emp.full_name} has invalid/incompatible shifts on ${entry.roster_date}: ${evalAlloc.shiftIssues.join(' ')}`,
            required_staff: null,
            available_staff: null,
            shortage: null,
            suggested_resolution: 'Configure compatible same-day shift windows.',
            status: 'open',
          });
        }

        // Per-allocation assignment eligibility & operating rule checks
        for (const alloc of entry.allocations) {
          const bp = bpById.get(alloc.brand_process_id);
          const eligible = (
            asgnByEmpAndBp.get(`${emp.id}:${alloc.brand_process_id}`) || []
          ).find((a) => isAssignmentEffectiveOnDate(a, entry.roster_date));

          if (!bp || !eligible) {
            addConflict({
              conflict_key: `INVALID_ASSIGNMENT:${entry.roster_date}:${emp.id}:${alloc.brand_process_id}`,
              conflict_date: entry.roster_date,
              employee_id: emp.id,
              brand_process_id: alloc.brand_process_id,
              affected_brand_id: bp?.brand_id || null,
              affected_process_id: bp?.process_id || null,
              conflict_type: 'INVALID_ASSIGNMENT',
              severity: 'critical',
              title: `Invalid process assignment`,
              description: `${emp.full_name} is allocated to ${bp ? `${bp.brand_name} — ${bp.process_name}` : 'an unknown process'} on ${entry.roster_date} without an active effective assignment.`,
              required_staff: null,
              available_staff: null,
              shortage: null,
              suggested_resolution: 'Assign a qualified employee or add an effective resource assignment first.',
              status: 'open',
            });
          }

          const demand = demandMap.get(alloc.brand_process_id)?.get(entry.roster_date);
          if (demand && !demand.isOperating) {
            addConflict({
              conflict_key: `OPERATING_RULE_VIOLATION:${entry.roster_date}:${emp.id}:${alloc.brand_process_id}`,
              conflict_date: entry.roster_date,
              employee_id: emp.id,
              brand_process_id: alloc.brand_process_id,
              affected_brand_id: bp?.brand_id || null,
              affected_process_id: bp?.process_id || null,
              conflict_type: 'OPERATING_RULE_VIOLATION',
              severity: 'critical',
              title: `Allocated on closed process day`,
              description: `${emp.full_name} is allocated to ${bp?.brand_name || ''} ${bp?.process_name || ''} on ${entry.roster_date}, but this process is closed (${demand.closedReason || 'non-operating day'}).`,
              required_staff: 0,
              available_staff: null,
              shortage: 0,
              suggested_resolution: 'Remove this allocation or update the brand-process working rule.',
              status: 'open',
            });
          }
        }
      }
    }
  }

  // 2. Validate process coverage shortages (ZERO_COVERAGE, INSUFFICIENT_STAFFING, LEAVE/WEEKLY_OFF attribution)
  for (const cov of coverage.byProcessDay) {
    if (!cov.isOperating || cov.shortage <= 0) continue;

    const eligibleAssignments = (asgnByBp.get(cov.brandProcessId) || []).filter((a) =>
      isAssignmentEffectiveOnDate(a, cov.date)
    );

    const absentLeaveEmps: SchedEmployee[] = [];
    const absentWoEmps: SchedEmployee[] = [];
    const absentUnavailEmps: SchedEmployee[] = [];

    for (const asgn of eligibleAssignments) {
      const emp = empById.get(asgn.employee_id);
      if (!emp || !emp.is_active) continue;
      const entry = entryMap.get(`${emp.id}:${cov.date}`);
      const avail = getEmployeeDayAvailability(availabilityMatrix, emp.id, cov.date);

      if (avail.status === 'LEAVE' || avail.status === 'COMP_OFF' || entry?.work_status === 'LEAVE' || entry?.work_status === 'COMP_OFF') {
        if (!absentLeaveEmps.some((e) => e.id === emp.id)) absentLeaveEmps.push(emp);
      } else if (entry?.work_status === 'WEEKLY_OFF') {
        if (!absentWoEmps.some((e) => e.id === emp.id)) absentWoEmps.push(emp);
      } else if (avail.status === 'MANDATORY_UNAVAILABLE' || entry?.work_status === 'UNAVAILABLE') {
        if (!absentUnavailEmps.some((e) => e.id === emp.id)) absentUnavailEmps.push(emp);
      }
    }

    const causeParts: string[] = [];
    if (absentLeaveEmps.length > 0) {
      causeParts.push(
        `${absentLeaveEmps.map((e) => e.full_name).join(', ')} on approved leave/comp-off`
      );
    }
    if (absentUnavailEmps.length > 0) {
      causeParts.push(
        `${absentUnavailEmps.map((e) => e.full_name).join(', ')} mandatorily unavailable`
      );
    }
    if (absentWoEmps.length > 0) {
      causeParts.push(
        `${absentWoEmps.map((e) => e.full_name).join(', ')} on weekly off`
      );
    }
    if (eligibleAssignments.length === 0) {
      causeParts.push('no employees have an active effective assignment');
    } else if (causeParts.length === 0) {
      causeParts.push('insufficient remaining employee capacity or unassigned eligible staff');
    }

    // Choose the single most descriptive critical conflict type for this shortage
    // (avoiding duplicate unrelated critical rows for the same root cause)
    let conflictType: DetectedConflict['conflict_type'];
    if (cov.allocatedStaff === 0 && absentLeaveEmps.length > 0 && absentWoEmps.length === 0) {
      conflictType = 'LEAVE_COVERAGE_CONFLICT';
    } else if (cov.allocatedStaff === 0 && absentWoEmps.length > 0 && absentLeaveEmps.length === 0) {
      conflictType = 'WEEKLY_OFF_COVERAGE_CONFLICT';
    } else if (cov.allocatedStaff === 0) {
      conflictType = 'ZERO_COVERAGE';
    } else {
      conflictType = 'INSUFFICIENT_STAFFING';
    }

    const primaryAbsentEmp =
      absentLeaveEmps[0] || absentUnavailEmps[0] || absentWoEmps[0] || null;

    addConflict({
      conflict_key: `COVERAGE:${cov.date}:${cov.brandProcessId}`,
      conflict_date: cov.date,
      employee_id: primaryAbsentEmp?.id || null,
      brand_process_id: cov.brandProcessId,
      affected_brand_id: cov.brandId,
      affected_process_id: cov.processId,
      conflict_type: conflictType,
      severity: 'critical',
      title: `${cov.processName} coverage shortage`,
      description: `${cov.brandName} — ${cov.processName} requires ${cov.requiredStaff} employee(s) on ${cov.date}, but only ${cov.allocatedStaff} valid employee(s) are allocated (shortage: ${cov.shortage}). Reason: ${causeParts.join('; ')}.`,
      required_staff: cov.requiredStaff,
      available_staff: cov.allocatedStaff,
      shortage: cov.shortage,
      suggested_resolution:
        'Assign an eligible backup employee, adjust a conflicting weekly off, or arrange additional qualified coverage.',
      status: 'open',
    });

    // Track multi-brand impact for absent employees (grouped warning explaining downstream impact)
    for (const emp of [...absentLeaveEmps, ...absentUnavailEmps]) {
      const mKey = `${cov.date}:${emp.id}`;
      const existing = impactedBrandsByEmpDate.get(mKey) || {
        emp,
        date: cov.date,
        reason: absentLeaveEmps.some((x) => x.id === emp.id)
          ? 'approved leave/comp-off'
          : 'mandatory unavailability',
        brands: new Set<string>(),
        processes: [],
      };
      existing.brands.add(cov.brandName);
      existing.processes.push(`${cov.brandName} (${cov.processCode})`);
      impactedBrandsByEmpDate.set(mKey, existing);
    }
  }

  for (const impact of impactedBrandsByEmpDate.values()) {
    if (impact.brands.size >= 2) {
      addConflict({
        conflict_key: `MULTI_BRAND_IMPACT:${impact.date}:${impact.emp.id}`,
        conflict_date: impact.date,
        employee_id: impact.emp.id,
        brand_process_id: null,
        affected_brand_id: null,
        affected_process_id: null,
        conflict_type: 'MULTI_BRAND_IMPACT',
        severity: 'warning',
        title: `Multi-brand absence impact`,
        description: `${impact.emp.full_name}'s ${impact.reason} on ${impact.date} impacts ${impact.brands.size} brands: ${impact.processes.join(', ')}.`,
        required_staff: null,
        available_staff: null,
        shortage: null,
        suggested_resolution: 'Review each linked coverage shortage and coordinate backup assignments across affected brands.',
        status: 'open',
      });
    }
  }

  // 3. Validate mandatory weekly-off entitlements & preferred weekly-off days
  const weeks = groupDaysByWeek(days);
  let boundaryWeekCount = 0;

  for (const [weekStart, weekDaysInMonth] of weeks.entries()) {
    const fullWeekDates = getWeekDates(weekStart);
    const inMonthSet = new Set(weekDaysInMonth.map((d) => d.date));
    const isBoundaryWeek = fullWeekDates.some((d) => !inMonthSet.has(d));
    if (isBoundaryWeek) boundaryWeekCount += 1;

    for (const emp of employees) {
      if (!emp.is_active) continue;

      let weeklyOffCount = 0;
      let missingAdjacentDays = 0;
      let hasOffOnPreferredDay = false;
      let preferredDayInMonth = false;
      let preferredDayDate: string | null = null;
      let workedAllPreferred = false;

      for (const d of fullWeekDates) {
        const entry = entryMap.get(`${emp.id}:${d}`);
        const adj = adjacentMap.get(`${emp.id}:${d}`);
        const status = entry?.work_status || adj?.work_status || null;

        if (!status) {
          missingAdjacentDays += 1;
          continue;
        }
        if (status === 'WEEKLY_OFF' || status === 'LEAVE' || status === 'COMP_OFF' || status === 'UNAVAILABLE' || status === 'HOLIDAY') {
          if (status === 'WEEKLY_OFF') weeklyOffCount += 1;
        }
      }

      // Check preferred weekly off inside month days of this week
      for (const wd of weekDaysInMonth) {
        if (emp.preferred_weekly_off && wd.weekday === emp.preferred_weekly_off) {
          preferredDayInMonth = true;
          preferredDayDate = wd.date;
          const entry = entryMap.get(`${emp.id}:${wd.date}`);
          if (entry && entry.work_status !== 'WORKING') {
            hasOffOnPreferredDay = true;
          } else if (entry && entry.work_status === 'WORKING') {
            workedAllPreferred = true;
          }
        }
      }

      // Mandatory weekly-off check: only flag critical if the full week is observable
      // (either complete inside month OR adjacent roster data supplies missing days)
      if (emp.weekly_offs_per_week > 0 && missingAdjacentDays === 0) {
        // Count non-working entitlements? Prompt requires mandatory weekly_offs_per_week
        // If employee already took leave/comp-off covering the full week, don't falsely demand extra WO on top of 7 leave days
        const workingDaysInWeek = fullWeekDates.filter((d) => {
          const st = entryMap.get(`${emp.id}:${d}`)?.work_status || adjacentMap.get(`${emp.id}:${d}`)?.work_status;
          return st === 'WORKING';
        }).length;

        const maxPossibleOffs = 7 - workingDaysInWeek;
        if (weeklyOffCount < emp.weekly_offs_per_week && workingDaysInWeek > 7 - emp.weekly_offs_per_week) {
          addConflict({
            conflict_key: `WEEKLY_OFF_RULE_VIOLATION:${weekStart}:${emp.id}`,
            conflict_date: weekDaysInMonth[0].date,
            employee_id: emp.id,
            brand_process_id: null,
            affected_brand_id: null,
            affected_process_id: null,
            conflict_type: 'WEEKLY_OFF_RULE_VIOLATION',
            severity: 'critical',
            title: `Mandatory weekly-off entitlement missed`,
            description: `${emp.full_name} received ${weeklyOffCount} weekly off(s) in week starting ${weekStart} (entitled to ${emp.weekly_offs_per_week}, worked ${workingDaysInWeek} day(s)).`,
            required_staff: null,
            available_staff: null,
            shortage: null,
            suggested_resolution: 'Assign the required weekly off(s) within the Monday–Sunday week.',
            status: 'open',
          });
        } else if (maxPossibleOffs === 0 && emp.weekly_offs_per_week > 0) {
          // covered above
        }
      }

      // Preference violation warning: employee worked on preferred weekly-off day
      if (preferredDayInMonth && preferredDayDate && workedAllPreferred && !hasOffOnPreferredDay) {
        addConflict({
          conflict_key: `PREFERENCE_VIOLATION:${preferredDayDate}:${emp.id}:pref_wo`,
          conflict_date: preferredDayDate,
          employee_id: emp.id,
          brand_process_id: null,
          affected_brand_id: null,
          affected_process_id: null,
          conflict_type: 'PREFERENCE_VIOLATION',
          severity: 'warning',
          title: `Preferred weekly-off moved`,
          description: `${emp.full_name} prefers day ${emp.preferred_weekly_off} off, but was scheduled WORKING on ${preferredDayDate} to support operational coverage.`,
          required_staff: null,
          available_staff: null,
          shortage: null,
          suggested_resolution: 'Optional: restore preferred weekly off if an eligible backup can cover this date.',
          status: 'open',
        });
      }
    }
  }

  const conflicts = Array.from(conflictsByKey.values()).sort((a, b) => {
    if (a.conflict_date !== b.conflict_date) {
      return a.conflict_date.localeCompare(b.conflict_date);
    }
    if (a.severity !== b.severity) {
      return a.severity === 'critical' ? -1 : 1;
    }
    return a.conflict_key.localeCompare(b.conflict_key);
  });

  const criticalCount = conflicts.filter((c) => c.severity === 'critical').length;
  const warningCount = conflicts.filter((c) => c.severity === 'warning').length;

  const boundaryWeekNote =
    boundaryWeekCount > 0
      ? adjacentEntries.length > 0
        ? `${boundaryWeekCount} week(s) cross month boundaries; adjacent roster records were used where available.`
        : `${boundaryWeekCount} week(s) cross month boundaries without adjacent roster data. Mandatory weekly-off checks apply strictly to fully observable Monday–Sunday weeks.`
      : 'All weeks lie completely within this month.';

  return {
    coverage,
    conflicts,
    criticalCount,
    warningCount,
    boundaryWeekNote,
  };
}
