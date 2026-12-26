import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, mapSupabaseError } from '../utils/AppError.js';
import {
  addDays,
  buildMonthCalendar,
  formatDateOnly,
  getAdjacentMonth,
  getDaysInMonth,
  getWeekStartMonday,
} from './calendar.js';
import { buildAvailabilityMatrix, getEmployeeDayAvailability } from './availability.js';
import { isAssignmentEffectiveOnDate, resolveAndValidateShift } from './constraints.js';
import { buildDemandCalendar } from './coverage.js';
import { generateMonthlyRoster } from './generator.js';
import { validateRoster } from './validator.js';
import { getBackupRecommendations } from './recommendations.js';
import {
  buildBrandProcessCoverageReport,
  buildConflictSummaryReport,
  buildEmployeeMonthlySummary,
  buildPodAvailabilityRows,
  type ConflictRecordLike,
} from './reports.js';
import {
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  MAX_EMPLOYEE_CAPACITY,
  type AdjacentEntry,
  type GeneratedAllocation,
  type GeneratedRosterEntry,
  type RosterWorkStatus,
  type SchedAssignment,
  type SchedAvailability,
  type SchedBrandProcess,
  type SchedEmployee,
  type SchedHoliday,
  type SchedLeave,
  type SchedWorkingRule,
} from './types.js';

const activeGenerationLocks = new Set<string>();

interface LoadedContext {
  month: number;
  year: number;
  startDate: string;
  endDate: string;
  days: ReturnType<typeof buildMonthCalendar>;
  employees: SchedEmployee[];
  pods: Array<{ id: string; pod_code: string; name: string; lead_employee_id: string | null }>;
  brandProcesses: SchedBrandProcess[];
  assignments: SchedAssignment[];
  workingRules: SchedWorkingRule[];
  availabilities: SchedAvailability[];
  leaves: SchedLeave[];
  holidays: SchedHoliday[];
  adjacentEntries: AdjacentEntry[];
  demandMap: ReturnType<typeof buildDemandCalendar>;
  availabilityMatrix: ReturnType<typeof buildAvailabilityMatrix>;
}

/**
 * Loads all scheduling inputs for a month in a single parallel batch of queries.
 * Zero per-employee or per-day database queries.
 */
export async function loadSchedulingContext(
  supabase: SupabaseClient,
  year: number,
  month: number
): Promise<LoadedContext> {
  const totalDays = getDaysInMonth(year, month);
  const startDate = formatDateOnly(year, month, 1);
  const endDate = formatDateOnly(year, month, totalDays);

  // Include boundary week dates so adjacent rosters supply weekly-off context
  const firstWeekStart = getWeekStartMonday(startDate);
  const lastWeekEnd = addDays(getWeekStartMonday(endDate), 6);

  const prev = getAdjacentMonth(year, month, -1);
  const next = getAdjacentMonth(year, month, 1);

  const [
    employeesRes,
    podsRes,
    bpsRes,
    assignmentsRes,
    rulesRes,
    availsRes,
    leavesRes,
    holidaysRes,
    adjRostersRes,
  ] = await Promise.all([
    supabase
      .from('employees')
      .select('id, employee_code, full_name, pod_id, preferred_weekly_off, weekly_offs_per_week, is_active, pod:pods!employees_pod_id_fkey(id, name)')
      .order('employee_code', { ascending: true }),
    supabase
      .from('pods')
      .select('id, pod_code, name, lead_employee_id, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase
      .from('brand_processes')
      .select('id, brand_id, process_id, is_active, brand:brands(id, brand_code, name, is_active), process:processes(id, process_code, name, is_active)'),
    supabase.from('employee_assignments').select('*'),
    supabase.from('working_rules').select('*'),
    supabase.from('employee_availability').select('*'),
    supabase
      .from('leaves')
      .select('*')
      .eq('status', 'approved')
      .lte('start_date', endDate)
      .gte('end_date', startDate),
    supabase
      .from('holidays')
      .select('id, name, holiday_date')
      .gte('holiday_date', startDate)
      .lte('holiday_date', endDate),
    supabase
      .from('rosters')
      .select('id, month, year, status')
      .in('status', ['published', 'draft'])
      .or(
        `and(year.eq.${prev.year},month.eq.${prev.month}),and(year.eq.${next.year},month.eq.${next.month})`
      ),
  ]);

  if (employeesRes.error) throw mapSupabaseError(employeesRes.error, 'Failed to load employees.');
  if (podsRes.error) throw mapSupabaseError(podsRes.error, 'Failed to load pods.');
  if (bpsRes.error) throw mapSupabaseError(bpsRes.error, 'Failed to load brand processes.');
  if (assignmentsRes.error) throw mapSupabaseError(assignmentsRes.error, 'Failed to load assignments.');
  if (rulesRes.error) throw mapSupabaseError(rulesRes.error, 'Failed to load working rules.');
  if (availsRes.error) throw mapSupabaseError(availsRes.error, 'Failed to load employee availability.');
  if (leavesRes.error) throw mapSupabaseError(leavesRes.error, 'Failed to load approved leaves.');
  if (holidaysRes.error) throw mapSupabaseError(holidaysRes.error, 'Failed to load holidays.');

  const employees: SchedEmployee[] = (employeesRes.data || []).map((e) => {
    const podObj = Array.isArray(e.pod) ? e.pod[0] : e.pod;
    return {
      id: e.id,
      employee_code: e.employee_code,
      full_name: e.full_name,
      pod_id: e.pod_id,
      pod_name: podObj?.name || '',
      preferred_weekly_off: e.preferred_weekly_off,
      weekly_offs_per_week: e.weekly_offs_per_week,
      is_active: e.is_active,
    };
  });

  const brandProcesses: SchedBrandProcess[] = (bpsRes.data || [])
    .map((bp) => {
      const b = Array.isArray(bp.brand) ? bp.brand[0] : bp.brand;
      const p = Array.isArray(bp.process) ? bp.process[0] : bp.process;
      if (!b || !p) return null;
      return {
        id: bp.id,
        brand_id: b.id,
        brand_code: b.brand_code,
        brand_name: b.name,
        process_id: p.id,
        process_code: p.process_code,
        process_name: p.name,
        is_active: Boolean(bp.is_active && b.is_active && p.is_active),
      };
    })
    .filter((x): x is SchedBrandProcess => x !== null);

  const assignments = (assignmentsRes.data || []) as SchedAssignment[];
  const workingRules = (rulesRes.data || []) as SchedWorkingRule[];
  const availabilities = (availsRes.data || []) as SchedAvailability[];
  const leaves = (leavesRes.data || []) as SchedLeave[];
  const holidays = (holidaysRes.data || []) as SchedHoliday[];

  // Load adjacent boundary-week entries if adjacent rosters exist
  const adjacentEntries: AdjacentEntry[] = [];
  const adjRosters = adjRostersRes.data || [];
  // Prefer published over draft when both exist for an adjacent month
  const chosenAdjIds = new Map<string, string>();
  for (const r of adjRosters) {
    const key = `${r.year}-${r.month}`;
    if (!chosenAdjIds.has(key) || r.status === 'published') {
      chosenAdjIds.set(key, r.id);
    }
  }
  const adjIdList = Array.from(chosenAdjIds.values());
  if (adjIdList.length > 0 && (firstWeekStart < startDate || lastWeekEnd > endDate)) {
    const { data: adjRows } = await supabase
      .from('roster_entries')
      .select('employee_id, roster_date, work_status')
      .in('roster_id', adjIdList)
      .gte('roster_date', firstWeekStart)
      .lte('roster_date', lastWeekEnd);

    for (const row of adjRows || []) {
      if (row.roster_date < startDate || row.roster_date > endDate) {
        adjacentEntries.push({
          employee_id: row.employee_id,
          roster_date: row.roster_date,
          work_status: row.work_status as RosterWorkStatus,
        });
      }
    }
  }

  const days = buildMonthCalendar(year, month, holidays);
  const demandMap = buildDemandCalendar(brandProcesses, workingRules, days);
  const availabilityMatrix = buildAvailabilityMatrix(
    employees.filter((e) => e.is_active),
    days,
    availabilities,
    leaves
  );

  return {
    month,
    year,
    startDate,
    endDate,
    days,
    employees,
    pods: (podsRes.data || []).map((p) => ({
      id: p.id,
      pod_code: p.pod_code,
      name: p.name,
      lead_employee_id: p.lead_employee_id,
    })),
    brandProcesses,
    assignments,
    workingRules,
    availabilities,
    leaves,
    holidays,
    adjacentEntries,
    demandMap,
    availabilityMatrix,
  };
}

/** Loads persisted entries + allocations for a given roster ID */
async function loadRosterEntries(
  supabase: SupabaseClient,
  rosterId: string
): Promise<(GeneratedRosterEntry & { updated_at?: string })[]> {
  const { data: entryRows, error: eErr } = await supabase
    .from('roster_entries')
    .select('*')
    .eq('roster_id', rosterId)
    .order('roster_date', { ascending: true });

  if (eErr) throw mapSupabaseError(eErr, 'Failed to load roster entries.');
  if (!entryRows || entryRows.length === 0) return [];

  // Batch fetch allocations in chunks of 200 entry IDs to stay well within PostgREST URL limits
  const entryIds = entryRows.map((e) => e.id);
  const allocByEntry = new Map<string, GeneratedAllocation[]>();

  for (let i = 0; i < entryIds.length; i += 200) {
    const chunk = entryIds.slice(i, i + 200);
    const { data: allocRows, error: aErr } = await supabase
      .from('roster_allocations')
      .select('*')
      .in('roster_entry_id', chunk);

    if (aErr) throw mapSupabaseError(aErr, 'Failed to load roster allocations.');
    for (const a of allocRows || []) {
      const list = allocByEntry.get(a.roster_entry_id) || [];
      list.push({
        employee_assignment_id: a.employee_assignment_id,
        brand_process_id: a.brand_process_id,
        allocation_percentage: a.allocation_percentage,
        shift_start: a.shift_start ? String(a.shift_start).slice(0, 5) : null,
        shift_end: a.shift_end ? String(a.shift_end).slice(0, 5) : null,
      });
      allocByEntry.set(a.roster_entry_id, list);
    }
  }

  return entryRows.map((e) => ({
    id: e.id,
    employee_id: e.employee_id,
    roster_date: e.roster_date,
    work_status: e.work_status as RosterWorkStatus,
    notes: e.notes,
    is_manual_override: Boolean(e.is_manual_override),
    updated_at: e.updated_at,
    allocations: allocByEntry.get(e.id) || [],
  }));
}

async function saveGeneratedSnapshot(
  supabase: SupabaseClient,
  rosterId: string,
  entries: GeneratedRosterEntry[],
  conflicts: unknown[]
) {
  const entryPayload = entries.map((e) => ({
    id: e.id,
    employee_id: e.employee_id,
    roster_date: e.roster_date,
    work_status: e.work_status,
    notes: e.notes || '',
    is_manual_override: e.is_manual_override,
  }));

  const allocPayload: Array<Record<string, unknown>> = [];
  for (const e of entries) {
    for (const a of e.allocations) {
      allocPayload.push({
        roster_entry_id: e.id,
        employee_assignment_id: a.employee_assignment_id || '',
        brand_process_id: a.brand_process_id,
        allocation_percentage: a.allocation_percentage,
        shift_start: a.shift_start || '',
        shift_end: a.shift_end || '',
      });
    }
  }

  const { error } = await supabase.rpc('save_roster_snapshot', {
    p_roster_id: rosterId,
    p_entries: entryPayload,
    p_allocations: allocPayload,
    p_conflicts: conflicts,
    p_generated_at: new Date().toISOString(),
  });

  if (error) throw mapSupabaseError(error, 'Failed to save roster snapshot atomically.');
}

async function reconcileConflictsInDb(
  supabase: SupabaseClient,
  rosterId: string,
  conflicts: unknown[]
) {
  const { data, error } = await supabase.rpc('reconcile_roster_conflicts', {
    p_roster_id: rosterId,
    p_conflicts: conflicts,
  });
  if (error) throw mapSupabaseError(error, 'Failed to reconcile scheduling conflicts.');
  return data;
}

async function computeRosterHeaderStats(supabase: SupabaseClient, rosterId: string) {
  const { data: conflicts, error } = await supabase
    .from('conflicts')
    .select('severity, status')
    .eq('roster_id', rosterId);

  if (error) throw mapSupabaseError(error, 'Failed to load conflict counts.');

  let openCritical = 0;
  let openWarnings = 0;
  let resolved = 0;
  for (const c of conflicts || []) {
    if (c.status === 'resolved') {
      resolved += 1;
    } else if (c.severity === 'critical') {
      openCritical += 1;
    } else {
      openWarnings += 1;
    }
  }

  return {
    open_critical_conflicts: openCritical,
    open_warnings: openWarnings,
    total_open_conflicts: openCritical + openWarnings,
    resolved_conflicts: resolved,
    needs_attention: openCritical > 0,
  };
}

export async function listRosters(
  supabase: SupabaseClient,
  query: Record<string, unknown>
) {
  let req = supabase
    .from('rosters')
    .select('*')
    .order('year', { ascending: false })
    .order('month', { ascending: false })
    .order('version', { ascending: false });

  if (query.month) req = req.eq('month', Number(query.month));
  if (query.year) req = req.eq('year', Number(query.year));
  if (typeof query.status === 'string' && query.status) {
    req = req.eq('status', query.status);
  }

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch rosters.');

  const rows = data || [];
  const enriched = await Promise.all(
    rows.map(async (r) => ({
      ...r,
      ...(await computeRosterHeaderStats(supabase, r.id)),
    }))
  );
  return enriched;
}

export async function generateRosterForMonth(
  supabase: SupabaseClient,
  userId: string,
  month: number,
  year: number
) {
  const lockKey = `${year}-${month}`;
  if (activeGenerationLocks.has(lockKey)) {
    throw new AppError(
      'Roster generation is already in progress for this month. Please wait.',
      409
    );
  }

  activeGenerationLocks.add(lockKey);
  try {
    // Check if an active draft exists; reuse it. Never silently overwrite a published roster.
    const { data: existingDraft } = await supabase
      .from('rosters')
      .select('*')
      .eq('month', month)
      .eq('year', year)
      .eq('status', 'draft')
      .maybeSingle();

    const { data: existingPublished } = await supabase
      .from('rosters')
      .select('*')
      .eq('month', month)
      .eq('year', year)
      .eq('status', 'published')
      .maybeSingle();

    if (!existingDraft && existingPublished) {
      throw new AppError(
        `A published roster already exists for ${month}/${year}. Use "Create Revision" to generate a draft update.`,
        409
      );
    }

    const ctx = await loadSchedulingContext(supabase, year, month);
    const result = generateMonthlyRoster({
      month,
      year,
      employees: ctx.employees,
      brandProcesses: ctx.brandProcesses,
      assignments: ctx.assignments,
      workingRules: ctx.workingRules,
      availabilities: ctx.availabilities,
      leaves: ctx.leaves,
      holidays: ctx.holidays,
      adjacentEntries: ctx.adjacentEntries,
    });

    let rosterId = existingDraft?.id;
    if (!rosterId) {
      const { data: created, error: cErr } = await supabase
        .from('rosters')
        .insert({
          month,
          year,
          status: 'draft',
          version: 1,
          generated_by: userId,
          generated_at: new Date().toISOString(),
        })
        .select('*')
        .single();
      if (cErr) throw mapSupabaseError(cErr, 'Failed to create draft roster.');
      rosterId = created.id;
    }

    await saveGeneratedSnapshot(supabase, rosterId, result.entries, result.conflicts);

    return {
      rosterId,
      month,
      year,
      status: 'draft',
      totalEmployees: result.metrics.totalEmployees,
      totalDays: result.metrics.totalDays,
      totalRosterEntries: result.metrics.totalRosterEntries,
      coveragePercentage: result.metrics.coveragePercentage,
      staffingFillPercentage: result.metrics.staffingFillPercentage,
      criticalConflicts: result.metrics.criticalConflicts,
      warnings: result.metrics.warnings,
      durationMs: result.metrics.durationMs,
      repairPassesExecuted: result.metrics.repairPassesExecuted,
      boundaryWeekNote: result.boundaryWeekNote,
    };
  } finally {
    activeGenerationLocks.delete(lockKey);
  }
}

export async function regenerateDraftRoster(
  supabase: SupabaseClient,
  rosterId: string,
  preserveManualOverrides: boolean
) {
  const { data: roster, error } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();

  if (error || !roster) throw new AppError('Roster not found.', 404);
  if (roster.status !== 'draft') {
    throw new AppError(
      'Only draft rosters can be regenerated. Create a draft revision from a published roster first.',
      409
    );
  }

  const lockKey = `${roster.year}-${roster.month}`;
  if (activeGenerationLocks.has(lockKey)) {
    throw new AppError('Roster generation is already in progress for this month.', 409);
  }

  activeGenerationLocks.add(lockKey);
  try {
    const [ctx, existingEntries] = await Promise.all([
      loadSchedulingContext(supabase, roster.year, roster.month),
      preserveManualOverrides ? loadRosterEntries(supabase, rosterId) : Promise.resolve([]),
    ]);

    const result = generateMonthlyRoster({
      month: roster.month,
      year: roster.year,
      employees: ctx.employees,
      brandProcesses: ctx.brandProcesses,
      assignments: ctx.assignments,
      workingRules: ctx.workingRules,
      availabilities: ctx.availabilities,
      leaves: ctx.leaves,
      holidays: ctx.holidays,
      adjacentEntries: ctx.adjacentEntries,
      manualOverrides: existingEntries,
      preserveManualOverrides,
    });

    await saveGeneratedSnapshot(supabase, rosterId, result.entries, result.conflicts);

    return {
      rosterId,
      month: roster.month,
      year: roster.year,
      status: 'draft',
      preservedManualOverrides: preserveManualOverrides
        ? existingEntries.filter((e) => e.is_manual_override).length
        : 0,
      ...result.metrics,
      boundaryWeekNote: result.boundaryWeekNote,
    };
  } finally {
    activeGenerationLocks.delete(lockKey);
  }
}

export async function validateExistingRoster(
  supabase: SupabaseClient,
  rosterId: string
) {
  const { data: roster, error } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();

  if (error || !roster) throw new AppError('Roster not found.', 404);

  const [ctx, entries] = await Promise.all([
    loadSchedulingContext(supabase, roster.year, roster.month),
    loadRosterEntries(supabase, rosterId),
  ]);

  const validation = validateRoster({
    days: ctx.days,
    employees: ctx.employees.filter((e) => e.is_active),
    brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
    assignments: ctx.assignments,
    demandMap: ctx.demandMap,
    availabilityMatrix: ctx.availabilityMatrix,
    entries,
    adjacentEntries: ctx.adjacentEntries,
  });

  const reconciliation = await reconcileConflictsInDb(
    supabase,
    rosterId,
    validation.conflicts
  );

  return {
    rosterId,
    coverage: {
      ...validation.coverage,
      byProcessDay: undefined, // keep validation payload compact
    },
    criticalConflicts: validation.criticalCount,
    warnings: validation.warningCount,
    needsAttention: validation.criticalCount > 0,
    boundaryWeekNote: validation.boundaryWeekNote,
    reconciliation,
  };
}

export async function publishRoster(
  supabase: SupabaseClient,
  userId: string,
  rosterId: string,
  acknowledgeWarnings: boolean
) {
  const { data: roster, error } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();

  if (error || !roster) throw new AppError('Roster not found.', 404);
  if (roster.status !== 'draft') {
    throw new AppError('Only draft rosters can be published.', 409);
  }

  // Always run fresh backend validation before publishing
  const validation = await validateExistingRoster(supabase, rosterId);

  if (validation.criticalConflicts > 0) {
    throw new AppError(
      `Cannot publish roster: ${validation.criticalConflicts} critical conflict(s) remain open. Resolve them on the Conflicts page first.`,
      409,
      [
        {
          field: 'criticalConflicts',
          message: `${validation.criticalConflicts} unresolved mandatory constraint violation(s).`,
        },
      ]
    );
  }

  if (validation.warnings > 0 && !acknowledgeWarnings) {
    throw new AppError(
      `This roster has ${validation.warnings} preference warning(s). Acknowledge warnings to proceed with publishing.`,
      409,
      [
        {
          field: 'acknowledgeWarnings',
          message: `${validation.warnings} preference warning(s) require acknowledgement.`,
        },
      ]
    );
  }

  // Archive any previously published roster for this month/year
  await supabase
    .from('rosters')
    .update({ status: 'archived' })
    .eq('month', roster.month)
    .eq('year', roster.year)
    .eq('status', 'published');

  const { data: published, error: pErr } = await supabase
    .from('rosters')
    .update({
      status: 'published',
      published_at: new Date().toISOString(),
      published_by: userId,
    })
    .eq('id', rosterId)
    .select('*')
    .single();

  if (pErr) throw mapSupabaseError(pErr, 'Failed to publish roster.');

  return {
    ...published,
    criticalConflicts: 0,
    warnings: validation.warnings,
    needs_attention: false,
  };
}

export async function revisePublishedRoster(
  supabase: SupabaseClient,
  userId: string,
  rosterId: string
) {
  const { data: source, error } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();

  if (error || !source) throw new AppError('Roster not found.', 404);
  if (source.status !== 'published') {
    throw new AppError('Only published rosters can spawn a draft revision.', 409);
  }

  // Return existing draft if already created
  const { data: existingDraft } = await supabase
    .from('rosters')
    .select('*')
    .eq('month', source.month)
    .eq('year', source.year)
    .eq('status', 'draft')
    .maybeSingle();

  if (existingDraft) {
    throw new AppError(
      `A draft revision (v${existingDraft.version}) already exists for ${source.month}/${source.year}. Open that draft instead.`,
      409
    );
  }

  const [entries, ctx] = await Promise.all([
    loadRosterEntries(supabase, source.id),
    loadSchedulingContext(supabase, source.year, source.month),
  ]);

  const { data: newDraft, error: cErr } = await supabase
    .from('rosters')
    .insert({
      month: source.month,
      year: source.year,
      status: 'draft',
      version: (source.version || 1) + 1,
      parent_roster_id: source.id,
      generated_by: userId,
      generated_at: new Date().toISOString(),
      notes: `Draft revision created from published v${source.version || 1}`,
    })
    .select('*')
    .single();

  if (cErr) throw mapSupabaseError(cErr, 'Failed to create draft revision.');

  // Clone entries with fresh UUIDs and revalidate against current master data
  const clonedEntries: GeneratedRosterEntry[] = entries.map((e) => ({
    ...e,
    id: crypto.randomUUID(),
    allocations: e.allocations.map((a) => ({ ...a })),
  }));

  const validation = validateRoster({
    days: ctx.days,
    employees: ctx.employees.filter((e) => e.is_active),
    brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
    assignments: ctx.assignments,
    demandMap: ctx.demandMap,
    availabilityMatrix: ctx.availabilityMatrix,
    entries: clonedEntries,
    adjacentEntries: ctx.adjacentEntries,
  });

  await saveGeneratedSnapshot(supabase, newDraft.id, clonedEntries, validation.conflicts);

  return {
    ...newDraft,
    open_critical_conflicts: validation.criticalCount,
    open_warnings: validation.warningCount,
    needs_attention: validation.criticalCount > 0,
  };
}

export async function getRosterDetail(supabase: SupabaseClient, rosterId: string) {
  const { data: roster, error } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();

  if (error || !roster) throw new AppError('Roster not found.', 404);

  const [ctx, entries, stats, openConflictsRes] = await Promise.all([
    loadSchedulingContext(supabase, roster.year, roster.month),
    loadRosterEntries(supabase, rosterId),
    computeRosterHeaderStats(supabase, rosterId),
    supabase
      .from('conflicts')
      .select('id, conflict_date, conflict_type, severity, employee_id, brand_process_id, affected_brand_id, affected_process_id, title, shortage, status')
      .eq('roster_id', rosterId)
      .eq('status', 'open'),
  ]);

  const validation = validateRoster({
    days: ctx.days,
    employees: ctx.employees.filter((e) => e.is_active),
    brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
    assignments: ctx.assignments,
    demandMap: ctx.demandMap,
    availabilityMatrix: ctx.availabilityMatrix,
    entries,
    adjacentEntries: ctx.adjacentEntries,
  });

  return {
    roster: { ...roster, ...stats },
    days: ctx.days,
    pods: ctx.pods,
    employees: ctx.employees.filter((e) => e.is_active),
    brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
    assignments: ctx.assignments.filter((a) => a.is_active),
    entries,
    openConflicts: openConflictsRes.data || [],
    coverage: validation.coverage,
    summary: {
      totalEmployees: ctx.employees.filter((e) => e.is_active).length,
      totalDays: ctx.days.length,
      totalRosterEntries: entries.length,
      requiredProcessDays: validation.coverage.totalRequiredProcessDays,
      coveredProcessDays: validation.coverage.coveredProcessDays,
      coveragePercentage: validation.coverage.processDayCoveragePercent,
      staffingFillPercentage: validation.coverage.staffingFillPercent,
      criticalConflicts: stats.open_critical_conflicts,
      warnings: stats.open_warnings,
      resolvedConflicts: stats.resolved_conflicts,
      needsAttention: stats.needs_attention,
      boundaryWeekNote: validation.boundaryWeekNote,
    },
  };
}

export async function getRosterEntryDetail(
  supabase: SupabaseClient,
  rosterId: string,
  entryId: string
) {
  const { data: entry, error } = await supabase
    .from('roster_entries')
    .select('*')
    .eq('id', entryId)
    .eq('roster_id', rosterId)
    .single();

  if (error || !entry) throw new AppError('Roster entry not found.', 404);

  const { data: roster } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();
  if (!roster) throw new AppError('Roster not found.', 404);

  const [ctx, { data: allocRows }, { data: conflicts }] = await Promise.all([
    loadSchedulingContext(supabase, roster.year, roster.month),
    supabase.from('roster_allocations').select('*').eq('roster_entry_id', entryId),
    supabase
      .from('conflicts')
      .select('*')
      .eq('roster_id', rosterId)
      .eq('conflict_date', entry.roster_date)
      .eq('status', 'open'),
  ]);

  const emp = ctx.employees.find((e) => e.id === entry.employee_id) || null;
  const avail = getEmployeeDayAvailability(
    ctx.availabilityMatrix,
    entry.employee_id,
    entry.roster_date
  );
  const eligibleAssignments = ctx.assignments
    .filter(
      (a) =>
        a.employee_id === entry.employee_id &&
        isAssignmentEffectiveOnDate(a, entry.roster_date)
    )
    .map((a) => {
      const bp = ctx.brandProcesses.find((x) => x.id === a.brand_process_id);
      const demand = ctx.demandMap.get(a.brand_process_id)?.get(entry.roster_date);
      return {
        ...a,
        brand_name: bp?.brand_name || '',
        process_name: bp?.process_name || '',
        process_code: bp?.process_code || '',
        is_operating: demand?.isOperating ?? false,
      };
    });

  const allocations = (allocRows || []).map((a) => {
    const bp = ctx.brandProcesses.find((x) => x.id === a.brand_process_id);
    return {
      ...a,
      brand_name: bp?.brand_name || '',
      process_name: bp?.process_name || '',
      process_code: bp?.process_code || '',
    };
  });

  const empBpIds = new Set(eligibleAssignments.map((a) => a.brand_process_id));
  const relatedConflicts = (conflicts || []).filter(
    (c) =>
      c.employee_id === entry.employee_id ||
      (c.brand_process_id && empBpIds.has(c.brand_process_id))
  );

  return {
    entry: { ...entry, allocations },
    employee: emp,
    rosterStatus: roster.status,
    availability: avail,
    eligibleAssignments,
    relatedConflicts,
  };
}

export async function previewOrApplyEntryEdit(
  supabase: SupabaseClient,
  rosterId: string,
  entryId: string,
  payload: {
    work_status: RosterWorkStatus;
    notes?: string | null;
    allocations?: GeneratedAllocation[];
    expected_updated_at?: string;
    acknowledge_impact?: boolean;
  },
  apply: boolean
) {
  const { data: roster, error: rErr } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();
  if (rErr || !roster) throw new AppError('Roster not found.', 404);
  if (apply && roster.status !== 'draft') {
    throw new AppError(
      'Published rosters are read-only. Create a draft revision to make edits.',
      409
    );
  }

  const [ctx, entries] = await Promise.all([
    loadSchedulingContext(supabase, roster.year, roster.month),
    loadRosterEntries(supabase, rosterId),
  ]);

  const target = entries.find((e) => e.id === entryId);
  if (!target) throw new AppError('Roster entry not found.', 404);

  if (
    apply &&
    payload.expected_updated_at &&
    target.updated_at &&
    payload.expected_updated_at !== target.updated_at
  ) {
    throw new AppError(
      'This roster entry was modified by another request. Refresh and try again.',
      409
    );
  }

  const avail = getEmployeeDayAvailability(
    ctx.availabilityMatrix,
    target.employee_id,
    target.roster_date
  );

  // Hard block: never silently override mandatory unavailability or approved leave/comp-off
  if (avail.status !== 'AVAILABLE' && payload.work_status === 'WORKING') {
    const label =
      avail.status === 'COMP_OFF'
        ? 'approved comp-off'
        : avail.status === 'LEAVE'
          ? 'approved leave'
          : 'mandatory unavailability';
    throw new AppError(
      `Cannot mark employee WORKING on ${target.roster_date} due to ${label}${avail.reason ? ` (${avail.reason})` : ''}.`,
      400
    );
  }

  const nextAllocations: GeneratedAllocation[] =
    payload.work_status === 'WORKING' ? payload.allocations ?? target.allocations : [];

  // Validate allocations when WORKING
  if (payload.work_status === 'WORKING' && nextAllocations.length > 0) {
    let totalPct = 0;
    const seenBp = new Set<string>();
    for (const a of nextAllocations) {
      if (seenBp.has(a.brand_process_id)) {
        throw new AppError('Duplicate brand-process allocation on the same day.', 400);
      }
      seenBp.add(a.brand_process_id);
      totalPct += a.allocation_percentage;

      const eligible = ctx.assignments.find(
        (asgn) =>
          asgn.employee_id === target.employee_id &&
          asgn.brand_process_id === a.brand_process_id &&
          isAssignmentEffectiveOnDate(asgn, target.roster_date)
      );
      if (!eligible) {
        throw new AppError(
          'Cannot allocate employee to a brand-process without an active effective assignment.',
          400
        );
      }
      const shiftCheck = resolveAndValidateShift(
        a.shift_start,
        a.shift_end,
        DEFAULT_SHIFT_START,
        DEFAULT_SHIFT_END
      );
      if (!shiftCheck.valid) {
        throw new AppError(shiftCheck.error || 'Invalid shift window.', 400);
      }
    }
    if (totalPct > MAX_EMPLOYEE_CAPACITY) {
      throw new AppError(
        `Total allocation (${totalPct}%) exceeds 100% working capacity.`,
        400
      );
    }
  }

  // Run before/after validation for impact preview
  const beforeValidation = validateRoster({
    days: ctx.days,
    employees: ctx.employees.filter((e) => e.is_active),
    brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
    assignments: ctx.assignments,
    demandMap: ctx.demandMap,
    availabilityMatrix: ctx.availabilityMatrix,
    entries,
    adjacentEntries: ctx.adjacentEntries,
  });

  const nextEntries = entries.map((e) =>
    e.id === entryId
      ? {
          ...e,
          work_status: payload.work_status,
          notes: payload.notes !== undefined ? payload.notes : e.notes,
          is_manual_override: true,
          allocations: nextAllocations,
        }
      : e
  );

  const afterValidation = validateRoster({
    days: ctx.days,
    employees: ctx.employees.filter((e) => e.is_active),
    brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
    assignments: ctx.assignments,
    demandMap: ctx.demandMap,
    availabilityMatrix: ctx.availabilityMatrix,
    entries: nextEntries,
    adjacentEntries: ctx.adjacentEntries,
  });

  const beforeCritKeys = new Set(
    beforeValidation.conflicts
      .filter((c) => c.severity === 'critical')
      .map((c) => c.conflict_key)
  );
  const afterCritKeys = new Set(
    afterValidation.conflicts
      .filter((c) => c.severity === 'critical')
      .map((c) => c.conflict_key)
  );

  const newCriticalConflicts = afterValidation.conflicts.filter(
    (c) => c.severity === 'critical' && !beforeCritKeys.has(c.conflict_key)
  );
  const resolvedConflicts = beforeValidation.conflicts.filter(
    (c) => c.severity === 'critical' && !afterCritKeys.has(c.conflict_key)
  );

  const affectedBpIds = new Set([
    ...target.allocations.map((a) => a.brand_process_id),
    ...nextAllocations.map((a) => a.brand_process_id),
  ]);
  const affectedProcesses = Array.from(affectedBpIds)
    .map((bpId) => ctx.brandProcesses.find((bp) => bp.id === bpId))
    .filter((bp): bp is SchedBrandProcess => Boolean(bp))
    .map((bp) => ({
      brandProcessId: bp.id,
      brandName: bp.brand_name,
      processName: bp.process_name,
    }));

  const impact = {
    previousStatus: target.work_status,
    newStatus: payload.work_status,
    affectedProcesses,
    newCriticalConflicts,
    resolvedConflicts,
    coverageBefore: beforeValidation.coverage.processDayCoveragePercent,
    coverageAfter: afterValidation.coverage.processDayCoveragePercent,
  };

  if (!apply) {
    return impact;
  }

  // Persist manual entry edit + allocations + reconcile conflicts
  const { data: updatedEntry, error: uErr } = await supabase
    .from('roster_entries')
    .update({
      work_status: payload.work_status,
      notes: payload.notes !== undefined ? payload.notes : target.notes,
      is_manual_override: true,
    })
    .eq('id', entryId)
    .select('*')
    .single();
  if (uErr) throw mapSupabaseError(uErr, 'Failed to update roster entry.');

  await supabase.from('roster_allocations').delete().eq('roster_entry_id', entryId);

  if (nextAllocations.length > 0) {
    const { error: iErr } = await supabase.from('roster_allocations').insert(
      nextAllocations.map((a) => ({
        roster_entry_id: entryId,
        employee_assignment_id: a.employee_assignment_id || null,
        brand_process_id: a.brand_process_id,
        allocation_percentage: a.allocation_percentage,
        shift_start: a.shift_start || null,
        shift_end: a.shift_end || null,
      }))
    );
    if (iErr) throw mapSupabaseError(iErr, 'Failed to save roster allocations.');
  }

  await reconcileConflictsInDb(supabase, rosterId, afterValidation.conflicts);

  return {
    entry: { ...updatedEntry, allocations: nextAllocations },
    impact,
    criticalConflicts: afterValidation.criticalCount,
    warnings: afterValidation.warningCount,
    coveragePercentage: afterValidation.coverage.processDayCoveragePercent,
  };
}

export async function listRosterConflicts(
  supabase: SupabaseClient,
  rosterId: string,
  query: Record<string, unknown>
) {
  let req = supabase
    .from('conflicts')
    .select(
      `*,
      employee:employees(id, employee_code, full_name, pod_id, pod:pods!employees_pod_id_fkey(id, name)),
      brand:brands!conflicts_affected_brand_id_fkey(id, brand_code, name),
      process:processes!conflicts_affected_process_id_fkey(id, process_code, name)`
    )
    .eq('roster_id', rosterId)
    .order('conflict_date', { ascending: true })
    .order('severity', { ascending: true });

  if (typeof query.severity === 'string' && query.severity) {
    req = req.eq('severity', query.severity);
  }
  if (typeof query.status === 'string' && query.status) {
    req = req.eq('status', query.status);
  }
  if (typeof query.conflict_type === 'string' && query.conflict_type) {
    req = req.eq('conflict_type', query.conflict_type);
  }
  if (typeof query.brand_id === 'string' && query.brand_id) {
    req = req.eq('affected_brand_id', query.brand_id);
  }
  if (typeof query.process_id === 'string' && query.process_id) {
    req = req.eq('affected_process_id', query.process_id);
  }
  if (typeof query.employee_id === 'string' && query.employee_id) {
    req = req.eq('employee_id', query.employee_id);
  }
  if (typeof query.date === 'string' && query.date) {
    req = req.eq('conflict_date', query.date);
  }

  const { data, error } = await req;
  if (error) throw mapSupabaseError(error, 'Failed to fetch conflicts.');

  let items = data || [];
  if (typeof query.pod_id === 'string' && query.pod_id) {
    items = items.filter((c) => {
      const emp = Array.isArray(c.employee) ? c.employee[0] : c.employee;
      return emp?.pod_id === query.pod_id;
    });
  }

  return items;
}

export async function getConflictDetailAndRecommendations(
  supabase: SupabaseClient,
  conflictId: string
) {
  const { data: conflict, error } = await supabase
    .from('conflicts')
    .select(
      `*,
      roster:rosters(id, month, year, status),
      employee:employees(id, employee_code, full_name, pod_id, pod:pods!employees_pod_id_fkey(id, name)),
      brand:brands!conflicts_affected_brand_id_fkey(id, brand_code, name),
      process:processes!conflicts_affected_process_id_fkey(id, process_code, name)`
    )
    .eq('id', conflictId)
    .single();

  if (error || !conflict) throw new AppError('Conflict not found.', 404);

  const rosterObj = Array.isArray(conflict.roster)
    ? conflict.roster[0]
    : conflict.roster;

  let recommendations: ReturnType<typeof getBackupRecommendations> = [];
  if (rosterObj && conflict.brand_process_id) {
    const [ctx, entries] = await Promise.all([
      loadSchedulingContext(supabase, rosterObj.year, rosterObj.month),
      loadRosterEntries(supabase, rosterObj.id),
    ]);

    recommendations = getBackupRecommendations({
      targetDate: conflict.conflict_date,
      targetBrandProcessId: conflict.brand_process_id,
      days: ctx.days,
      employees: ctx.employees.filter((e) => e.is_active),
      brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
      assignments: ctx.assignments,
      demandMap: ctx.demandMap,
      availabilityMatrix: ctx.availabilityMatrix,
      entries,
      adjacentEntries: ctx.adjacentEntries,
      maxResults: 3,
    });
  }

  return { conflict, recommendations };
}

export async function applyConflictRecommendation(
  supabase: SupabaseClient,
  conflictId: string,
  employeeId: string
) {
  const { conflict, recommendations } = await getConflictDetailAndRecommendations(
    supabase,
    conflictId
  );

  const rosterObj = Array.isArray(conflict.roster)
    ? conflict.roster[0]
    : conflict.roster;
  if (!rosterObj) throw new AppError('Associated roster not found.', 404);
  if (rosterObj.status !== 'draft') {
    throw new AppError(
      'Cannot apply recommendations to a published roster. Create a draft revision first.',
      409
    );
  }

  const chosen = recommendations.find((r) => r.employeeId === employeeId);
  if (!chosen) {
    throw new AppError(
      'Selected employee is no longer an eligible backup recommendation for this conflict.',
      400
    );
  }

  // Locate target roster entry for employee on conflict_date
  const { data: entry, error: eErr } = await supabase
    .from('roster_entries')
    .select('*')
    .eq('roster_id', rosterObj.id)
    .eq('employee_id', employeeId)
    .eq('roster_date', conflict.conflict_date)
    .single();
  if (eErr || !entry) {
    throw new AppError('Roster entry for recommended employee not found.', 404);
  }

  const { data: existingAllocs } = await supabase
    .from('roster_allocations')
    .select('*')
    .eq('roster_entry_id', entry.id);

  const nextAllocs: GeneratedAllocation[] = [
    ...(existingAllocs || []).map((a) => ({
      employee_assignment_id: a.employee_assignment_id,
      brand_process_id: a.brand_process_id,
      allocation_percentage: a.allocation_percentage,
      shift_start: a.shift_start ? String(a.shift_start).slice(0, 5) : null,
      shift_end: a.shift_end ? String(a.shift_end).slice(0, 5) : null,
    })),
    {
      employee_assignment_id: chosen.assignmentId,
      brand_process_id: conflict.brand_process_id,
      allocation_percentage: chosen.proposedAllocation,
      shift_start: chosen.shiftStart,
      shift_end: chosen.shiftEnd,
    },
  ];

  const editResult = await previewOrApplyEntryEdit(
    supabase,
    rosterObj.id,
    entry.id,
    {
      work_status: 'WORKING',
      notes: `Assigned as backup to resolve ${conflict.title || conflict.conflict_type}`,
      allocations: nextAllocs,
      acknowledge_impact: true,
    },
    true
  );

  return {
    appliedEmployee: chosen,
    result: editResult,
  };
}

/**
 * Post-generation change hook called after mutating leaves, availability,
 * assignments, working rules, holidays, or employee status.
 *
 * - Draft rosters: syncs forced mandatory leave/comp-off/unavailability entries
 *   (clearing invalid working allocations while preserving unrelated manual edits)
 *   and reconciles conflicts.
 * - Published rosters: NEVER silently mutates historical/published entries; only
 *   reconciles conflicts so the UI flags the roster as "Needs attention".
 */
export async function revalidateAffectedRosters(
  supabase: SupabaseClient,
  affectedRange?: { startDate?: string | null; endDate?: string | null }
): Promise<void> {
  try {
    const { data: rosters, error } = await supabase
      .from('rosters')
      .select('id, month, year, status')
      .in('status', ['draft', 'published']);

    if (error || !rosters || rosters.length === 0) return;

    for (const r of rosters) {
      const mStart = formatDateOnly(r.year, r.month, 1);
      const mEnd = formatDateOnly(r.year, r.month, getDaysInMonth(r.year, r.month));

      if (affectedRange?.startDate && affectedRange.startDate > mEnd) continue;
      if (affectedRange?.endDate && affectedRange.endDate < mStart) continue;

      const [ctx, entries] = await Promise.all([
        loadSchedulingContext(supabase, r.year, r.month),
        loadRosterEntries(supabase, r.id),
      ]);
      if (entries.length === 0) continue;

      // For draft rosters, enforce newly added mandatory leave/comp-off/unavailability
      if (r.status === 'draft') {
        const entryUpdates: Array<{
          id: string;
          work_status: RosterWorkStatus;
          notes: string;
        }> = [];
        for (const entry of entries) {
          const avail = getEmployeeDayAvailability(
            ctx.availabilityMatrix,
            entry.employee_id,
            entry.roster_date
          );
          if (avail.status !== 'AVAILABLE') {
            const forcedStatus: RosterWorkStatus =
              avail.status === 'COMP_OFF'
                ? 'COMP_OFF'
                : avail.status === 'LEAVE'
                  ? 'LEAVE'
                  : 'UNAVAILABLE';
            if (entry.work_status !== forcedStatus || entry.allocations.length > 0) {
              entryUpdates.push({
                id: entry.id,
                work_status: forcedStatus,
                notes: avail.reason || `Auto-updated (${forcedStatus})`,
              });
              entry.work_status = forcedStatus;
              entry.notes = avail.reason || `Auto-updated (${forcedStatus})`;
              entry.allocations = [];
            }
          }
          // Strip allocations whose effective assignment was removed/expired
          if (entry.work_status === 'WORKING' && entry.allocations.length > 0) {
            const validAllocs = entry.allocations.filter((a) =>
              ctx.assignments.some(
                (asgn) =>
                  asgn.employee_id === entry.employee_id &&
                  asgn.brand_process_id === a.brand_process_id &&
                  isAssignmentEffectiveOnDate(asgn, entry.roster_date)
              )
            );
            if (validAllocs.length !== entry.allocations.length) {
              await supabase
                .from('roster_allocations')
                .delete()
                .eq('roster_entry_id', entry.id);
              if (validAllocs.length > 0) {
                await supabase.from('roster_allocations').insert(
                  validAllocs.map((a) => ({
                    roster_entry_id: entry.id,
                    employee_assignment_id: a.employee_assignment_id || null,
                    brand_process_id: a.brand_process_id,
                    allocation_percentage: a.allocation_percentage,
                    shift_start: a.shift_start || null,
                    shift_end: a.shift_end || null,
                  }))
                );
              }
              entry.allocations = validAllocs;
            }
          }
        }

        for (const u of entryUpdates) {
          await supabase
            .from('roster_entries')
            .update({ work_status: u.work_status, notes: u.notes })
            .eq('id', u.id);
          await supabase
            .from('roster_allocations')
            .delete()
            .eq('roster_entry_id', u.id);
        }
      }

      const validation = validateRoster({
        days: ctx.days,
        employees: ctx.employees.filter((e) => e.is_active),
        brandProcesses: ctx.brandProcesses.filter((bp) => bp.is_active),
        assignments: ctx.assignments,
        demandMap: ctx.demandMap,
        availabilityMatrix: ctx.availabilityMatrix,
        entries,
        adjacentEntries: ctx.adjacentEntries,
      });

      await reconcileConflictsInDb(supabase, r.id, validation.conflicts);
    }
  } catch (err) {
    // Non-fatal: Phase 1 CRUD must never fail if Phase 2 migration hasn't been applied yet
    console.warn('Post-change roster revalidation skipped:', err instanceof Error ? err.message : err);
  }
}

export async function getRosterReports(
  supabase: SupabaseClient,
  rosterId: string,
  query: Record<string, unknown>
) {
  const { data: roster, error } = await supabase
    .from('rosters')
    .select('*')
    .eq('id', rosterId)
    .single();
  if (error || !roster) throw new AppError('Roster not found.', 404);

  const brandId = typeof query.brand_id === 'string' && query.brand_id ? query.brand_id : undefined;
  const processId = typeof query.process_id === 'string' && query.process_id ? query.process_id : undefined;
  const refDate =
    typeof query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
      ? query.date
      : formatDateOnly(roster.year, roster.month, 1);

  const [ctx, entries, conflictsRes] = await Promise.all([
    loadSchedulingContext(supabase, roster.year, roster.month),
    loadRosterEntries(supabase, rosterId),
    supabase
      .from('conflicts')
      .select(
        `id, conflict_key, conflict_date, conflict_type, severity, status,
        affected_brand_id, affected_process_id, title, description, shortage,
        brand:brands!conflicts_affected_brand_id_fkey(id, name),
        process:processes!conflicts_affected_process_id_fkey(id, name, process_code)`
      )
      .eq('roster_id', rosterId),
  ]);

  if (conflictsRes.error) {
    throw mapSupabaseError(conflictsRes.error, 'Failed to load conflicts for report.');
  }

  const activeEmps = ctx.employees.filter((e) => e.is_active);
  const activeBps = ctx.brandProcesses.filter((bp) => bp.is_active);

  const validation = validateRoster({
    days: ctx.days,
    employees: activeEmps,
    brandProcesses: activeBps,
    assignments: ctx.assignments,
    demandMap: ctx.demandMap,
    availabilityMatrix: ctx.availabilityMatrix,
    entries,
    adjacentEntries: ctx.adjacentEntries,
  });

  const normalizedConflicts: ConflictRecordLike[] = (conflictsRes.data || []).map((c) => {
    const brandObj = Array.isArray(c.brand) ? c.brand[0] : c.brand;
    const procObj = Array.isArray(c.process) ? c.process[0] : c.process;
    return {
      id: c.id,
      conflict_key: c.conflict_key,
      conflict_date: c.conflict_date,
      conflict_type: c.conflict_type,
      severity: c.severity as 'critical' | 'warning',
      status: c.status as 'open' | 'resolved',
      affected_brand_id: c.affected_brand_id,
      affected_process_id: c.affected_process_id,
      title: c.title,
      description: c.description,
      shortage: c.shortage,
      brand: brandObj || null,
      process: procObj || null,
    };
  });

  return {
    roster,
    referenceDate: refDate,
    totalDaysInMonth: ctx.days.length,
    employeeSummary: buildEmployeeMonthlySummary(activeEmps, entries),
    brandProcessCoverage: buildBrandProcessCoverageReport(
      activeBps,
      validation.coverage,
      { brandId, processId }
    ),
    conflictSummary: buildConflictSummaryReport(normalizedConflicts),
    podAvailability: buildPodAvailabilityRows(ctx.pods, activeEmps, entries, refDate),
    overallCoverage: {
      totalRequiredProcessDays: validation.coverage.totalRequiredProcessDays,
      coveredProcessDays: validation.coverage.coveredProcessDays,
      understaffedProcessDays: validation.coverage.understaffedProcessDays,
      uncoveredProcessDays: validation.coverage.uncoveredProcessDays,
      totalRequiredPositions: validation.coverage.totalRequiredPositions,
      filledPositions: validation.coverage.filledPositions,
      processDayCoveragePercent: validation.coverage.processDayCoveragePercent,
      staffingFillPercent: validation.coverage.staffingFillPercent,
    },
    brands: Array.from(
      new Map(activeBps.map((bp) => [bp.brand_id, { id: bp.brand_id, name: bp.brand_name }])).values()
    ).sort((a, b) => a.name.localeCompare(b.name)),
    processes: Array.from(
      new Map(activeBps.map((bp) => [bp.process_id, { id: bp.process_id, name: bp.process_name, code: bp.process_code }])).values()
    ).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export async function getCurrentMonthRosterSummary(
  supabase: SupabaseClient,
  year: number,
  month: number,
  referenceDate: string
) {
  try {
    const { data: rosters } = await supabase
      .from('rosters')
      .select('id, month, year, status, version, generated_at, published_at')
      .eq('month', month)
      .eq('year', year)
      .in('status', ['draft', 'published']);
    if (!rosters || rosters.length === 0) return null;

    const chosen = rosters.find((r) => r.status === 'published') || rosters[0];
    const [stats, ctx, entries, alertsRes] = await Promise.all([
      computeRosterHeaderStats(supabase, chosen.id),
      loadSchedulingContext(supabase, year, month),
      loadRosterEntries(supabase, chosen.id),
      supabase
        .from('conflicts')
        .select(
          `id, conflict_date, conflict_type, severity, title, description, shortage, employee_id,
          brand:brands!conflicts_affected_brand_id_fkey(id, name),
          process:processes!conflicts_affected_process_id_fkey(id, name, process_code)`
        )
        .eq('roster_id', chosen.id)
        .eq('status', 'open')
        .order('severity', { ascending: true })
        .order('conflict_date', { ascending: true })
        .limit(8),
    ]);

    const activeEmps = ctx.employees.filter((e) => e.is_active);
    const activeBps = ctx.brandProcesses.filter((bp) => bp.is_active);

    const validation = validateRoster({
      days: ctx.days,
      employees: activeEmps,
      brandProcesses: activeBps,
      assignments: ctx.assignments,
      demandMap: ctx.demandMap,
      availabilityMatrix: ctx.availabilityMatrix,
      entries,
      adjacentEntries: ctx.adjacentEntries,
    });

    // If referenceDate falls outside the chosen month, default snapshot day to day 1 of that month
    const mStart = formatDateOnly(year, month, 1);
    const mEnd = formatDateOnly(year, month, getDaysInMonth(year, month));
    const effRefDate =
      referenceDate >= mStart && referenceDate <= mEnd ? referenceDate : mStart;

    const refEntries = entries.filter((e) => e.roster_date === effRefDate);
    const podAvailability = buildPodAvailabilityRows(ctx.pods, activeEmps, entries, effRefDate);

    // Count open critical conflicts per pod (by affected employee's pod when available)
    const empPod = new Map(activeEmps.map((e) => [e.id, e.pod_id]));
    const podConflicts = new Map<string, number>();
    for (const c of alertsRes.data || []) {
      if (c.employee_id) {
        const pid = empPod.get(c.employee_id);
        if (pid) podConflicts.set(pid, (podConflicts.get(pid) || 0) + 1);
      }
    }

    const coverageAlerts = (alertsRes.data || []).slice(0, 6).map((c) => {
      const b = Array.isArray(c.brand) ? c.brand[0] : c.brand;
      const p = Array.isArray(c.process) ? c.process[0] : c.process;
      return {
        id: c.id,
        conflict_date: c.conflict_date,
        conflict_type: c.conflict_type,
        severity: c.severity as 'critical' | 'warning',
        title: c.title || c.conflict_type,
        shortage: c.shortage,
        brand_name: b?.name || null,
        process_name: p?.name || null,
      };
    });

    return {
      roster_id: chosen.id,
      month: chosen.month,
      year: chosen.year,
      status: chosen.status,
      version: chosen.version,
      needs_attention: stats.needs_attention,
      working_count: refEntries.filter((e) => e.work_status === 'WORKING').length,
      leave_count: refEntries.filter(
        (e) => e.work_status === 'LEAVE' || e.work_status === 'COMP_OFF'
      ).length,
      weekly_off_count: refEntries.filter((e) => e.work_status === 'WEEKLY_OFF').length,
      coverage_percentage: validation.coverage.processDayCoveragePercent,
      staffing_fill_percentage: validation.coverage.staffingFillPercent,
      open_critical_conflicts: stats.open_critical_conflicts,
      open_warnings: stats.open_warnings,
      reference_date: effRefDate,
      pod_availability: podAvailability.map((pa) => ({
        ...pa,
        conflict_count: podConflicts.get(pa.podId) || 0,
      })),
      coverage_alerts: coverageAlerts,
    };
  } catch {
    return null;
  }
}
