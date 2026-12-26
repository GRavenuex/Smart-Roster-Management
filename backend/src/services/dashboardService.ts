import type { SupabaseClient } from '@supabase/supabase-js';
import { mapSupabaseError } from '../utils/AppError.js';
import { getTodayInKolkata } from '../scheduling/calendar.js';
import { getCurrentMonthRosterSummary } from '../scheduling/scheduler.service.js';

export async function getDashboardSummary(
  supabase: SupabaseClient,
  query: Record<string, unknown> = {}
) {
  const today = getTodayInKolkata();
  const [defaultYear, defaultMonth] = today.split('-').map(Number);

  // List available rosters so Dashboard can select January 2027 (or any generated month)
  const { data: availableRostersData } = await supabase
    .from('rosters')
    .select('id, month, year, status, version')
    .in('status', ['draft', 'published'])
    .order('year', { ascending: false })
    .order('month', { ascending: false });
  const availableRosters = availableRostersData || [];

  const reqMonth = Number(query.month);
  const reqYear = Number(query.year);
  const hasExplicitMonth =
    Number.isInteger(reqMonth) && reqMonth >= 1 && reqMonth <= 12 &&
    Number.isInteger(reqYear) && reqYear >= 2020 && reqYear <= 2100;

  let targetYear = hasExplicitMonth ? reqYear : defaultYear;
  let targetMonth = hasExplicitMonth ? reqMonth : defaultMonth;
  if (!hasExplicitMonth && availableRosters.length > 0) {
    const matchCurrent = availableRosters.find(
      (r) => r.year === defaultYear && r.month === defaultMonth
    );
    if (!matchCurrent) {
      targetYear = availableRosters[0].year;
      targetMonth = availableRosters[0].month;
    }
  }
  const refDate =
    typeof query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
      ? query.date
      : today;

  const [
    employeesRes,
    brandsRes,
    podsRes,
    processesRes,
    brandProcessesRes,
    assignmentsRes,
    approvedLeavesTodayRes,
    upcomingLeavesRes,
  ] = await Promise.all([
    supabase.from('employees').select('id, pod_id, is_active'),
    supabase.from('brands').select('id, is_active'),
    supabase
      .from('pods')
      .select('id, pod_code, name, is_active, lead_employee:employees!fk_pods_lead_employee(id, full_name, employee_code)')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase.from('processes').select('id, is_active'),
    supabase.from('brand_processes').select('id, brand_id, is_active'),
    supabase
      .from('employee_assignments')
      .select('employee_id, brand_process_id, is_active, effective_to, employee:employees(is_active)')
      .eq('is_active', true),
    supabase
      .from('leaves')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'approved')
      .lte('start_date', today)
      .gte('end_date', today),
    supabase
      .from('leaves')
      .select(
        'id, leave_type, start_date, end_date, status, employee:employees!leaves_employee_id_fkey(id, full_name, employee_code, pod:pods!employees_pod_id_fkey(id, name))'
      )
      .eq('status', 'approved')
      .gte('end_date', today)
      .order('start_date', { ascending: true })
      .limit(5),
  ]);

  if (employeesRes.error) throw mapSupabaseError(employeesRes.error);
  if (brandsRes.error) throw mapSupabaseError(brandsRes.error);
  if (podsRes.error) throw mapSupabaseError(podsRes.error);
  if (processesRes.error) throw mapSupabaseError(processesRes.error);
  if (brandProcessesRes.error) throw mapSupabaseError(brandProcessesRes.error);
  if (assignmentsRes.error) throw mapSupabaseError(assignmentsRes.error);
  if (approvedLeavesTodayRes.error) throw mapSupabaseError(approvedLeavesTodayRes.error);
  if (upcomingLeavesRes.error) throw mapSupabaseError(upcomingLeavesRes.error);

  const employees = employeesRes.data || [];
  const brands = brandsRes.data || [];
  const pods = podsRes.data || [];
  const processes = processesRes.data || [];
  const brandProcesses = brandProcessesRes.data || [];
  const assignments = assignmentsRes.data || [];

  // Pod overview counts (active employees per pod)
  const podCounts = new Map<string, number>();
  for (const emp of employees) {
    if (emp.is_active) {
      podCounts.set(emp.pod_id, (podCounts.get(emp.pod_id) || 0) + 1);
    }
  }

  const podOverview = pods.map((p) => {
    const lead = Array.isArray(p.lead_employee) ? p.lead_employee[0] : p.lead_employee;
    return {
      id: p.id,
      pod_code: p.pod_code,
      name: p.name,
      lead_name: lead?.full_name || 'Unassigned',
      employee_count: podCounts.get(p.id) || 0,
    };
  });

  // Brand staffing overview (calculated from distinct active employees per active brand)
  const bpToBrand = new Map<string, string>();
  for (const bp of brandProcesses) {
    if (bp.is_active) bpToBrand.set(bp.id, bp.brand_id);
  }

  const employeesByBrand = new Map<string, Set<string>>();
  for (const a of assignments) {
    const brandId = bpToBrand.get(a.brand_process_id);
    if (!brandId) continue;
    const empObj = Array.isArray(a.employee) ? a.employee[0] : a.employee;
    if (!empObj?.is_active) continue;
    if (a.effective_to && a.effective_to < today) continue;
    if (!employeesByBrand.has(brandId)) {
      employeesByBrand.set(brandId, new Set<string>());
    }
    employeesByBrand.get(brandId)!.add(a.employee_id);
  }

  let singleResourceBrands = 0;
  let multiResourceBrands = 0;
  let unassignedBrands = 0;

  for (const b of brands.filter((br) => br.is_active)) {
    const count = employeesByBrand.get(b.id)?.size || 0;
    if (count === 0) unassignedBrands += 1;
    else if (count === 1) singleResourceBrands += 1;
    else multiResourceBrands += 1;
  }

  const upcomingLeaves = (upcomingLeavesRes.data || []).map((l) => {
    const emp = Array.isArray(l.employee) ? l.employee[0] : l.employee;
    const pod = emp && 'pod' in emp ? (Array.isArray(emp.pod) ? emp.pod[0] : emp.pod) : null;
    return {
      id: l.id,
      employee_id: emp?.id || '',
      employee_name: emp?.full_name || 'Unknown',
      employee_code: emp?.employee_code || '',
      pod_name: pod?.name || '—',
      leave_type: l.leave_type,
      start_date: l.start_date,
      end_date: l.end_date,
      status: l.status,
    };
  });

  const currentRosterSummary = await getCurrentMonthRosterSummary(
    supabase,
    targetYear,
    targetMonth,
    refDate
  );

  // Merge roster pod availability & conflict counts into pod overview when available
  const enrichedPodOverview = podOverview.map((p) => {
    const pa = currentRosterSummary?.pod_availability?.find((x) => x.podId === p.id);
    return {
      ...p,
      working_count: pa?.workingCount ?? null,
      unavailable_count: pa?.unavailableCount ?? null,
      conflict_count: pa?.conflict_count ?? 0,
    };
  });

  return {
    metrics: {
      total_employees: employees.length,
      active_employees: employees.filter((e) => e.is_active).length,
      total_brands: brands.filter((b) => b.is_active).length,
      total_pods: pods.length,
      total_processes: processes.filter((p) => p.is_active).length,
      approved_leaves_today: approvedLeavesTodayRes.count ?? 0,
    },
    pod_overview: enrichedPodOverview,
    brand_staffing_overview: {
      single_resource: singleResourceBrands,
      multi_resource: multiResourceBrands,
      unassigned: unassignedBrands,
      note: 'Includes distinct active primary and backup assigned employees.',
    },
    upcoming_leaves: upcomingLeaves,
    current_roster_summary: currentRosterSummary,
    available_rosters: availableRosters,
    selected_month: targetMonth,
    selected_year: targetYear,
    reference_date: today,
  };
}
