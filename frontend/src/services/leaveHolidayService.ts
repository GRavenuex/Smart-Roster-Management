import { api } from './apiClient';
import type { Holiday, LeaveRecord, LeaveStatus, LeaveType } from '../types';

export interface LeavePayload {
  employee_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  reason?: string | null;
  status: LeaveStatus;
}

export interface HolidayPayload {
  name: string;
  holiday_date: string;
  description?: string | null;
}

export async function listLeaves(params?: {
  employee_id?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
}): Promise<LeaveRecord[]> {
  const res = await api.get<LeaveRecord[]>('/leaves', params);
  return res.data;
}

export async function createLeave(payload: LeavePayload): Promise<LeaveRecord> {
  const res = await api.post<LeaveRecord>('/leaves', payload);
  return res.data;
}

export async function updateLeave(
  id: string,
  payload: Partial<LeavePayload>
): Promise<LeaveRecord> {
  const res = await api.patch<LeaveRecord>(`/leaves/${id}`, payload);
  return res.data;
}

export async function cancelLeave(id: string): Promise<LeaveRecord> {
  const res = await api.delete<LeaveRecord>(`/leaves/${id}`);
  return res.data;
}

export async function listHolidays(params?: { year?: string }): Promise<Holiday[]> {
  const res = await api.get<Holiday[]>('/holidays', params);
  return res.data;
}

export async function createHoliday(payload: HolidayPayload): Promise<Holiday> {
  const res = await api.post<Holiday>('/holidays', payload);
  return res.data;
}

export async function updateHoliday(
  id: string,
  payload: Partial<HolidayPayload>
): Promise<Holiday> {
  const res = await api.patch<Holiday>(`/holidays/${id}`, payload);
  return res.data;
}

export async function deleteHoliday(id: string): Promise<void> {
  await api.delete(`/holidays/${id}`);
}
