import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { getTodayIsoDate } from '../utils/dates.js';
import { revalidateAffectedRosters } from '../scheduling/scheduler.service.js';
import type {
  CreateEmployeeInput,
  UpdateEmployeeInput,
} from '../validators/employeeValidator.js';

export async function listEmployees(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const { page, limit, offset } = parsePagination(query, 20);
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const podId = typeof query.pod_id === 'string' ? query.pod_id.trim() : '';
  const status = typeof query.status === 'string' ? query.status.trim() : '';

  let req = supabase
    .from('employees')
    .select(
      '*, pod:pods!employees_pod_id_fkey(id, pod_code, name, is_active)',
      { count: 'exact' }
    )
    .order('employee_code', { ascending: true });

  if (search) {
    const safe = search.replace(/[%_]/g, '\\$&');
    req = req.or(`full_name.ilike.%${safe}%,employee_code.ilike.%${safe}%,email.ilike.%${safe}%`);
  }
  if (podId) req = req.eq('pod_id', podId);
  if (status === 'active') req = req.eq('is_active', true);
  if (status === 'inactive') req = req.eq('is_active', false);

  const { data, error, count } = await req.range(offset, offset + limit - 1);
  if (error) throw mapSupabaseError(error, 'Failed to fetch employees.');

  return {
    items: data || [],
    meta: buildPaginationMeta(page, limit, count ?? 0),
  };
}

export async function getEmployeeById(supabase: SupabaseClient, id: string) {
  const { data: employee, error } = await supabase
    .from('employees')
    .select('*, pod:pods!employees_pod_id_fkey(id, pod_code, name, lead_employee_id, is_active)')
    .eq('id', id)
    .single();

  if (error) throw mapSupabaseError(error, 'Employee not found.');

  const today = getTodayIsoDate();

  const [assignmentsRes, availabilityRes, leavesRes, leadingPodsRes] =
    await Promise.all([
      supabase
        .from('employee_assignments')
        .select(
          `*, brand_process:brand_processes!employee_assignments_brand_process_id_fkey(
            id, is_active,
            brand:brands(id, brand_code, name, industry, is_active),
            process:processes(id, process_code, name, is_active)
          )`
        )
        .eq('employee_id', id)
        .order('is_active', { ascending: false })
        .order('effective_from', { ascending: false }),
      supabase
        .from('employee_availability')
        .select('*')
        .eq('employee_id', id)
        .order('availability_type', { ascending: true })
        .order('weekday', { ascending: true })
        .order('start_date', { ascending: true }),
      supabase
        .from('leaves')
        .select('*')
        .eq('employee_id', id)
        .gte('end_date', today)
        .order('start_date', { ascending: true }),
      supabase
        .from('pods')
        .select('id, pod_code, name')
        .eq('lead_employee_id', id)
        .eq('is_active', true),
    ]);

  if (assignmentsRes.error) {
    throw mapSupabaseError(assignmentsRes.error, 'Failed to fetch employee assignments.');
  }
  if (availabilityRes.error) {
    throw mapSupabaseError(availabilityRes.error, 'Failed to fetch employee availability.');
  }
  if (leavesRes.error) {
    throw mapSupabaseError(leavesRes.error, 'Failed to fetch employee leaves.');
  }

  const assignments = assignmentsRes.data || [];
  const activeAllocationTotal = assignments
    .filter(
      (a) =>
        a.is_active &&
        (!a.effective_to || a.effective_to >= today) &&
        a.effective_from <= today
    )
    .reduce((sum, a) => sum + (Number(a.allocation_percentage) || 0), 0);

  return {
    ...employee,
    assignments,
    availability: availabilityRes.data || [],
    upcoming_leaves: leavesRes.data || [],
    leading_pods: leadingPodsRes.data || [],
    active_allocation_total: activeAllocationTotal,
  };
}

export async function createEmployee(
  supabase: SupabaseClient,
  input: CreateEmployeeInput
) {
  const { data: pod, error: podError } = await supabase
    .from('pods')
    .select('id, is_active')
    .eq('id', input.pod_id)
    .single();

  if (podError || !pod) {
    throw new AppError('Assigned pod does not exist.', 400);
  }
  if (!pod.is_active) {
    throw new AppError('Cannot assign a new employee to an archived pod.', 400);
  }

  const { data, error } = await supabase
    .from('employees')
    .insert({
      ...input,
      phone: input.phone ?? null,
      preferred_weekly_off: input.preferred_weekly_off ?? null,
      notes: input.notes ?? null,
    })
    .select('*, pod:pods!employees_pod_id_fkey(id, pod_code, name, is_active)')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(
        'An employee with this Employee ID or email already exists.',
        409
      );
    }
    throw mapSupabaseError(error, 'Failed to create employee.');
  }
  return data;
}

export async function updateEmployee(
  supabase: SupabaseClient,
  id: string,
  input: UpdateEmployeeInput
) {
  if (input.pod_id) {
    const { data: pod, error: podError } = await supabase
      .from('pods')
      .select('id, is_active')
      .eq('id', input.pod_id)
      .single();

    if (podError || !pod) {
      throw new AppError('Assigned pod does not exist.', 400);
    }
    if (!pod.is_active) {
      throw new AppError('Cannot move employee to an archived pod.', 400);
    }
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('employees')
    .select('id, pod_id, is_active')
    .eq('id', id)
    .single();

  if (fetchErr || !existing) throw new AppError('Employee not found.', 404);

  // Check pod lead guard explicitly for clear UX message
  if (
    (input.is_active === false && existing.is_active) ||
    (input.pod_id && input.pod_id !== existing.pod_id)
  ) {
    const { data: leadPod } = await supabase
      .from('pods')
      .select('name')
      .eq('lead_employee_id', id)
      .eq('is_active', true)
      .maybeSingle();

    if (leadPod) {
      throw new AppError(
        `Cannot move or deactivate this employee while they lead "${leadPod.name}". Reassign the pod lead first.`,
        409
      );
    }
  }

  const { data, error } = await supabase
    .from('employees')
    .update(input)
    .eq('id', id)
    .select('*, pod:pods!employees_pod_id_fkey(id, pod_code, name, is_active)')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(
        'Another employee already uses this Employee ID or email.',
        409
      );
    }
    throw mapSupabaseError(error, 'Failed to update employee.');
  }
  await revalidateAffectedRosters(supabase);
  return data;
}

export async function archiveEmployee(supabase: SupabaseClient, id: string) {
  const { data: leadPod } = await supabase
    .from('pods')
    .select('name')
    .eq('lead_employee_id', id)
    .eq('is_active', true)
    .maybeSingle();

  if (leadPod) {
    throw new AppError(
      `Cannot archive this employee while they are the lead of "${leadPod.name}". Reassign the pod lead first.`,
      409
    );
  }

  const { data, error } = await supabase
    .from('employees')
    .update({ is_active: false })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to archive employee.');
  await revalidateAffectedRosters(supabase);
  return data;
}
