import type {
  AssignmentType,
  LeaveStatus,
  LeaveType,
  OperatingPattern,
  Weekday,
} from '../types';

/**
 * ISO-8601 weekday convention (consistent with PostgreSQL schema & backend API):
 * 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday, 7=Sunday
 */
export const WEEKDAYS: Array<{ value: Weekday; label: string; short: string }> = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
  { value: 7, label: 'Sunday', short: 'Sun' },
];

export const WEEKDAY_MAP: Record<number, string> = Object.fromEntries(
  WEEKDAYS.map((w) => [w.value, w.label])
);

export const WEEKDAY_SHORT_MAP: Record<number, string> = Object.fromEntries(
  WEEKDAYS.map((w) => [w.value, w.short])
);

export const OPERATING_PATTERNS: Array<{
  value: OperatingPattern;
  label: string;
  description: string;
  workingDays: number[] | null;
  worksOnPublicHolidays: boolean | null;
}> = [
  {
    value: '365_days',
    label: '365-day operations',
    description: 'Monday to Sunday working. Public holidays are working days.',
    workingDays: [1, 2, 3, 4, 5, 6, 7],
    worksOnPublicHolidays: true,
  },
  {
    value: 'daily_except_holidays',
    label: 'Daily except public holidays',
    description: 'Monday to Sunday working. Public holidays are closed.',
    workingDays: [1, 2, 3, 4, 5, 6, 7],
    worksOnPublicHolidays: false,
  },
  {
    value: 'sundays_and_holidays_off',
    label: 'Sundays & holidays off',
    description: 'Monday to Saturday working. Sundays and public holidays closed.',
    workingDays: [1, 2, 3, 4, 5, 6],
    worksOnPublicHolidays: false,
  },
  {
    value: 'custom',
    label: 'Custom operating pattern',
    description: 'Manually select operating weekdays and holiday coverage.',
    workingDays: null,
    worksOnPublicHolidays: null,
  },
];

export const OPERATING_PATTERN_LABELS: Record<OperatingPattern, string> = {
  '365_days': '365-day operations',
  daily_except_holidays: 'Daily except holidays',
  sundays_and_holidays_off: 'Sundays & holidays off',
  custom: 'Custom',
};

export const ASSIGNMENT_TYPE_LABELS: Record<AssignmentType, string> = {
  primary: 'Primary',
  backup: 'Backup',
};

export const LEAVE_TYPES: Array<{ value: LeaveType; label: string }> = [
  { value: 'planned_leave', label: 'Planned Leave' },
  { value: 'sick_leave', label: 'Sick Leave' },
  { value: 'casual_leave', label: 'Casual Leave' },
  { value: 'comp_off', label: 'Comp-off' },
  { value: 'other', label: 'Other' },
];

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  planned_leave: 'Planned Leave',
  sick_leave: 'Sick Leave',
  casual_leave: 'Casual Leave',
  comp_off: 'Comp-off',
  other: 'Other',
};

export const LEAVE_STATUSES: Array<{ value: LeaveStatus; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];
