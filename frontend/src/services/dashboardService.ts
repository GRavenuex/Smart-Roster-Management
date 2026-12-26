import { api } from './apiClient';
import type { DashboardSummary } from '../types';

export async function fetchDashboardSummary(params?: {
  month?: number;
  year?: number;
  date?: string;
}): Promise<DashboardSummary> {
  const res = await api.get<DashboardSummary>('/dashboard/summary', params);
  return res.data;
}
