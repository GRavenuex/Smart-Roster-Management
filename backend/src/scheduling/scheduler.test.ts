import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthCalendar,
  getDaysInMonth,
  getIsoWeekday,
  getWeekStartMonday,
  isLeapYear,
} from './calendar.js';
import {
  evaluateEmployeeAllocations,
  resolveAndValidateShift,
} from './constraints.js';
import { buildAvailabilityMatrix } from './availability.js';
import { buildDemandCalendar } from './coverage.js';
import { generateMonthlyRoster } from './generator.js';
import { validateRoster } from './validator.js';
import { getBackupRecommendations } from './recommendations.js';
import type {
  SchedAssignment,
  SchedBrandProcess,
  SchedEmployee,
  SchedWorkingRule,
  SchedulingInput,
} from './types.js';

function makeBaseInput(overrides: Partial<SchedulingInput> = {}): SchedulingInput {
  return {
    month: 1,
    year: 2027,
    employees: [],
    brandProcesses: [],
    assignments: [],
    workingRules: [],
    availabilities: [],
    leaves: [],
    holidays: [],
    ...overrides,
  };
}

function emp(id: string, code: string, name: string, prefOff: number | null = 7, wos = 1, podId = 'pod-1'): SchedEmployee {
  return {
    id,
    employee_code: code,
    full_name: name,
    pod_id: podId,
    pod_name: 'Pod Alpha',
    preferred_weekly_off: prefOff,
    weekly_offs_per_week: wos,
    is_active: true,
  };
}

function bp(id: string, brandId: string, brandName: string, procCode: string, procName: string): SchedBrandProcess {
  return {
    id,
    brand_id: brandId,
    brand_code: brandId.toUpperCase(),
    brand_name: brandName,
    process_id: procCode,
    process_code: procCode,
    process_name: procName,
    is_active: true,
  };
}

function rule365(bpId: string, minStaff = 1, overrides: Partial<SchedWorkingRule> = {}): SchedWorkingRule {
  return {
    id: `wr-${bpId}`,
    brand_process_id: bpId,
    operating_pattern: '365_days',
    working_days: [1, 2, 3, 4, 5, 6, 7],
    works_on_public_holidays: true,
    minimum_staff: minStaff,
    weekday_staffing_overrides: {},
    date_staffing_overrides: [],
    shift_start: '09:00',
    shift_end: '18:00',
    ...overrides,
  };
}

function asgn(id: string, empId: string, bpId: string, pct: number, type: 'primary' | 'backup' = 'primary', extra: Partial<SchedAssignment> = {}): SchedAssignment {
  return {
    id,
    employee_id: empId,
    brand_process_id: bpId,
    assignment_type: type,
    allocation_percentage: pct,
    shift_start: '09:00',
    shift_end: '18:00',
    effective_from: '2026-01-01',
    effective_to: null,
    is_active: true,
    ...extra,
  };
}

test('calendar handles 28, 29 (leap), 30, 31 days, Sundays, holidays, and week boundaries', () => {
  assert.equal(getDaysInMonth(2027, 2), 28);
  assert.equal(isLeapYear(2028), true);
  assert.equal(getDaysInMonth(2028, 2), 29);
  assert.equal(getDaysInMonth(2027, 4), 30);
  assert.equal(getDaysInMonth(2027, 1), 31);

  assert.equal(getIsoWeekday('2027-01-03'), 7); // Sunday
  assert.equal(getIsoWeekday('2027-01-04'), 1); // Monday
  assert.equal(getWeekStartMonday('2027-01-03'), '2026-12-28'); // crosses month boundary

  const cal = buildMonthCalendar(2027, 1, [
    { id: 'h1', name: 'Republic Day', holiday_date: '2027-01-26' },
  ]);
  assert.equal(cal.length, 31);
  assert.equal(cal[25].isHoliday, true);
  assert.equal(cal[25].holidayName, 'Republic Day');
  assert.equal(cal[2].isSunday, true);
});

test('shift & capacity validation allows compatible multi-process 100% and rejects >100% and overnight', () => {
  const compatible = evaluateEmployeeAllocations([
    { employee_assignment_id: '1', brand_process_id: 'cs', allocation_percentage: 50, shift_start: '09:00', shift_end: '18:00' },
    { employee_assignment_id: '2', brand_process_id: 'acc', allocation_percentage: 30, shift_start: '09:00', shift_end: '18:00' },
    { employee_assignment_id: '3', brand_process_id: 'ndr', allocation_percentage: 20, shift_start: '09:00', shift_end: '18:00' },
  ]);
  assert.equal(compatible.totalAllocation, 100);
  assert.equal(compatible.capacityExceeded, false);
  assert.equal(compatible.incompatibleShift, false);

  const exceeded = evaluateEmployeeAllocations([
    { employee_assignment_id: '1', brand_process_id: 'a', allocation_percentage: 70, shift_start: '09:00', shift_end: '18:00' },
    { employee_assignment_id: '2', brand_process_id: 'b', allocation_percentage: 60, shift_start: '09:00', shift_end: '18:00' },
  ]);
  assert.equal(exceeded.totalAllocation, 130);
  assert.equal(exceeded.capacityExceeded, true);

  const overnight = resolveAndValidateShift('22:00', '06:00');
  assert.equal(overnight.valid, false);
  assert.match(overnight.error || '', /Overnight/);
});

test('Scenario A & F: single-resource multi-process employee on approved leave triggers coverage conflicts', () => {
  const input = makeBaseInput({
    employees: [emp('e1', 'EMP001', 'Rahul Sharma', 7, 1)],
    brandProcesses: [
      bp('bp-cs', 'b1', 'UrbanWear', 'CS', 'Customer Support'),
      bp('bp-acc', 'b1', 'UrbanWear', 'ACC', 'ACC'),
      bp('bp-ndr', 'b1', 'UrbanWear', 'NDR', 'NDR'),
    ],
    workingRules: [
      rule365('bp-cs', 1),
      rule365('bp-acc', 1, { operating_pattern: 'sundays_and_holidays_off', working_days: [1, 2, 3, 4, 5, 6], works_on_public_holidays: false }),
      rule365('bp-ndr', 1, { operating_pattern: 'sundays_and_holidays_off', working_days: [1, 2, 3, 4, 5, 6], works_on_public_holidays: false }),
    ],
    assignments: [
      asgn('a1', 'e1', 'bp-cs', 50),
      asgn('a2', 'e1', 'bp-acc', 30),
      asgn('a3', 'e1', 'bp-ndr', 20),
    ],
    leaves: [
      { id: 'l1', employee_id: 'e1', leave_type: 'planned_leave', start_date: '2027-01-12', end_date: '2027-01-12', status: 'approved', reason: 'Trip' },
      // Pending leave must NOT block availability
      { id: 'l2', employee_id: 'e1', leave_type: 'planned_leave', start_date: '2027-01-19', end_date: '2027-01-19', status: 'pending', reason: 'Pending' },
    ],
  });

  const result = generateMonthlyRoster(input);
  assert.equal(result.entries.length, 31);

  const jan12 = result.entries.find((e) => e.roster_date === '2027-01-12')!;
  assert.equal(jan12.work_status, 'LEAVE');
  assert.equal(jan12.allocations.length, 0);

  const jan12Conflicts = result.conflicts.filter((c) => c.conflict_date === '2027-01-12' && c.severity === 'critical');
  assert.equal(jan12Conflicts.length, 3); // CS, ACC, NDR all short
  assert.ok(jan12Conflicts.every((c) => c.conflict_type === 'LEAVE_COVERAGE_CONFLICT'));

  // Pending leave on Jan 19 must stay WORKING with 3 compatible allocations (100%, no capacity conflict)
  const jan19 = result.entries.find((e) => e.roster_date === '2027-01-19')!;
  assert.equal(jan19.work_status, 'WORKING');
  assert.equal(jan19.allocations.length, 3);
  assert.equal(result.conflicts.some((c) => c.conflict_type === 'CAPACITY_EXCEEDED'), false);
});

test('Scenario B & C: multi-resource shared process stays covered when 2 of 3 remain available', () => {
  const input = makeBaseInput({
    employees: [
      emp('e1', 'EMP001', 'Asha', 7, 1),
      emp('e2', 'EMP002', 'Ravi', 6, 1),
      emp('e3', 'EMP003', 'Neha', 2, 1),
    ],
    brandProcesses: [
      bp('bp-cs', 'b1', 'PeakGear', 'CS', 'Customer Support'),
      bp('bp-acc', 'b1', 'PeakGear', 'ACC', 'ACC'),
    ],
    workingRules: [
      rule365('bp-cs', 2),
      rule365('bp-acc', 1),
    ],
    assignments: [
      asgn('a1', 'e1', 'bp-cs', 60),
      asgn('a2', 'e2', 'bp-cs', 60),
      asgn('a3', 'e3', 'bp-cs', 50, 'backup'),
      asgn('a4', 'e3', 'bp-acc', 50, 'primary'),
    ],
    leaves: [
      { id: 'l1', employee_id: 'e1', leave_type: 'planned_leave', start_date: '2027-01-11', end_date: '2027-01-11', status: 'approved', reason: 'Off' },
    ],
  });

  const result = generateMonthlyRoster(input);
  const jan11Cs = result.coverage.byProcessDay.find(
    (c) => c.date === '2027-01-11' && c.brandProcessId === 'bp-cs'
  )!;
  assert.equal(jan11Cs.status, 'COVERED');
  assert.equal(jan11Cs.allocatedStaff, 2);
});

test('Scenario D: different operating calendars & closed-day override rule', () => {
  const input = makeBaseInput({
    employees: [emp('e1', 'EMP001', 'Dev', 7, 1)],
    brandProcesses: [
      bp('bp-a', 'ba', 'BrandA', 'CS', 'CS'),
      bp('bp-b', 'bb', 'BrandB', 'CS', 'CS'),
      bp('bp-c', 'bc', 'BrandC', 'CS', 'CS'),
    ],
    workingRules: [
      rule365('bp-a', 1),
      rule365('bp-b', 1, {
        operating_pattern: 'daily_except_holidays',
        works_on_public_holidays: false,
        // Date override on closed holiday must NOT reopen it unless reopen_closed_day is true
        date_staffing_overrides: [{ date: '2027-01-26', minimum_staff: 2, reason: 'Ignored on closed day' }],
      }),
      rule365('bp-c', 1, {
        operating_pattern: 'sundays_and_holidays_off',
        working_days: [1, 2, 3, 4, 5, 6],
        works_on_public_holidays: false,
      }),
    ],
    holidays: [{ id: 'h1', name: 'Republic Day', holiday_date: '2027-01-26' }],
  });

  const days = buildMonthCalendar(2027, 1, input.holidays);
  const demand = buildDemandCalendar(input.brandProcesses, input.workingRules, days);

  assert.equal(demand.get('bp-a')!.get('2027-01-26')!.isOperating, true);
  assert.equal(demand.get('bp-b')!.get('2027-01-26')!.isOperating, false);
  assert.equal(demand.get('bp-c')!.get('2027-01-26')!.isOperating, false);
  assert.equal(demand.get('bp-c')!.get('2027-01-03')!.isOperating, false); // Sunday
});

test('Scenario E: multi-brand impact warning grouped for single absent employee', () => {
  const input = makeBaseInput({
    employees: [emp('e1', 'EMP001', 'Karan', 7, 1)],
    brandProcesses: [
      bp('bp-1', 'b1', 'BrandOne', 'CS', 'CS'),
      bp('bp-2', 'b2', 'BrandTwo', 'CS', 'CS'),
    ],
    workingRules: [rule365('bp-1', 1), rule365('bp-2', 1)],
    assignments: [asgn('a1', 'e1', 'bp-1', 50), asgn('a2', 'e1', 'bp-2', 50)],
    leaves: [
      { id: 'l1', employee_id: 'e1', leave_type: 'sick_leave', start_date: '2027-01-13', end_date: '2027-01-13', status: 'approved', reason: 'Sick' },
    ],
  });

  const result = generateMonthlyRoster(input);
  const multi = result.conflicts.find(
    (c) => c.conflict_date === '2027-01-13' && c.conflict_type === 'MULTI_BRAND_IMPACT'
  );
  assert.ok(multi, 'Expected MULTI_BRAND_IMPACT warning');
  assert.equal(multi!.severity, 'warning');
});

test('Scenario G, I & Recommendations: backup recommendations strictly exclude unavailable/ineligible staff', () => {
  const employees = [
    emp('e1', 'EMP001', 'Primary On Leave', 7, 1),
    emp('e2', 'EMP002', 'Eligible Backup', 6, 1),
    emp('e3', 'EMP003', 'Full Capacity Staff', 5, 1),
    emp('e4', 'EMP004', 'Unassigned Staff', 4, 1),
  ];
  const brandProcesses = [
    bp('bp-cs', 'b1', 'GlowSkin', 'CS', 'CS'),
    bp('bp-other', 'b2', 'OtherBrand', 'CS', 'CS'),
  ];
  const assignments = [
    asgn('a1', 'e1', 'bp-cs', 60, 'primary'),
    asgn('a2', 'e2', 'bp-cs', 40, 'backup'),
    asgn('a3', 'e3', 'bp-cs', 50, 'backup'),
    asgn('a4', 'e3', 'bp-other', 100, 'primary'),
  ];
  const workingRules = [rule365('bp-cs', 1), rule365('bp-other', 1)];
  const leaves = [
    { id: 'l1', employee_id: 'e1', leave_type: 'planned_leave' as const, start_date: '2027-01-12', end_date: '2027-01-12', status: 'approved' as const, reason: 'Leave' },
  ];
  const days = buildMonthCalendar(2027, 1, []);
  const demandMap = buildDemandCalendar(brandProcesses, workingRules, days);
  const availMatrix = buildAvailabilityMatrix(employees, days, [], leaves);

  const entries = [
    { id: 'r1', employee_id: 'e1', roster_date: '2027-01-12', work_status: 'LEAVE' as const, notes: null, is_manual_override: false, allocations: [] },
    { id: 'r2', employee_id: 'e2', roster_date: '2027-01-12', work_status: 'WORKING' as const, notes: null, is_manual_override: false, allocations: [] },
    { id: 'r3', employee_id: 'e3', roster_date: '2027-01-12', work_status: 'WORKING' as const, notes: null, is_manual_override: false, allocations: [{ employee_assignment_id: 'a4', brand_process_id: 'bp-other', allocation_percentage: 100, shift_start: '09:00', shift_end: '18:00' }] },
    { id: 'r4', employee_id: 'e4', roster_date: '2027-01-12', work_status: 'WORKING' as const, notes: null, is_manual_override: false, allocations: [] },
  ];

  const recs = getBackupRecommendations({
    targetDate: '2027-01-12',
    targetBrandProcessId: 'bp-cs',
    days,
    employees,
    brandProcesses,
    assignments,
    demandMap,
    availabilityMatrix: availMatrix,
    entries,
  });

  assert.equal(recs.length, 1);
  assert.equal(recs[0].employeeId, 'e2');
  assert.equal(recs[0].remainingCapacity, 100);
});

test('Scenario H: preferred weekly off moves cleanly when Sunday requires coverage', () => {
  const input = makeBaseInput({
    employees: [emp('e1', 'EMP001', 'Priya', 7, 1)],
    brandProcesses: [bp('bp-cs', 'b1', 'GlowSkin', 'CS', 'CS')],
    workingRules: [
      rule365('bp-cs', 1, {
        operating_pattern: 'custom',
        working_days: [2, 3, 4, 5, 6, 7], // Monday closed, Sunday open!
        works_on_public_holidays: true,
      }),
    ],
    assignments: [asgn('a1', 'e1', 'bp-cs', 100)],
  });

  const result = generateMonthlyRoster(input);
  // On Mon Jan 4 (closed), scheduler should shift WO off Sunday Jan 10 onto Monday!
  const monJan4 = result.entries.find((e) => e.roster_date === '2027-01-04')!;
  const sunJan10 = result.entries.find((e) => e.roster_date === '2027-01-10')!;
  assert.equal(monJan4.work_status, 'WEEKLY_OFF');
  assert.equal(sunJan10.work_status, 'WORKING');
  assert.equal(result.metrics.criticalConflicts, 0);
  assert.ok(result.conflicts.some((c) => c.conflict_type === 'PREFERENCE_VIOLATION'));
});

test('Validation produces stable conflict_keys (no duplicates across repeated runs)', () => {
  const input = makeBaseInput({
    employees: [emp('e1', 'EMP001', 'Only Staff', 7, 1)],
    brandProcesses: [bp('bp-cs', 'b1', 'BrandX', 'CS', 'CS')],
    workingRules: [rule365('bp-cs', 1)],
    assignments: [asgn('a1', 'e1', 'bp-cs', 100)],
    leaves: [
      { id: 'l1', employee_id: 'e1', leave_type: 'planned_leave', start_date: '2027-01-15', end_date: '2027-01-15', status: 'approved', reason: 'Leave' },
    ],
  });

  const gen = generateMonthlyRoster(input);
  const days = buildMonthCalendar(2027, 1, []);
  const demandMap = buildDemandCalendar(input.brandProcesses, input.workingRules, days);
  const availMatrix = buildAvailabilityMatrix(input.employees, days, [], input.leaves);

  const recheck = validateRoster({
    days,
    employees: input.employees,
    brandProcesses: input.brandProcesses,
    assignments: input.assignments,
    demandMap,
    availabilityMatrix: availMatrix,
    entries: gen.entries,
  });

  const keys1 = gen.conflicts.map((c) => c.conflict_key);
  const keys2 = recheck.conflicts.map((c) => c.conflict_key);
  assert.deepEqual(keys1, keys2);
  assert.equal(new Set(keys1).size, keys1.length);
});

test('Performance benchmark: 32 employees / 25 brands AND 64 employees / 50 brands over 31 days', () => {
  function runBenchmark(empCount: number, brandCount: number) {
    const employees: SchedEmployee[] = [];
    const brandProcesses: SchedBrandProcess[] = [];
    const workingRules: SchedWorkingRule[] = [];
    const assignments: SchedAssignment[] = [];

    for (let i = 0; i < empCount; i++) {
      employees.push(
        emp(`e-${i}`, `EMP${String(i + 1).padStart(3, '0')}`, `Employee ${i + 1}`, (i % 7) + 1, 1, `pod-${i % 4}`)
      );
    }

    for (let b = 0; b < brandCount; b++) {
      const bpCs = `bp-${b}-cs`;
      const bpAcc = `bp-${b}-acc`;
      brandProcesses.push(bp(bpCs, `b-${b}`, `Brand ${b + 1}`, 'CS', 'Customer Support'));
      brandProcesses.push(bp(bpAcc, `b-${b}`, `Brand ${b + 1}`, 'ACC', 'ACC'));
      workingRules.push(rule365(bpCs, 1));
      workingRules.push(
        rule365(bpAcc, 1, {
          operating_pattern: 'sundays_and_holidays_off',
          working_days: [1, 2, 3, 4, 5, 6],
          works_on_public_holidays: false,
        })
      );
      const primaryEmp = employees[b % empCount];
      const backupEmp = employees[(b + 1) % empCount];
      assignments.push(asgn(`as-${b}-1`, primaryEmp.id, bpCs, 60, 'primary'));
      assignments.push(asgn(`as-${b}-2`, primaryEmp.id, bpAcc, 40, 'primary'));
      assignments.push(asgn(`as-${b}-3`, backupEmp.id, bpCs, 40, 'backup'));
    }

    const res = generateMonthlyRoster(
      makeBaseInput({ employees, brandProcesses, workingRules, assignments })
    );
    assert.equal(res.entries.length, empCount * 31);
    return res.metrics.durationMs;
  }

  const ms32 = runBenchmark(32, 25);
  const ms64 = runBenchmark(64, 50);
  console.log(`BENCHMARK 32x25x31: ${ms32} ms | 64x50x31: ${ms64} ms`);
  assert.ok(ms32 < 2000, `32x25 generation took too long: ${ms32}ms`);
  assert.ok(ms64 < 5000, `64x50 generation took too long: ${ms64}ms`);
});
