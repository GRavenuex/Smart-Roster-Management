import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { dateRangesOverlap } from '../utils/dates.js';
import { revalidateAffectedRosters } from '../scheduling/scheduler.service.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import type {
  CreateAssignmentInput,
  UpdateAssignmentInput,
} from '../validators/assignmentValidator.js';

export async function listAssignments(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const { page, limit, offset } = parsePagination(query, 25);
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
  const employeeId = typeof query.employee_id === 'string' ? query.employee_id.trim() : '';
  const brandId = typeof query.brand_id === 'string' ? query.brand_id.trim() : '';
  const processId = typeof query.process_id === 'string' ? query.process_id.trim() : '';
  const podId = typeof query.pod_id === 'string' ? query.pod_id.trim() : '';
  const assignmentType =
    typeof query.assignment_type === 'string' ? query.assignment_type.trim() : '';
  const status = typeof query.status === 'string' ? query.status.trim() : '';

  let req = supabase
    .from('employee_assignments')
    .select(
      `*,
      employee:employees!employee_assignments_employee_id_fkey(
        id, employee_code, full_name, designation, is_active, pod_id,
        pod:pods!employees_pod_id_fkey(id, pod_code, name)
      ),
      brand_process:brand_processes!employee_assignments_brand_process_id_fkey(
        id, brand_id, process_id, is_active,
        brand:brands(id, brand_code, name, is_active),
        process:processes(id, process_code, name, is_active)
      )
      `
    )
    .order('created_at', { ascending: false });

  if (employeeId) req = req.eq('employee_id', employeeId);
  if (assignmentType === 'primary' || assignmentType === 'backup') {
    req = req.eq('assignment_type', assignmentType);
  }
  if (status === 'active') req = req.eq('is_active', true);
  if (status === 'inactive') req = req.eq('is_active', false);

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch resource assignments.');

  let items = data || [];

  if (brandId) {
    items = items.filter((a) => a.brand_process?.brand_id === brandId);
  }
  if (processId) {
    items = items.filter((a) => a.brand_process?.process_id === processId);
  }
  if (podId) {
    items = items.filter((a) => a.employee?.pod_id === podId);
  }
  if (search) {
    items = items.filter((a) => {
      const empName = a.employee?.full_name?.toLowerCase() || '';
      const empCode = a.employee?.employee_code?.toLowerCase() || '';
      const brandName = a.brand_process?.brand?.name?.toLowerCase() || '';
      const procName = a.brand_process?.process?.name?.toLowerCase() || '';
      return (
        empName.includes(search) ||
        empCode.includes(search) ||
        brandName.includes(search) ||
        procName.includes(search)
      );
    });
  }

  const total = items.length;
  const paginated = items.slice(offset, offset + limit);

  return {
    items: paginated,
    meta: buildPaginationMeta(page, limit, total),
  };
}

export async function getAssignmentById(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('employee_assignments')
    .select(
      `*,
      employee:employees!employee_assignments_employee_id_fkey(id, employee_code, full_name, is_active, pod:pods!employees_pod_id_fkey(id, name)),
      brand_process:brand_processes!employee_assignments_brand_process_id_fkey(
        id, brand_id, process_id, is_active,
        brand:brands(id, brand_code, name, is_active),
        process:processes(id, process_code, name, is_active)
      )`
    )
    .eq('id', id)
    .single();

  if (error) throw mapSupabaseError(error, 'Resource assignment not found.');
  return data;
}

async function checkEmployeeAllocationWarning(
  supabase: SupabaseClient,
  employeeId: string,
  effectiveFrom: string,
  effectiveTo: string | null,
  allocationPct: number,
  excludeAssignmentId?: string
): Promise<string | null> {
  let req = supabase
    .from('employee_assignments')
    .select('id, allocation_percentage, effective_from, effective_to')
    .eq('employee_id', employeeId)
    .eq('is_active', true);

  if (excludeAssignmentId) req = req.neq('id', excludeAssignmentId);
  const { data } = await req;

  const overlappingTotal =
    allocationPct +
    (data || [])
      .filter((a) =>
        dateRangesOverlap(effectiveFrom, effectiveTo, a.effective_from, a.effective_to)
      )
      .reduce((sum, a) => sum + Number(a.allocation_percentage || 0), 0);

  if (overlappingTotal > 100) {
    return `Note: Simultaneous active allocation for this employee totals ${overlappingTotal}%, exceeding 100% capacity.`;
  }
  return null;
}

export async function createAssignment(
  supabase: SupabaseClient,
  input: CreateAssignmentInput
) {
  const [{ data: emp }, { data: bp }] = await Promise.all([
    supabase.from('employees').select('id, is_active').eq('id', input.employee_id).single(),
    supabase
      .from('brand_processes')
      .select('id, is_active, brand:brands(id, is_active), process:processes(id, is_active)')
      .eq('id', input.brand_process_id)
      .single(),
  ]);

  if (!emp) throw new AppError('Selected employee does not exist.', 400);
  if (!emp.is_active) throw new AppError('Cannot assign an inactive employee.', 400);
  if (!bp) throw new AppError('Selected brand-process link does not exist.', 400);
  const brand = Array.isArray(bp.brand) ? bp.brand[0] : bp.brand;
  const proc = Array.isArray(bp.process) ? bp.process[0] : bp.process;
  if (!bp.is_active || !brand?.is_active) {
    throw new AppError('Selected brand or brand-process mapping is inactive.', 400);
  }
  if (!proc?.is_active) {
    throw new AppError('Selected process is inactive.', 400);
  }

  // Application-level duplicate overlap check for clear error message
  if (input.is_active) {
    const { data: existing } = await supabase
      .from('employee_assignments')
      .select('id, effective_from, effective_to')
      .eq('employee_id', input.employee_id)
      .eq('brand_process_id', input.brand_process_id)
      .eq('is_active', true);

    const overlaps = (existing || []).some((a) =>
      dateRangesOverlap(
        input.effective_from,
        input.effective_to ?? null,
        a.effective_from,
        a.effective_to
      )
    );
    if (overlaps) {
      throw new AppError(
        'An active assignment already exists for this employee and brand process during the selected effective period.',
        409
      );
    }
  }

  const { data, error } = await supabase
    .from('employee_assignments')
    .insert({
      employee_id: input.employee_id,
      brand_process_id: input.brand_process_id,
      assignment_type: input.assignment_type,
      allocation_percentage: input.allocation_percentage,
      shift_start: input.shift_start ?? null,
      shift_end: input.shift_end ?? null,
      effective_from: input.effective_from,
      effective_to: input.effective_to ?? null,
      is_active: input.is_active,
    })
    .select(
      `*,
      employee:employees!employee_assignments_employee_id_fkey(id, employee_code, full_name, pod:pods!employees_pod_id_fkey(id, name)),
      brand_process:brand_processes!employee_assignments_brand_process_id_fkey(
        id, brand_id, process_id,
        brand:brands(id, brand_code, name),
        process:processes(id, process_code, name)
      )`
    )
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to create resource assignment.');

  await revalidateAffectedRosters(supabase, {
    startDate: input.effective_from,
    endDate: input.effective_to ?? null,
  });

  const warning = input.is_active
    ? await checkEmployeeAllocationWarning(
        supabase,
        input.employee_id,
        input.effective_from,
        input.effective_to ?? null,
        input.allocation_percentage,
        data.id
      )
    : null;

  return { assignment: data, warning };
}

export async function updateAssignment(
  supabase: SupabaseClient,
  id: string,
  input: UpdateAssignmentInput
) {
  const { data: current, error: fetchErr } = await supabase
    .from('employee_assignments')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchErr || !current) throw new AppError('Assignment not found.', 404);

  const merged = {
    employee_id: input.employee_id ?? current.employee_id,
    brand_process_id: input.brand_process_id ?? current.brand_process_id,
    effective_from: input.effective_from ?? current.effective_from,
    effective_to:
      input.effective_to !== undefined ? input.effective_to : current.effective_to,
    allocation_percentage:
      input.allocation_percentage ?? current.allocation_percentage,
    shift_start: input.shift_start !== undefined ? input.shift_start : current.shift_start,
    shift_end: input.shift_end !== undefined ? input.shift_end : current.shift_end,
    is_active: input.is_active ?? current.is_active,
  };

  if (merged.effective_to && merged.effective_to < merged.effective_from) {
    throw new AppError(
      'Effective end date cannot be before the start date.',
      400
    );
  }
  if (Boolean(merged.shift_start) !== Boolean(merged.shift_end)) {
    throw new AppError(
      'Provide both shift start and shift end times, or leave both blank.',
      400
    );
  }

  if (merged.is_active) {
    const { data: existing } = await supabase
      .from('employee_assignments')
      .select('id, effective_from, effective_to')
      .eq('employee_id', merged.employee_id)
      .eq('brand_process_id', merged.brand_process_id)
      .eq('is_active', true)
      .neq('id', id);

    const overlaps = (existing || []).some((a) =>
      dateRangesOverlap(
        merged.effective_from,
        merged.effective_to,
        a.effective_from,
        a.effective_to
      )
    );
    if (overlaps) {
      throw new AppError(
        'Another active assignment already overlaps this employee and brand process period.',
        409
      );
    }
  }

  const { data, error } = await supabase
    .from('employee_assignments')
    .update(input)
    .eq('id', id)
    .select(
      `*,
      employee:employees!employee_assignments_employee_id_fkey(id, employee_code, full_name, pod:pods!employees_pod_id_fkey(id, name)),
      brand_process:brand_processes!employee_assignments_brand_process_id_fkey(
        id, brand_id, process_id,
        brand:brands(id, brand_code, name),
        process:processes(id, process_code, name)
      )`
    )
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to update resource assignment.');

  await revalidateAffectedRosters(supabase);

  const warning = merged.is_active
    ? await checkEmployeeAllocationWarning(
        supabase,
        merged.employee_id,
        merged.effective_from,
        merged.effective_to,
        merged.allocation_percentage,
        id
      )
    : null;

  return { assignment: data, warning };
}

export async function archiveAssignment(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('employee_assignments')
    .update({ is_active: false })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to archive assignment.');
  await revalidateAffectedRosters(supabase);
  return data;
}
