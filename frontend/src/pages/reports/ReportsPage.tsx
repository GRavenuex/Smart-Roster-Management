import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import {
  getRosterDetail,
  getRosterReports,
  listRosterConflicts,
  listRosters,
} from '@/services/rosterService';
import { useToast } from '@/context/ToastContext';
import type { RosterHeader, RosterReportsPayload } from '@/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { downloadCsv } from '@/utils/csvExport';
import {
  CONFLICT_TYPE_LABELS,
  formatMonthYear,
} from '@/pages/roster/rosterConstants';
import { cn } from '@/utils/cn';

export function ReportsPage() {
  const toast = useToast();
  const [rosters, setRosters] = useState<RosterHeader[]>([]);
  const [selectedRosterId, setSelectedRosterId] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [processFilter, setProcessFilter] = useState('');
  const [tab, setTab] = useState<'employees' | 'coverage' | 'conflicts'>('employees');

  const [report, setReport] = useState<RosterReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    listRosters()
      .then((list) => {
        setRosters(list);
        if (list.length > 0) {
          const preferred =
            list.find((r) => r.status === 'published') ||
            list.find((r) => r.status === 'draft') ||
            list[0];
          setSelectedRosterId(preferred.id);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load rosters.');
        setLoading(false);
      });
  }, []);

  const loadReport = useCallback(async () => {
    if (!selectedRosterId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getRosterReports(selectedRosterId, {
        brand_id: brandFilter || undefined,
        process_id: processFilter || undefined,
      });
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report data.');
    } finally {
      setLoading(false);
    }
  }, [selectedRosterId, brandFilter, processFilter]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const monthTag = report
    ? `${report.roster.year}-${String(report.roster.month).padStart(2, '0')}`
    : 'export';

  const handleExportCoverageCsv = async () => {
    if (!selectedRosterId || !report) return;
    setExporting(true);
    try {
      const detail = await getRosterDetail(selectedRosterId);
      const filtered = detail.coverage.byProcessDay.filter((item) => {
        if (brandFilter && item.brandId !== brandFilter) return false;
        if (processFilter && item.processId !== processFilter) return false;
        return true;
      });
      if (filtered.length === 0) {
        toast.info('No coverage rows to export.');
        return;
      }
      downloadCsv(
        `coverage-report-${monthTag}.csv`,
        [
          'Date',
          'Brand',
          'Process',
          'Required Staffing',
          'Actual Valid Staffing',
          'Shortage',
          'Coverage Status',
        ],
        filtered.map((row) => [
          row.date,
          row.brandName,
          row.processName,
          row.requiredStaff,
          row.allocatedStaff,
          row.shortage,
          row.status,
        ])
      );
      toast.success('Coverage report exported', `coverage-report-${monthTag}.csv`);
    } catch (err) {
      toast.error(
        'Export failed',
        err instanceof Error ? err.message : 'Could not export coverage CSV.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportConflictCsv = async () => {
    if (!selectedRosterId || !report) return;
    setExporting(true);
    try {
      const conflicts = await listRosterConflicts(selectedRosterId, {
        brand_id: brandFilter || undefined,
        process_id: processFilter || undefined,
      });
      if (conflicts.length === 0) {
        toast.info('No conflict rows to export.');
        return;
      }
      downloadCsv(
        `conflict-report-${monthTag}.csv`,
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
      toast.success('Conflict report exported', `conflict-report-${monthTag}.csv`);
    } catch (err) {
      toast.error(
        'Export failed',
        err instanceof Error ? err.message : 'Could not export conflict CSV.'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports"
        description="Monthly employee totals, brand-process coverage metrics, and conflict summaries calculated directly from roster data."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {rosters.length > 0 && (
              <Select
                value={selectedRosterId}
                onChange={(e) => {
                  setSelectedRosterId(e.target.value);
                  setBrandFilter('');
                  setProcessFilter('');
                }}
                className="w-52 bg-white"
                aria-label="Select roster version"
              >
                {rosters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatMonthYear(r.month, r.year)} ({r.status} v{r.version})
                  </option>
                ))}
              </Select>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={!report || exporting}
              onClick={handleExportCoverageCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Coverage CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!report || exporting}
              onClick={handleExportConflictCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Conflicts CSV
            </Button>
          </div>
        }
      />

      {rosters.length === 0 && !loading ? (
        <EmptyState
          title="No report data available"
          description="Generate a monthly roster first to view employee summaries, coverage reports, and conflict breakdowns."
          action={
            <Button asChild size="sm">
              <Link to="/roster">Go to Monthly Roster</Link>
            </Button>
          }
        />
      ) : loading ? (
        <LoadingState label="Calculating reports from roster data..." />
      ) : error || !report ? (
        <ErrorState message={error || 'Unable to load reports.'} onRetry={loadReport} />
      ) : (
        <>
          {/* Compact top charts (max 2 lightweight SVG/CSS visualizations) */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  Employee Availability by Pod
                </h2>
                <span className="text-xs text-muted-foreground">
                  {report.referenceDate}
                </span>
              </div>
              <div className="space-y-3">
                {report.podAvailability.map((pa) => {
                  const pct =
                    pa.totalEmployees > 0
                      ? Math.round((pa.workingCount / pa.totalEmployees) * 100)
                      : 0;
                  return (
                    <div key={pa.podId} className="grid grid-cols-[110px_1fr_48px] items-center gap-3 text-xs">
                      <span className="truncate font-medium text-foreground">
                        {pa.podName}
                      </span>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-right font-medium text-muted-foreground">
                        {pa.workingCount}/{pa.totalEmployees}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  Overall Coverage Summary
                </h2>
                <span className="text-xs font-semibold text-success">
                  {report.overallCoverage.processDayCoveragePercent !== null
                    ? `${report.overallCoverage.processDayCoveragePercent}% process-days`
                    : 'N/A'}
                </span>
              </div>
              <div className="space-y-3 text-xs">
                {[
                  {
                    label: 'Fully Covered',
                    count: report.overallCoverage.coveredProcessDays,
                    total: report.overallCoverage.totalRequiredProcessDays,
                    bar: 'bg-green-500',
                  },
                  {
                    label: 'Understaffed',
                    count: report.overallCoverage.understaffedProcessDays,
                    total: report.overallCoverage.totalRequiredProcessDays,
                    bar: 'bg-amber-500',
                  },
                  {
                    label: 'Uncovered',
                    count: report.overallCoverage.uncoveredProcessDays,
                    total: report.overallCoverage.totalRequiredProcessDays,
                    bar: 'bg-red-500',
                  },
                ].map((item) => {
                  const pct =
                    item.total > 0 ? Math.round((item.count / item.total) * 100) : 0;
                  return (
                    <div
                      key={item.label}
                      className="grid grid-cols-[110px_1fr_68px] items-center gap-3"
                    >
                      <span className="font-medium text-foreground">{item.label}</span>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn('h-full rounded-full', item.bar)}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-right font-medium text-muted-foreground">
                        {item.count}/{item.total}
                      </span>
                    </div>
                  );
                })}
                <div className="border-t border-border pt-2 text-[11px] text-muted-foreground">
                  Staffing fill:{' '}
                  <strong className="text-foreground">
                    {report.overallCoverage.filledPositions}/
                    {report.overallCoverage.totalRequiredPositions} positions
                    {report.overallCoverage.staffingFillPercent !== null
                      ? ` (${report.overallCoverage.staffingFillPercent}%)`
                      : ''}
                  </strong>
                </div>
              </div>
            </Card>
          </div>

          <Tabs
            value={tab}
            onValueChange={(v) =>
              setTab(v as 'employees' | 'coverage' | 'conflicts')
            }
          >
            <TabsList className="mb-3">
              <TabsTrigger value="employees">Employee Monthly Summary</TabsTrigger>
              <TabsTrigger value="coverage">Brand &amp; Process Coverage</TabsTrigger>
              <TabsTrigger value="conflicts">Conflict Summary</TabsTrigger>
            </TabsList>

            {/* Report 1: Employee monthly summary */}
            <TabsContent value="employees">
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Employee ID</th>
                        <th className="px-4 py-2.5">Employee Name</th>
                        <th className="px-4 py-2.5">Pod</th>
                        <th className="px-3 py-2.5 text-center">Working</th>
                        <th className="px-3 py-2.5 text-center">Weekly Off</th>
                        <th className="px-3 py-2.5 text-center">Leave</th>
                        <th className="px-3 py-2.5 text-center">Comp-off</th>
                        <th className="px-3 py-2.5 text-center">Holiday Off</th>
                        <th className="px-3 py-2.5 text-center">Unavailable</th>
                        <th className="px-4 py-2.5 text-center">Total Days</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.employeeSummary.map((row) => (
                        <tr key={row.employeeId} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                            {row.employeeCode}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-foreground">
                            <Link
                              to={`/employees/${row.employeeId}`}
                              className="hover:text-primary"
                            >
                              {row.fullName}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">
                            {row.podName}
                          </td>
                          <td className="px-3 py-2.5 text-center font-medium text-green-700">
                            {row.workingDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-muted-foreground">
                            {row.weeklyOffs}
                          </td>
                          <td className="px-3 py-2.5 text-center text-red-700">
                            {row.leaveDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-purple-700">
                            {row.compOffDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-amber-800">
                            {row.holidayDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-muted-foreground">
                            {row.unavailableDays}
                          </td>
                          <td className="px-4 py-2.5 text-center font-semibold text-foreground">
                            {row.totalScheduledDays}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>

            {/* Report 2: Brand & Process coverage */}
            <TabsContent value="coverage">
              <Card className="mb-3 p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={brandFilter}
                    onChange={(e) => setBrandFilter(e.target.value)}
                    className="w-48"
                  >
                    <option value="">All Brands</option>
                    {report.brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={processFilter}
                    onChange={(e) => setProcessFilter(e.target.value)}
                    className="w-52"
                  >
                    <option value="">All Processes</option>
                    {report.processes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.code})
                      </option>
                    ))}
                  </Select>
                </div>
              </Card>

              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-sm">
                    <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Brand</th>
                        <th className="px-4 py-2.5">Process</th>
                        <th className="px-3 py-2.5 text-center">Req Days</th>
                        <th className="px-3 py-2.5 text-center">Covered</th>
                        <th className="px-3 py-2.5 text-center">Understaffed</th>
                        <th className="px-3 py-2.5 text-center">Uncovered</th>
                        <th className="px-3 py-2.5 text-center">Req Pos</th>
                        <th className="px-3 py-2.5 text-center">Filled Pos</th>
                        <th className="px-4 py-2.5 text-right">Coverage %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.brandProcessCoverage.map((row) => (
                        <tr key={row.brandProcessId} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-foreground">
                            <Link
                              to={`/brands/${row.brandId}`}
                              className="hover:text-primary"
                            >
                              {row.brandName}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground">
                            {row.processName} ({row.processCode})
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {row.requiredOperatingDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-green-700 font-medium">
                            {row.coveredDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-amber-800">
                            {row.understaffedDays}
                          </td>
                          <td className="px-3 py-2.5 text-center text-red-700">
                            {row.uncoveredDays}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {row.requiredPositions}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {row.filledPositions}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold">
                            {row.coveragePercentage !== null ? (
                              <span
                                className={
                                  row.coveragePercentage >= 95
                                    ? 'text-success'
                                    : row.coveragePercentage >= 80
                                      ? 'text-warning'
                                      : 'text-destructive'
                                }
                              >
                                {row.coveragePercentage}%
                              </span>
                            ) : (
                              'N/A'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </TabsContent>

            {/* Report 3: Conflict summary */}
            <TabsContent value="conflicts">
              <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="p-4">
                  <div className="text-xs text-muted-foreground">Total Detected</div>
                  <div className="mt-1 text-2xl font-semibold text-foreground">
                    {report.conflictSummary.totalDetected}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="text-xs text-muted-foreground">Open Critical</div>
                  <div className="mt-1 text-2xl font-semibold text-destructive">
                    {report.conflictSummary.openCritical}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="text-xs text-muted-foreground">Open Warnings</div>
                  <div className="mt-1 text-2xl font-semibold text-warning">
                    {report.conflictSummary.openWarnings}
                  </div>
                </Card>
                <Card className="p-4">
                  <div className="text-xs text-muted-foreground">Resolved</div>
                  <div className="mt-1 text-2xl font-semibold text-success">
                    {report.conflictSummary.resolved}
                  </div>
                </Card>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="overflow-hidden">
                  <div className="border-b border-border px-5 py-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Most Affected Brands
                    </h3>
                  </div>
                  {report.conflictSummary.topAffectedBrands.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      No open brand conflicts.
                    </div>
                  ) : (
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border bg-slate-50 text-xs text-muted-foreground">
                        <tr>
                          <th className="px-5 py-2">Brand</th>
                          <th className="px-3 py-2 text-center">Critical</th>
                          <th className="px-3 py-2 text-center">Warnings</th>
                          <th className="px-5 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {report.conflictSummary.topAffectedBrands.map((b) => (
                          <tr key={b.brandId}>
                            <td className="px-5 py-2.5 font-medium text-foreground">
                              {b.brandName}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <Badge variant="destructive">{b.openCritical}</Badge>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <Badge variant="warning">{b.openWarnings}</Badge>
                            </td>
                            <td className="px-5 py-2.5 text-right">
                              <Link
                                to={`/conflicts?roster_id=${report.roster.id}`}
                                className="text-xs font-medium text-primary hover:underline"
                              >
                                View
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>

                <Card className="overflow-hidden">
                  <div className="border-b border-border px-5 py-3">
                    <h3 className="text-sm font-semibold text-foreground">
                      Most Affected Processes
                    </h3>
                  </div>
                  {report.conflictSummary.topAffectedProcesses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-muted-foreground">
                      No open process conflicts.
                    </div>
                  ) : (
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border bg-slate-50 text-xs text-muted-foreground">
                        <tr>
                          <th className="px-5 py-2">Process</th>
                          <th className="px-3 py-2 text-center">Critical</th>
                          <th className="px-3 py-2 text-center">Warnings</th>
                          <th className="px-5 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {report.conflictSummary.topAffectedProcesses.map((p) => (
                          <tr key={p.processId}>
                            <td className="px-5 py-2.5 font-medium text-foreground">
                              {p.processName}{' '}
                              <span className="text-xs text-muted-foreground">
                                ({p.processCode})
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <Badge variant="destructive">{p.openCritical}</Badge>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <Badge variant="warning">{p.openWarnings}</Badge>
                            </td>
                            <td className="px-5 py-2.5 text-right">
                              <Link
                                to={`/conflicts?roster_id=${report.roster.id}`}
                                className="text-xs font-medium text-primary hover:underline"
                              >
                                View
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
