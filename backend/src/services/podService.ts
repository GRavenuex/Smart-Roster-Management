import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import type { CreatePodInput, UpdatePodInput } from '../validators/podValidator.js';

export async function listPods(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  let req = supabase
    .from('pods')
    .select(
      '*, lead_employee:employees!fk_pods_lead_employee(id, employee_code, full_name, email, designation, is_active)'
    )
    .order('name', { ascending: true });

  if (status === 'active') req = req.eq('is_active', true);
  if (status === 'inactive') req = req.eq('is_active', false);
  if (search) {
    const safe = search.replace(/[%_]/g, '\\$&');
    req = req.or(`name.ilike.%${safe}%,pod_code.ilike.%${safe}%`);
  }

  const [{ data: pods, error }, { data: employees, error: empError }] =
    await Promise.all([
      req,
      supabase.from('employees').select('id, pod_id, is_active'),
    ]);

  if (error) throw mapSupabaseError(error, 'Failed to fetch pods.');
  if (empError) throw mapSupabaseError(empError, 'Failed to count pod members.');

  const totalByPod = new Map<string, number>();
  const activeByPod = new Map<string, number>();
  for (const emp of employees || []) {
    totalByPod.set(emp.pod_id, (totalByPod.get(emp.pod_id) || 0) + 1);
    if (emp.is_active) {
      activeByPod.set(emp.pod_id, (activeByPod.get(emp.pod_id) || 0) + 1);
    }
  }

  return (pods || []).map((pod) => ({
    ...pod,
    employee_count: totalByPod.get(pod.id) || 0,
    active_employee_count: activeByPod.get(pod.id) || 0,
  }));
}

export async function getPodById(supabase: SupabaseClient, id: string) {
  const [{ data: pod, error }, { data: members, error: membersErr }] =
    await Promise.all([
      supabase
        .from('pods')
        .select(
          '*, lead_employee:employees!fk_pods_lead_employee(id, employee_code, full_name, email, designation, is_active)'
        )
        .eq('id', id)
        .single(),
      supabase
        .from('employees')
        .select('id, employee_code, full_name, email, designation, preferred_weekly_off, is_active, joining_date')
        .eq('pod_id', id)
        .order('employee_code', { ascending: true }),
    ]);

  if (error) throw mapSupabaseError(error, 'Pod not found.');
  if (membersErr) throw mapSupabaseError(membersErr, 'Failed to fetch pod members.');

  return {
    ...pod,
    members: members || [],
    employee_count: (members || []).length,
    active_employee_count: (members || []).filter((m) => m.is_active).length,
  };
}

async function assertValidPodLead(
  supabase: SupabaseClient,
  podId: string | null,
  leadEmployeeId: string
) {
  const { data: emp, error } = await supabase
    .from('employees')
    .select('id, pod_id, is_active, full_name')
    .eq('id', leadEmployeeId)
    .single();

  if (error || !emp) {
    throw new AppError('Selected pod lead employee does not exist.', 400);
  }
  if (!emp.is_active) {
    throw new AppError('Pod lead must be an active employee.', 400);
  }
  if (!podId || emp.pod_id !== podId) {
    throw new AppError(
      'Pod lead must belong to this pod. Move the employee to this pod first.',
      400
    );
  }
}

export async function createPod(supabase: SupabaseClient, input: CreatePodInput) {
  if (input.lead_employee_id) {
    throw new AppError(
      'Create the pod first, add or move employees into it, and then assign a pod lead.',
      400
    );
  }

  const { data, error } = await supabase
    .from('pods')
    .insert({
      pod_code: input.pod_code,
      name: input.name,
      description: input.description ?? null,
      lead_employee_id: null,
      is_active: input.is_active,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('A pod with this name or code already exists.', 409);
    }
    throw mapSupabaseError(error, 'Failed to create pod.');
  }

  return { ...data, employee_count: 0, active_employee_count: 0 };
}

export async function updatePod(
  supabase: SupabaseClient,
  id: string,
  input: UpdatePodInput
) {
  if (input.lead_employee_id) {
    await assertValidPodLead(supabase, id, input.lead_employee_id);
  }

  if (input.is_active === false) {
    const { count, error: cntErr } = await supabase
      .from('employees')
      .select('id', { count: 'exact', head: true })
      .eq('pod_id', id)
      .eq('is_active', true);

    if (cntErr) throw mapSupabaseError(cntErr, 'Failed to check pod members.');
    if ((count ?? 0) > 0) {
      throw new AppError(
        `Cannot archive a pod with ${count} active member(s). Reassign them to another pod first.`,
        409
      );
    }
  }

  const { data, error } = await supabase
    .from('pods')
    .update(input)
    .eq('id', id)
    .select(
      '*, lead_employee:employees!fk_pods_lead_employee(id, employee_code, full_name, email, designation, is_active)'
    )
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError('Another pod already uses this name or code.', 409);
    }
    throw mapSupabaseError(error, 'Failed to update pod.');
  }
  return data;
}

export async function archivePod(supabase: SupabaseClient, id: string) {
  const { count, error: cntErr } = await supabase
    .from('employees')
    .select('id', { count: 'exact', head: true })
    .eq('pod_id', id)
    .eq('is_active', true);

  if (cntErr) throw mapSupabaseError(cntErr, 'Failed to check pod members.');
  if ((count ?? 0) > 0) {
    throw new AppError(
      `Cannot archive a pod with ${count} active member(s). Reassign them to another pod first.`,
      409
    );
  }

  const { data, error } = await supabase
    .from('pods')
    .update({ is_active: false, lead_employee_id: null })
    .eq('id', id)
    .select('*')
    .single();

  if (error) throw mapSupabaseError(error, 'Failed to archive pod.');
  return data;
}
