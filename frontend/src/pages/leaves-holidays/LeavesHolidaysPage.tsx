import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Ban,
  Check,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  cancelLeave,
  createHoliday,
  createLeave,
  deleteHoliday,
  listHolidays,
  listLeaves,
  updateHoliday,
  updateLeave,
} from '@/services/leaveHolidayService';
import { listEmployees } from '@/services/employeeService';
import { useToast } from '@/context/ToastContext';
import type {
  Employee,
  Holiday,
  LeaveRecord,
  LeaveStatus,
  LeaveType,
} from '@/types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LeaveStatusBadge,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  LEAVE_STATUSES,
  LEAVE_TYPES,
  LEAVE_TYPE_LABELS,
} from '@/utils/constants';
import {
  calculateInclusiveDays,
  formatDate,
  todayIsoDate,
} from '@/utils/format';

export function LeavesHolidaysPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<'leaves' | 'holidays'>('leaves');

  // Shared
  const [employees, setEmployees] = useState<Employee[]>([]);

  // Leaves state
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [leavesError, setLeavesError] = useState<string | null>(null);
  const [empFilter, setEmpFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startFilter, setStartFilter] = useState('');
  const [endFilter, setEndFilter] = useState('');

  // Leave modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [editingLeave, setEditingLeave] = useState<LeaveRecord | null>(null);
  const [leaveEmpId, setLeaveEmpId] = useState('');
  const [leaveType, setLeaveType] = useState<LeaveType>('planned_leave');
  const [leaveStart, setLeaveStart] = useState(todayIsoDate());
  const [leaveEnd, setLeaveEnd] = useState(todayIsoDate());
  const [leaveStatus, setLeaveStatus] = useState<LeaveStatus>('pending');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [cancellingLeave, setCancellingLeave] = useState<LeaveRecord | null>(null);

  // Holidays state
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [holidaysLoading, setHolidaysLoading] = useState(true);
  const [holidaysError, setHolidaysError] = useState<string | null>(null);
  const [yearFilter, setYearFilter] = useState('2027');

  // Holiday modal
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null);
  const [holidayName, setHolidayName] = useState('');
  const [holidayDate, setHolidayDate] = useState('2027-01-01');
  const [holidayDesc, setHolidayDesc] = useState('');
  const [holidayBusy, setHolidayBusy] = useState(false);
  const [deletingHoliday, setDeletingHoliday] = useState<Holiday | null>(null);

  useEffect(() => {
    listEmployees({ limit: 200 })
      .then((res) => setEmployees(res.items))
      .catch(() => {});
  }, []);

  const loadLeaves = useCallback(async () => {
    setLeavesLoading(true);
    setLeavesError(null);
    try {
      setLeaves(
        await listLeaves({
          employee_id: empFilter,
          status: statusFilter,
          start_date: startFilter,
          end_date: endFilter,
        })
      );
    } catch (err) {
      setLeavesError(err instanceof Error ? err.message : 'Failed to load leaves.');
    } finally {
      setLeavesLoading(false);
    }
  }, [empFilter, statusFilter, startFilter, endFilter]);

  const loadHolidays = useCallback(async () => {
    setHolidaysLoading(true);
    setHolidaysError(null);
    try {
      setHolidays(await listHolidays({ year: yearFilter }));
    } catch (err) {
      setHolidaysError(
        err instanceof Error ? err.message : 'Failed to load holidays.'
      );
    } finally {
      setHolidaysLoading(false);
    }
  }, [yearFilter]);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  useEffect(() => {
    loadHolidays();
  }, [loadHolidays]);

  const openCreateLeave = useCallback(() => {
    setEditingLeave(null);
    setLeaveEmpId('');
    setLeaveType('planned_leave');
    setLeaveStart(todayIsoDate());
    setLeaveEnd(todayIsoDate());
    setLeaveStatus('pending');
    setLeaveReason('');
    setLeaveModalOpen(true);
  }, []);

  useEffect(() => {
    if (searchParams.get('action') === 'new-leave') {
      setTab('leaves');
      openCreateLeave();
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, openCreateLeave]);

  const openEditLeave = (l: LeaveRecord) => {
    setEditingLeave(l);
    setLeaveEmpId(l.employee_id);
    setLeaveType(l.leave_type);
    setLeaveStart(l.start_date);
    setLeaveEnd(l.end_date);
    setLeaveStatus(l.status);
    setLeaveReason(l.reason || '');
    setLeaveModalOpen(true);
  };

  const handleSaveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveEmpId) {
      toast.error('Employee required', 'Select an employee.');
      return;
    }
    if (leaveEnd < leaveStart) {
      toast.error('Invalid date range', 'Start date cannot be after end date.');
      return;
    }
    setLeaveBusy(true);
    try {
      const payload = {
        employee_id: leaveEmpId,
        leave_type: leaveType,
        start_date: leaveStart,
        end_date: leaveEnd,
        status: leaveStatus,
        reason: leaveReason.trim() || null,
      };
      if (editingLeave) {
        await updateLeave(editingLeave.id, payload);
        toast.success('Leave record updated');
      } else {
        await createLeave(payload);
        toast.success('Leave record added');
      }
      setLeaveModalOpen(false);
      loadLeaves();
    } catch (err) {
      toast.error(
        'Cannot save leave record',
        err instanceof Error ? err.message : 'Please review your inputs.'
      );
    } finally {
      setLeaveBusy(false);
    }
  };

  const quickStatusChange = async (leave: LeaveRecord, status: LeaveStatus) => {
    try {
      await updateLeave(leave.id, { status });
      toast.success(`Leave marked ${status}`);
      loadLeaves();
    } catch (err) {
      toast.error(
        `Cannot mark leave as ${status}`,
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const confirmCancelLeave = async () => {
    if (!cancellingLeave) return;
    try {
      await cancelLeave(cancellingLeave.id);
      toast.success('Leave cancelled');
      setCancellingLeave(null);
      loadLeaves();
    } catch (err) {
      toast.error(
        'Failed to cancel leave',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const openCreateHoliday = () => {
    setEditingHoliday(null);
    setHolidayName('');
    setHolidayDate(`${yearFilter || '2027'}-01-01`);
    setHolidayDesc('');
    setHolidayModalOpen(true);
  };

  const openEditHoliday = (h: Holiday) => {
    setEditingHoliday(h);
    setHolidayName(h.name);
    setHolidayDate(h.holiday_date);
    setHolidayDesc(h.description || '');
    setHolidayModalOpen(true);
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (holidayName.trim().length < 2) {
      toast.error('Holiday name required', 'Enter at least 2 characters.');
      return;
    }
    setHolidayBusy(true);
    try {
      const payload = {
        name: holidayName.trim(),
        holiday_date: holidayDate,
        description: holidayDesc.trim() || null,
      };
      if (editingHoliday) {
        await updateHoliday(editingHoliday.id, payload);
        toast.success('Public holiday updated');
      } else {
        await createHoliday(payload);
        toast.success('Public holiday added');
      }
      setHolidayModalOpen(false);
      loadHolidays();
    } catch (err) {
      toast.error(
        'Cannot save holiday',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setHolidayBusy(false);
    }
  };

  const confirmDeleteHoliday = async () => {
    if (!deletingHoliday) return;
    try {
      await deleteHoliday(deletingHoliday.id);
      toast.success('Public holiday deleted');
      setDeletingHoliday(null);
      loadHolidays();
    } catch (err) {
      toast.error(
        'Failed to delete holiday',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const previewDays = calculateInclusiveDays(leaveStart, leaveEnd);

  return (
    <div>
      <PageHeader
        title="Leaves & Holidays"
        description="Manage employee leave/comp-off records and configurable public holidays."
        actions={
          tab === 'leaves' ? (
            <Button onClick={openCreateLeave}>
              <Plus className="h-4 w-4" />
              Add Leave
            </Button>
          ) : (
            <Button onClick={openCreateHoliday}>
              <Plus className="h-4 w-4" />
              Add Holiday
            </Button>
          )
        }
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'leaves' | 'holidays')}>
        <TabsList className="mb-4">
          <TabsTrigger value="leaves">Employee Leaves</TabsTrigger>
          <TabsTrigger value="holidays">Public Holidays</TabsTrigger>
        </TabsList>

        {/* Tab 1: Employee Leaves */}
        <TabsContent value="leaves">
          <Card className="mb-4 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={empFilter}
                onChange={(e) => setEmpFilter(e.target.value)}
                className="w-48"
                aria-label="Filter by employee"
              >
                <option value="">All Employees</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_code})
                  </option>
                ))}
              </Select>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-36"
                aria-label="Filter by status"
              >
                <option value="">All Status</option>
                {LEAVE_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
              <Input
                type="date"
                value={startFilter}
                onChange={(e) => setStartFilter(e.target.value)}
                className="w-40"
                aria-label="Filter from date"
              />
              <Input
                type="date"
                value={endFilter}
                onChange={(e) => setEndFilter(e.target.value)}
                className="w-40"
                aria-label="Filter to date"
              />
              {(empFilter || statusFilter || startFilter || endFilter) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEmpFilter('');
                    setStatusFilter('');
                    setStartFilter('');
                    setEndFilter('');
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </Button>
              )}
            </div>
          </Card>

          {leavesLoading ? (
            <LoadingState label="Loading leave records..." />
          ) : leavesError ? (
            <ErrorState message={leavesError} onRetry={loadLeaves} />
          ) : leaves.length === 0 ? (
            <EmptyState
              title="No leave records found"
              description="Only approved leaves and comp-offs are treated as mandatory unavailability during scheduling."
              action={
                <Button size="sm" onClick={openCreateLeave}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Leave
                </Button>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Employee</th>
                      <th className="px-4 py-2.5">Leave Type</th>
                      <th className="px-4 py-2.5">Start Date</th>
                      <th className="px-4 py-2.5">End Date</th>
                      <th className="px-4 py-2.5 text-center">Days</th>
                      <th className="px-4 py-2.5">Reason</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {leaves.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-foreground">
                          <Link
                            to={`/employees/${l.employee_id}`}
                            className="hover:text-primary"
                          >
                            {l.employee?.full_name || '—'}
                          </Link>
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          {LEAVE_TYPE_LABELS[l.leave_type]}
                        </td>
                        <td className="px-4 py-2.5">{formatDate(l.start_date)}</td>
                        <td className="px-4 py-2.5">{formatDate(l.end_date)}</td>
                        <td className="px-4 py-2.5 text-center font-medium">
                          {l.total_days ?? calculateInclusiveDays(l.start_date, l.end_date)}
                        </td>
                        <td className="max-w-[200px] truncate px-4 py-2.5 text-muted-foreground">
                          {l.reason || '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <LeaveStatusBadge status={l.status} />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            {l.status === 'pending' && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-success hover:bg-green-50"
                                  title="Approve leave"
                                  aria-label="Approve leave"
                                  onClick={() => quickStatusChange(l, 'approved')}
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="text-destructive hover:bg-red-50"
                                  title="Reject leave"
                                  aria-label="Reject leave"
                                  onClick={() => quickStatusChange(l, 'rejected')}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Edit leave"
                              onClick={() => openEditLeave(l)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            {l.status !== 'cancelled' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="hover:text-destructive"
                                title="Cancel leave"
                                aria-label="Cancel leave"
                                onClick={() => setCancellingLeave(l)}
                              >
                                <Ban className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>

        {/* Tab 2: Public Holidays */}
        <TabsContent value="holidays">
          <Card className="mb-4 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="w-36"
                aria-label="Filter holidays by year"
              >
                <option value="">All Years</option>
                <option value="2026">2026</option>
                <option value="2027">2027</option>
                <option value="2028">2028</option>
              </Select>
              <span className="text-xs text-muted-foreground">
                Brand operating rules determine whether each process stays open on
                public holidays.
              </span>
            </div>
          </Card>

          {holidaysLoading ? (
            <LoadingState label="Loading public holidays..." />
          ) : holidaysError ? (
            <ErrorState message={holidaysError} onRetry={loadHolidays} />
          ) : holidays.length === 0 ? (
            <EmptyState
              title="No holidays configured"
              description="Add public holidays for the selected year."
              action={
                <Button size="sm" onClick={openCreateHoliday}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Holiday
                </Button>
              }
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5">Holiday Name</th>
                      <th className="px-5 py-2.5">Date</th>
                      <th className="px-5 py-2.5">Description</th>
                      <th className="px-5 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {holidays.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50">
                        <td className="px-5 py-2.5 font-medium text-foreground">
                          {h.name}
                        </td>
                        <td className="px-5 py-2.5 text-foreground">
                          {formatDate(h.holiday_date)}
                        </td>
                        <td className="px-5 py-2.5 text-muted-foreground">
                          {h.description || '—'}
                        </td>
                        <td className="px-5 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Edit ${h.name}`}
                              onClick={() => openEditHoliday(h)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="hover:text-destructive"
                              aria-label={`Delete ${h.name}`}
                              onClick={() => setDeletingHoliday(h)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Add/Edit Leave Modal */}
      <Dialog open={leaveModalOpen} onOpenChange={setLeaveModalOpen}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>
              {editingLeave ? 'Edit Leave Record' : 'Add Leave Record'}
            </DialogTitle>
            <DialogDescription>
              Overlapping approved leaves for the same employee are automatically
              prevented.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveLeave}>
            <DialogBody className="space-y-4">
              <FormField label="Employee" htmlFor="leave_emp" required>
                <Select
                  id="leave_emp"
                  value={leaveEmpId}
                  onChange={(e) => setLeaveEmpId(e.target.value)}
                >
                  <option value="">Select employee</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_code})
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Leave Type" htmlFor="leave_type" required>
                  <Select
                    id="leave_type"
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  >
                    {LEAVE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Status" htmlFor="leave_status" required>
                  <Select
                    id="leave_status"
                    value={leaveStatus}
                    onChange={(e) => setLeaveStatus(e.target.value as LeaveStatus)}
                  >
                    {LEAVE_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Start Date" htmlFor="leave_start" required>
                  <Input
                    id="leave_start"
                    type="date"
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                  />
                </FormField>
                <FormField
                  label="End Date"
                  htmlFor="leave_end"
                  required
                  hint={
                    previewDays > 0
                      ? `Total calendar days: ${previewDays}`
                      : undefined
                  }
                >
                  <Input
                    id="leave_end"
                    type="date"
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Reason" htmlFor="leave_reason">
                <Textarea
                  id="leave_reason"
                  placeholder="Optional leave reason or comp-off reference..."
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLeaveModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={leaveBusy}>
                {leaveBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingLeave ? 'Save Changes' : 'Create Leave'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add/Edit Holiday Modal */}
      <Dialog open={holidayModalOpen} onOpenChange={setHolidayModalOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>
              {editingHoliday ? 'Edit Public Holiday' : 'Add Public Holiday'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveHoliday}>
            <DialogBody className="space-y-4">
              <FormField label="Holiday Name" htmlFor="hol_name" required>
                <Input
                  id="hol_name"
                  placeholder="e.g. Republic Day"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                />
              </FormField>
              <FormField label="Date" htmlFor="hol_date" required>
                <Input
                  id="hol_date"
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                />
              </FormField>
              <FormField label="Description" htmlFor="hol_desc">
                <Textarea
                  id="hol_desc"
                  placeholder="Optional holiday description..."
                  value={holidayDesc}
                  onChange={(e) => setHolidayDesc(e.target.value)}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setHolidayModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={holidayBusy}>
                {holidayBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingHoliday ? 'Save Changes' : 'Add Holiday'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancellingLeave)}
        onOpenChange={(open) => !open && setCancellingLeave(null)}
        title="Cancel leave record?"
        description="The leave status will be updated to Cancelled and excluded from mandatory unavailability."
        confirmLabel="Cancel Leave"
        onConfirm={confirmCancelLeave}
      />

      <ConfirmDialog
        open={Boolean(deletingHoliday)}
        onOpenChange={(open) => !open && setDeletingHoliday(null)}
        title={`Delete ${deletingHoliday?.name || 'holiday'}?`}
        description="This permanently removes the holiday from the calendar."
        confirmLabel="Delete Holiday"
        onConfirm={confirmDeleteHoliday}
      />
    </div>
  );
}
