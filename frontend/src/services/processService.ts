import { api } from './apiClient';
import type { ProcessDetail, ProcessType } from '../types';

export interface ProcessPayload {
  process_code: string;
  name: string;
  description?: string | null;
  is_active: boolean;
}

export async function listProcesses(params?: {
  search?: string;
  status?: string;
}): Promise<ProcessType[]> {
  const res = await api.get<ProcessType[]>('/processes', params);
  return res.data;
}

export async function getProcess(id: string): Promise<ProcessDetail> {
  const res = await api.get<ProcessDetail>(`/processes/${id}`);
  return res.data;
}

export async function createProcess(payload: ProcessPayload): Promise<ProcessType> {
  const res = await api.post<ProcessType>('/processes', payload);
  return res.data;
}

export async function updateProcess(
  id: string,
  payload: Partial<ProcessPayload>
): Promise<ProcessType> {
  const res = await api.patch<ProcessType>(`/processes/${id}`, payload);
  return res.data;
}

export async function archiveProcess(id: string): Promise<ProcessType> {
  const res = await api.delete<ProcessType>(`/processes/${id}`);
  return res.data;
}
