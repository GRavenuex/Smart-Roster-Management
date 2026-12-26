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

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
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
}

export interface ProcessType {
  id: string;
  process_code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BrandProcess {
  id: string;
  brand_id: string;
  process_id: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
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
  created_at: string;
  updated_at: string;
}

export interface Holiday {
  id: string;
  name: string;
  holiday_date: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

// =============================================================================
// Phase 2 Preparation Interfaces (schema ready, logic implemented in Phase 2)
// =============================================================================
export type RosterStatus = 'draft' | 'generated' | 'published' | 'archived';
export type RosterWorkStatus =
  | 'working'
  | 'weekly_off'
  | 'leave'
  | 'comp_off'
  | 'holiday_off'
  | 'unavailable';
export type ConflictType =
  | 'understaffed'
  | 'leave_coverage_gap'
  | 'unavailability_violation'
  | 'weekly_off_violation'
  | 'overallocation'
  | 'incompatible_shift'
  | 'holiday_rule_mismatch'
  | 'other';
export type ConflictSeverity = 'info' | 'warning' | 'critical';
export type ConflictStatus = 'open' | 'acknowledged' | 'resolved' | 'ignored';

export interface Roster {
  id: string;
  month: number;
  year: number;
  status: RosterStatus;
  generated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RosterEntry {
  id: string;
  roster_id: string;
  employee_id: string;
  roster_date: string;
  work_status: RosterWorkStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RosterAllocation {
  id: string;
  roster_entry_id: string;
  employee_assignment_id: string | null;
  brand_process_id: string;
  allocation_percentage: number;
  shift_start: string | null;
  shift_end: string | null;
  created_at: string;
  updated_at: string;
}

export interface SchedulingConflict {
  id: string;
  roster_id: string;
  conflict_date: string;
  employee_id: string | null;
  brand_process_id: string | null;
  conflict_type: ConflictType;
  severity: ConflictSeverity;
  description: string;
  suggested_resolution: string | null;
  status: ConflictStatus;
  created_at: string;
  updated_at: string;
}

export interface ApiPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T | null;
  message: string;
  errors?: Array<{ field?: string; message: string }>;
  meta?: ApiPaginationMeta;
}

export interface RequestUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}
