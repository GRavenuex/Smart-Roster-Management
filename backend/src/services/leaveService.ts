import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { calculateInclusiveDays, dateRangesOverlap } from '../utils/dates.js';
import { revalidateAffectedRosters } from '../scheduling/scheduler.service.js';
import type {
  CreateLeaveInput,
  UpdateLeaveInput,
} from '../validators/leaveValidator.js';

export async function listLeaves(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const employeeId = typeof query.employee_id === 'string' ? query.employee_id.trim() : '';
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const startDate = typeof query.start_date === 'string' ? query.start_date.trim() : '';
  const endDate = typeof query.end_date === 'string' ? query.end_date.trim() : '';

  let req = supabase
    .from('leaves')
    .select(
      '*, employee:employees!leaves_employee_id_fkey(id, employee_code, full_name, designation, pod:pods!employees_pod_id_fkey(id, name))'
    )
    .order('start_date', { ascending: false });

  if (employeeId) req = req.eq('employee_id', employeeId);
  if (status) req = req.eq('status', status);
  if (startDate) req = req.gte('end_date', startDate);
  if (endDate) req = req.lte('start_date', endDate);

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch leave records.');

  return (data || []).map((row) => ({
    ...row,
    total_days: calculateInclusiveDays(row.start_date, row.end_date),
  }));
}

export async function getLeaveById(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('leaves')
    .select(
      '*, employee:employees!leaves_employee_id_fkey(id, employee_code, full_name, designation, pod:pods!employees_pod_id_fkey(id, name))'
    )
    .eq('id', id)
    .single();

  if (error) throw mapSupabaseError(error, 'Leave record not found.');
  return {
    ...data,
    total_days: calculateInclusiveDays(data.start_date, data.end_date),
  };
}

async function assertNoOverlappingApprovedLeave(
  supabase: SupabaseClient,
  employeeId: string,
  startDate: string,
  endDate: string,
  excludeId?: string
) {
  let req = supabase
    .from('leaves')
    .select('id, start_date, end_date, leave_type')
    .eq('employee_id', employeeId)
    .eq('status', 'approved');

  if (excludeId) req = req.neq('id', excludeId);
  const { data } = await req;

  const conflict = (data || []).find((l) =>
    dateRangesOverlap(startDate, endDate, l.start_date, l.end_date)
  );
  if (conflict) {
    throw new AppError(
      `This employee already has an approved leave from ${conflict.start_date} to ${conflict.end_date}.`,
      409
    );
  }
}

export async function createLeave(
  supabase: SupabaseClient,
  input: CreateLeaveInput
) {
  const { data: emp } = await supabase
    .from('employees')
    .select('id')
    .eq('id', input.employee_id)
    .single();

  if (!emp) throw new AppError('Selected employee does not exist.', 400);

  if (input.status === 'approved') {
    await assertNoOverlappingApprovedLeave(
      supabase,
      input.employee_id,
      input.start_date,
      input.end_date
    );
  }

  const { data, error } = await supabase
    .from('leaves')
    .insert({
      employee_id: input.employee_id,
      leave_type: input.leave_type,
      start_date: input.start_date,
      end_date: input.end_date,
      reason: input.reason ?? null,
      status: input.status,
    })
    .select(
      '*, employee:employees!leaves_employee_id_fkey(id, employee_code, full_name, designation, pod:pods!employees_pod_id_fkey(id, name))'
    )
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to create leave record.');
  await revalidateAffectedRosters(supabase, {
    startDate: data.start_date,
    endDate: data.end_date,
  });
  return {
    ...data,
    total_days: calculateInclusiveDays(data.start_date, data.end_date),
  };
}

export async function updateLeave(
  supabase: SupabaseClient,
  id: string,
  input: UpdateLeaveInput
) {
  const { data: current, error: fetchErr } = await supabase
    .from('leaves')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchErr || !current) throw new AppError('Leave record not found.', 404);

  const employeeId = input.employee_id ?? current.employee_id;
  const startDate = input.start_date ?? current.start_date;
  const endDate = input.end_date ?? current.end_date;
  const status = input.status ?? current.status;

  if (endDate < startDate) {
    throw new AppError('End date cannot be before start date.', 400);
  }

  if (status === 'approved') {
    await assertNoOverlappingApprovedLeave(
      supabase,
      employeeId,
      startDate,
      endDate,
      id
    );
  }

  const { data, error } = await supabase
    .from('leaves')
    .update(input)
    .eq('id', id)
    .select(
      '*, employee:employees!leaves_employee_id_fkey(id, employee_code, full_name, designation, pod:pods!employees_pod_id_fkey(id, name))'
    )
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to update leave record.');
  await revalidateAffectedRosters(supabase, {
    startDate: current.start_date < startDate ? current.start_date : startDate,
    endDate: current.end_date > endDate ? current.end_date : endDate,
  });
  return {
    ...data,
    total_days: calculateInclusiveDays(data.start_date, data.end_date),
  };
}

export async function cancelOrDeleteLeave(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('leaves')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to cancel leave record.');
  await revalidateAffectedRosters(supabase, {
    startDate: data.start_date,
    endDate: data.end_date,
  });
  return data;
}
