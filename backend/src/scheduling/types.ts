export type RosterLifecycleStatus = 'draft' | 'published' | 'archived';

export type RosterWorkStatus =
  | 'WORKING'
  | 'WEEKLY_OFF'
  | 'LEAVE'
  | 'COMP_OFF'
  | 'HOLIDAY'
  | 'UNAVAILABLE';

export type CoverageStatus = 'COVERED' | 'UNDERSTAFFED' | 'UNCOVERED' | 'CLOSED';

export type ConflictSeverity = 'critical' | 'warning';
export type ConflictLifecycleStatus = 'open' | 'resolved';

export type Phase2ConflictType =
  | 'ZERO_COVERAGE'
  | 'INSUFFICIENT_STAFFING'
  | 'LEAVE_COVERAGE_CONFLICT'
  | 'WEEKLY_OFF_COVERAGE_CONFLICT'
  | 'EMPLOYEE_UNAVAILABLE'
  | 'CAPACITY_EXCEEDED'
  | 'INCOMPATIBLE_SHIFT'
  | 'INVALID_ASSIGNMENT'
  | 'WEEKLY_OFF_RULE_VIOLATION'
  | 'OPERATING_RULE_VIOLATION'
  | 'PREFERENCE_VIOLATION'
  | 'MULTI_BRAND_IMPACT';

export interface SchedEmployee {
  id: string;
  employee_code: string;
  full_name: string;
  pod_id: string;
  pod_name?: string;
  preferred_weekly_off: number | null; // ISO 1=Mon..7=Sun
  weekly_offs_per_week: number;
  is_active: boolean;
}

export interface SchedBrandProcess {
  id: string;
  brand_id: string;
  brand_code: string;
  brand_name: string;
  process_id: string;
  process_code: string;
  process_name: string;
  is_active: boolean;
}

export interface SchedAssignment {
  id: string;
  employee_id: string;
  brand_process_id: string;
  assignment_type: 'primary' | 'backup';
  allocation_percentage: number;
  shift_start: string | null;
  shift_end: string | null;
  effective_from: string; // YYYY-MM-DD
  effective_to: string | null;
  is_active: boolean;
}

export interface SchedDateOverride {
  date: string;
  minimum_staff: number;
  reason?: string;
  reopen_closed_day?: boolean;
}

export interface SchedWorkingRule {
  id: string;
  brand_process_id: string;
  operating_pattern:
    | '365_days'
    | 'daily_except_holidays'
    | 'sundays_and_holidays_off'
    | 'custom';
  working_days: number[]; // ISO 1=Mon..7=Sun
  works_on_public_holidays: boolean;
  minimum_staff: number;
  weekday_staffing_overrides: Record<string, number>;
  date_staffing_overrides: SchedDateOverride[];
  shift_start: string | null;
  shift_end: string | null;
}

export interface SchedAvailability {
  id: string;
  employee_id: string;
  availability_type: 'recurring_weekday' | 'date_range';
  weekday: number | null;
  start_date: string | null;
  end_date: string | null;
  is_available: boolean;
  is_mandatory: boolean;
  reason: string | null;
}

export interface SchedLeave {
  id: string;
  employee_id: string;
  leave_type: 'planned_leave' | 'sick_leave' | 'casual_leave' | 'comp_off' | 'other';
  start_date: string;
  end_date: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reason: string | null;
}

export interface SchedHoliday {
  id: string;
  name: string;
  holiday_date: string;
}

export interface AdjacentEntry {
  employee_id: string;
  roster_date: string;
  work_status: RosterWorkStatus;
}

export interface SchedulingInput {
  month: number;
  year: number;
  employees: SchedEmployee[];
  brandProcesses: SchedBrandProcess[];
  assignments: SchedAssignment[];
  workingRules: SchedWorkingRule[];
  availabilities: SchedAvailability[];
  leaves: SchedLeave[];
  holidays: SchedHoliday[];
  adjacentEntries?: AdjacentEntry[];
  manualOverrides?: GeneratedRosterEntry[];
  preserveManualOverrides?: boolean;
  defaultShiftStart?: string;
  defaultShiftEnd?: string;
}

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  day: number;
  weekday: number; // ISO 1=Mon..7=Sun
  weekdayShort: string;
  isSunday: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  weekKey: string; // YYYY-MM-DD of Monday starting the week
}

export type AvailabilityStatus =
  | 'AVAILABLE'
  | 'LEAVE'
  | 'COMP_OFF'
  | 'MANDATORY_UNAVAILABLE';

export interface DailyEmployeeAvailability {
  employeeId: string;
  date: string;
  status: AvailabilityStatus;
  reason: string | null;
  softUnavailable: boolean;
  softReason: string | null;
  isPreferredOff: boolean;
  leaveId: string | null;
  leaveType: SchedLeave['leave_type'] | null;
}

export interface ProcessDayDemand {
  brandProcessId: string;
  date: string;
  isOperating: boolean;
  isHoliday: boolean;
  requiredStaff: number;
  closedReason: string | null;
  shiftStart: string;
  shiftEnd: string;
  overrideReason: string | null;
}

export interface GeneratedAllocation {
  employee_assignment_id: string | null;
  brand_process_id: string;
  allocation_percentage: number;
  shift_start: string | null;
  shift_end: string | null;
}

export interface GeneratedRosterEntry {
  id: string;
  employee_id: string;
  roster_date: string;
  work_status: RosterWorkStatus;
  notes: string | null;
  is_manual_override: boolean;
  allocations: GeneratedAllocation[];
}

export interface ProcessDayCoverage {
  brandProcessId: string;
  brandId: string;
  brandName: string;
  processId: string;
  processCode: string;
  processName: string;
  date: string;
  isOperating: boolean;
  requiredStaff: number;
  allocatedStaff: number; // distinct valid employees
  shortage: number;
  status: CoverageStatus;
  shiftStart: string;
  shiftEnd: string;
  allocatedEmployees: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    allocationPercentage: number;
    assignmentType: 'primary' | 'backup' | 'manual';
  }>;
}

export interface CoverageSummary {
  totalRequiredProcessDays: number;
  coveredProcessDays: number;
  understaffedProcessDays: number;
  uncoveredProcessDays: number;
  closedProcessDays: number;
  totalRequiredPositions: number;
  filledPositions: number;
  totalShortages: number;
  processDayCoveragePercent: number | null; // null when 0 required days
  staffingFillPercent: number | null;
  byProcessDay: ProcessDayCoverage[];
}

export interface DetectedConflict {
  conflict_key: string;
  conflict_date: string;
  employee_id: string | null;
  brand_process_id: string | null;
  affected_brand_id: string | null;
  affected_process_id: string | null;
  conflict_type: Phase2ConflictType;
  severity: ConflictSeverity;
  title: string;
  description: string;
  required_staff: number | null;
  available_staff: number | null;
  shortage: number | null;
  suggested_resolution: string | null;
  status: ConflictLifecycleStatus;
}

export interface BackupRecommendation {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  podId: string;
  podName: string;
  assignmentId: string;
  assignmentType: 'primary' | 'backup';
  currentAllocation: number;
  remainingCapacity: number;
  proposedAllocation: number;
  shiftStart: string;
  shiftEnd: string;
  score: number;
  reason: string;
}

export interface GenerationResult {
  month: number;
  year: number;
  days: CalendarDay[];
  entries: GeneratedRosterEntry[];
  coverage: CoverageSummary;
  conflicts: DetectedConflict[];
  metrics: {
    totalEmployees: number;
    totalDays: number;
    totalRosterEntries: number;
    coveragePercentage: number | null;
    staffingFillPercentage: number | null;
    criticalConflicts: number;
    warnings: number;
    durationMs: number;
    repairPassesExecuted: number;
  };
  boundaryWeekNote: string;
}

export const BUSINESS_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_SHIFT_START = '09:00';
export const DEFAULT_SHIFT_END = '18:00';
export const MAX_EMPLOYEE_CAPACITY = 100;
