import type {
  CalendarDay,
  DailyEmployeeAvailability,
  SchedAvailability,
  SchedEmployee,
  SchedLeave,
} from './types.js';

/**
 * Evaluates an employee's availability status for every day in the calendar.
 * Precedence:
 *   1. Approved comp-off  -> COMP_OFF (mandatory unavailability)
 *   2. Approved leave     -> LEAVE (mandatory unavailability)
 *   3. Mandatory availability rule (recurring_weekday or date_range, is_available=false, is_mandatory=true)
 *      -> MANDATORY_UNAVAILABLE
 *   4. Otherwise AVAILABLE (may still carry softUnavailable / isPreferredOff flags)
 *
 * Pending, rejected, and cancelled leaves NEVER block availability.
 */
export function buildAvailabilityMatrix(
  employees: SchedEmployee[],
  days: CalendarDay[],
  availabilities: SchedAvailability[],
  leaves: SchedLeave[]
): Map<string, Map<string, DailyEmployeeAvailability>> {
  const approvedLeavesByEmp = new Map<string, SchedLeave[]>();
  for (const leave of leaves) {
    if (leave.status !== 'approved') continue;
    const list = approvedLeavesByEmp.get(leave.employee_id);
    if (list) list.push(leave);
    else approvedLeavesByEmp.set(leave.employee_id, [leave]);
  }

  const availByEmp = new Map<string, SchedAvailability[]>();
  for (const av of availabilities) {
    const list = availByEmp.get(av.employee_id);
    if (list) list.push(av);
    else availByEmp.set(av.employee_id, [av]);
  }

  const matrix = new Map<string, Map<string, DailyEmployeeAvailability>>();

  for (const emp of employees) {
    const empLeaves = approvedLeavesByEmp.get(emp.id) || [];
    const empAvails = availByEmp.get(emp.id) || [];
    const dayMap = new Map<string, DailyEmployeeAvailability>();

    for (const day of days) {
      let status: DailyEmployeeAvailability['status'] = 'AVAILABLE';
      let reason: string | null = null;
      let leaveId: string | null = null;
      let leaveType: SchedLeave['leave_type'] | null = null;
      let softUnavailable = false;
      let softReason: string | null = null;

      // 1 & 2. Approved leaves / comp-offs
      const matchingLeave = empLeaves.find(
        (l) => l.start_date <= day.date && day.date <= l.end_date
      );
      if (matchingLeave) {
        status = matchingLeave.leave_type === 'comp_off' ? 'COMP_OFF' : 'LEAVE';
        reason =
          matchingLeave.reason ||
          (status === 'COMP_OFF' ? 'Approved comp-off' : 'Approved leave');
        leaveId = matchingLeave.id;
        leaveType = matchingLeave.leave_type;
      }

      // 3. Availability rules (recurring weekday & specific date ranges)
      for (const av of empAvails) {
        if (av.is_available) continue;
        const matchesRecurring =
          av.availability_type === 'recurring_weekday' && av.weekday === day.weekday;
        const matchesRange =
          av.availability_type === 'date_range' &&
          av.start_date !== null &&
          av.end_date !== null &&
          av.start_date <= day.date &&
          day.date <= av.end_date;

        if (!matchesRecurring && !matchesRange) continue;

        if (av.is_mandatory) {
          if (status === 'AVAILABLE') {
            status = 'MANDATORY_UNAVAILABLE';
            reason =
              av.reason ||
              (matchesRecurring
                ? `Mandatory unavailability (${day.weekdayShort})`
                : 'Mandatory unavailable date');
          }
        } else {
          softUnavailable = true;
          softReason = av.reason || `Preferred unavailable (${day.weekdayShort})`;
        }
      }

      dayMap.set(day.date, {
        employeeId: emp.id,
        date: day.date,
        status,
        reason,
        softUnavailable,
        softReason,
        isPreferredOff: emp.preferred_weekly_off === day.weekday,
        leaveId,
        leaveType,
      });
    }

    matrix.set(emp.id, dayMap);
  }

  return matrix;
}

export function getEmployeeDayAvailability(
  matrix: Map<string, Map<string, DailyEmployeeAvailability>>,
  employeeId: string,
  date: string
): DailyEmployeeAvailability {
  const existing = matrix.get(employeeId)?.get(date);
  if (existing) return existing;
  return {
    employeeId,
    date,
    status: 'AVAILABLE',
    reason: null,
    softUnavailable: false,
    softReason: null,
    isPreferredOff: false,
    leaveId: null,
    leaveType: null,
  };
}
