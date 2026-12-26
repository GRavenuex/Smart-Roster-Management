import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { downloadCsv } from '@/utils/csvExport';
import {
  applyConflictRecommendation,
  getConflictRecommendations,
  listRosterConflicts,
  listRosters,
  validateRoster,
} from '@/services/rosterService';
import { listBrands } from '@/services/brandService';
import { listProcesses } from '@/services/processService';
import { listPods } from '@/services/podService';
import { useToast } from '@/context/ToastContext';
import type {
  BackupRecommendation,
  Brand,
  Pod,
  ProcessType,
  RosterHeader,
  SchedulingConflict,
} from '@/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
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
import { formatDate } from '@/utils/format';
import {
  CONFLICT_TYPE_LABELS,
  formatMonthYear,
} from '@/pages/roster/rosterConstants';

export function ConflictsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [rosters, setRosters] = useState<RosterHeader[]>([]);
  const [selectedRosterId, setSelectedRosterId] = useState(
    searchParams.get('roster_id') || ''
  );
  const [brands, setBrands] = useState<Brand[]>([]);
  const [processes, setProcesses] = useState<ProcessType[]>([]);
  const [pods, setPods] = useState<Pod[]>([]);

  const [conflicts, setConflicts] = useState<SchedulingConflict[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revalidating, setRevalidating] = useState(false);

  // Filters
  const [severityFilter, setSeverityFilter] = useState(
    searchParams.get('severity') || ''
  );
  const [statusFilter, setStatusFilter] = useState('open');
  const [typeFilter, setTypeFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [processFilter, setProcessFilter] = useState('');
  const [podFilter, setPodFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Drawer / Modal for details + backup recommendations
  const [activeConflict, setActiveConflict] = useState<SchedulingConflict | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<BackupRecommendation[]>([]);
  const [applyingEmpId, setApplyingEmpId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      listRosters(),
      listBrands({ limit: 200 }),
      listProcesses(),
      listPods(),
    ])
      .then(([rosterList, bRes, pList, podList]) => {
        setRosters(rosterList);
        setBrands(bRes.items);
        setProcesses(pList);
        setPods(podList);
        if (!selectedRosterId && rosterList.length > 0) {
          const preferred =
            rosterList.find((r) => r.status === 'draft') ||
            rosterList.find((r) => r.status === 'published') ||
            rosterList[0];
          setSelectedRosterId(preferred.id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load rosters.');
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadConflicts = useCallback(async () => {
    if (!selectedRosterId) {
      setConflicts([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await listRosterConflicts(selectedRosterId, {
        severity: severityFilter,
        status: statusFilter,
        conflict_type: typeFilter,
        brand_id: brandFilter,
        process_id: processFilter,
        pod_id: podFilter,
        date: dateFilter,
      });
      setConflicts(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conflicts.');
    } finally {
      setLoading(false);
    }
  }, [
    selectedRosterId,
    severityFilter,
    statusFilter,
    typeFilter,
    brandFilter,
    processFilter,
    podFilter,
    dateFilter,
  ]);

  useEffect(() => {
    loadConflicts();
  }, [loadConflicts]);

  // Also load full unfiltered stats for the selected roster summary cards
  const [rosterStats, setRosterStats] = useState({
    openTotal: 0,
    critical: 0,
    warnings: 0,
    resolved: 0,
  });

  const refreshStats = useCallback(async () => {
    if (!selectedRosterId) return;
    try {
      const all = await listRosterConflicts(selectedRosterId);
      let critical = 0;
      let warnings = 0;
      let resolved = 0;
      for (const c of all) {
        if (c.status === 'resolved') resolved += 1;
        else if (c.severity === 'critical') critical += 1;
        else warnings += 1;
      }
      setRosterStats({
        openTotal: critical + warnings,
        critical,
        warnings,
        resolved,
      });
    } catch {
      // ignore stats error
    }
  }, [selectedRosterId]);

  useEffect(() => {
    refreshStats();
  }, [refreshStats, conflicts.length]);

  const selectedRoster = useMemo(
    () => rosters.find((r) => r.id === selectedRosterId) || null,
    [rosters, selectedRosterId]
  );

  const openDetails = async (conflict: SchedulingConflict) => {
    setActiveConflict(conflict);
    setRecommendations([]);
    setRecsLoading(true);
    try {
      const res = await getConflictRecommendations(conflict.id);
      setActiveConflict(res.conflict);
      setRecommendations(res.recommendations);
    } catch (err) {
      toast.error(
        'Failed to load recommendations',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setRecsLoading(false);
    }
  };

  const handleApplyRecommendation = async (rec: BackupRecommendation) => {
    if (!activeConflict) return;
    setApplyingEmpId(rec.employeeId);
    try {
      await applyConflictRecommendation(activeConflict.id, rec.employeeId);
      toast.success(
        'Backup assigned',
        `${rec.fullName} added and roster revalidated.`
      );
      setActiveConflict(null);
      await loadConflicts();
      await refreshStats();
    } catch (err) {
      toast.error(
        'Cannot assign backup',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setApplyingEmpId(null);
    }
  };

  const handleRevalidate = async () => {
    if (!selectedRosterId) return;
    setRevalidating(true);
    try {
      const res = await validateRoster(selectedRosterId);
      toast.success(
        'Roster revalidated',
        `${res.criticalConflicts} critical conflict(s), ${res.warnings} warning(s) open.`
      );
      await loadConflicts();
      await refreshStats();
    } catch (err) {
      toast.error(
        'Revalidation failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setRevalidating(false);
    }
  };

  const hasFilters = Boolean(
    severityFilter ||
      statusFilter !== 'open' ||
      typeFilter ||
      brandFilter ||
      processFilter ||
      podFilter ||
      dateFilter
  );

  const clearFilters = () => {
    setSeverityFilter('');
    setStatusFilter('open');
    setTypeFilter('');
    setBrandFilter('');
    setProcessFilter('');
    setPodFilter('');
    setDateFilter('');
    if (selectedRosterId) {
      setSearchParams({ roster_id: selectedRosterId }, { replace: true });
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Scheduling Conflicts"
        description="Identify and resolve staffing and scheduling issues."
        actions={
          <>
            {selectedRoster && (
              <Button
                variant="outline"
                size="sm"
                disabled={conflicts.length === 0}
                onClick={() => {
                  const tag = `${selectedRoster.year}-${String(selectedRoster.month).padStart(2, '0')}`;
                  downloadCsv(
                    `conflict-report-${tag}.csv`,
                    [
                      'Conflict Date',
                      'Conflict Type',
                      'Brand',
                      'Process',
                      'Employee',
                      'Required Staffing',
                      'Available Staffing',
                      'Severity',
                      'Description',
                      'Resolution Status',
                    ],
                    conflicts.map((c) => [
                      c.conflict_date,
                      CONFLICT_TYPE_LABELS[c.conflict_type] || c.conflict_type,
                      c.brand?.name || '',
                      c.process?.name || '',
                      c.employee?.full_name || '',
                      c.required_staff ?? '',
                      c.available_staff ?? '',
                      c.severity,
                      c.description,
                      c.status,
                    ])
                  );
                  toast.success('Conflicts exported', `conflict-report-${tag}.csv`);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            )}
            {selectedRoster && (
              <Button asChild variant="outline" size="sm">
                <Link
                  to={`/roster?month=${selectedRoster.month}&year=${selectedRoster.year}`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  View Roster
                </Link>
              </Button>
            )}
            <Button
              size="sm"
              disabled={!selectedRosterId || revalidating}
              onClick={handleRevalidate}
            >
              {revalidating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              {revalidating ? 'Checking rules...' : 'Revalidate Roster'}
            </Button>
          </>
        }
      />

      {rosters.length === 0 && !loading ? (
        <EmptyState
          title="No rosters generated yet"
          description="Generate a monthly roster first to detect staffing shortages and scheduling conflicts."
          action={
            <Button asChild size="sm">
              <Link to="/roster">Go to Monthly Roster</Link>
            </Button>
          }
        />
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">
                Total Open Conflicts
              </div>
              <div className="mt-1 text-2xl font-semibold text-foreground">
                {rosterStats.openTotal}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">
                Critical Conflicts
              </div>
              <div className="mt-1 text-2xl font-semibold text-destructive">
                {rosterStats.critical}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">Warnings</div>
              <div className="mt-1 text-2xl font-semibold text-warning">
                {rosterStats.warnings}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs font-medium text-muted-foreground">
                Resolved Conflicts
              </div>
              <div className="mt-1 text-2xl font-semibold text-success">
                {rosterStats.resolved}
              </div>
            </Card>
          </div>

          {/* Filter Card */}
          <Card className="p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={selectedRosterId}
                onChange={(e) => {
                  setSelectedRosterId(e.target.value);
                  setSearchParams({ roster_id: e.target.value }, { replace: true });
                }}
                className="w-52"
                aria-label="Select roster month"
              >
                {rosters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatMonthYear(r.month, r.year)} ({r.status} v{r.version})
                  </option>
                ))}
              </Select>
              <Select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="w-32"
              >
                <option value="">All Severity</option>
                <option value="critical">Critical</option>
                <option value="warning">Warning</option>
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-32"
              >
                <option value="open">Open</option>
                <option value="resolved">Resolved</option>
                <option value="">All Status</option>
              </Select>
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-48"
              >
                <option value="">All Conflict Types</option>
                {Object.entries(CONFLICT_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-36"
              >
                <option value="">All Brands</option>
                {brands.map((b) => (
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
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.process_code}
                  </option>
                ))}
              </Select>
              <Select
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
                className="w-36"
              >
                <option value="">All Pods</option>
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-38"
                aria-label="Filter by date"
              />
              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  <X className="h-3.5 w-3.5" />
                  Clear
                </Button>
              )}
            </div>
          </Card>

          {/* Table */}
          {loading ? (
            <LoadingState label="Loading scheduling conflicts..." />
          ) : error ? (
            <ErrorState message={error} onRetry={loadConflicts} />
          ) : conflicts.length === 0 ? (
            <EmptyState
              title={
                statusFilter === 'open'
                  ? 'No open conflicts matching your filters'
                  : 'No conflicts found'
              }
              description={
                rosterStats.openTotal === 0
                  ? 'All mandatory constraints and staffing requirements are satisfied for this roster.'
                  : 'Try adjusting or clearing filters to inspect other conflicts.'
              }
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Conflict Type</th>
                      <th className="px-4 py-2.5">Brand &amp; Process</th>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-4 py-2.5 text-center">Required</th>
                      <th className="px-4 py-2.5 text-center">Actual</th>
                      <th className="px-4 py-2.5">Severity</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {conflicts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs font-medium text-foreground">
                          {formatDate(c.conflict_date)}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="text-xs font-medium text-foreground">
                            {CONFLICT_TYPE_LABELS[c.conflict_type] || c.conflict_type}
                          </div>
                          <div className="max-w-xs truncate text-[11px] text-muted-foreground">
                            {c.title || c.description}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-foreground">
                          {c.brand ? (
                            <>
                              <span className="font-medium">{c.brand.name}</span>
                              {c.process && (
                                <span className="ml-1 text-muted-foreground">
                                  ({c.process.process_code})
                                </span>
                              )}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          {c.employee ? (
                            <Link
                              to={`/employees/${c.employee.id}`}
                              className="font-medium text-foreground hover:text-primary"
                            >
                              {c.employee.full_name}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center text-xs font-medium">
                          {c.required_staff ?? '—'}
                        </td>
                        <td className="px-4 py-2.5 text-center text-xs font-medium">
                          {c.available_staff ?? '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant={
                              c.severity === 'critical' ? 'destructive' : 'warning'
                            }
                          >
                            {c.severity === 'critical' ? 'Critical' : 'Warning'}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant={c.status === 'resolved' ? 'success' : 'outline'}
                          >
                            {c.status === 'resolved' ? 'Resolved' : 'Open'}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openDetails(c)}
                          >
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Conflict Details & Recommendations Modal */}
      <Dialog
        open={Boolean(activeConflict)}
        onOpenChange={(open) => !open && setActiveConflict(null)}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {activeConflict?.title ||
                (activeConflict
                  ? CONFLICT_TYPE_LABELS[activeConflict.conflict_type]
                  : 'Conflict Details')}
            </DialogTitle>
            <DialogDescription>
              {activeConflict && formatDate(activeConflict.conflict_date)}
              {activeConflict?.brand && ` · ${activeConflict.brand.name}`}
              {activeConflict?.process && ` — ${activeConflict.process.name}`}
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-4">
            {activeConflict && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      activeConflict.severity === 'critical'
                        ? 'destructive'
                        : 'warning'
                    }
                  >
                    {activeConflict.severity === 'critical'
                      ? 'Critical (Mandatory)'
                      : 'Warning (Preference)'}
                  </Badge>
                  <Badge
                    variant={
                      activeConflict.status === 'resolved' ? 'success' : 'outline'
                    }
                  >
                    {activeConflict.status === 'resolved' ? 'Resolved' : 'Open'}
                  </Badge>
                  {activeConflict.required_staff !== null && (
                    <span className="text-xs text-muted-foreground">
                      Required: <strong>{activeConflict.required_staff}</strong> · Actual:{' '}
                      <strong>{activeConflict.available_staff ?? 0}</strong> · Shortage:{' '}
                      <strong className="text-destructive">
                        {activeConflict.shortage ?? 0}
                      </strong>
                    </span>
                  )}
                </div>

                <div className="rounded-md border border-border bg-slate-50 p-3.5 text-sm text-foreground">
                  {activeConflict.description}
                </div>

                {activeConflict.suggested_resolution && (
                  <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <strong>Suggested resolution:</strong>{' '}
                      {activeConflict.suggested_resolution}
                    </div>
                  </div>
                )}

                {/* Quick navigation links */}
                <div className="flex flex-wrap gap-2">
                  {selectedRoster && (
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to={`/roster?month=${selectedRoster.month}&year=${selectedRoster.year}&view=brand`}
                      >
                        View Affected Roster
                      </Link>
                    </Button>
                  )}
                  {activeConflict.employee && (
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/employees/${activeConflict.employee.id}`}>
                        View Employee Schedule &amp; Availability
                      </Link>
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRevalidate}
                    disabled={revalidating}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Revalidate
                  </Button>
                </div>

                {/* Rule-based Backup Recommendations */}
                {activeConflict.brand_process_id && (
                  <div className="space-y-2 border-t border-border pt-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Eligible Backup Recommendations
                    </h3>
                    {recsLoading ? (
                      <LoadingState label="Finding eligible backup employees..." />
                    ) : recommendations.length === 0 ? (
                      <div className="rounded-md border border-dashed border-border bg-slate-50 p-4 text-xs text-muted-foreground">
                        No eligible backup employee is available. Additional qualified
                        resources or a manager-approved change to staffing requirements
                        is needed.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {recommendations.map((rec) => (
                          <div
                            key={rec.employeeId}
                            className="flex flex-col justify-between gap-3 rounded-md border border-border bg-white p-3 sm:flex-row sm:items-center"
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                                <span>{rec.fullName}</span>
                                <Badge variant="outline">{rec.podName}</Badge>
                                <Badge
                                  variant={
                                    rec.assignmentType === 'backup'
                                      ? 'primary'
                                      : 'default'
                                  }
                                >
                                  {rec.assignmentType}
                                </Badge>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                Available capacity:{' '}
                                <strong className="text-foreground">
                                  {rec.remainingCapacity}%
                                </strong>{' '}
                                (proposed: {rec.proposedAllocation}%, shift{' '}
                                {rec.shiftStart}–{rec.shiftEnd})
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {rec.reason}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              disabled={
                                selectedRoster?.status !== 'draft' ||
                                applyingEmpId === rec.employeeId
                              }
                              title={
                                selectedRoster?.status !== 'draft'
                                  ? 'Create a draft revision to apply backups'
                                  : 'Assign this backup and revalidate'
                              }
                              onClick={() => handleApplyRecommendation(rec)}
                            >
                              {applyingEmpId === rec.employeeId ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <UserPlus className="h-3.5 w-3.5" />
                              )}
                              Assign Backup
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeConflict.status === 'resolved' && (
                  <div className="flex items-center gap-2 rounded-md border border-green-200 bg-green-50 p-3 text-xs text-green-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      This conflict is resolved and confirmed clear by validation.
                    </span>
                  </div>
                )}
              </>
            )}
          </DialogBody>

          <DialogFooter>
            <Button variant="outline" onClick={() => setActiveConflict(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
