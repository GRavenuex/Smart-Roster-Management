import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { revalidateAffectedRosters } from '../scheduling/scheduler.service.js';
import type {
  CreateHolidayInput,
  UpdateHolidayInput,
} from '../validators/holidayValidator.js';

export async function listHolidays(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const year = typeof query.year === 'string' ? query.year.trim() : '';

  let req = supabase
    .from('holidays')
    .select('*')
    .order('holiday_date', { ascending: true });

  if (/^\d{4}$/.test(year)) {
    req = req.gte('holiday_date', `${year}-01-01`).lte('holiday_date', `${year}-12-31`);
  }

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch holidays.');
  return data || [];
}

export async function createHoliday(
  supabase: SupabaseClient,
  input: CreateHolidayInput
) {
  const { data, error } = await supabase
    .from('holidays')
    .insert({
      name: input.name,
      holiday_date: input.holiday_date,
      description: input.description ?? null,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('A public holiday already exists on this date.', 409);
    }
    throw mapSupabaseError(error, 'Failed to create public holiday.');
  }
  await revalidateAffectedRosters(supabase, {
    startDate: data.holiday_date,
    endDate: data.holiday_date,
  });
  return data;
}

export async function updateHoliday(
  supabase: SupabaseClient,
  id: string,
  input: UpdateHolidayInput
) {
  const { data, error } = await supabase
    .from('holidays')
    .update(input)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('Another public holiday already exists on this date.', 409);
    }
    throw mapSupabaseError(error, 'Failed to update public holiday.');
  }
  await revalidateAffectedRosters(supabase);
  return data;
}

export async function deleteHoliday(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from('holidays').delete().eq('id', id);
  if (error) throw mapSupabaseError(error, 'Failed to delete public holiday.');
  await revalidateAffectedRosters(supabase);
  return { id };
}
