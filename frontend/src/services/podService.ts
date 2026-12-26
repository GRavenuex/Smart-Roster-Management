import { api } from './apiClient';
import type { Pod } from '../types';

export interface PodPayload {
  pod_code: string;
  name: string;
  description?: string | null;
  lead_employee_id?: string | null;
  is_active: boolean;
}

export async function listPods(params?: {
  search?: string;
  status?: string;
}): Promise<Pod[]> {
  const res = await api.get<Pod[]>('/pods', params);
  return res.data;
}

export async function getPod(id: string): Promise<Pod> {
  const res = await api.get<Pod>(`/pods/${id}`);
  return res.data;
}

export async function createPod(payload: PodPayload): Promise<Pod> {
  const res = await api.post<Pod>('/pods', payload);
  return res.data;
}

export async function updatePod(
  id: string,
  payload: Partial<PodPayload>
): Promise<Pod> {
  const res = await api.patch<Pod>(`/pods/${id}`, payload);
  return res.data;
}

export async function archivePod(id: string): Promise<Pod> {
  const res = await api.delete<Pod>(`/pods/${id}`);
  return res.data;
}
