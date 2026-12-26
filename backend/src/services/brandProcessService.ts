import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import type {
  CreateBrandProcessInput,
  UpdateBrandProcessInput,
} from '../validators/brandProcessValidator.js';

export async function listBrandProcesses(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const brandId = typeof query.brand_id === 'string' ? query.brand_id.trim() : '';
  const processId =
    typeof query.process_id === 'string' ? query.process_id.trim() : '';
  const activeOnly = query.active_only === 'true';

  let req = supabase
    .from('brand_processes')
    .select(
      `*,
      brand:brands(id, brand_code, name, industry, is_active),
      process:processes(id, process_code, name, is_active),
      working_rule:working_rules(id, operating_pattern, minimum_staff, works_on_public_holidays)
      `
    )
    .order('created_at', { ascending: true });

  if (brandId) req = req.eq('brand_id', brandId);
  if (processId) req = req.eq('process_id', processId);
  if (activeOnly) req = req.eq('is_active', true);

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch brand processes.');

  return (data || []).map((bp) => ({
    ...bp,
    working_rule: Array.isArray(bp.working_rule)
      ? bp.working_rule[0] ?? null
      : bp.working_rule ?? null,
  }));
}

export async function createBrandProcess(
  supabase: SupabaseClient,
  input: CreateBrandProcessInput
) {
  const [{ data: brand }, { data: proc }] = await Promise.all([
    supabase.from('brands').select('id, is_active').eq('id', input.brand_id).single(),
    supabase.from('processes').select('id, is_active').eq('id', input.process_id).single(),
  ]);

  if (!brand) throw new AppError('Selected brand does not exist.', 400);
  if (!proc) throw new AppError('Selected process does not exist.', 400);

  const { data, error } = await supabase
    .from('brand_processes')
    .insert({
      brand_id: input.brand_id,
      process_id: input.process_id,
      is_active: input.is_active,
    })
    .select(
      `*,
      brand:brands(id, brand_code, name, industry, is_active),
      process:processes(id, process_code, name, is_active)
      `
    )
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(
        'This process is already linked to the selected brand.',
        409
      );
    }
    throw mapSupabaseError(error, 'Failed to link process to brand.');
  }
  return data;
}

export async function updateBrandProcess(
  supabase: SupabaseClient,
  id: string,
  input: UpdateBrandProcessInput
) {
  const { data, error } = await supabase
    .from('brand_processes')
    .update({ is_active: input.is_active })
    .eq('id', id)
    .select(
      `*,
      brand:brands(id, brand_code, name, industry, is_active),
      process:processes(id, process_code, name, is_active)
      `
    )
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to update brand process.');
  return data;
}

export async function removeBrandProcess(supabase: SupabaseClient, id: string) {
  const { count } = await supabase
    .from('employee_assignments')
    .select('id', { count: 'exact', head: true })
    .eq('brand_process_id', id)
    .eq('is_active', true);

  if ((count ?? 0) > 0) {
    // Archive instead of deleting when active assignments exist
    const { data, error } = await supabase
      .from('brand_processes')
      .update({ is_active: false })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw mapSupabaseError(error, 'Failed to archive brand process.');
    return { record: data, archived: true };
  }

  const { error } = await supabase
    .from('brand_processes')
    .delete()
    .eq('id', id);

  if (error) {
    // If working_rule or history references it, archive safely
    const { data, error: archErr } = await supabase
      .from('brand_processes')
      .update({ is_active: false })
      .eq('id', id)
      .select('*')
      .single();
    if (archErr) throw mapSupabaseError(error, 'Failed to remove brand process.');
    return { record: data, archived: true };
  }

  return { record: { id }, archived: false };
}
