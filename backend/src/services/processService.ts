import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import type {
  CreateProcessInput,
  UpdateProcessInput,
} from '../validators/processValidator.js';

export async function listProcesses(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const status = typeof query.status === 'string' ? query.status.trim() : '';

  let req = supabase
    .from('processes')
    .select('*')
    .order('name', { ascending: true });

  if (search) {
    const safe = search.replace(/[%_]/g, '\\$&');
    req = req.or(`name.ilike.%${safe}%,process_code.ilike.%${safe}%`);
  }
  if (status === 'active') req = req.eq('is_active', true);
  if (status === 'inactive') req = req.eq('is_active', false);

  const [{ data: processes, error }, { data: bpRows, error: bpErr }] =
    await Promise.all([
      req,
      supabase
        .from('brand_processes')
        .select('process_id, brand_id, is_active')
        .eq('is_active', true),
    ]);

  if (error) throw mapSupabaseError(error, 'Failed to fetch processes.');
  if (bpErr) throw mapSupabaseError(bpErr, 'Failed to count associated brands.');

  const brandSetByProcess = new Map<string, Set<string>>();
  for (const bp of bpRows || []) {
    if (!brandSetByProcess.has(bp.process_id)) {
      brandSetByProcess.set(bp.process_id, new Set<string>());
    }
    brandSetByProcess.get(bp.process_id)!.add(bp.brand_id);
  }

  return (processes || []).map((p) => ({
    ...p,
    brand_count: brandSetByProcess.get(p.id)?.size || 0,
  }));
}

export async function getProcessById(supabase: SupabaseClient, id: string) {
  const [{ data: process, error }, { data: bps, error: bpErr }] =
    await Promise.all([
      supabase.from('processes').select('*').eq('id', id).single(),
      supabase
        .from('brand_processes')
        .select(
          '*, brand:brands(id, brand_code, name, industry, is_active), working_rule:working_rules(id, operating_pattern, minimum_staff, works_on_public_holidays)'
        )
        .eq('process_id', id)
        .order('is_active', { ascending: false }),
    ]);

  if (error) throw mapSupabaseError(error, 'Process not found.');
  if (bpErr) throw mapSupabaseError(bpErr, 'Failed to fetch associated brands.');

  const associatedBrands = (bps || []).map((bp) => ({
    ...bp,
    working_rule: Array.isArray(bp.working_rule)
      ? bp.working_rule[0] ?? null
      : bp.working_rule ?? null,
  }));

  return {
    ...process,
    brand_count: associatedBrands.filter((bp) => bp.is_active).length,
    associated_brands: associatedBrands,
  };
}

export async function createProcess(
  supabase: SupabaseClient,
  input: CreateProcessInput
) {
  const { data, error } = await supabase
    .from('processes')
    .insert({
      ...input,
      description: input.description ?? null,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(
        'A process with this name or short code already exists.',
        409
      );
    }
    throw mapSupabaseError(error, 'Failed to create process.');
  }
  return { ...data, brand_count: 0 };
}

export async function updateProcess(
  supabase: SupabaseClient,
  id: string,
  input: UpdateProcessInput
) {
  const { data, error } = await supabase
    .from('processes')
    .update(input)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(
        'Another process already uses this name or short code.',
        409
      );
    }
    throw mapSupabaseError(error, 'Failed to update process.');
  }
  return data;
}

export async function archiveProcess(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('processes')
    .update({ is_active: false })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to archive process.');
  return data;
}
