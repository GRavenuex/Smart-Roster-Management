/**
 * Shared TypeScript types for Smart Roster Phase 1 and Phase 2 preparation.
 * Weekday numbering convention (ISO-8601): 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat, 7=Sun.
 */

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type UserRole = 'operations_manager' | 'viewer';
export type AssignmentType = 'primary' | 'backup';
export type OperatingPattern =
  | '365_days'
  | 'daily_except_holidays'
  | 'sundays_and_holidays_off'
  | 'custom';
export type AvailabilityType = 'recurring_weekday' | 'date_range';
export type LeaveType =
  | 'planned_leave'
  | 'sick_leave'
  | 'casual_leave'
  | 'comp_off'
  | 'other';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type BrandResourceType = 'Unassigned' | 'Single Resource' | 'Multi Resource';

export interface ApiPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message: string;
  errors?: Array<{ field?: string; message: string }>;
  meta?: ApiPaginationMeta;
}

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface PodSummary {
  id: string;
  pod_code: string;
  name: string;
  is_active: boolean;
}

export interface EmployeeSummary {
  id: string;
  employee_code: string;
  full_name: string;
  email?: string;
  designation?: string;
  is_active?: boolean;
  pod?: PodSummary;
}

export interface Pod {
  id: string;
  pod_code: string;
  name: string;
  description: string | null;
  lead_employee_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  lead_employee?: EmployeeSummary | null;
  employee_count?: number;
  active_employee_count?: number;
  members?: Employee[];
}

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  designation: string;
  pod_id: string;
  joining_date: string;
  preferred_weekly_off: Weekday | null;
  weekly_offs_per_week: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  pod?: PodSummary | null;
}

export interface EmployeeDetail extends Employee {
  assignments: EmployeeAssignment[];
  availability: EmployeeAvailability[];
  upcoming_leaves: LeaveRecord[];
  leading_pods: Array<{ id: string; pod_code: string; name: string }>;
  active_allocation_total: number;
}

export interface ProcessType {
  id: string;
  process_code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  brand_count?: number;
}

export interface ProcessDetail extends ProcessType {
  associated_brands: BrandProcess[];
}

export interface Brand {
  id: string;
  brand_code: string;
  name: string;
  industry: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  assigned_employee_count?: number;
  assigned_process_count?: number;
  resource_type?: BrandResourceType;
}

export interface DateStaffingOverride {
  date: string;
  minimum_staff: number;
  reason?: string;
}

export interface WorkingRule {
  id: string;
  brand_process_id: string;
  operating_pattern: OperatingPattern;
  working_days: number[];
  works_on_public_holidays: boolean;
  minimum_staff: number;
  weekday_staffing_overrides: Record<string, number>;
  date_staffing_overrides: DateStaffingOverride[];
  shift_start: string | null;
  shift_end: string | null;
  created_at: string;
  updated_at: string;
  brand_process?: BrandProcess;
}

export interface BrandProcess {
  id: string;
  brand_id: string;
  process_id: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  brand?: Brand;
  process?: ProcessType;
  working_rule?: WorkingRule | null;
  assignments?: EmployeeAssignment[];
}

export interface BrandDetail extends Brand {
  brand_processes: BrandProcess[];
  assignments: EmployeeAssignment[];
}

export interface EmployeeAssignment {
  id: string;
  employee_id: string;
  brand_process_id: string;
  assignment_type: AssignmentType;
  allocation_percentage: number;
  shift_start: string | null;
  shift_end: string | null;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  employee?: EmployeeSummary & { pod_id?: string };
  brand_process?: BrandProcess;
  warning?: string | null;
}

export interface EmployeeAvailability {
  id: string;
  employee_id: string;
  availability_type: AvailabilityType;
  weekday: Weekday | null;
  start_date: string | null;
  end_date: string | null;
  is_available: boolean;
  is_mandatory: boolean;
  reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRecord {
  id: string;
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: LeaveStatus;
  total_days?: number;
  created_at: string;
  updated_at: string;
  employee?: EmployeeSummary;
}

export interface Holiday {
  id: string;
  name: string;
  holiday_date: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  metrics: {
    total_employees: number;
    active_employees: number;
    total_brands: number;
    total_pods: number;
    total_processes: number;
    approved_leaves_today: number;
  };
  pod_overview: Array<{
    id: string;
    pod_code: string;
    name: string;
    lead_name: string;
    employee_count: number;
    working_count?: number | null;
    unavailable_count?: number | null;
    conflict_count?: number;
  }>;
  brand_staffing_overview: {
    single_resource: number;
    multi_resource: number;
    unassigned: number;
    note?: string;
  };
  upcoming_leaves: Array<{
    id: string;
    employee_id: string;
    employee_name: string;
    employee_code: string;
    pod_name?: string;
    leave_type: LeaveType;
    start_date: string;
    end_date: string;
    status: LeaveStatus;
  }>;
  current_roster_summary?: {
    roster_id: string;
    month: number;
    year: number;
    status: 'draft' | 'published' | 'archived';
    version: number;
    needs_attention: boolean;
    working_count: number;
    leave_count: number;
    weekly_off_count: number;
    coverage_percentage: number | null;
    staffing_fill_percentage: number | null;
    open_critical_conflicts: number;
    open_warnings: number;
    reference_date: string;
    pod_availability: Array<{
      podId: string;
      podCode: string;
      podName: string;
      totalEmployees: number;
      workingCount: number;
      unavailableCount: number;
      conflict_count: number;
    }>;
    coverage_alerts: Array<{
      id: string;
      conflict_date: string;
      conflict_type: string;
      severity: 'critical' | 'warning';
      title: string;
      shortage: number | null;
      brand_name: string | null;
      process_name: string | null;
    }>;
  } | null;
  available_rosters?: Array<{
    id: string;
    month: number;
    year: number;
    status: string;
    version: number;
  }>;
  selected_month?: number;
  selected_year?: number;
  reference_date: string;
}

// =============================================================================
// Phase 2 Types — Monthly Roster, Coverage, Conflicts & Recommendations
// =============================================================================
export type RosterWorkStatus =
  | 'WORKING'
  | 'WEEKLY_OFF'
  | 'LEAVE'
  | 'COMP_OFF'
  | 'HOLIDAY'
  | 'UNAVAILABLE';

export type CoverageStatus = 'COVERED' | 'UNDERSTAFFED' | 'UNCOVERED' | 'CLOSED';

export interface RosterHeader {
  id: string;
  month: number;
  year: number;
  status: 'draft' | 'published' | 'archived';
  version: number;
  parent_roster_id: string | null;
  generated_by: string | null;
  generated_at: string | null;
  published_at: string | null;
  published_by: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  open_critical_conflicts: number;
  open_warnings: number;
  total_open_conflicts: number;
  resolved_conflicts: number;
  needs_attention: boolean;
}

export interface RosterCalendarDay {
  date: string;
  day: number;
  weekday: number;
  weekdayShort: string;
  isSunday: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  weekKey: string;
}

export interface RosterAllocationItem {
  id?: string;
  employee_assignment_id: string | null;
  brand_process_id: string;
  allocation_percentage: number;
  shift_start: string | null;
  shift_end: string | null;
  brand_name?: string;
  process_name?: string;
  process_code?: string;
}

export interface RosterEntryItem {
  id: string;
  employee_id: string;
  roster_date: string;
  work_status: RosterWorkStatus;
  notes: string | null;
  is_manual_override: boolean;
  updated_at?: string;
  allocations: RosterAllocationItem[];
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
  allocatedStaff: number;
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

export interface RosterDetailPayload {
  roster: RosterHeader;
  days: RosterCalendarDay[];
  pods: Array<{ id: string; pod_code: string; name: string; lead_employee_id: string | null }>;
  employees: Array<{
    id: string;
    employee_code: string;
    full_name: string;
    pod_id: string;
    pod_name?: string;
    preferred_weekly_off: number | null;
    weekly_offs_per_week: number;
    is_active: boolean;
  }>;
  brandProcesses: Array<{
    id: string;
    brand_id: string;
    brand_code: string;
    brand_name: string;
    process_id: string;
    process_code: string;
    process_name: string;
    is_active: boolean;
  }>;
  assignments: EmployeeAssignment[];
  entries: RosterEntryItem[];
  openConflicts?: Array<{
    id: string;
    conflict_date: string;
    conflict_type: string;
    severity: 'critical' | 'warning';
    employee_id: string | null;
    brand_process_id: string | null;
    affected_brand_id: string | null;
    affected_process_id: string | null;
    title: string | null;
    shortage: number | null;
    status: 'open' | 'resolved';
  }>;
  coverage: {
    totalRequiredProcessDays: number;
    coveredProcessDays: number;
    understaffedProcessDays: number;
    uncoveredProcessDays: number;
    closedProcessDays: number;
    totalRequiredPositions: number;
    filledPositions: number;
    totalShortages: number;
    processDayCoveragePercent: number | null;
    staffingFillPercent: number | null;
    byProcessDay: ProcessDayCoverage[];
  };
  summary: {
    totalEmployees: number;
    totalDays: number;
    totalRosterEntries: number;
    requiredProcessDays: number;
    coveredProcessDays: number;
    coveragePercentage: number | null;
    staffingFillPercentage: number | null;
    criticalConflicts: number;
    warnings: number;
    resolvedConflicts: number;
    needsAttention: boolean;
    boundaryWeekNote: string;
  };
}

export interface SchedulingConflict {
  id: string;
  roster_id: string;
  conflict_key: string;
  conflict_date: string;
  employee_id: string | null;
  brand_process_id: string | null;
  affected_brand_id: string | null;
  affected_process_id: string | null;
  conflict_type: string;
  severity: 'critical' | 'warning';
  title: string | null;
  description: string;
  required_staff: number | null;
  available_staff: number | null;
  shortage: number | null;
  suggested_resolution: string | null;
  status: 'open' | 'resolved';
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  employee?: { id: string; employee_code: string; full_name: string; pod_id: string; pod?: { id: string; name: string } } | null;
  brand?: { id: string; brand_code: string; name: string } | null;
  process?: { id: string; process_code: string; name: string } | null;
  roster?: { id: string; month: number; year: number; status: string } | null;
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

// =============================================================================
// Phase 3 Types — Reports
// =============================================================================
export interface RosterReportsPayload {
  roster: RosterHeader;
  referenceDate: string;
  totalDaysInMonth: number;
  employeeSummary: Array<{
    employeeId: string;
    employeeCode: string;
    fullName: string;
    podId: string;
    podName: string;
    workingDays: number;
    weeklyOffs: number;
    leaveDays: number;
    compOffDays: number;
    holidayDays: number;
    unavailableDays: number;
    totalScheduledDays: number;
  }>;
  brandProcessCoverage: Array<{
    brandProcessId: string;
    brandId: string;
    brandCode: string;
    brandName: string;
    processId: string;
    processCode: string;
    processName: string;
    requiredOperatingDays: number;
    coveredDays: number;
    understaffedDays: number;
    uncoveredDays: number;
    closedDays: number;
    requiredPositions: number;
    filledPositions: number;
    shortagePositions: number;
    coveragePercentage: number | null;
    staffingFillPercentage: number | null;
  }>;
  conflictSummary: {
    totalDetected: number;
    openTotal: number;
    openCritical: number;
    openWarnings: number;
    resolved: number;
    byType: Array<{ conflictType: string; open: number; resolved: number; total: number }>;
    topAffectedBrands: Array<{
      brandId: string;
      brandName: string;
      openCritical: number;
      openWarnings: number;
      totalOpen: number;
      sampleConflictId: string;
    }>;
    topAffectedProcesses: Array<{
      processId: string;
      processName: string;
      processCode: string;
      openCritical: number;
      openWarnings: number;
      totalOpen: number;
      sampleConflictId: string;
    }>;
  };
  podAvailability: Array<{
    podId: string;
    podCode: string;
    podName: string;
    totalEmployees: number;
    workingCount: number;
    unavailableCount: number;
  }>;
  overallCoverage: {
    totalRequiredProcessDays: number;
    coveredProcessDays: number;
    understaffedProcessDays: number;
    uncoveredProcessDays: number;
    totalRequiredPositions: number;
    filledPositions: number;
    processDayCoveragePercent: number | null;
    staffingFillPercent: number | null;
  };
  brands: Array<{ id: string; name: string }>;
  processes: Array<{ id: string; name: string; code: string }>;
}
