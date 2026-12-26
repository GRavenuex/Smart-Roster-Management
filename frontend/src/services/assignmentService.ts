import { api, type PaginatedResult } from './apiClient';
import type { AssignmentType, EmployeeAssignment } from '../types';

export interface AssignmentPayload {
  employee_id: string;
  brand_process_id: string;
  assignment_type: AssignmentType;
  allocation_percentage: number;
  shift_start?: string | null;
  shift_end?: string | null;
  effective_from: string;
  effective_to?: string | null;
  is_active: boolean;
}

export async function listAssignments(params?: {
  search?: string;
  employee_id?: string;
  brand_id?: string;
  process_id?: string;
  pod_id?: string;
  assignment_type?: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<EmployeeAssignment>> {
  const res = await api.get<EmployeeAssignment[]>('/assignments', params);
  return {
    items: res.data,
    meta: res.meta || {
      page: 1,
      limit: res.data.length,
      total: res.data.length,
      totalPages: 1,
    },
  };
}

export async function createAssignment(
  payload: AssignmentPayload
): Promise<{ data: EmployeeAssignment; message: string }> {
  const res = await api.post<EmployeeAssignment>('/assignments', payload);
  return { data: res.data, message: res.message };
}

export async function updateAssignment(
  id: string,
  payload: Partial<AssignmentPayload>
): Promise<{ data: EmployeeAssignment; message: string }> {
  const res = await api.patch<EmployeeAssignment>(`/assignments/${id}`, payload);
  return { data: res.data, message: res.message };
}

export async function archiveAssignment(id: string): Promise<EmployeeAssignment> {
  const res = await api.delete<EmployeeAssignment>(`/assignments/${id}`);
  return res.data;
}
