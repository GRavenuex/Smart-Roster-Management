import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { revalidateAffectedRosters } from '../scheduling/scheduler.service.js';
import type {
  CreateAvailabilityInput,
  UpdateAvailabilityInput,
} from '../validators/availabilityValidator.js';

export async function listEmployeeAvailability(
  supabase: SupabaseClient,
  employeeId: string
) {
  const { data, error } = await supabase
    .from('employee_availability')
    .select('*')
    .eq('employee_id', employeeId)
    .order('availability_type', { ascending: true })
    .order('weekday', { ascending: true })
    .order('start_date', { ascending: true });

  if (error) throw mapSupabaseError(error, 'Failed to fetch availability records.');
  return data || [];
}

export async function createEmployeeAvailability(
  supabase: SupabaseClient,
  employeeId: string,
  input: CreateAvailabilityInput
) {
  const { data: emp } = await supabase
    .from('employees')
    .select('id')
    .eq('id', employeeId)
    .single();

  if (!emp) throw new AppError('Employee not found.', 404);

  const { data, error } = await supabase
    .from('employee_availability')
    .insert({
      employee_id: employeeId,
      availability_type: input.availability_type,
      weekday: input.availability_type === 'recurring_weekday' ? input.weekday : null,
      start_date: input.availability_type === 'date_range' ? input.start_date : null,
      end_date: input.availability_type === 'date_range' ? input.end_date : null,
      is_available: input.is_available,
      is_mandatory: input.is_mandatory,
      reason: input.reason ?? null,
    })
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to create availability entry.');
  await revalidateAffectedRosters(
    supabase,
    data.availability_type === 'date_range'
      ? { startDate: data.start_date, endDate: data.end_date }
      : undefined
  );
  return data;
}

export async function updateAvailability(
  supabase: SupabaseClient,
  id: string,
  input: UpdateAvailabilityInput
) {
  const { data: existing, error: fetchErr } = await supabase
    .from('employee_availability')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchErr || !existing) {
    throw new AppError('Availability entry not found.', 404);
  }

  const nextType = input.availability_type ?? existing.availability_type;
  const payload = {
    availability_type: nextType,
    weekday:
      nextType === 'recurring_weekday'
        ? input.weekday ?? existing.weekday
        : null,
    start_date:
      nextType === 'date_range'
        ? input.start_date ?? existing.start_date
        : null,
    end_date:
      nextType === 'date_range' ? input.end_date ?? existing.end_date : null,
    is_available: input.is_available ?? existing.is_available,
    is_mandatory: input.is_mandatory ?? existing.is_mandatory,
    reason: input.reason !== undefined ? input.reason : existing.reason,
  };

  if (nextType === 'recurring_weekday' && !payload.weekday) {
    throw new AppError('Select a weekday for recurring availability.', 400);
  }
  if (nextType === 'date_range') {
    if (!payload.start_date || !payload.end_date) {
      throw new AppError('Start date and end date are required.', 400);
    }
    if (payload.end_date < payload.start_date) {
      throw new AppError('End date cannot be before start date.', 400);
    }
  }

  const { data, error } = await supabase
    .from('employee_availability')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to update availability entry.');
  await revalidateAffectedRosters(supabase);
  return data;
}

export async function deleteAvailability(supabase: SupabaseClient, id: string) {
  const { error } = await supabase
    .from('employee_availability')
    .delete()
    .eq('id', id);

  if (error) throw mapSupabaseError(error, 'Failed to delete availability entry.');
  await revalidateAffectedRosters(supabase);
  return { id };
}
