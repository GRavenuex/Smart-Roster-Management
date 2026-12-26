import { api, type PaginatedResult } from './apiClient';
import type { Brand, BrandDetail, BrandProcess } from '../types';

export interface BrandPayload {
  brand_code: string;
  name: string;
  industry: string;
  description?: string | null;
  is_active: boolean;
}

export async function listBrands(params?: {
  search?: string;
  status?: string;
  resource_type?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<Brand>> {
  const res = await api.get<Brand[]>('/brands', params);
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

export async function getBrand(id: string): Promise<BrandDetail> {
  const res = await api.get<BrandDetail>(`/brands/${id}`);
  return res.data;
}

export async function createBrand(payload: BrandPayload): Promise<Brand> {
  const res = await api.post<Brand>('/brands', payload);
  return res.data;
}

export async function updateBrand(
  id: string,
  payload: Partial<BrandPayload>
): Promise<Brand> {
  const res = await api.patch<Brand>(`/brands/${id}`, payload);
  return res.data;
}

export async function archiveBrand(id: string): Promise<Brand> {
  const res = await api.delete<Brand>(`/brands/${id}`);
  return res.data;
}

export async function listBrandProcesses(params?: {
  brand_id?: string;
  process_id?: string;
  active_only?: boolean;
}): Promise<BrandProcess[]> {
  const res = await api.get<BrandProcess[]>('/brand-processes', params);
  return res.data;
}

export async function addBrandProcess(payload: {
  brand_id: string;
  process_id: string;
  is_active?: boolean;
}): Promise<BrandProcess> {
  const res = await api.post<BrandProcess>('/brand-processes', payload);
  return res.data;
}

export async function updateBrandProcess(
  id: string,
  is_active: boolean
): Promise<BrandProcess> {
  const res = await api.patch<BrandProcess>(`/brand-processes/${id}`, { is_active });
  return res.data;
}

export async function removeBrandProcess(id: string): Promise<{ message: string }> {
  const res = await api.delete(`/brand-processes/${id}`);
  return { message: res.message };
}
