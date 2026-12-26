import { api } from './apiClient';
import type {
  DateStaffingOverride,
  OperatingPattern,
  WorkingRule,
} from '../types';

export interface WorkingRulePayload {
  brand_process_id: string;
  operating_pattern: OperatingPattern;
  working_days: number[];
  works_on_public_holidays: boolean;
  minimum_staff: number;
  weekday_staffing_overrides: Record<string, number>;
  date_staffing_overrides: DateStaffingOverride[];
  shift_start?: string | null;
  shift_end?: string | null;
}

export async function listWorkingRules(params?: {
  brand_id?: string;
  process_id?: string;
  pattern?: string;
}): Promise<WorkingRule[]> {
  const res = await api.get<WorkingRule[]>('/working-rules', params);
  return res.data;
}

export async function createWorkingRule(
  payload: WorkingRulePayload
): Promise<WorkingRule> {
  const res = await api.post<WorkingRule>('/working-rules', payload);
  return res.data;
}

export async function updateWorkingRule(
  id: string,
  payload: Partial<Omit<WorkingRulePayload, 'brand_process_id'>>
): Promise<WorkingRule> {
  const res = await api.patch<WorkingRule>(`/working-rules/${id}`, payload);
  return res.data;
}

export async function deleteWorkingRule(id: string): Promise<void> {
  await api.delete(`/working-rules/${id}`);
}
