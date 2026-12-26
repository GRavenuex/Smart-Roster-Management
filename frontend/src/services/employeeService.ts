import { api, type PaginatedResult } from './apiClient';
import type { Employee, EmployeeAvailability, EmployeeDetail } from '../types';

export interface EmployeePayload {
  employee_code: string;
  full_name: string;
  email: string;
  phone?: string | null;
  designation: string;
  pod_id: string;
  joining_date: string;
  preferred_weekly_off?: number | null;
  weekly_offs_per_week: number;
  is_active: boolean;
  notes?: string | null;
}

export interface AvailabilityPayload {
  availability_type: 'recurring_weekday' | 'date_range';
  weekday?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  is_available: boolean;
  is_mandatory: boolean;
  reason?: string | null;
}

export async function listEmployees(params?: {
  search?: string;
  pod_id?: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<Employee>> {
  const res = await api.get<Employee[]>('/employees', params);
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

export async function getEmployee(id: string): Promise<EmployeeDetail> {
  const res = await api.get<EmployeeDetail>(`/employees/${id}`);
  return res.data;
}

export async function createEmployee(payload: EmployeePayload): Promise<Employee> {
  const res = await api.post<Employee>('/employees', payload);
  return res.data;
}

export async function updateEmployee(
  id: string,
  payload: Partial<EmployeePayload>
): Promise<Employee> {
  const res = await api.patch<Employee>(`/employees/${id}`, payload);
  return res.data;
}

export async function archiveEmployee(id: string): Promise<Employee> {
  const res = await api.delete<Employee>(`/employees/${id}`);
  return res.data;
}

export async function createAvailability(
  employeeId: string,
  payload: AvailabilityPayload
): Promise<EmployeeAvailability> {
  const res = await api.post<EmployeeAvailability>(
    `/employees/${employeeId}/availability`,
    payload
  );
  return res.data;
}

export async function updateAvailability(
  id: string,
  payload: Partial<AvailabilityPayload>
): Promise<EmployeeAvailability> {
  const res = await api.patch<EmployeeAvailability>(`/availability/${id}`, payload);
  return res.data;
}

export async function deleteAvailability(id: string): Promise<void> {
  await api.delete(`/availability/${id}`);
}
