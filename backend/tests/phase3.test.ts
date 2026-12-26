import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthCalendar,
  getWeekStartMonday,
} from '../src/scheduling/calendar.js';
import { generateMonthlyRoster } from '../src/scheduling/generator.js';
import {
  buildBrandProcessCoverageReport,
  buildConflictSummaryReport,
  buildEmployeeMonthlySummary,
} from '../src/scheduling/reports.js';
import type {
  SchedAssignment,
  SchedBrandProcess,
  SchedEmployee,
  SchedWorkingRule,
} from '../src/scheduling/types.js';

function emp(id: string, code: string, name: string, isActive = true): SchedEmployee {
  return {
    id,
    employee_code: code,
    full_name: name,
    pod_id: 'pod-1',
    pod_name: 'Pod Alpha',
    preferred_weekly_off: 7,
    weekly_offs_per_week: 1,
    is_active: isActive,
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

function rule(bpId: string, workingDays: number[], worksHolidays: boolean, minStaff = 1): SchedWorkingRule {
  return {
    id: `wr-${bpId}`,
    brand_process_id: bpId,
    operating_pattern: 'custom',
    working_days: workingDays,
    works_on_public_holidays: worksHolidays,
    minimum_staff: minStaff,
    weekday_staffing_overrides: {},
    date_staffing_overrides: [],
    shift_start: '09:00',
    shift_end: '18:00',
  };
}

function asgn(id: string, empId: string, bpId: string, pct: number, effectiveTo: string | null = null): SchedAssignment {
  return {
    id,
    employee_id: empId,
    brand_process_id: bpId,
    assignment_type: 'primary',
    allocation_percentage: pct,
    shift_start: '09:00',
    shift_end: '18:00',
    effective_from: '2026-01-01',
    effective_to: effectiveTo,
    is_active: true,
  };
}

test('Phase 3 edge cases: empty dataset, missing rules, holiday on Sunday, year boundary', () => {
  const emptyRes = generateMonthlyRoster({
    month: 2,
    year: 2028, // leap year
    employees: [],
    brandProcesses: [],
    assignments: [],
    workingRules: [],
    availabilities: [],
    leaves: [],
    holidays: [],
  });
  assert.equal(emptyRes.days.length, 29);
  assert.equal(emptyRes.entries.length, 0);
  assert.equal(emptyRes.metrics.coveragePercentage, null); // N/A, never fake 100%

  // Year boundary week key: 2027-01-01 (Friday) starts Mon 2026-12-28
  assert.equal(getWeekStartMonday('2027-01-01'), '2026-12-28');

  // Public holiday falling on Sunday (2027-08-15 is a Sunday)
  const aug = buildMonthCalendar(2027, 8, [
    { id: 'h1', name: 'Independence Day', holiday_date: '2027-08-15' },
  ]);
  const aug15 = aug.find((d) => d.date === '2027-08-15')!;
  assert.equal(aug15.isSunday, true);
  assert.equal(aug15.isHoliday, true);
});

test('Phase 3 edge cases: inactive employees, expired assignments, and missing working rules', () => {
  const res = generateMonthlyRoster({
    month: 1,
    year: 2027,
    employees: [
      emp('e1', 'EMP001', 'Active', true),
      emp('e2', 'EMP002', 'Archived', false),
    ],
    brandProcesses: [
      bp('bp1', 'b1', 'BrandA', 'CS', 'Customer Support'),
      bp('bp2', 'b2', 'BrandNoRule', 'CS', 'Customer Support'),
    ],
    workingRules: [rule('bp1', [1, 2, 3, 4, 5], false, 1)],
    assignments: [
      asgn('a1', 'e1', 'bp1', 100, '2026-12-31'), // expired!
      asgn('a2', 'e2', 'bp1', 100, null), // inactive employee!
    ],
    availabilities: [],
    leaves: [],
    holidays: [],
  });

  // Only active employee gets entries
  assert.equal(res.entries.length, 31);
  // Missing working rule for bp2 is treated as closed (0 demand, no invented rule)
  const bp2Report = buildBrandProcessCoverageReport(
    [bp('bp2', 'b2', 'BrandNoRule', 'CS', 'Customer Support')],
    res.coverage
  );
  assert.equal(bp2Report[0].requiredOperatingDays, 0);
  assert.equal(bp2Report[0].coveragePercentage, null);
  // Expired assignment & inactive employee do NOT satisfy coverage
  assert.ok(res.metrics.criticalConflicts > 0);
  assert.equal(res.metrics.coveragePercentage, 0);
});

test('Phase 3 reports: employee monthly summary totals match exact month length & coverage reconciles', () => {
  const employees = [emp('e1', 'EMP001', 'Aarav'), emp('e2', 'EMP002', 'Priya')];
  const brandProcesses = [
    bp('bp1', 'b1', 'UrbanWear', 'CS', 'Customer Support'),
    bp('bp2', 'b2', 'GlowSkin', 'ACC', 'ACC'),
  ];
  const res = generateMonthlyRoster({
    month: 1,
    year: 2027,
    employees,
    brandProcesses,
    workingRules: [rule('bp1', [1, 2, 3, 4, 5, 6, 7], true, 1), rule('bp2', [1, 2, 3, 4, 5, 6], false, 1)],
    assignments: [asgn('a1', 'e1', 'bp1', 100), asgn('a2', 'e2', 'bp2', 100)],
    availabilities: [],
    leaves: [
      { id: 'l1', employee_id: 'e1', leave_type: 'planned_leave', start_date: '2027-01-12', end_date: '2027-01-13', status: 'approved', reason: 'Trip' },
      { id: 'l2', employee_id: 'e2', leave_type: 'comp_off', start_date: '2027-01-15', end_date: '2027-01-15', status: 'approved', reason: 'Comp' },
    ],
    holidays: [{ id: 'h1', name: 'Republic Day', holiday_date: '2027-01-26' }],
  });

  const empSummary = buildEmployeeMonthlySummary(employees, res.entries);
  assert.equal(empSummary.length, 2);
  for (const row of empSummary) {
    assert.equal(
      row.workingDays +
        row.weeklyOffs +
        row.leaveDays +
        row.compOffDays +
        row.holidayDays +
        row.unavailableDays,
      31
    );
    assert.equal(row.totalScheduledDays, 31);
  }
  assert.equal(empSummary[0].leaveDays, 2);
  assert.equal(empSummary[1].compOffDays, 1);

  const covReport = buildBrandProcessCoverageReport(brandProcesses, res.coverage);
  const sumReq = covReport.reduce((s, r) => s + r.requiredOperatingDays, 0);
  const sumCovered = covReport.reduce((s, r) => s + r.coveredDays, 0);
  assert.equal(sumReq, res.coverage.totalRequiredProcessDays);
  assert.equal(sumCovered, res.coverage.coveredProcessDays);
});

test('Phase 3 reports: conflict summary deduplicates by conflict_key', () => {
  const report = buildConflictSummaryReport([
    {
      id: 'c1',
      conflict_key: 'DUP_KEY_1',
      conflict_date: '2027-01-15',
      conflict_type: 'LEAVE_COVERAGE_CONFLICT',
      severity: 'critical',
      status: 'open',
      affected_brand_id: 'b1',
      affected_process_id: 'p1',
      title: 'CS short',
      description: 'Desc',
      shortage: 1,
      brand: { id: 'b1', name: 'UrbanWear' },
      process: { id: 'p1', name: 'Customer Support', process_code: 'CS' },
    },
    {
      id: 'c1-dup',
      conflict_key: 'DUP_KEY_1',
      conflict_date: '2027-01-15',
      conflict_type: 'LEAVE_COVERAGE_CONFLICT',
      severity: 'critical',
      status: 'open',
      affected_brand_id: 'b1',
      affected_process_id: 'p1',
      title: 'CS short',
      description: 'Desc',
      shortage: 1,
      brand: { id: 'b1', name: 'UrbanWear' },
      process: { id: 'p1', name: 'Customer Support', process_code: 'CS' },
    },
    {
      id: 'c2',
      conflict_key: 'RESOLVED_1',
      conflict_date: '2027-01-16',
      conflict_type: 'PREFERENCE_VIOLATION',
      severity: 'warning',
      status: 'resolved',
      affected_brand_id: 'b1',
      affected_process_id: 'p1',
      title: 'Moved WO',
      description: 'Desc',
      shortage: null,
      brand: { id: 'b1', name: 'UrbanWear' },
      process: { id: 'p1', name: 'Customer Support', process_code: 'CS' },
    },
  ]);

  assert.equal(report.totalDetected, 2);
  assert.equal(report.openCritical, 1);
  assert.equal(report.openWarnings, 0);
  assert.equal(report.resolved, 1);
  assert.equal(report.topAffectedBrands[0].brandName, 'UrbanWear');
  assert.equal(report.topAffectedBrands[0].totalOpen, 1);
});
