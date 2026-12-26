import type {
  CalendarDay,
  CoverageSummary,
  GeneratedRosterEntry,
  SchedBrandProcess,
  SchedEmployee,
} from './types.js';

export interface EmployeeMonthlySummaryRow {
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
}

export interface BrandProcessCoverageRow {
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
}

export interface ConflictRecordLike {
  id: string;
  conflict_key: string;
  conflict_date: string;
  conflict_type: string;
  severity: 'critical' | 'warning';
  status: 'open' | 'resolved';
  affected_brand_id: string | null;
  affected_process_id: string | null;
  title: string | null;
  description: string;
  shortage: number | null;
  brand?: { id: string; name: string } | null;
  process?: { id: string; name: string; process_code: string } | null;
}

export interface ConflictSummaryReport {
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
}

/** Report 1: Employee Monthly Summary — totals strictly match scheduled daily entries */
export function buildEmployeeMonthlySummary(
  employees: SchedEmployee[],
  entries: GeneratedRosterEntry[]
): EmployeeMonthlySummaryRow[] {
  const byEmp = new Map<string, EmployeeMonthlySummaryRow>();

  for (const emp of employees) {
    if (!emp.is_active) continue;
    byEmp.set(emp.id, {
      employeeId: emp.id,
      employeeCode: emp.employee_code,
      fullName: emp.full_name,
      podId: emp.pod_id,
      podName: emp.pod_name || '—',
      workingDays: 0,
      weeklyOffs: 0,
      leaveDays: 0,
      compOffDays: 0,
      holidayDays: 0,
      unavailableDays: 0,
      totalScheduledDays: 0,
    });
  }

  for (const entry of entries) {
    const row = byEmp.get(entry.employee_id);
    if (!row) continue;
    row.totalScheduledDays += 1;
    switch (entry.work_status) {
      case 'WORKING':
        row.workingDays += 1;
        break;
      case 'WEEKLY_OFF':
        row.weeklyOffs += 1;
        break;
      case 'LEAVE':
        row.leaveDays += 1;
        break;
      case 'COMP_OFF':
        row.compOffDays += 1;
        break;
      case 'HOLIDAY':
        row.holidayDays += 1;
        break;
      case 'UNAVAILABLE':
        row.unavailableDays += 1;
        break;
    }
  }

  return Array.from(byEmp.values()).sort((a, b) =>
    a.employeeCode.localeCompare(b.employeeCode)
  );
}

/** Report 2: Brand & Process Coverage — aggregates directly from Phase 2 CoverageSummary */
export function buildBrandProcessCoverageReport(
  brandProcesses: SchedBrandProcess[],
  coverage: CoverageSummary,
  filters?: { brandId?: string; processId?: string }
): BrandProcessCoverageRow[] {
  const rowMap = new Map<string, BrandProcessCoverageRow>();

  for (const bp of brandProcesses) {
    if (!bp.is_active) continue;
    if (filters?.brandId && bp.brand_id !== filters.brandId) continue;
    if (filters?.processId && bp.process_id !== filters.processId) continue;

    rowMap.set(bp.id, {
      brandProcessId: bp.id,
      brandId: bp.brand_id,
      brandCode: bp.brand_code,
      brandName: bp.brand_name,
      processId: bp.process_id,
      processCode: bp.process_code,
      processName: bp.process_name,
      requiredOperatingDays: 0,
      coveredDays: 0,
      understaffedDays: 0,
      uncoveredDays: 0,
      closedDays: 0,
      requiredPositions: 0,
      filledPositions: 0,
      shortagePositions: 0,
      coveragePercentage: null,
      staffingFillPercentage: null,
    });
  }

  for (const item of coverage.byProcessDay) {
    const row = rowMap.get(item.brandProcessId);
    if (!row) continue;

    if (!item.isOperating) {
      row.closedDays += 1;
      continue;
    }

    row.requiredOperatingDays += 1;
    row.requiredPositions += item.requiredStaff;
    row.filledPositions += Math.min(item.allocatedStaff, item.requiredStaff);
    row.shortagePositions += item.shortage;

    if (item.status === 'COVERED') row.coveredDays += 1;
    else if (item.status === 'UNDERSTAFFED') row.understaffedDays += 1;
    else if (item.status === 'UNCOVERED') row.uncoveredDays += 1;
  }

  const rows = Array.from(rowMap.values()).map((r) => ({
    ...r,
    coveragePercentage:
      r.requiredOperatingDays > 0
        ? Number(((r.coveredDays / r.requiredOperatingDays) * 100).toFixed(1))
        : null,
    staffingFillPercentage:
      r.requiredPositions > 0
        ? Number(((r.filledPositions / r.requiredPositions) * 100).toFixed(1))
        : null,
  }));

  return rows.sort((a, b) => {
    const bCmp = a.brandName.localeCompare(b.brandName);
    return bCmp !== 0 ? bCmp : a.processName.localeCompare(b.processName);
  });
}

/** Report 3: Conflict Summary — deduplicated by conflict_key */
export function buildConflictSummaryReport(
  conflicts: ConflictRecordLike[]
): ConflictSummaryReport {
  const seenKeys = new Set<string>();
  const unique: ConflictRecordLike[] = [];
  for (const c of conflicts) {
    if (seenKeys.has(c.conflict_key)) continue;
    seenKeys.add(c.conflict_key);
    unique.push(c);
  }

  let openCritical = 0;
  let openWarnings = 0;
  let resolved = 0;

  const typeMap = new Map<string, { conflictType: string; open: number; resolved: number; total: number }>();
  const brandMap = new Map<
    string,
    { brandId: string; brandName: string; openCritical: number; openWarnings: number; totalOpen: number; sampleConflictId: string }
  >();
  const processMap = new Map<
    string,
    { processId: string; processName: string; processCode: string; openCritical: number; openWarnings: number; totalOpen: number; sampleConflictId: string }
  >();

  for (const c of unique) {
    const tBucket = typeMap.get(c.conflict_type) || {
      conflictType: c.conflict_type,
      open: 0,
      resolved: 0,
      total: 0,
    };
    tBucket.total += 1;

    if (c.status === 'resolved') {
      resolved += 1;
      tBucket.resolved += 1;
    } else {
      tBucket.open += 1;
      if (c.severity === 'critical') openCritical += 1;
      else openWarnings += 1;

      if (c.affected_brand_id) {
        const bEntry = brandMap.get(c.affected_brand_id) || {
          brandId: c.affected_brand_id,
          brandName: c.brand?.name || 'Brand',
          openCritical: 0,
          openWarnings: 0,
          totalOpen: 0,
          sampleConflictId: c.id,
        };
        if (c.severity === 'critical') bEntry.openCritical += 1;
        else bEntry.openWarnings += 1;
        bEntry.totalOpen += 1;
        brandMap.set(c.affected_brand_id, bEntry);
      }

      if (c.affected_process_id) {
        const pEntry = processMap.get(c.affected_process_id) || {
          processId: c.affected_process_id,
          processName: c.process?.name || 'Process',
          processCode: c.process?.process_code || '',
          openCritical: 0,
          openWarnings: 0,
          totalOpen: 0,
          sampleConflictId: c.id,
        };
        if (c.severity === 'critical') pEntry.openCritical += 1;
        else pEntry.openWarnings += 1;
        pEntry.totalOpen += 1;
        processMap.set(c.affected_process_id, pEntry);
      }
    }

    typeMap.set(c.conflict_type, tBucket);
  }

  return {
    totalDetected: unique.length,
    openTotal: openCritical + openWarnings,
    openCritical,
    openWarnings,
    resolved,
    byType: Array.from(typeMap.values()).sort((a, b) => b.open - a.open || b.total - a.total),
    topAffectedBrands: Array.from(brandMap.values())
      .sort((a, b) => b.openCritical - a.openCritical || b.totalOpen - a.totalOpen)
      .slice(0, 10),
    topAffectedProcesses: Array.from(processMap.values())
      .sort((a, b) => b.openCritical - a.openCritical || b.totalOpen - a.totalOpen)
      .slice(0, 10),
  };
}

export function buildPodAvailabilityRows(
  pods: Array<{ id: string; name: string; pod_code: string }>,
  employees: SchedEmployee[],
  entries: GeneratedRosterEntry[],
  date: string
) {
  const empPod = new Map(employees.filter((e) => e.is_active).map((e) => [e.id, e.pod_id]));
  const totalByPod = new Map<string, number>();
  const workingByPod = new Map<string, number>();
  const unavailableByPod = new Map<string, number>();

  for (const emp of employees) {
    if (!emp.is_active) continue;
    totalByPod.set(emp.pod_id, (totalByPod.get(emp.pod_id) || 0) + 1);
  }

  for (const e of entries) {
    if (e.roster_date !== date) continue;
    const podId = empPod.get(e.employee_id);
    if (!podId) continue;
    if (e.work_status === 'WORKING') {
      workingByPod.set(podId, (workingByPod.get(podId) || 0) + 1);
    } else {
      unavailableByPod.set(podId, (unavailableByPod.get(podId) || 0) + 1);
    }
  }

  return pods.map((p) => {
    const total = totalByPod.get(p.id) || 0;
    const working = workingByPod.get(p.id) || 0;
    const unavailable = unavailableByPod.get(p.id) || 0;
    return {
      podId: p.id,
      podCode: p.pod_code,
      podName: p.name,
      totalEmployees: total,
      workingCount: working,
      unavailableCount: unavailable,
    };
  });
}

export function countScheduledDaysInMonth(days: CalendarDay[]): number {
  return days.length;
}
