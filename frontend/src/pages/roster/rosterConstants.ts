import type { CoverageStatus, RosterWorkStatus } from '@/types';

export const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export const YEAR_OPTIONS = [2026, 2027, 2028, 2029, 2030];

export function formatMonthYear(month: number, year: number): string {
  const m = MONTH_OPTIONS.find((x) => x.value === month)?.label || `Month ${month}`;
  return `${m} ${year}`;
}

export const STATUS_META: Record<
  RosterWorkStatus,
  { short: string; label: string; pillClass: string; swatchClass: string }
> = {
  WORKING: {
    short: 'W',
    label: 'Working',
    pillClass: 'bg-green-100 text-green-800 border-green-200',
    swatchClass: 'bg-green-100 border-green-200',
  },
  WEEKLY_OFF: {
    short: 'WO',
    label: 'Weekly off',
    pillClass: 'bg-slate-200/80 text-slate-700 border-slate-300',
    swatchClass: 'bg-slate-200 border-slate-300',
  },
  LEAVE: {
    short: 'L',
    label: 'Leave',
    pillClass: 'bg-red-100 text-red-800 border-red-200',
    swatchClass: 'bg-red-100 border-red-200',
  },
  COMP_OFF: {
    short: 'CO',
    label: 'Comp-off',
    pillClass: 'bg-purple-100 text-purple-800 border-purple-200',
    swatchClass: 'bg-purple-100 border-purple-200',
  },
  HOLIDAY: {
    short: 'PH',
    label: 'Holiday',
    pillClass: 'bg-amber-100 text-amber-800 border-amber-200',
    swatchClass: 'bg-amber-100 border-amber-200',
  },
  UNAVAILABLE: {
    short: 'UA',
    label: 'Unavailable',
    pillClass: 'bg-zinc-200 text-zinc-700 border-zinc-400',
    swatchClass: 'bg-zinc-200 border-zinc-400',
  },
};

export const COVERAGE_META: Record<
  CoverageStatus,
  { label: string; cellClass: string }
> = {
  COVERED: {
    label: 'Covered',
    cellClass: 'bg-green-50 text-green-800 border-green-200',
  },
  UNDERSTAFFED: {
    label: 'Understaffed',
    cellClass: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  UNCOVERED: {
    label: 'Uncovered',
    cellClass: 'bg-red-50 text-red-800 border-red-300',
  },
  CLOSED: {
    label: 'Closed',
    cellClass: 'bg-slate-100 text-slate-500 border-slate-200',
  },
};

export const CONFLICT_TYPE_LABELS: Record<string, string> = {
  ZERO_COVERAGE: 'Zero Coverage',
  INSUFFICIENT_STAFFING: 'Insufficient Staffing',
  LEAVE_COVERAGE_CONFLICT: 'Leave Coverage Conflict',
  WEEKLY_OFF_COVERAGE_CONFLICT: 'Weekly-off Coverage Conflict',
  EMPLOYEE_UNAVAILABLE: 'Employee Unavailable',
  CAPACITY_EXCEEDED: 'Capacity Exceeded',
  INCOMPATIBLE_SHIFT: 'Incompatible Shift',
  INVALID_ASSIGNMENT: 'Invalid Assignment',
  WEEKLY_OFF_RULE_VIOLATION: 'Weekly-off Rule Violation',
  OPERATING_RULE_VIOLATION: 'Operating Rule Violation',
  PREFERENCE_VIOLATION: 'Preference Violation',
  MULTI_BRAND_IMPACT: 'Multi-Brand Impact',
};
