import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { getTodayIsoDate } from '../utils/dates.js';
import type {
  CreateBrandInput,
  UpdateBrandInput,
} from '../validators/brandValidator.js';

export type BrandResourceType = 'Unassigned' | 'Single Resource' | 'Multi Resource';

export function computeBrandResourceType(
  distinctActiveEmployees: number
): BrandResourceType {
  if (distinctActiveEmployees <= 0) return 'Unassigned';
  if (distinctActiveEmployees === 1) return 'Single Resource';
  return 'Multi Resource';
}

export async function listBrands(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const { page, limit, offset } = parsePagination(query, 25);
  const search = typeof query.search === 'string' ? query.search.trim() : '';
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const resourceType =
    typeof query.resource_type === 'string' ? query.resource_type.trim() : '';

  let req = supabase
    .from('brands')
    .select('*', { count: 'exact' })
    .order('brand_code', { ascending: true });

  if (search) {
    const safe = search.replace(/[%_]/g, '\\$&');
    req = req.or(`name.ilike.%${safe}%,brand_code.ilike.%${safe}%,industry.ilike.%${safe}%`);
  }
  if (status === 'active') req = req.eq('is_active', true);
  if (status === 'inactive') req = req.eq('is_active', false);

  const [{ data: brands, error }, { data: bpRows, error: bpErr }, { data: asgnRows, error: asgnErr }] =
    await Promise.all([
      req,
      supabase.from('brand_processes').select('id, brand_id, is_active'),
      supabase
        .from('employee_assignments')
        .select('employee_id, brand_process_id, is_active, effective_from, effective_to, employee:employees(is_active)')
        .eq('is_active', true),
    ]);

  if (error) throw mapSupabaseError(error, 'Failed to fetch brands.');
  if (bpErr) throw mapSupabaseError(bpErr, 'Failed to fetch brand processes.');
  if (asgnErr) throw mapSupabaseError(asgnErr, 'Failed to fetch brand assignments.');

  const today = getTodayIsoDate();
  const bpToBrand = new Map<string, string>();
  const processCountByBrand = new Map<string, number>();

  for (const bp of bpRows || []) {
    if (bp.is_active) {
      bpToBrand.set(bp.id, bp.brand_id);
      processCountByBrand.set(bp.brand_id, (processCountByBrand.get(bp.brand_id) || 0) + 1);
    }
  }

  const employeesByBrand = new Map<string, Set<string>>();
  for (const a of asgnRows || []) {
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

  let enriched = (brands || []).map((brand) => {
    const assignedEmployees = employeesByBrand.get(brand.id)?.size || 0;
    const assignedProcesses = processCountByBrand.get(brand.id) || 0;
    return {
      ...brand,
      assigned_employee_count: assignedEmployees,
      assigned_process_count: assignedProcesses,
      resource_type: computeBrandResourceType(assignedEmployees),
    };
  });

  if (resourceType) {
    enriched = enriched.filter((b) => b.resource_type === resourceType);
  }

  const total = enriched.length;
  const paginated = enriched.slice(offset, offset + limit);

  return {
    items: paginated,
    meta: buildPaginationMeta(page, limit, total),
  };
}

export async function getBrandById(supabase: SupabaseClient, id: string) {
  const { data: brand, error } = await supabase
    .from('brands')
    .select('*')
    .eq('id', id)
    .single();

  if (error) throw mapSupabaseError(error, 'Brand not found.');

  const { data: brandProcesses, error: bpErr } = await supabase
    .from('brand_processes')
    .select(
      `*,
      process:processes(id, process_code, name, description, is_active),
      working_rule:working_rules(*)
      `
    )
    .eq('brand_id', id)
    .order('is_active', { ascending: false });

  if (bpErr) throw mapSupabaseError(bpErr, 'Failed to fetch brand processes.');

  const bpIds = (brandProcesses || []).map((bp) => bp.id);
  let assignments: Record<string, unknown>[] = [];
  if (bpIds.length > 0) {
    const { data: asgnData, error: asgnErr } = await supabase
      .from('employee_assignments')
      .select(
        `*, employee:employees(id, employee_code, full_name, email, designation, is_active, pod:pods!employees_pod_id_fkey(id, name))`
      )
      .in('brand_process_id', bpIds)
      .order('is_active', { ascending: false });

    if (asgnErr) throw mapSupabaseError(asgnErr, 'Failed to fetch brand assignments.');
    assignments = asgnData || [];
  }

  const today = getTodayIsoDate();
  const distinctActiveEmpIds = new Set<string>();
  for (const a of assignments as Array<{
    is_active: boolean;
    employee_id: string;
    effective_to: string | null;
    employee?: { is_active?: boolean } | null;
  }>) {
    if (a.is_active && a.employee?.is_active && (!a.effective_to || a.effective_to >= today)) {
      distinctActiveEmpIds.add(a.employee_id);
    }
  }

  const normalizedBps = (brandProcesses || []).map((bp) => ({
    ...bp,
    working_rule: Array.isArray(bp.working_rule)
      ? bp.working_rule[0] ?? null
      : bp.working_rule ?? null,
    assignments: assignments.filter(
      (a) => (a as { brand_process_id: string }).brand_process_id === bp.id
    ),
  }));

  return {
    ...brand,
    brand_processes: normalizedBps,
    assignments,
    assigned_employee_count: distinctActiveEmpIds.size,
    resource_type: computeBrandResourceType(distinctActiveEmpIds.size),
  };
}

export async function createBrand(
  supabase: SupabaseClient,
  input: CreateBrandInput
) {
  const { data, error } = await supabase
    .from('brands')
    .insert({
      ...input,
      description: input.description ?? null,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('A brand with this name or code already exists.', 409);
    }
    throw mapSupabaseError(error, 'Failed to create brand.');
  }

  return {
    ...data,
    assigned_employee_count: 0,
    assigned_process_count: 0,
    resource_type: 'Unassigned' as BrandResourceType,
  };
}

export async function updateBrand(
  supabase: SupabaseClient,
  id: string,
  input: UpdateBrandInput
) {
  const { data, error } = await supabase
    .from('brands')
    .update(input)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('Another brand already uses this name or code.', 409);
    }
    throw mapSupabaseError(error, 'Failed to update brand.');
  }
  return data;
}

export async function archiveBrand(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase
    .from('brands')
    .update({ is_active: false })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to archive brand.');
  return data;
}
