import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  Plus,
} from 'lucide-react';
import { fetchDashboardSummary } from '@/services/dashboardService';
import type { DashboardSummary } from '@/types';
import {
  ErrorState,
  LoadingState,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { formatDate } from '@/utils/format';
import { LEAVE_TYPE_LABELS } from '@/utils/constants';
import { formatMonthYear } from '@/pages/roster/rosterConstants';
import { cn } from '@/utils/cn';

function BrandStaffingDonut({
  single,
  multi,
  unassigned,
}: {
  single: number;
  multi: number;
  unassigned: number;
}) {
  const total = single + multi + unassigned;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const singleLen = total > 0 ? (single / total) * circumference : 0;
  const multiLen = total > 0 ? (multi / total) * circumference : 0;
  const unassignedLen = total > 0 ? (unassigned / total) * circumference : 0;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-36 w-36">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="16"
          />
          {singleLen > 0 && (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#2563EB"
              strokeWidth="16"
              strokeDasharray={`${singleLen} ${circumference}`}
              strokeDashoffset="0"
            />
          )}
          {multiLen > 0 && (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#CBD5E1"
              strokeWidth="16"
              strokeDasharray={`${multiLen} ${circumference}`}
              strokeDashoffset={`${-singleLen}`}
            />
          )}
          {unassignedLen > 0 && (
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#F59E0B"
              strokeWidth="16"
              strokeDasharray={`${unassignedLen} ${circumference}`}
              strokeDashoffset={`${-(singleLen + multiLen)}`}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-foreground">{total}</span>
          <span className="text-[11px] text-muted-foreground">Brands</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#2563EB]" />
          Single: <strong className="text-foreground">{single}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#CBD5E1]" />
          Multi: <strong className="text-foreground">{multi}</strong>
        </span>
        {unassigned > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" />
            Unassigned: <strong className="text-foreground">{unassigned}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');

  const load = useCallback(async (periodOverride?: string) => {
    setLoading(true);
    setError(null);
    try {
      const target = periodOverride ?? selectedPeriod;
      let params: { month?: number; year?: number } | undefined;
      if (target && target.includes('-')) {
        const [y, m] = target.split('-').map(Number);
        params = { year: y, month: m };
      }
      const summary = await fetchDashboardSummary(params);
      setData(summary);
      if (!target && summary.selected_year && summary.selected_month) {
        setSelectedPeriod(`${summary.selected_year}-${summary.selected_month}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [selectedPeriod]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading && !data) return <LoadingState label="Loading operations overview..." />;
  if (error || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-foreground">Operations Overview</h1>
        <ErrorState message={error || 'No dashboard data returned.'} onRetry={() => load()} />
      </div>
    );
  }

  const rs = data.current_roster_summary;
  const distinctMonths = Array.from(
    new Map(
      (data.available_rosters || []).map((r) => [`${r.year}-${r.month}`, r])
    ).values()
  );

  return (
    <div className="space-y-5">
      {/* Header matching visual layout reference */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Operations Overview
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Monitor your workforce and operational coverage. Reference date:{' '}
            <strong className="font-medium text-foreground">
              {formatDate(rs?.reference_date || data.reference_date)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {distinctMonths.length > 0 && (
            <Select
              value={selectedPeriod}
              onChange={(e) => {
                setSelectedPeriod(e.target.value);
                load(e.target.value);
              }}
              className="w-40 bg-white"
              aria-label="Select roster month"
            >
              {distinctMonths.map((r) => (
                <option key={`${r.year}-${r.month}`} value={`${r.year}-${r.month}`}>
                  {formatMonthYear(r.month, r.year)}
                </option>
              ))}
            </Select>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to="/employees?action=new">
              <Plus className="h-3.5 w-3.5" />
              Add Employee
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/brands?action=new">
              <Plus className="h-3.5 w-3.5" />
              Add Brand
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/assignments?action=new">
              <Briefcase className="h-3.5 w-3.5" />
              Assign Resource
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link to={rs ? `/conflicts?roster_id=${rs.roster_id}` : '/roster'}>
              <CalendarClock className="h-3.5 w-3.5" />
              {rs ? 'Review Conflicts' : 'Generate Roster'}
            </Link>
          </Button>
        </div>
      </div>

      {/* Primary KPI Row (matching clean 4-card top row + compact workforce metrics) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Card className="p-4">
          <div className="text-xs font-medium text-muted-foreground">Employees</div>
          <div className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
            {data.metrics.active_employees}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-muted-foreground">Brands</div>
          <div className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
            {data.metrics.total_brands}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-muted-foreground">Pods</div>
          <div className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
            {data.metrics.total_pods}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-muted-foreground">Working today</div>
          <div className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
            {rs ? rs.working_count : '—'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-muted-foreground">On Leave / WO</div>
          <div className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
            {rs ? `${rs.leave_count} / ${rs.weekly_off_count}` : `${data.metrics.approved_leaves_today} / —`}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-medium text-muted-foreground">Coverage</div>
          <div
            className={cn(
              'mt-1.5 text-2xl font-semibold tracking-tight',
              !rs || rs.coverage_percentage === null
                ? 'text-muted-foreground'
                : rs.coverage_percentage >= 95
                  ? 'text-success'
                  : rs.coverage_percentage >= 80
                    ? 'text-warning'
                    : 'text-destructive'
            )}
          >
            {rs && rs.coverage_percentage !== null
              ? `${rs.coverage_percentage}%`
              : 'N/A'}
          </div>
        </Card>
      </div>

      {/* Main visual row: Employee Availability by Pod + Brand Staffing Donut */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Employee Availability by Pod
              </h2>
              <p className="text-xs text-muted-foreground">
                {rs
                  ? `${formatMonthYear(rs.month, rs.year)} (${rs.status} v${rs.version}) · ${
                      rs.staffing_fill_percentage !== null
                        ? `Staffing fill ${rs.staffing_fill_percentage}%`
                        : 'No required positions'
                    }`
                  : 'No roster has been generated for this month.'}
              </p>
            </div>
            {rs ? (
              <div className="flex items-center gap-1.5">
                <Badge variant={rs.status === 'published' ? 'success' : 'default'}>
                  {rs.status === 'published' ? 'Published' : 'Draft'}
                </Badge>
                {rs.needs_attention && (
                  <Badge variant="destructive">
                    {rs.open_critical_conflicts} critical
                  </Badge>
                )}
              </div>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link to="/roster">Generate Roster</Link>
              </Button>
            )}
          </div>

          <div className="space-y-3.5">
            {data.pod_overview.map((pod) => {
              const working = pod.working_count ?? pod.employee_count;
              const pct =
                pod.employee_count > 0
                  ? Math.round((working / pod.employee_count) * 100)
                  : 0;
              return (
                <div
                  key={pod.id}
                  className="grid grid-cols-[110px_1fr_54px] items-center gap-3 text-sm"
                >
                  <Link
                    to={`/pods/${pod.id}`}
                    className="truncate font-medium text-foreground hover:text-primary"
                  >
                    {pod.name}
                  </Link>
                  <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-right text-xs font-semibold text-slate-600">
                    {rs ? `${working}/${pod.employee_count}` : `${pod.employee_count}`}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-5">
          <div>
            <h2 className="text-base font-semibold text-foreground">Brand Staffing</h2>
            <p className="text-xs text-muted-foreground">
              {data.brand_staffing_overview.note ||
                'Distinct active assigned employees (primary + backup).'}
            </p>
          </div>
          <div className="my-3">
            <BrandStaffingDonut
              single={data.brand_staffing_overview.single_resource}
              multi={data.brand_staffing_overview.multi_resource}
              unassigned={data.brand_staffing_overview.unassigned}
            />
          </div>
        </Card>
      </div>

      {/* Coverage Alerts (matches reference screenshot!) */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">Coverage Alerts</h2>
            {rs && rs.open_critical_conflicts > 0 && (
              <Badge variant="destructive">
                {rs.open_critical_conflicts} critical
              </Badge>
            )}
            {rs && rs.open_warnings > 0 && (
              <Badge variant="warning">{rs.open_warnings} warnings</Badge>
            )}
          </div>
          <Link
            to={rs ? `/conflicts?roster_id=${rs.roster_id}` : '/conflicts'}
            className="text-xs font-medium text-primary hover:underline"
          >
            View all conflicts
          </Link>
        </div>

        {!rs ? (
          <div className="flex flex-col items-center justify-center gap-2 p-8 text-center text-xs text-muted-foreground">
            <AlertTriangle className="h-5 w-5 text-slate-400" />
            <span>No roster has been generated for this month yet.</span>
            <Button asChild size="sm" className="mt-1">
              <Link to="/roster">Generate Roster</Link>
            </Button>
          </div>
        ) : rs.coverage_alerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No open coverage alerts for {formatMonthYear(rs.month, rs.year)}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-border">
                {rs.coverage_alerts.map((alert) => (
                  <tr key={alert.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-foreground">
                      {alert.brand_name || 'Workforce'}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {alert.process_name || alert.title}
                      {alert.shortage ? (
                        <span className="ml-2 text-xs text-destructive">
                          (-{alert.shortage} short)
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {formatDate(alert.conflict_date)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          alert.severity === 'critical' ? 'destructive' : 'warning'
                        }
                      >
                        {alert.severity === 'critical' ? 'Critical' : 'Warning'}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link
                          to={`/conflicts?roster_id=${rs.roster_id}&severity=${alert.severity}`}
                        >
                          View Conflict
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Compact Pod Overview + Next 5 Approved Upcoming Leaves */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Pod Overview</h2>
            <Link to="/pods" className="text-xs font-medium text-primary hover:underline">
              Manage pods
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2">Pod</th>
                  <th className="px-3 py-2">Lead</th>
                  <th className="px-3 py-2 text-center">Total</th>
                  <th className="px-3 py-2 text-center">Working</th>
                  <th className="px-3 py-2 text-center">Unavail</th>
                  <th className="px-4 py-2 text-center">Conflicts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.pod_overview.map((pod) => (
                  <tr key={pod.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-medium text-foreground">
                      <Link to={`/pods/${pod.id}`} className="hover:text-primary">
                        {pod.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      {pod.lead_name}
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs font-medium">
                      {pod.employee_count}
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs text-success">
                      {pod.working_count ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 text-center text-xs text-muted-foreground">
                      {pod.unavailable_count ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-center text-xs font-medium text-destructive">
                      {pod.conflict_count ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">
              Upcoming Approved Leaves
            </h2>
            <Link
              to="/leaves-holidays"
              className="text-xs font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          {data.upcoming_leaves.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No upcoming approved leaves or comp-offs.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2">Employee</th>
                    <th className="px-3 py-2">Pod</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-4 py-2">Dates</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.upcoming_leaves.map((leave) => (
                    <tr key={leave.id} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-medium text-foreground">
                        <Link
                          to={`/employees/${leave.employee_id}`}
                          className="hover:text-primary"
                        >
                          {leave.employee_name}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {leave.pod_name || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        {LEAVE_TYPE_LABELS[leave.leave_type] || leave.leave_type}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-foreground">
                        {formatDate(leave.start_date)} – {formatDate(leave.end_date)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
