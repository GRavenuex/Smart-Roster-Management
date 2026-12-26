import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmployeeSchema } from '../src/validators/employeeValidator.js';
import { createAssignmentSchema } from '../src/validators/assignmentValidator.js';
import { createWorkingRuleSchema } from '../src/validators/workingRuleValidator.js';
import { createAvailabilitySchema } from '../src/validators/availabilityValidator.js';
import { createLeaveSchema } from '../src/validators/leaveValidator.js';
import { createHolidaySchema } from '../src/validators/holidayValidator.js';
import {
  calculateInclusiveDays,
  dateRangesOverlap,
} from '../src/utils/dates.js';
import { computeBrandResourceType } from '../src/services/brandService.js';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

test('employee validator accepts valid employee and rejects invalid email/phone', () => {
  const valid = createEmployeeSchema.safeParse({
    employee_code: 'EMP100',
    full_name: 'Test User',
    email: 'test.user@smartroster.demo',
    phone: '+91-9876543210',
    designation: 'Operations Associate',
    pod_id: UUID_1,
    joining_date: '2026-01-10',
    preferred_weekly_off: 7,
    weekly_offs_per_week: 1,
    is_active: true,
    notes: '',
  });
  assert.equal(valid.success, true);

  const badEmail = createEmployeeSchema.safeParse({
    employee_code: 'EMP101',
    full_name: 'Bad Email',
    email: 'not-an-email',
    designation: 'Associate',
    pod_id: UUID_1,
    joining_date: '2026-01-10',
  });
  assert.equal(badEmail.success, false);

  const badPhone = createEmployeeSchema.safeParse({
    employee_code: 'EMP102',
    full_name: 'Bad Phone',
    email: 'ok@smartroster.demo',
    phone: 'abc',
    designation: 'Associate',
    pod_id: UUID_1,
    joining_date: '2026-01-10',
  });
  assert.equal(badPhone.success, false);
});

test('assignment validator enforces allocation bounds, dates, and paired shifts', () => {
  const ok = createAssignmentSchema.safeParse({
    employee_id: UUID_1,
    brand_process_id: UUID_2,
    assignment_type: 'primary',
    allocation_percentage: 60,
    shift_start: '09:00',
    shift_end: '18:00',
    effective_from: '2026-01-01',
    effective_to: '2026-12-31',
    is_active: true,
  });
  assert.equal(ok.success, true);

  const badAlloc = createAssignmentSchema.safeParse({
    employee_id: UUID_1,
    brand_process_id: UUID_2,
    assignment_type: 'primary',
    allocation_percentage: 120,
    effective_from: '2026-01-01',
  });
  assert.equal(badAlloc.success, false);

  const badDates = createAssignmentSchema.safeParse({
    employee_id: UUID_1,
    brand_process_id: UUID_2,
    allocation_percentage: 50,
    effective_from: '2026-05-10',
    effective_to: '2026-05-01',
  });
  assert.equal(badDates.success, false);

  const halfShift = createAssignmentSchema.safeParse({
    employee_id: UUID_1,
    brand_process_id: UUID_2,
    allocation_percentage: 50,
    shift_start: '09:00',
    effective_from: '2026-01-01',
  });
  assert.equal(halfShift.success, false);
});

test('working rule validator enforces pattern consistency and overrides', () => {
  const valid365 = createWorkingRuleSchema.safeParse({
    brand_process_id: UUID_1,
    operating_pattern: '365_days',
    working_days: [7, 1, 2, 3, 4, 5, 6],
    works_on_public_holidays: true,
    minimum_staff: 2,
    weekday_staffing_overrides: { '1': 3 },
    date_staffing_overrides: [{ date: '2027-01-26', minimum_staff: 3, reason: 'Peak' }],
    shift_start: '09:00',
    shift_end: '18:00',
  });
  assert.equal(valid365.success, true);

  const contradictory = createWorkingRuleSchema.safeParse({
    brand_process_id: UUID_1,
    operating_pattern: 'sundays_and_holidays_off',
    working_days: [1, 2, 3, 4, 5, 6, 7],
    works_on_public_holidays: false,
    minimum_staff: 1,
  });
  assert.equal(contradictory.success, false);

  const closedDayOverride = createWorkingRuleSchema.safeParse({
    brand_process_id: UUID_1,
    operating_pattern: 'custom',
    working_days: [1, 2, 3, 4, 5],
    works_on_public_holidays: false,
    minimum_staff: 1,
    weekday_staffing_overrides: { '7': 2 },
  });
  assert.equal(closedDayOverride.success, false);

  const duplicateDateOverride = createWorkingRuleSchema.safeParse({
    brand_process_id: UUID_1,
    operating_pattern: 'custom',
    working_days: [1, 2, 3, 4, 5],
    works_on_public_holidays: false,
    minimum_staff: 1,
    date_staffing_overrides: [
      { date: '2027-01-15', minimum_staff: 2 },
      { date: '2027-01-15', minimum_staff: 3 },
    ],
  });
  assert.equal(duplicateDateOverride.success, false);
});

test('availability validator enforces recurring vs date_range rules', () => {
  const rec = createAvailabilitySchema.safeParse({
    availability_type: 'recurring_weekday',
    weekday: 7,
    is_available: false,
    is_mandatory: true,
    reason: 'Mandatory weekly off',
  });
  assert.equal(rec.success, true);

  const recWithDates = createAvailabilitySchema.safeParse({
    availability_type: 'recurring_weekday',
    weekday: 7,
    start_date: '2027-01-01',
    end_date: '2027-01-02',
  });
  assert.equal(recWithDates.success, false);

  const badRange = createAvailabilitySchema.safeParse({
    availability_type: 'date_range',
    start_date: '2027-01-10',
    end_date: '2027-01-05',
  });
  assert.equal(badRange.success, false);
});

test('leave, holiday, date helpers, and brand resource type computation', () => {
  const validLeave = createLeaveSchema.safeParse({
    employee_id: UUID_1,
    leave_type: 'comp_off',
    start_date: '2027-01-15',
    end_date: '2027-01-15',
    status: 'approved',
  });
  assert.equal(validLeave.success, true);

  const invalidLeave = createLeaveSchema.safeParse({
    employee_id: UUID_1,
    leave_type: 'planned_leave',
    start_date: '2027-01-20',
    end_date: '2027-01-18',
  });
  assert.equal(invalidLeave.success, false);

  const badHoliday = createHolidaySchema.safeParse({
    name: 'Invalid',
    holiday_date: '2027-02-30',
  });
  assert.equal(badHoliday.success, false);

  assert.equal(calculateInclusiveDays('2027-01-11', '2027-01-13'), 3);
  assert.equal(calculateInclusiveDays('2027-01-15', '2027-01-15'), 1);

  assert.equal(dateRangesOverlap('2027-01-01', '2027-01-10', '2027-01-10', '2027-01-20'), true);
  assert.equal(dateRangesOverlap('2027-01-01', '2027-01-09', '2027-01-10', '2027-01-20'), false);
  assert.equal(dateRangesOverlap('2026-01-01', null, '2027-01-01', null), true);

  assert.equal(computeBrandResourceType(0), 'Unassigned');
  assert.equal(computeBrandResourceType(1), 'Single Resource');
  assert.equal(computeBrandResourceType(2), 'Multi Resource');
  assert.equal(computeBrandResourceType(3), 'Multi Resource');
});
