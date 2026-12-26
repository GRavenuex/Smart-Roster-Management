import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { downloadCsv } from '@/utils/csvExport';
import {
  generateRoster,
  getRosterDetail,
  listRosters,
  publishRoster,
  regenerateRoster,
  reviseRoster,
  validateRoster,
} from '@/services/rosterService';
import { listBrands } from '@/services/brandService';
import { listProcesses } from '@/services/processService';
import { useToast } from '@/context/ToastContext';
import type {
  Brand,
  ProcessType,
  RosterDetailPayload,
  RosterEntryItem,
  RosterHeader,
  RosterWorkStatus,
} from '@/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/utils/cn';
import {
  COVERAGE_META,
  MONTH_OPTIONS,
  STATUS_META,
  YEAR_OPTIONS,
  formatMonthYear,
} from './rosterConstants';
import { RosterEntryEditModal } from './RosterEntryEditModal';

type ViewMode = 'company' | 'pod' | 'brand' | 'process' | 'employee';

export function MonthlyRosterPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialMonth = Number(searchParams.get('month')) || 1;
  const initialYear = Number(searchParams.get('year')) || 2027;

  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);
  const [view, setView] = useState<ViewMode>(
    (searchParams.get('view') as ViewMode) || 'company'
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rosterHeader, setRosterHeader] = useState<RosterHeader | null>(null);
  const [detail, setDetail] = useState<RosterDetailPayload | null>(null);

  const [allBrands, setAllBrands] = useState<Brand[]>([]);
  const [allProcesses, setAllProcesses] = useState<ProcessType[]>([]);

  // Action states
  const [generating, setGenerating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [revising, setRevising] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [preserveManual, setPreserveManual] = useState(true);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [podFilter, setPodFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [processFilter, setProcessFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // View-specific selections
  const [selectedPodId, setSelectedPodId] = useState('');
  const [selectedBrandId, setSelectedBrandId] = useState('');
  const [selectedProcessId, setSelectedProcessId] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');

  // Cell editor
  const [editEntryId, setEditEntryId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([listBrands({ limit: 200 }), listProcesses()])
      .then(([bRes, pList]) => {
        setAllBrands(bRes.items);
        setAllProcesses(pList);
      })
      .catch(() => {});
  }, []);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listRosters({ month, year });
      // Prefer active draft over published when editing/reviewing; else published
      const chosen =
        list.find((r) => r.status === 'draft') ||
        list.find((r) => r.status === 'published') ||
        null;

      if (!chosen) {
        setRosterHeader(null);
        setDetail(null);
        return;
      }

      const full = await getRosterDetail(chosen.id);
      setRosterHeader(full.roster);
      setDetail(full);

      if (full.pods.length > 0) {
        setSelectedPodId((prev) =>
          full.pods.some((p) => p.id === prev) ? prev : full.pods[0].id
        );
      }
      if (full.brandProcesses.length > 0) {
        const distinctBrandIds = Array.from(
          new Set(full.brandProcesses.map((bp) => bp.brand_id))
        );
        setSelectedBrandId((prev) =>
          distinctBrandIds.includes(prev) ? prev : distinctBrandIds[0]
        );
        const distinctProcIds = Array.from(
          new Set(full.brandProcesses.map((bp) => bp.process_id))
        );
        setSelectedProcessId((prev) =>
          distinctProcIds.includes(prev) ? prev : distinctProcIds[0]
        );
      }
      if (full.employees.length > 0) {
        setSelectedEmployeeId((prev) =>
          full.employees.some((e) => e.id === prev) ? prev : full.employees[0].id
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monthly roster.');
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    const next = new URLSearchParams();
    next.set('month', String(month));
    next.set('year', String(year));
    next.set('view', view);
    setSearchParams(next, { replace: true });
  }, [month, year, view, setSearchParams]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await generateRoster(month, year);
      toast.success(
        `Roster generated for ${formatMonthYear(month, year)}`,
        `${res.totalRosterEntries} entries · ${res.coveragePercentage ?? 0}% coverage · ${res.criticalConflicts} critical conflict(s) (${res.durationMs} ms)`
      );
      await loadRoster();
    } catch (err) {
      toast.error(
        'Generation failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerate = async () => {
    if (!rosterHeader) return;
    setGenerating(true);
    try {
      const res = await regenerateRoster(rosterHeader.id, preserveManual);
      setRegenOpen(false);
      toast.success(
        'Draft regenerated',
        `Preserved ${res.preservedManualOverrides} manual override(s) · ${res.criticalConflicts} critical conflict(s)`
      );
      await loadRoster();
    } catch (err) {
      toast.error(
        'Regeneration failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleValidate = async () => {
    if (!rosterHeader) return;
    setValidating(true);
    try {
      const res = await validateRoster(rosterHeader.id);
      if (res.criticalConflicts === 0) {
        toast.success(
          'Validation passed',
          res.warnings > 0
            ? `0 critical conflicts, ${res.warnings} preference warning(s).`
            : 'All mandatory constraints and preferences satisfied.'
        );
      } else {
        toast.info(
          'Validation completed',
          `${res.criticalConflicts} critical conflict(s) and ${res.warnings} warning(s) found.`
        );
      }
      await loadRoster();
    } catch (err) {
      toast.error(
        'Validation failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setValidating(false);
    }
  };

  const handlePublish = async (acknowledgeWarnings = false) => {
    if (!rosterHeader) return;
    setPublishing(true);
    try {
      await publishRoster(rosterHeader.id, acknowledgeWarnings);
      setPublishDialogOpen(false);
      toast.success(
        'Roster published',
        `${formatMonthYear(month, year)} is now published and read-only.`
      );
      await loadRoster();
    } catch (err) {
      toast.error(
        'Cannot publish roster',
        err instanceof Error ? err.message : 'Resolve critical conflicts first.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleRevise = async () => {
    if (!rosterHeader) return;
    setRevising(true);
    try {
      await reviseRoster(rosterHeader.id);
      toast.success(
        'Draft revision created',
        'You can now edit and resolve conflicts before republishing.'
      );
      await loadRoster();
    } catch (err) {
      toast.error(
        'Cannot create revision',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setRevising(false);
    }
  };

  // Index entries for fast O(1) cell lookup
  const entryLookup = useMemo(() => {
    const map = new Map<string, RosterEntryItem>();
    for (const e of detail?.entries || []) {
      map.set(`${e.employee_id}:${e.roster_date}`, e);
    }
    return map;
  }, [detail]);

  // Distinct brand/process options present in current roster
  const brandOptions = useMemo(() => {
    if (detail) {
      const m = new Map<string, { id: string; name: string }>();
      for (const bp of detail.brandProcesses) {
        m.set(bp.brand_id, { id: bp.brand_id, name: bp.brand_name });
      }
      return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name));
    }
    return allBrands.map((b) => ({ id: b.id, name: b.name }));
  }, [detail, allBrands]);

  const processOptions = useMemo(() => {
    if (detail) {
      const m = new Map<string, { id: string; name: string; code: string }>();
      for (const bp of detail.brandProcesses) {
        m.set(bp.process_id, { id: bp.process_id, name: bp.process_name, code: bp.process_code });
      }
      return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name));
    }
    return allProcesses.map((p) => ({ id: p.id, name: p.name, code: p.process_code }));
  }, [detail, allProcesses]);

  // Filtered employees for Company-wide view
  const filteredEmployees = useMemo(() => {
    if (!detail) return [];
    const q = search.trim().toLowerCase();
    return detail.employees.filter((emp) => {
      if (podFilter && emp.pod_id !== podFilter) return false;
      if (q && !emp.full_name.toLowerCase().includes(q) && !emp.employee_code.toLowerCase().includes(q)) {
        return false;
      }
      if (brandFilter || processFilter) {
        const hasMatch = detail.assignments.some((a) => {
          if (a.employee_id !== emp.id) return false;
          const bp = detail.brandProcesses.find((x) => x.id === a.brand_process_id);
          if (!bp) return false;
          if (brandFilter && bp.brand_id !== brandFilter) return false;
          if (processFilter && bp.process_id !== processFilter) return false;
          return true;
        });
        if (!hasMatch) return false;
      }
      if (statusFilter) {
        const hasStatus = detail.days.some(
          (d) => entryLookup.get(`${emp.id}:${d.date}`)?.work_status === statusFilter
        );
        if (!hasStatus) return false;
      }
      return true;
    });
  }, [detail, search, podFilter, brandFilter, processFilter, statusFilter, entryLookup]);

  const podEmployees = useMemo(() => {
    if (!detail || !selectedPodId) return [];
    return detail.employees.filter((e) => e.pod_id === selectedPodId);
  }, [detail, selectedPodId]);

  const selectedPod = detail?.pods.find((p) => p.id === selectedPodId) || null;
  const selectedPodLead =
    selectedPod?.lead_employee_id && detail
      ? detail.employees.find((e) => e.id === selectedPod.lead_employee_id) || null
      : null;

  const canPublish =
    rosterHeader?.status === 'draft' &&
    (detail?.summary.criticalConflicts ?? 0) === 0;

  // Index open conflicts per employee:date so affected cells show a clear indicator
  const cellConflictSeverity = useMemo(() => {
    const map = new Map<string, 'critical' | 'warning'>();
    for (const c of detail?.openConflicts || []) {
      if (!c.employee_id) continue;
      const key = `${c.employee_id}:${c.conflict_date}`;
      const existing = map.get(key);
      if (!existing || c.severity === 'critical') {
        map.set(key, c.severity);
      }
    }
    return map;
  }, [detail]);

  const handleExportCsv = () => {
    if (!detail || !rosterHeader) return;
    const rowsToExport = view === 'pod' ? podEmployees : filteredEmployees;
    if (rowsToExport.length === 0) {
      toast.info('No employees match the current filters to export.');
      return;
    }
    try {
      const monthTag = `${rosterHeader.year}-${String(rosterHeader.month).padStart(2, '0')}`;
      const headers = [
        'Employee ID',
        'Employee Name',
        'Pod',
        ...detail.days.map((d) => d.date),
        'Total Working Days',
        'Total Weekly Offs',
        'Total Leave Days',
        'Total Comp-offs',
        'Total Holiday Offs',
        'Total Unavailable Days',
      ];
      const rows = rowsToExport.map((emp) => {
        let w = 0;
        let wo = 0;
        let l = 0;
        let co = 0;
        let ph = 0;
        let ua = 0;
        const dayVals = detail.days.map((d) => {
          const st = entryLookup.get(`${emp.id}:${d.date}`)?.work_status || 'WORKING';
          if (st === 'WORKING') w += 1;
          else if (st === 'WEEKLY_OFF') wo += 1;
          else if (st === 'LEAVE') l += 1;
          else if (st === 'COMP_OFF') co += 1;
          else if (st === 'HOLIDAY') ph += 1;
          else if (st === 'UNAVAILABLE') ua += 1;
          return STATUS_META[st].short;
        });
        return [
          emp.employee_code,
          emp.full_name,
          emp.pod_name || '',
          ...dayVals,
          w,
          wo,
          l,
          co,
          ph,
          ua,
        ];
      });
      downloadCsv(`smart-roster-${monthTag}.csv`, headers, rows);
      toast.success('Roster exported', `smart-roster-${monthTag}.csv`);
    } catch (err) {
      toast.error(
        'Export failed',
        err instanceof Error ? err.message : 'Unable to generate CSV.'
      );
    }
  };

  // Render reusable sticky employee grid
  const renderEmployeeGrid = (
    rows: NonNullable<RosterDetailPayload['employees']>,
    emptyText: string
  ) => {
    if (!detail) return null;
    if (rows.length === 0) {
      return (
        <div className="p-8 text-center text-xs text-muted-foreground">
          {emptyText}
        </div>
      );
    }

    return (
      <div className="max-h-[68vh] overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-20">
            <tr className="border-b border-border bg-slate-50">
              <th className="sticky left-0 z-30 min-w-[180px] border-r border-border bg-slate-50 px-4 py-2.5 text-xs font-semibold text-foreground">
                Employee
              </th>
              {detail.days.map((d) => (
                <th
                  key={d.date}
                  title={d.holidayName || `${d.weekdayShort}, ${d.date}`}
                  className={cn(
                    'min-w-[42px] px-1 py-2 text-center font-medium text-muted-foreground',
                    d.isHoliday && 'bg-amber-50 text-amber-800',
                    !d.isHoliday && d.isSunday && 'bg-slate-100/90 text-slate-600'
                  )}
                >
                  <div className="text-[11px] font-semibold text-foreground">{d.day}</div>
                  <div className="text-[10px]">{d.weekdayShort[0]}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-white">
            {rows.map((emp) => (
              <tr key={emp.id} className="hover:bg-slate-50/60">
                <td className="sticky left-0 z-10 border-r border-border bg-white px-4 py-2">
                  <div className="font-medium text-foreground">{emp.full_name}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {emp.employee_code} · {emp.pod_name || 'Pod'}
                  </div>
                </td>
                {detail.days.map((d) => {
                  const entry = entryLookup.get(`${emp.id}:${d.date}`);
                  const status: RosterWorkStatus = entry?.work_status || 'WORKING';
                  const meta = STATUS_META[status];
                  const allocPct = entry
                    ? entry.allocations.reduce((s, a) => s + a.allocation_percentage, 0)
                    : 0;
                  const cellConflict = cellConflictSeverity.get(`${emp.id}:${d.date}`);
                  return (
                    <td
                      key={d.date}
                      className={cn(
                        'px-1 py-1.5 text-center',
                        d.isHoliday && 'bg-amber-50/40',
                        !d.isHoliday && d.isSunday && 'bg-slate-50/80'
                      )}
                    >
                      {entry ? (
                        <button
                          type="button"
                          onClick={() => setEditEntryId(entry.id)}
                          title={`${emp.full_name} · ${d.date}: ${meta.label}${
                            status === 'WORKING' && entry.allocations.length > 0
                              ? ` (${entry.allocations.length} proc, ${allocPct}%)`
                              : ''
                          }${entry.is_manual_override ? ' [Edited]' : ''}${
                            cellConflict ? ` [${cellConflict} conflict]` : ''
                          }`}
                          className={cn(
                            'relative mx-auto flex h-7 w-8 items-center justify-center rounded border text-[11px] font-semibold transition-colors hover:ring-2 hover:ring-primary/40',
                            meta.pillClass,
                            entry.is_manual_override && 'ring-1 ring-primary/50'
                          )}
                        >
                          {meta.short}
                          {cellConflict && (
                            <span
                              className={cn(
                                'absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-1 ring-white',
                                cellConflict === 'critical' ? 'bg-destructive' : 'bg-amber-500'
                              )}
                            />
                          )}
                        </button>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header matching clean layout reference */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              Monthly Roster
            </h1>
            {rosterHeader && (
              <>
                <Badge
                  variant={rosterHeader.status === 'published' ? 'success' : 'default'}
                >
                  {rosterHeader.status === 'published'
                    ? `Published v${rosterHeader.version}`
                    : `Draft v${rosterHeader.version}`}
                </Badge>
                {rosterHeader.needs_attention && (
                  <Badge variant="destructive">Needs attention</Badge>
                )}
              </>
            )}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Generate, review and manage employee schedules.
          </p>
        </div>
      </div>

      {/* Top Controls Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={String(month)}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="w-36 bg-white"
            aria-label="Select month"
          >
            {MONTH_OPTIONS.map((m) => (
              <option key={m.value} value={String(m.value)}>
                {m.label}
              </option>
            ))}
          </Select>
          <Select
            value={String(year)}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-24 bg-white"
            aria-label="Select year"
          >
            {YEAR_OPTIONS.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {detail && rosterHeader && (
            <Button variant="outline" onClick={handleExportCsv}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
          )}
          {!rosterHeader ? (
            <Button onClick={handleGenerate} disabled={generating}>
              {generating && <Loader2 className="h-4 w-4 animate-spin" />}
              {generating ? 'Generating roster and validating coverage...' : 'Generate Roster'}
            </Button>
          ) : rosterHeader.status === 'draft' ? (
            <>
              <Button onClick={() => setRegenOpen(true)} disabled={generating}>
                {generating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                {generating ? 'Generating...' : 'Regenerate Roster'}
              </Button>
              <Button variant="outline" onClick={handleValidate} disabled={validating}>
                {validating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {validating ? 'Checking rules...' : 'Validate'}
              </Button>
              <Button
                variant={canPublish ? 'success' : 'secondary'}
                disabled={publishing || !canPublish}
                title={
                  canPublish
                    ? 'Publish draft roster'
                    : 'Resolve all critical conflicts before publishing'
                }
                onClick={() => {
                  if ((detail?.summary.warnings ?? 0) > 0) {
                    setPublishDialogOpen(true);
                  } else {
                    handlePublish(false);
                  }
                }}
              >
                {publishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Publish
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={handleValidate} disabled={validating}>
                {validating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Validate
              </Button>
              <Button onClick={handleRevise} disabled={revising}>
                {revising ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitBranch className="h-4 w-4" />
                )}
                Create Revision
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Loading / Error / Empty states */}
      {loading ? (
        <LoadingState label="Loading monthly roster..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadRoster} />
      ) : !detail || !rosterHeader ? (
        <EmptyState
          title={`No roster generated for ${formatMonthYear(month, year)}`}
          description="Generate a deterministic monthly roster using active employees, brand operating rules, working capacity, availability constraints, approved leaves, and public holidays."
          action={
            <Button onClick={handleGenerate} disabled={generating}>
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CalendarClock className="h-4 w-4" />
              )}
              {generating ? 'Generating roster and validating coverage...' : 'Generate Roster'}
            </Button>
          }
        />
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">Employees</div>
              <div className="mt-1 text-2xl font-semibold text-foreground">
                {detail.summary.totalEmployees}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">
                Required Process-Days
              </div>
              <div className="mt-1 text-2xl font-semibold text-foreground">
                {detail.summary.requiredProcessDays}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">Coverage</div>
              <div
                className={cn(
                  'mt-1 text-2xl font-semibold',
                  detail.summary.coveragePercentage === null
                    ? 'text-muted-foreground'
                    : detail.summary.coveragePercentage >= 95
                      ? 'text-success'
                      : detail.summary.coveragePercentage >= 80
                        ? 'text-warning'
                        : 'text-destructive'
                )}
              >
                {detail.summary.coveragePercentage !== null
                  ? `${detail.summary.coveragePercentage}%`
                  : 'N/A'}
              </div>
            </Card>
            <Link to={`/conflicts?roster_id=${rosterHeader.id}&severity=critical`}>
              <Card className="h-full p-4 transition-colors hover:border-red-300">
                <div className="text-xs font-medium text-muted-foreground">
                  Critical conflicts
                </div>
                <div className="mt-1 text-2xl font-semibold text-destructive">
                  {detail.summary.criticalConflicts}
                </div>
              </Card>
            </Link>
            <Link to={`/conflicts?roster_id=${rosterHeader.id}&severity=warning`}>
              <Card className="h-full p-4 transition-colors hover:border-amber-300">
                <div className="text-xs font-medium text-muted-foreground">Warnings</div>
                <div className="mt-1 text-2xl font-semibold text-foreground">
                  {detail.summary.warnings}
                </div>
              </Card>
            </Link>
          </div>

          {rosterHeader.needs_attention && (
            <div className="flex flex-col justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <span>
                  <strong>{detail.summary.criticalConflicts} critical conflict(s)</strong>{' '}
                  prevent publishing this roster.{' '}
                  {rosterHeader.status === 'published' &&
                    'Create a draft revision to adjust assignments safely.'}
                </span>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={`/conflicts?roster_id=${rosterHeader.id}`}>
                  Review Conflicts
                </Link>
              </Button>
            </div>
          )}

          {/* Main Card with 5 underline tabs */}
          <Card className="overflow-hidden">
            {/* View Tabs */}
            <div className="flex flex-wrap items-center gap-1 overflow-x-auto border-b border-border px-4 pt-2">
              {(
                [
                  { id: 'company', label: 'Company' },
                  { id: 'pod', label: 'Pod' },
                  { id: 'brand', label: 'Brand' },
                  { id: 'process', label: 'Process' },
                  { id: 'employee', label: 'Employee' },
                ] as Array<{ id: ViewMode; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setView(tab.id)}
                  className={cn(
                    '-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
                    view === tab.id
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* VIEW 1: Company-wide roster */}
            {view === 'company' && (
              <>
                <div className="flex flex-col gap-2 border-b border-border bg-slate-50/50 p-3 lg:flex-row lg:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search employee name or ID..."
                      className="pl-9"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={podFilter}
                      onChange={(e) => setPodFilter(e.target.value)}
                      className="w-36"
                    >
                      <option value="">All Pods</option>
                      {detail.pods.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={brandFilter}
                      onChange={(e) => setBrandFilter(e.target.value)}
                      className="w-36"
                    >
                      <option value="">All Brands</option>
                      {brandOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={processFilter}
                      onChange={(e) => setProcessFilter(e.target.value)}
                      className="w-36"
                    >
                      <option value="">All Processes</option>
                      {processOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code}
                        </option>
                      ))}
                    </Select>
                    <Select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="w-36"
                    >
                      <option value="">All Statuses</option>
                      {(Object.keys(STATUS_META) as RosterWorkStatus[]).map((st) => (
                        <option key={st} value={st}>
                          {STATUS_META[st].label}
                        </option>
                      ))}
                    </Select>
                    {(search || podFilter || brandFilter || processFilter || statusFilter) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearch('');
                          setPodFilter('');
                          setBrandFilter('');
                          setProcessFilter('');
                          setStatusFilter('');
                        }}
                      >
                        <X className="h-3.5 w-3.5" />
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
                {renderEmployeeGrid(
                  filteredEmployees,
                  'No employees match the current filters.'
                )}
              </>
            )}

            {/* VIEW 2: Pod-wise roster */}
            {view === 'pod' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50/50 p-3.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Select Pod:
                    </span>
                    <Select
                      value={selectedPodId}
                      onChange={(e) => setSelectedPodId(e.target.value)}
                      className="w-48"
                    >
                      {detail.pods.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  {selectedPod && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>
                        Pod Lead:{' '}
                        <strong className="text-foreground">
                          {selectedPodLead?.full_name || 'Unassigned'}
                        </strong>
                      </span>
                      <span>
                        Members:{' '}
                        <strong className="text-foreground">{podEmployees.length}</strong>
                      </span>
                    </div>
                  )}
                </div>
                {renderEmployeeGrid(podEmployees, 'No active employees in this pod.')}
              </>
            )}

            {/* VIEW 3: Brand-wise roster (process coverage matrix) */}
            {view === 'brand' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50/50 p-3.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Select Brand:
                    </span>
                    <Select
                      value={selectedBrandId}
                      onChange={(e) => setSelectedBrandId(e.target.value)}
                      className="w-52"
                    >
                      {brandOptions.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Format: <strong className="text-foreground">allocated / required</strong>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-slate-50">
                        <th className="sticky left-0 z-20 min-w-[180px] border-r border-border bg-slate-50 px-4 py-2.5 font-semibold text-foreground">
                          Process
                        </th>
                        {detail.days.map((d) => (
                          <th
                            key={d.date}
                            className={cn(
                              'min-w-[46px] px-1 py-2 text-center font-medium text-muted-foreground',
                              d.isHoliday && 'bg-amber-50 text-amber-800',
                              !d.isHoliday && d.isSunday && 'bg-slate-100'
                            )}
                          >
                            <div className="text-[11px] font-semibold text-foreground">
                              {d.day}
                            </div>
                            <div className="text-[10px]">{d.weekdayShort[0]}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {detail.brandProcesses
                        .filter((bp) => bp.brand_id === selectedBrandId)
                        .map((bp) => (
                          <tr key={bp.id}>
                            <td className="sticky left-0 z-10 border-r border-border bg-white px-4 py-2.5">
                              <div className="font-medium text-foreground">
                                {bp.process_name}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {bp.process_code}
                              </div>
                            </td>
                            {detail.days.map((d) => {
                              const cov = detail.coverage.byProcessDay.find(
                                (c) => c.brandProcessId === bp.id && c.date === d.date
                              );
                              if (!cov) return <td key={d.date} className="text-center">—</td>;
                              const meta = COVERAGE_META[cov.status];
                              const empNames = cov.allocatedEmployees
                                .map((e) => `${e.fullName} (${e.allocationPercentage}%)`)
                                .join(', ');
                              return (
                                <td key={d.date} className="px-1 py-1.5 text-center">
                                  <div
                                    title={`${bp.brand_name} ${bp.process_code} · ${d.date}: ${meta.label}${
                                      cov.isOperating
                                        ? ` (${cov.allocatedStaff}/${cov.requiredStaff})${empNames ? ` — ${empNames}` : ''}`
                                        : ''
                                    }`}
                                    className={cn(
                                      'mx-auto flex h-7 w-10 items-center justify-center rounded border text-[10px] font-semibold',
                                      meta.cellClass
                                    )}
                                  >
                                    {cov.status === 'CLOSED'
                                      ? '—'
                                      : `${cov.allocatedStaff}/${cov.requiredStaff}`}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* VIEW 4: Process-wise roster */}
            {view === 'process' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-slate-50/50 p-3.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Select Process:
                    </span>
                    <Select
                      value={selectedProcessId}
                      onChange={(e) => setSelectedProcessId(e.target.value)}
                      className="w-60"
                    >
                      {processOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.code})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    All brands configured with this process
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border bg-slate-50">
                        <th className="sticky left-0 z-20 min-w-[180px] border-r border-border bg-slate-50 px-4 py-2.5 font-semibold text-foreground">
                          Brand
                        </th>
                        {detail.days.map((d) => (
                          <th
                            key={d.date}
                            className={cn(
                              'min-w-[46px] px-1 py-2 text-center font-medium text-muted-foreground',
                              d.isHoliday && 'bg-amber-50 text-amber-800',
                              !d.isHoliday && d.isSunday && 'bg-slate-100'
                            )}
                          >
                            <div className="text-[11px] font-semibold text-foreground">
                              {d.day}
                            </div>
                            <div className="text-[10px]">{d.weekdayShort[0]}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-white">
                      {detail.brandProcesses
                        .filter((bp) => bp.process_id === selectedProcessId)
                        .map((bp) => (
                          <tr key={bp.id}>
                            <td className="sticky left-0 z-10 border-r border-border bg-white px-4 py-2.5">
                              <div className="font-medium text-foreground">
                                {bp.brand_name}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {bp.brand_code}
                              </div>
                            </td>
                            {detail.days.map((d) => {
                              const cov = detail.coverage.byProcessDay.find(
                                (c) => c.brandProcessId === bp.id && c.date === d.date
                              );
                              if (!cov) return <td key={d.date} className="text-center">—</td>;
                              const meta = COVERAGE_META[cov.status];
                              return (
                                <td key={d.date} className="px-1 py-1.5 text-center">
                                  <div
                                    title={`${bp.brand_name} · ${d.date}: ${meta.label} (${cov.allocatedStaff}/${cov.requiredStaff})`}
                                    className={cn(
                                      'mx-auto flex h-7 w-10 items-center justify-center rounded border text-[10px] font-semibold',
                                      meta.cellClass
                                    )}
                                  >
                                    {cov.status === 'CLOSED'
                                      ? '—'
                                      : `${cov.allocatedStaff}/${cov.requiredStaff}`}
                                  </div>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {/* VIEW 5: Employee-wise roster (mobile-friendly schedule view) */}
            {view === 'employee' && (() => {
              const emp = detail.employees.find((e) => e.id === selectedEmployeeId);
              const empEntries = detail.days.map((d) => ({
                day: d,
                entry: emp ? entryLookup.get(`${emp.id}:${d.date}`) : undefined,
              }));
              const statusCounts: Record<RosterWorkStatus, number> = {
                WORKING: 0,
                WEEKLY_OFF: 0,
                LEAVE: 0,
                COMP_OFF: 0,
                HOLIDAY: 0,
                UNAVAILABLE: 0,
              };
              for (const row of empEntries) {
                if (row.entry) statusCounts[row.entry.work_status] += 1;
              }
              return (
                <div className="space-y-4 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        Select Employee:
                      </span>
                      <Select
                        value={selectedEmployeeId}
                        onChange={(e) => setSelectedEmployeeId(e.target.value)}
                        className="w-64"
                      >
                        {detail.employees.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.full_name} ({e.employee_code})
                          </option>
                        ))}
                      </Select>
                    </div>
                    {emp && (
                      <Link
                        to={`/employees/${emp.id}`}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        View Employee Profile
                      </Link>
                    )}
                  </div>

                  {/* Monthly status totals */}
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {(Object.keys(STATUS_META) as RosterWorkStatus[]).map((st) => (
                      <div
                        key={st}
                        className="rounded-md border border-border bg-slate-50 p-2.5 text-center"
                      >
                        <div className="text-[11px] text-muted-foreground">
                          {STATUS_META[st].label}
                        </div>
                        <div className="mt-0.5 text-lg font-semibold text-foreground">
                          {statusCounts[st]}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
                    {empEntries.map(({ day, entry }) => {
                      const st: RosterWorkStatus = entry?.work_status || 'WORKING';
                      const meta = STATUS_META[st];
                      const allocSummary =
                        entry && entry.allocations.length > 0
                          ? entry.allocations
                              .map((a) => {
                                const bp = detail.brandProcesses.find(
                                  (x) => x.id === a.brand_process_id
                                );
                                return `${bp?.brand_name || ''} ${bp?.process_code || ''} (${a.allocation_percentage}%)`;
                              })
                              .join(', ')
                          : '';
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => entry && setEditEntryId(entry.id)}
                          className={cn(
                            'rounded-md border p-2.5 text-left transition-colors hover:ring-2 hover:ring-primary/40',
                            day.isHoliday
                              ? 'border-amber-200 bg-amber-50/40'
                              : 'border-border bg-white'
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-foreground">
                              {day.day} {day.weekdayShort}
                            </span>
                            <span
                              className={cn(
                                'rounded border px-1.5 py-0.5 text-[10px] font-semibold',
                                meta.pillClass
                              )}
                            >
                              {meta.short}
                            </span>
                          </div>
                          {day.holidayName && (
                            <div className="mt-1 truncate text-[10px] text-amber-800">
                              {day.holidayName}
                            </div>
                          )}
                          {allocSummary ? (
                            <div className="mt-1 line-clamp-2 text-[10px] text-muted-foreground">
                              {allocSummary}
                            </div>
                          ) : (
                            <div className="mt-1 text-[10px] text-muted-foreground">
                              {entry?.notes || meta.label}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-slate-50/60 px-4 py-2.5 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-4">
                {(Object.keys(STATUS_META) as RosterWorkStatus[]).map((st) => (
                  <span key={st} className="inline-flex items-center gap-1.5">
                    <span
                      className={cn(
                        'inline-block h-3 w-3 rounded border',
                        STATUS_META[st].swatchClass
                      )}
                    />
                    <span>
                      <strong>{STATUS_META[st].short}</strong> {STATUS_META[st].label}
                    </span>
                  </span>
                ))}
              </div>
              <span className="text-[11px]">{detail.summary.boundaryWeekNote}</span>
            </div>
          </Card>
        </>
      )}

      {/* Cell Edit Modal */}
      <RosterEntryEditModal
        open={Boolean(editEntryId)}
        onOpenChange={(open) => !open && setEditEntryId(null)}
        rosterId={rosterHeader?.id || null}
        entryId={editEntryId}
        onSaved={loadRoster}
      />

      {/* Regenerate Confirmation Dialog */}
      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Regenerate Draft Roster?</DialogTitle>
            <DialogDescription>
              Regenerating recalculates automatically generated schedules using current
              leaves, working rules, and assignments.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 text-sm">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-3">
              <input
                type="radio"
                name="regenMode"
                checked={preserveManual}
                onChange={() => setPreserveManual(true)}
                className="mt-1"
              />
              <div>
                <div className="font-medium text-foreground">
                  Preserve manual changes (recommended)
                </div>
                <div className="text-xs text-muted-foreground">
                  Keeps valid manual overrides and revalidates them against mandatory
                  constraints.
                </div>
              </div>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border p-3">
              <input
                type="radio"
                name="regenMode"
                checked={!preserveManual}
                onChange={() => setPreserveManual(false)}
                className="mt-1"
              />
              <div>
                <div className="font-medium text-foreground">
                  Regenerate entire draft
                </div>
                <div className="text-xs text-muted-foreground">
                  Replaces both generated entries and manual overrides atomically.
                </div>
              </div>
            </label>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRegenOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleRegenerate} disabled={generating}>
              {generating && <Loader2 className="h-4 w-4 animate-spin" />}
              Regenerate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Publish Warning Acknowledgement Dialog */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Publish with Preference Warnings?</DialogTitle>
            <DialogDescription>
              No critical mandatory conflicts remain, but{' '}
              {detail?.summary.warnings ?? 0} preference warning(s) are open.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex items-start gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <span>
              All mandatory constraints and minimum staffing requirements pass fresh
              validation. Publishing locks this version as read-only.
            </span>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="success"
              disabled={publishing}
              onClick={() => handlePublish(true)}
            >
              {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
              Acknowledge &amp; Publish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
