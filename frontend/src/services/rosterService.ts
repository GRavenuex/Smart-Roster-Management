import { api } from './apiClient';
import type {
  BackupRecommendation,
  RosterAllocationItem,
  RosterDetailPayload,
  RosterHeader,
  RosterReportsPayload,
  RosterWorkStatus,
  SchedulingConflict,
} from '../types';

export interface EntryDetailPayload {
  entry: {
    id: string;
    roster_id: string;
    employee_id: string;
    roster_date: string;
    work_status: RosterWorkStatus;
    notes: string | null;
    is_manual_override: boolean;
    updated_at?: string;
    allocations: RosterAllocationItem[];
  };
  employee: {
    id: string;
    employee_code: string;
    full_name: string;
    pod_name?: string;
    preferred_weekly_off: number | null;
    weekly_offs_per_week: number;
  } | null;
  rosterStatus: 'draft' | 'published' | 'archived';
  availability: {
    status: 'AVAILABLE' | 'LEAVE' | 'COMP_OFF' | 'MANDATORY_UNAVAILABLE';
    reason: string | null;
    softUnavailable: boolean;
    softReason: string | null;
    isPreferredOff: boolean;
  };
  eligibleAssignments: Array<{
    id: string;
    brand_process_id: string;
    brand_name: string;
    process_name: string;
    process_code: string;
    assignment_type: 'primary' | 'backup';
    allocation_percentage: number;
    shift_start: string | null;
    shift_end: string | null;
    is_operating: boolean;
  }>;
  relatedConflicts: SchedulingConflict[];
}

export interface EditImpactPreview {
  previousStatus: RosterWorkStatus;
  newStatus: RosterWorkStatus;
  affectedProcesses: Array<{
    brandProcessId: string;
    brandName: string;
    processName: string;
  }>;
  newCriticalConflicts: Array<{ title: string; description: string; conflict_date: string }>;
  resolvedConflicts: Array<{ title: string; description: string; conflict_date: string }>;
  coverageBefore: number | null;
  coverageAfter: number | null;
}

export async function listRosters(params?: {
  month?: number;
  year?: number;
  status?: string;
}): Promise<RosterHeader[]> {
  const res = await api.get<RosterHeader[]>('/rosters', params);
  return res.data;
}

export async function getRosterDetail(rosterId: string): Promise<RosterDetailPayload> {
  const res = await api.get<RosterDetailPayload>(`/rosters/${rosterId}`);
  return res.data;
}

export async function generateRoster(month: number, year: number) {
  const res = await api.post<{
    rosterId: string;
    month: number;
    year: number;
    status: string;
    totalEmployees: number;
    totalDays: number;
    totalRosterEntries: number;
    coveragePercentage: number | null;
    criticalConflicts: number;
    warnings: number;
    durationMs: number;
  }>('/rosters/generate', { month, year });
  return res.data;
}

export async function regenerateRoster(
  rosterId: string,
  preserveManualOverrides: boolean
) {
  const res = await api.post<{
    rosterId: string;
    coveragePercentage: number | null;
    criticalConflicts: number;
    warnings: number;
    preservedManualOverrides: number;
    durationMs: number;
  }>(`/rosters/${rosterId}/regenerate`, {
    preserve_manual_overrides: preserveManualOverrides,
  });
  return res.data;
}

export async function validateRoster(rosterId: string) {
  const res = await api.post<{
    rosterId: string;
    criticalConflicts: number;
    warnings: number;
    needsAttention: boolean;
    boundaryWeekNote: string;
  }>(`/rosters/${rosterId}/validate`);
  return res.data;
}

export async function publishRoster(
  rosterId: string,
  acknowledgeWarnings = false
) {
  const res = await api.post(`/rosters/${rosterId}/publish`, {
    acknowledge_warnings: acknowledgeWarnings,
  });
  return res.data;
}

export async function reviseRoster(rosterId: string): Promise<RosterHeader> {
  const res = await api.post<RosterHeader>(`/rosters/${rosterId}/revise`);
  return res.data;
}

export async function getRosterEntryDetail(
  rosterId: string,
  entryId: string
): Promise<EntryDetailPayload> {
  const res = await api.get<EntryDetailPayload>(
    `/rosters/${rosterId}/entries/${entryId}`
  );
  return res.data;
}

export async function previewRosterEntryEdit(
  rosterId: string,
  entryId: string,
  payload: {
    work_status: RosterWorkStatus;
    notes?: string | null;
    allocations?: RosterAllocationItem[];
  }
): Promise<EditImpactPreview> {
  const res = await api.post<EditImpactPreview>(
    `/rosters/${rosterId}/entries/${entryId}/preview`,
    payload
  );
  return res.data;
}

export async function updateRosterEntry(
  rosterId: string,
  entryId: string,
  payload: {
    work_status: RosterWorkStatus;
    notes?: string | null;
    allocations?: RosterAllocationItem[];
    expected_updated_at?: string;
    acknowledge_impact?: boolean;
  }
) {
  const res = await api.patch(`/rosters/${rosterId}/entries/${entryId}`, payload);
  return res.data;
}

export async function listRosterConflicts(
  rosterId: string,
  params?: {
    severity?: string;
    status?: string;
    conflict_type?: string;
    brand_id?: string;
    process_id?: string;
    pod_id?: string;
    employee_id?: string;
    date?: string;
  }
): Promise<SchedulingConflict[]> {
  const res = await api.get<SchedulingConflict[]>(
    `/rosters/${rosterId}/conflicts`,
    params
  );
  return res.data;
}

export async function getConflictRecommendations(
  conflictId: string
): Promise<{
  conflict: SchedulingConflict;
  recommendations: BackupRecommendation[];
}> {
  const res = await api.get<{
    conflict: SchedulingConflict;
    recommendations: BackupRecommendation[];
  }>(`/conflicts/${conflictId}/recommendations`);
  return res.data;
}

export async function applyConflictRecommendation(
  conflictId: string,
  employeeId: string
) {
  const res = await api.post(`/conflicts/${conflictId}/apply-recommendation`, {
    employee_id: employeeId,
  });
  return res;
}

export async function getRosterReports(
  rosterId: string,
  params?: { brand_id?: string; process_id?: string; date?: string }
): Promise<RosterReportsPayload> {
  const res = await api.get<RosterReportsPayload>(
    `/rosters/${rosterId}/reports`,
    params
  );
  return res.data;
}
