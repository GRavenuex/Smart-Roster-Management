import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Eye, Pencil, Plus, Search, X } from 'lucide-react';
import { archiveEmployee, listEmployees } from '@/services/employeeService';
import { listPods } from '@/services/podService';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/context/ToastContext';
import type { ApiPaginationMeta, Employee, Pod } from '@/types';
import {
  ActiveBadge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  Pagination,
} from '@/components/common';
import { Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { formatWeekday } from '@/utils/format';
import { EmployeeFormModal } from './EmployeeFormModal';

export function EmployeesPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [pods, setPods] = useState<Pod[]>([]);
  const [meta, setMeta] = useState<ApiPaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [podFilter, setPodFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [archiving, setArchiving] = useState<Employee | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  useEffect(() => {
    listPods().then(setPods).catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setEditing(null);
      setModalOpen(true);
      searchParams.delete('action');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listEmployees({
        search: debouncedSearch,
        pod_id: podFilter,
        status: statusFilter,
        page,
        limit: 15,
      });
      setEmployees(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, podFilter, statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const hasFilters = Boolean(search || podFilter || statusFilter);

  const clearFilters = () => {
    setSearch('');
    setPodFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const confirmArchive = async () => {
    if (!archiving) return;
    setArchiveBusy(true);
    try {
      await archiveEmployee(archiving.id);
      toast.success('Employee archived', `${archiving.full_name} is now inactive.`);
      setArchiving(null);
      load();
    } catch (err) {
      toast.error(
        'Cannot archive employee',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Employees"
        description="Manage operations associates, pod leads, assigned pods, and weekly-off preferences."
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </Button>
        }
      />

      <Card className="mb-4 p-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name, employee ID, or email..."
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
              className="w-44"
              aria-label="Filter by pod"
            >
              <option value="">All Pods</option>
              {pods.map((pod) => (
                <option key={pod.id} value={pod.id}>
                  {pod.name}
                </option>
              ))}
            </Select>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-36"
              aria-label="Filter by status"
            >
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Archived</option>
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
        <LoadingState label="Loading employees..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : employees.length === 0 ? (
        <EmptyState
          title="No employees found"
          description={
            hasFilters
              ? 'No employee records match your current search or filter criteria.'
              : 'Add your first employee to begin managing pods and brand assignments.'
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Employee
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Employee ID</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5">Pod</th>
                  <th className="px-4 py-2.5">Designation</th>
                  <th className="px-4 py-2.5">Preferred Off</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                      {emp.employee_code}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      <Link
                        to={`/employees/${emp.id}`}
                        className="hover:text-primary"
                      >
                        {emp.full_name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{emp.email}</td>
                    <td className="px-4 py-2.5 text-foreground">
                      {emp.pod?.name || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {emp.designation}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {formatWeekday(emp.preferred_weekly_off)}
                    </td>
                    <td className="px-4 py-2.5">
                      <ActiveBadge active={emp.is_active} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          asChild
                          variant="ghost"
                          size="icon"
                          title="View details"
                        >
                          <Link
                            to={`/employees/${emp.id}`}
                            aria-label={`View ${emp.full_name}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Edit employee"
                          aria-label={`Edit ${emp.full_name}`}
                          onClick={() => {
                            setEditing(emp);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {emp.is_active && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Archive employee"
                            aria-label={`Archive ${emp.full_name}`}
                            className="hover:text-destructive"
                            onClick={() => setArchiving(emp)}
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

      <EmployeeFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        employee={editing}
        pods={pods}
        onSaved={load}
      />

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => !open && setArchiving(null)}
        title={`Archive ${archiving?.full_name || 'employee'}?`}
        description="This marks the employee as inactive while preserving historical assignments and leave records."
        confirmLabel="Archive Employee"
        loading={archiveBusy}
        onConfirm={confirmArchive}
      />
    </div>
  );
}
