import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { revalidateAffectedRosters } from '../scheduling/scheduler.service.js';
import type {
  CreateWorkingRuleInput,
  UpdateWorkingRuleInput,
} from '../validators/workingRuleValidator.js';

export async function listWorkingRules(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const brandId = typeof query.brand_id === 'string' ? query.brand_id.trim() : '';
  const processId =
    typeof query.process_id === 'string' ? query.process_id.trim() : '';
  const pattern = typeof query.pattern === 'string' ? query.pattern.trim() : '';

  let req = supabase
    .from('working_rules')
    .select(
      `*,
      brand_process:brand_processes!working_rules_brand_process_id_fkey(
        id, brand_id, process_id, is_active,
        brand:brands(id, brand_code, name, is_active),
        process:processes(id, process_code, name, is_active)
      )`
    )
    .order('created_at', { ascending: false });

  if (pattern) req = req.eq('operating_pattern', pattern);

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch working rules.');

  let items = data || [];
  if (brandId) items = items.filter((r) => r.brand_process?.brand_id === brandId);
  if (processId) items = items.filter((r) => r.brand_process?.process_id === processId);

  return items;
}

export async function getWorkingRuleById(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('working_rules')
    .select(
      `*,
      brand_process:brand_processes!working_rules_brand_process_id_fkey(
        id, brand_id, process_id, is_active,
        brand:brands(id, brand_code, name, is_active),
        process:processes(id, process_code, name, is_active)
      )`
    )
    .eq('id', id)
    .single();

  if (error) throw mapSupabaseError(error, 'Working rule not found.');
  return data;
}

export async function createWorkingRule(
  supabase: SupabaseClient,
  input: CreateWorkingRuleInput
) {
  const { data: bp, error: bpErr } = await supabase
    .from('brand_processes')
    .select('id')
    .eq('id', input.brand_process_id)
    .single();

  if (bpErr || !bp) {
    throw new AppError('Selected brand-process mapping does not exist.', 400);
  }

  const { data, error } = await supabase
    .from('working_rules')
    .insert({
      ...input,
      shift_start: input.shift_start ?? null,
      shift_end: input.shift_end ?? null,
    })
    .select(
      `*,
      brand_process:brand_processes!working_rules_brand_process_id_fkey(
        id, brand_id, process_id,
        brand:brands(id, brand_code, name),
        process:processes(id, process_code, name)
      )`
    )
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(
        'A working rule already exists for this brand and process. Edit the existing rule instead.',
        409
      );
    }
    throw mapSupabaseError(error, 'Failed to create working rule.');
  }
  await revalidateAffectedRosters(supabase);
  return data;
}

export async function updateWorkingRule(
  supabase: SupabaseClient,
  id: string,
  input: UpdateWorkingRuleInput
) {
  const { data, error } = await supabase
    .from('working_rules')
    .update(input)
    .eq('id', id)
    .select(
      `*,
      brand_process:brand_processes!working_rules_brand_process_id_fkey(
        id, brand_id, process_id,
        brand:brands(id, brand_code, name),
        process:processes(id, process_code, name)
      )`
    )
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to update working rule.');
  await revalidateAffectedRosters(supabase);
  return data;
}

export async function deleteWorkingRule(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from('working_rules').delete().eq('id', id);
  if (error) throw mapSupabaseError(error, 'Failed to delete working rule.');
  await revalidateAffectedRosters(supabase);
  return { id };
}
