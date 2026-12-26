import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  createAvailability,
  deleteAvailability,
  getEmployee,
  updateEmployee,
} from '@/services/employeeService';
import { listPods } from '@/services/podService';
import { useToast } from '@/context/ToastContext';
import type { EmployeeAvailability, EmployeeDetail, Pod } from '@/types';
import {
  ActiveBadge,
  ConfirmDialog,
  ErrorState,
  FormField,
  LeaveStatusBadge,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDate, formatTime, formatWeekday } from '@/utils/format';
import { LEAVE_TYPE_LABELS, WEEKDAYS } from '@/utils/constants';
import { EmployeeFormModal } from './EmployeeFormModal';

export function EmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();

  const [employee, setEmployee] = useState<EmployeeDetail | null>(null);
  const [pods, setPods] = useState<Pod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  // Quick preference update
  const [prefOff, setPrefOff] = useState('');
  const [offsPerWeek, setOffsPerWeek] = useState(1);
  const [savingPref, setSavingPref] = useState(false);

  // Availability modal
  const [availOpen, setAvailOpen] = useState(false);
  const [availType, setAvailType] = useState<'recurring_weekday' | 'date_range'>(
    'recurring_weekday'
  );
  const [availWeekday, setAvailWeekday] = useState('7');
  const [availStart, setAvailStart] = useState('');
  const [availEnd, setAvailEnd] = useState('');
  const [availMandatory, setAvailMandatory] = useState('true');
  const [availReason, setAvailReason] = useState('');
  const [availBusy, setAvailBusy] = useState(false);
  const [deletingAvail, setDeletingAvail] =
    useState<EmployeeAvailability | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, podList] = await Promise.all([getEmployee(id), listPods()]);
      setEmployee(detail);
      setPods(podList);
      setPrefOff(detail.preferred_weekly_off ? String(detail.preferred_weekly_off) : '');
      setOffsPerWeek(detail.weekly_offs_per_week);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load employee.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSavePreference = async () => {
    if (!employee) return;
    setSavingPref(true);
    try {
      await updateEmployee(employee.id, {
        preferred_weekly_off: prefOff ? Number(prefOff) : null,
        weekly_offs_per_week: offsPerWeek,
      });
      toast.success('Weekly-off preference updated');
      load();
    } catch (err) {
      toast.error(
        'Update failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSavingPref(false);
    }
  };

  const handleAddAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    if (availType === 'date_range') {
      if (!availStart || !availEnd) {
        toast.error('Dates required', 'Select both start and end dates.');
        return;
      }
      if (availEnd < availStart) {
        toast.error('Invalid date range', 'End date cannot be before start date.');
        return;
      }
    }

    setAvailBusy(true);
    try {
      await createAvailability(employee.id, {
        availability_type: availType,
        weekday: availType === 'recurring_weekday' ? Number(availWeekday) : null,
        start_date: availType === 'date_range' ? availStart : null,
        end_date: availType === 'date_range' ? availEnd : null,
        is_available: false,
        is_mandatory: availMandatory === 'true',
        reason: availReason.trim() || null,
      });
      toast.success('Availability rule added');
      setAvailOpen(false);
      setAvailReason('');
      setAvailStart('');
      setAvailEnd('');
      load();
    } catch (err) {
      toast.error(
        'Failed to add availability',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setAvailBusy(false);
    }
  };

  const confirmDeleteAvail = async () => {
    if (!deletingAvail) return;
    try {
      await deleteAvailability(deletingAvail.id);
      toast.success('Availability rule removed');
      setDeletingAvail(null);
      load();
    } catch (err) {
      toast.error(
        'Failed to delete rule',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  if (loading) return <LoadingState label="Loading employee profile..." />;
  if (error || !employee) {
    return (
      <div>
        <ErrorState message={error || 'Employee not found.'} onRetry={load} />
      </div>
    );
  }

  const distinctBrands = Array.from(
    new Map(
      employee.assignments
        .filter((a) => a.is_active && a.brand_process?.brand)
        .map((a) => [a.brand_process!.brand!.id, a.brand_process!.brand!])
    ).values()
  );

  return (
    <div className="space-y-5">
      <div className="mb-1">
        <Link
          to="/employees"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Employees
        </Link>
      </div>

      <PageHeader
        title={employee.full_name}
        description={`${employee.employee_code} · ${employee.designation} · ${employee.pod?.name || 'No Pod'}`}
        actions={
          <>
            <ActiveBadge active={employee.is_active} />
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit Employee
            </Button>
          </>
        }
      />

      {/* Profile overview */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Employment Information
          </h2>
          <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Email</dt>
              <dd className="font-medium text-foreground">{employee.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Phone</dt>
              <dd className="font-medium text-foreground">{employee.phone || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Assigned Pod</dt>
              <dd className="font-medium text-foreground">
                {employee.pod ? (
                  <Link
                    to={`/pods/${employee.pod.id}`}
                    className="text-primary hover:underline"
                  >
                    {employee.pod.name}
                  </Link>
                ) : (
                  '—'
                )}
                {employee.leading_pods.length > 0 && (
                  <Badge variant="primary" className="ml-2">
                    Pod Lead
                  </Badge>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Joining Date</dt>
              <dd className="font-medium text-foreground">
                {formatDate(employee.joining_date)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                Active Allocation Total
              </dt>
              <dd className="font-medium text-foreground">
                <span
                  className={
                    employee.active_allocation_total > 100
                      ? 'text-warning'
                      : 'text-foreground'
                  }
                >
                  {employee.active_allocation_total}%
                </span>
                {employee.active_allocation_total > 100 && (
                  <span className="ml-2 text-xs text-warning">
                    Exceeds 100% capacity
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Assigned Brands</dt>
              <dd className="mt-0.5 flex flex-wrap gap-1">
                {distinctBrands.length === 0 ? (
                  <span className="text-xs text-muted-foreground">None</span>
                ) : (
                  distinctBrands.map((b) => (
                    <Link key={b.id} to={`/brands/${b.id}`}>
                      <Badge variant="outline" className="hover:border-primary">
                        {b.name}
                      </Badge>
                    </Link>
                  ))
                )}
              </dd>
            </div>
            {employee.notes && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Notes</dt>
                <dd className="mt-0.5 text-sm text-foreground">{employee.notes}</dd>
              </div>
            )}
          </dl>
        </Card>

        {/* Weekly-off preference card */}
        <Card className="p-5">
          <h2 className="mb-1 text-sm font-semibold text-foreground">
            Weekly-Off Preference
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Preferred off is a soft preference. Mandatory unavailability is
            configured separately below.
          </p>
          <div className="space-y-3">
            <FormField label="Preferred Weekly-Off Day" htmlFor="detail_pref_off">
              <Select
                id="detail_pref_off"
                value={prefOff}
                onChange={(e) => setPrefOff(e.target.value)}
              >
                <option value="">No preference</option>
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={String(d.value)}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Weekly Offs Per Week" htmlFor="detail_offs_week">
              <Input
                id="detail_offs_week"
                type="number"
                min={0}
                max={3}
                value={offsPerWeek}
                onChange={(e) => setOffsPerWeek(Number(e.target.value))}
              />
            </FormField>
            <Button
              size="sm"
              className="w-full"
              onClick={handleSavePreference}
              disabled={savingPref}
            >
              {savingPref && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Preference
            </Button>
          </div>
        </Card>
      </div>

      {/* Availability Configuration */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-border px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Availability &amp; Unavailability Rules
            </h2>
            <p className="text-xs text-muted-foreground">
              Configure recurring unavailable weekdays or specific blocked dates
              (mandatory vs. preferred).
            </p>
          </div>
          <Button size="sm" onClick={() => setAvailOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add Unavailability
          </Button>
        </div>

        {employee.availability.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No custom availability constraints recorded. Preferred weekly off is{' '}
            <strong>{formatWeekday(employee.preferred_weekly_off)}</strong>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Type</th>
                  <th className="px-5 py-2.5">Schedule / Dates</th>
                  <th className="px-5 py-2.5">Constraint</th>
                  <th className="px-5 py-2.5">Reason / Notes</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employee.availability.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 text-foreground">
                      {item.availability_type === 'recurring_weekday'
                        ? 'Recurring Weekday'
                        : 'Specific Dates'}
                    </td>
                    <td className="px-5 py-2.5 font-medium text-foreground">
                      {item.availability_type === 'recurring_weekday'
                        ? `Every ${formatWeekday(item.weekday)}`
                        : `${formatDate(item.start_date)} – ${formatDate(item.end_date)}`}
                    </td>
                    <td className="px-5 py-2.5">
                      <Badge variant={item.is_mandatory ? 'destructive' : 'warning'}>
                        {item.is_mandatory ? 'Mandatory' : 'Preference'}
                      </Badge>
                    </td>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      {item.reason || '—'}
                    </td>
                    <td className="px-5 py-2.5 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hover:text-destructive"
                        aria-label="Delete availability rule"
                        onClick={() => setDeletingAvail(item)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Assigned Brand Processes */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Assigned Brands &amp; Processes
            </h2>
            <p className="text-xs text-muted-foreground">
              Active and historical process allocations
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/assignments">Manage Assignments</Link>
          </Button>
        </div>
        {employee.assignments.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No resource assignments yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Brand</th>
                  <th className="px-5 py-2.5">Process</th>
                  <th className="px-5 py-2.5">Type</th>
                  <th className="px-5 py-2.5">Allocation</th>
                  <th className="px-5 py-2.5">Shift</th>
                  <th className="px-5 py-2.5">Effective</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employee.assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-medium text-foreground">
                      {a.brand_process?.brand ? (
                        <Link
                          to={`/brands/${a.brand_process.brand.id}`}
                          className="hover:text-primary"
                        >
                          {a.brand_process.brand.name}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      {a.brand_process?.process?.name || '—'}
                    </td>
                    <td className="px-5 py-2.5">
                      <Badge
                        variant={
                          a.assignment_type === 'primary' ? 'primary' : 'outline'
                        }
                      >
                        {a.assignment_type === 'primary' ? 'Primary' : 'Backup'}
                      </Badge>
                    </td>
                    <td className="px-5 py-2.5 text-foreground">
                      {a.allocation_percentage}%
                    </td>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      {a.shift_start && a.shift_end
                        ? `${formatTime(a.shift_start)}–${formatTime(a.shift_end)}`
                        : 'Default'}
                    </td>
                    <td className="px-5 py-2.5 text-xs text-muted-foreground">
                      {formatDate(a.effective_from)}
                      {a.effective_to ? ` → ${formatDate(a.effective_to)}` : ' → Ongoing'}
                    </td>
                    <td className="px-5 py-2.5">
                      <ActiveBadge active={a.is_active} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Upcoming Leaves */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Upcoming Leaves</h2>
          <Button asChild variant="outline" size="sm">
            <Link to="/leaves-holidays">Leaves &amp; Holidays</Link>
          </Button>
        </div>
        {employee.upcoming_leaves.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No upcoming leaves for this employee.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Type</th>
                  <th className="px-5 py-2.5">Start Date</th>
                  <th className="px-5 py-2.5">End Date</th>
                  <th className="px-5 py-2.5">Reason</th>
                  <th className="px-5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employee.upcoming_leaves.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-2.5 font-medium text-foreground">
                      {LEAVE_TYPE_LABELS[l.leave_type]}
                    </td>
                    <td className="px-5 py-2.5">{formatDate(l.start_date)}</td>
                    <td className="px-5 py-2.5">{formatDate(l.end_date)}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">
                      {l.reason || '—'}
                    </td>
                    <td className="px-5 py-2.5">
                      <LeaveStatusBadge status={l.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <EmployeeFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        employee={employee}
        pods={pods}
        onSaved={load}
      />

      {/* Add Availability Dialog */}
      <Dialog open={availOpen} onOpenChange={setAvailOpen}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>Add Availability Rule</DialogTitle>
            <DialogDescription>
              Record recurring weekly unavailability or specific unavailable dates.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddAvailability}>
            <DialogBody className="space-y-4">
              <FormField label="Rule Type" htmlFor="avail_type" required>
                <Select
                  id="avail_type"
                  value={availType}
                  onChange={(e) =>
                    setAvailType(
                      e.target.value as 'recurring_weekday' | 'date_range'
                    )
                  }
                >
                  <option value="recurring_weekday">Recurring Weekday</option>
                  <option value="date_range">Specific Date Range</option>
                </Select>
              </FormField>

              {availType === 'recurring_weekday' ? (
                <FormField label="Weekday" htmlFor="avail_weekday" required>
                  <Select
                    id="avail_weekday"
                    value={availWeekday}
                    onChange={(e) => setAvailWeekday(e.target.value)}
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d.value} value={String(d.value)}>
                        {d.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField label="Start Date" htmlFor="avail_start" required>
                    <Input
                      id="avail_start"
                      type="date"
                      value={availStart}
                      onChange={(e) => setAvailStart(e.target.value)}
                    />
                  </FormField>
                  <FormField label="End Date" htmlFor="avail_end" required>
                    <Input
                      id="avail_end"
                      type="date"
                      value={availEnd}
                      onChange={(e) => setAvailEnd(e.target.value)}
                    />
                  </FormField>
                </div>
              )}

              <FormField label="Enforcement Level" htmlFor="avail_mandatory" required>
                <Select
                  id="avail_mandatory"
                  value={availMandatory}
                  onChange={(e) => setAvailMandatory(e.target.value)}
                >
                  <option value="true">Mandatory unavailability (hard constraint)</option>
                  <option value="false">Preferred day off (soft preference)</option>
                </Select>
              </FormField>

              <FormField label="Notes / Reason" htmlFor="avail_reason">
                <Textarea
                  id="avail_reason"
                  placeholder="Optional reason or notes..."
                  value={availReason}
                  onChange={(e) => setAvailReason(e.target.value)}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAvailOpen(false)}
                disabled={availBusy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={availBusy}>
                {availBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Add Rule
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingAvail)}
        onOpenChange={(open) => !open && setDeletingAvail(null)}
        title="Remove availability rule?"
        description="This removes the selected availability constraint for this employee."
        confirmLabel="Remove"
        onConfirm={confirmDeleteAvail}
      />
    </div>
  );
}
