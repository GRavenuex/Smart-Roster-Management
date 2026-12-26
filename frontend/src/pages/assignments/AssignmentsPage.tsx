import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Loader2, Pencil, Plus, Search, X } from 'lucide-react';
import {
  archiveAssignment,
  createAssignment,
  listAssignments,
  updateAssignment,
} from '@/services/assignmentService';
import { listEmployees } from '@/services/employeeService';
import { listBrandProcesses, listBrands } from '@/services/brandService';
import { listPods } from '@/services/podService';
import { listProcesses } from '@/services/processService';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/context/ToastContext';
import type {
  ApiPaginationMeta,
  AssignmentType,
  Brand,
  BrandProcess,
  Employee,
  EmployeeAssignment,
  Pod,
  ProcessType,
} from '@/types';
import {
  ActiveBadge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  PageHeader,
  Pagination,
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
import { formatDate, formatTime, todayIsoDate } from '@/utils/format';

export function AssignmentsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [assignments, setAssignments] = useState<EmployeeAssignment[]>([]);
  const [meta, setMeta] = useState<ApiPaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [pods, setPods] = useState<Pod[]>([]);
  const [processes, setProcesses] = useState<ProcessType[]>([]);
  const [brandProcesses, setBrandProcesses] = useState<BrandProcess[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [brandFilter, setBrandFilter] = useState(searchParams.get('brand_id') || '');
  const [podFilter, setPodFilter] = useState('');
  const [processFilter, setProcessFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [page, setPage] = useState(1);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeAssignment | null>(null);
  const [formEmployeeId, setFormEmployeeId] = useState('');
  const [formBrandId, setFormBrandId] = useState('');
  const [formBpId, setFormBpId] = useState('');
  const [formType, setFormType] = useState<AssignmentType>('primary');
  const [formAllocation, setFormAllocation] = useState('50');
  const [formShiftStart, setFormShiftStart] = useState('');
  const [formShiftEnd, setFormShiftEnd] = useState('');
  const [formEffectiveFrom, setFormEffectiveFrom] = useState(todayIsoDate());
  const [formEffectiveTo, setFormEffectiveTo] = useState('');
  const [formStatus, setFormStatus] = useState('active');
  const [formBusy, setFormBusy] = useState(false);

  const [archiving, setArchiving] = useState<EmployeeAssignment | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      listEmployees({ limit: 200 }),
      listBrands({ limit: 200 }),
      listPods(),
      listProcesses(),
      listBrandProcesses({ active_only: true }),
    ])
      .then(([empRes, brandRes, podList, procList, bpList]) => {
        setEmployees(empRes.items);
        setBrands(brandRes.items);
        setPods(podList);
        setProcesses(procList);
        setBrandProcesses(bpList);
      })
      .catch(() => {});
  }, []);

  const openCreate = useCallback(() => {
    setEditing(null);
    setFormEmployeeId('');
    setFormBrandId(brandFilter || '');
    setFormBpId('');
    setFormType('primary');
    setFormAllocation('50');
    setFormShiftStart('');
    setFormShiftEnd('');
    setFormEffectiveFrom(todayIsoDate());
    setFormEffectiveTo('');
    setFormStatus('active');
    setModalOpen(true);
  }, [brandFilter]);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      openCreate();
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, openCreate]);

  const openEdit = (a: EmployeeAssignment) => {
    setEditing(a);
    setFormEmployeeId(a.employee_id);
    setFormBrandId(a.brand_process?.brand_id || '');
    setFormBpId(a.brand_process_id);
    setFormType(a.assignment_type);
    setFormAllocation(String(a.allocation_percentage));
    setFormShiftStart(a.shift_start ? a.shift_start.slice(0, 5) : '');
    setFormShiftEnd(a.shift_end ? a.shift_end.slice(0, 5) : '');
    setFormEffectiveFrom(a.effective_from);
    setFormEffectiveTo(a.effective_to || '');
    setFormStatus(a.is_active ? 'active' : 'inactive');
    setModalOpen(true);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAssignments({
        search: debouncedSearch,
        brand_id: brandFilter,
        pod_id: podFilter,
        process_id: processFilter,
        assignment_type: typeFilter,
        status: statusFilter,
        page,
        limit: 20,
      });
      setAssignments(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assignments.');
    } finally {
      setLoading(false);
    }
  }, [
    debouncedSearch,
    brandFilter,
    podFilter,
    processFilter,
    typeFilter,
    statusFilter,
    page,
  ]);

  useEffect(() => {
    load();
  }, [load]);

  const processesForSelectedBrand = brandProcesses.filter(
    (bp) => bp.brand_id === formBrandId && bp.is_active
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEmployeeId) {
      toast.error('Employee required', 'Select an active employee.');
      return;
    }
    if (!formBpId) {
      toast.error('Process required', 'Select a brand and one of its configured processes.');
      return;
    }
    const allocNum = Number(formAllocation);
    if (!Number.isInteger(allocNum) || allocNum < 1 || allocNum > 100) {
      toast.error('Invalid allocation', 'Allocation must be a whole number from 1 to 100.');
      return;
    }
    if (formEffectiveTo && formEffectiveTo < formEffectiveFrom) {
      toast.error('Invalid date range', 'Effective end date cannot be before start date.');
      return;
    }
    if (Boolean(formShiftStart) !== Boolean(formShiftEnd)) {
      toast.error('Incomplete shift', 'Enter both shift start and end times, or leave both blank.');
      return;
    }

    setFormBusy(true);
    try {
      const payload = {
        employee_id: formEmployeeId,
        brand_process_id: formBpId,
        assignment_type: formType,
        allocation_percentage: allocNum,
        shift_start: formShiftStart || null,
        shift_end: formShiftEnd || null,
        effective_from: formEffectiveFrom,
        effective_to: formEffectiveTo || null,
        is_active: formStatus === 'active',
      };
      const res = editing
        ? await updateAssignment(editing.id, payload)
        : await createAssignment(payload);

      if (res.data.warning) {
        toast.info('Saved with capacity warning', res.data.warning);
      } else {
        toast.success(
          editing ? 'Assignment updated' : 'Assignment created',
          res.message
        );
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(
        editing ? 'Failed to update assignment' : 'Failed to create assignment',
        err instanceof Error ? err.message : 'Please review your inputs.'
      );
    } finally {
      setFormBusy(false);
    }
  };

  const confirmArchive = async () => {
    if (!archiving) return;
    setArchiveBusy(true);
    try {
      await archiveAssignment(archiving.id);
      toast.success('Assignment archived');
      setArchiving(null);
      load();
    } catch (err) {
      toast.error(
        'Failed to archive assignment',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setArchiveBusy(false);
    }
  };

  const hasFilters = Boolean(
    search || brandFilter || podFilter || processFilter || typeFilter || statusFilter !== 'active'
  );
  const clearFilters = () => {
    setSearch('');
    setBrandFilter('');
    setPodFilter('');
    setProcessFilter('');
    setTypeFilter('');
    setStatusFilter('active');
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Resource Assignments"
        description="Link employees to brand-specific processes with allocation percentages, shifts, and effective dates."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Assignment
          </Button>
        }
      />

      <Card className="mb-4 p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search employee, brand, or process..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={podFilter}
              onChange={(e) => {
                setPodFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
              aria-label="Filter by pod"
            >
              <option value="">All Pods</option>
              {pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              value={brandFilter}
              onChange={(e) => {
                setBrandFilter(e.target.value);
                setPage(1);
              }}
              className="w-40"
              aria-label="Filter by brand"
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
              onChange={(e) => {
                setProcessFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
              aria-label="Filter by process"
            >
              <option value="">All Processes</option>
              {processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.process_code} — {p.name}
                </option>
              ))}
            </Select>
            <Select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-32"
              aria-label="Filter by assignment type"
            >
              <option value="">All Types</option>
              <option value="primary">Primary</option>
              <option value="backup">Backup</option>
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-32"
              aria-label="Filter by status"
            >
              <option value="active">Active</option>
              <option value="inactive">Archived</option>
              <option value="">All Status</option>
            </Select>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState label="Loading resource assignments..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : assignments.length === 0 ? (
        <EmptyState
          title="No assignments found"
          description={
            hasFilters
              ? 'Try adjusting or clearing your filters.'
              : 'Assign an active employee to a brand process to start building coverage.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Add Assignment
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Pod</th>
                  <th className="px-4 py-2.5">Brand</th>
                  <th className="px-4 py-2.5">Process</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Allocation</th>
                  <th className="px-4 py-2.5">Effective Period</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <Link
                        to={`/employees/${a.employee_id}`}
                        className="font-medium text-foreground hover:text-primary"
                      >
                        {a.employee?.full_name || '—'}
                      </Link>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {a.employee?.employee_code}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {a.employee?.pod?.name || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-foreground">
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
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {a.brand_process?.process?.name || '—'}
                      {a.shift_start && a.shift_end && (
                        <div className="text-[11px]">
                          {formatTime(a.shift_start)}–{formatTime(a.shift_end)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge
                        variant={
                          a.assignment_type === 'primary' ? 'primary' : 'outline'
                        }
                      >
                        {a.assignment_type === 'primary' ? 'Primary' : 'Backup'}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      {a.allocation_percentage}%
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {formatDate(a.effective_from)}
                      {a.effective_to ? ` – ${formatDate(a.effective_to)}` : ' – Ongoing'}
                    </td>
                    <td className="px-4 py-2.5">
                      <ActiveBadge active={a.is_active} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Edit assignment"
                          onClick={() => openEdit(a)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {a.is_active && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="hover:text-destructive"
                            aria-label="Archive assignment"
                            onClick={() => setArchiving(a)}
                          >
                            <Archive className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination meta={meta} onPageChange={setPage} />
        </Card>
      )}

      {/* Add / Edit Assignment Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Edit Resource Assignment' : 'Add Resource Assignment'}
            </DialogTitle>
            <DialogDescription>
              Multiple assignments for the same employee and brand are allowed when
              they cover different processes.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <DialogBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Employee" htmlFor="asgn_emp" required>
                <Select
                  id="asgn_emp"
                  value={formEmployeeId}
                  onChange={(e) => setFormEmployeeId(e.target.value)}
                >
                  <option value="">Select active employee</option>
                  {employees
                    .filter((emp) => emp.is_active || emp.id === editing?.employee_id)
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.employee_code})
                      </option>
                    ))}
                </Select>
              </FormField>

              <FormField label="Brand" htmlFor="asgn_brand" required>
                <Select
                  id="asgn_brand"
                  value={formBrandId}
                  onChange={(e) => {
                    setFormBrandId(e.target.value);
                    setFormBpId('');
                  }}
                >
                  <option value="">Select active brand</option>
                  {brands
                    .filter(
                      (b) => b.is_active || b.id === editing?.brand_process?.brand_id
                    )
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.brand_code})
                      </option>
                    ))}
                </Select>
              </FormField>

              <FormField
                label="Process"
                htmlFor="asgn_proc"
                required
                hint={
                  formBrandId && processesForSelectedBrand.length === 0
                    ? 'No processes configured for this brand yet. Link a process on the Brand details page.'
                    : undefined
                }
              >
                <Select
                  id="asgn_proc"
                  value={formBpId}
                  disabled={!formBrandId}
                  onChange={(e) => setFormBpId(e.target.value)}
                >
                  <option value="">
                    {formBrandId ? 'Select process' : 'Select a brand first'}
                  </option>
                  {processesForSelectedBrand.map((bp) => (
                    <option key={bp.id} value={bp.id}>
                      {bp.process?.name} ({bp.process?.process_code})
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Assignment Type" htmlFor="asgn_type" required>
                <Select
                  id="asgn_type"
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as AssignmentType)}
                >
                  <option value="primary">Primary</option>
                  <option value="backup">Backup</option>
                </Select>
              </FormField>

              <FormField
                label="Allocation Percentage (1–100%)"
                htmlFor="asgn_alloc"
                required
                hint="Estimated share of employee working capacity."
              >
                <Input
                  id="asgn_alloc"
                  type="number"
                  min={1}
                  max={100}
                  value={formAllocation}
                  onChange={(e) => setFormAllocation(e.target.value)}
                />
              </FormField>

              <FormField label="Status" htmlFor="asgn_status">
                <Select
                  id="asgn_status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value)}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Archived</option>
                </Select>
              </FormField>

              <FormField label="Effective Start Date" htmlFor="asgn_from" required>
                <Input
                  id="asgn_from"
                  type="date"
                  value={formEffectiveFrom}
                  onChange={(e) => setFormEffectiveFrom(e.target.value)}
                />
              </FormField>

              <FormField
                label="Effective End Date (optional)"
                htmlFor="asgn_to"
                hint="Leave blank for an ongoing assignment."
              >
                <Input
                  id="asgn_to"
                  type="date"
                  value={formEffectiveTo}
                  onChange={(e) => setFormEffectiveTo(e.target.value)}
                />
              </FormField>

              <FormField label="Shift Start (optional)" htmlFor="asgn_shift_start">
                <Input
                  id="asgn_shift_start"
                  type="time"
                  value={formShiftStart}
                  onChange={(e) => setFormShiftStart(e.target.value)}
                />
              </FormField>

              <FormField label="Shift End (optional)" htmlFor="asgn_shift_end">
                <Input
                  id="asgn_shift_end"
                  type="time"
                  value={formShiftEnd}
                  onChange={(e) => setFormShiftEnd(e.target.value)}
                />
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={formBusy}>
                {formBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? 'Save Changes' : 'Create Assignment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => !open && setArchiving(null)}
        title="Archive resource assignment?"
        description="This preserves historical allocation data while removing it from active staffing counts."
        confirmLabel="Archive"
        loading={archiveBusy}
        onConfirm={confirmArchive}
      />
    </div>
  );
}
