import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  addBrandProcess,
  getBrand,
  removeBrandProcess,
} from '@/services/brandService';
import { listProcesses } from '@/services/processService';
import { useToast } from '@/context/ToastContext';
import type { BrandDetail, BrandProcess, ProcessType } from '@/types';
import {
  ActiveBadge,
  ConfirmDialog,
  ErrorState,
  FormField,
  LoadingState,
  PageHeader,
  ResourceTypeBadge,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { OPERATING_PATTERN_LABELS } from '@/utils/constants';
import { formatTime } from '@/utils/format';
import { BrandFormModal } from './BrandFormModal';

export function BrandDetailPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();

  const [brand, setBrand] = useState<BrandDetail | null>(null);
  const [processes, setProcesses] = useState<ProcessType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [addProcOpen, setAddProcOpen] = useState(false);
  const [selectedProcessId, setSelectedProcessId] = useState('');
  const [addingProc, setAddingProc] = useState(false);
  const [removingBp, setRemovingBp] = useState<BrandProcess | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, procList] = await Promise.all([getBrand(id), listProcesses()]);
      setBrand(detail);
      setProcesses(procList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load brand.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand || !selectedProcessId) return;
    setAddingProc(true);
    try {
      await addBrandProcess({ brand_id: brand.id, process_id: selectedProcessId });
      toast.success('Process linked to brand');
      setAddProcOpen(false);
      setSelectedProcessId('');
      load();
    } catch (err) {
      toast.error(
        'Cannot link process',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setAddingProc(false);
    }
  };

  const confirmRemoveBp = async () => {
    if (!removingBp) return;
    try {
      const res = await removeBrandProcess(removingBp.id);
      toast.success('Brand process updated', res.message);
      setRemovingBp(null);
      load();
    } catch (err) {
      toast.error(
        'Failed to remove process',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  if (loading) return <LoadingState label="Loading brand details..." />;
  if (error || !brand) {
    return <ErrorState message={error || 'Brand not found.'} onRetry={load} />;
  }

  const linkedProcessIds = new Set(brand.brand_processes.map((bp) => bp.process_id));
  const availableProcesses = processes.filter(
    (p) => p.is_active && !linkedProcessIds.has(p.id)
  );

  return (
    <div className="space-y-5">
      <div className="mb-1">
        <Link
          to="/brands"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Brands
        </Link>
      </div>

      <PageHeader
        title={brand.name}
        description={`${brand.brand_code} · ${brand.industry}${
          brand.description ? ` — ${brand.description}` : ''
        }`}
        actions={
          <>
            <ResourceTypeBadge type={brand.resource_type} />
            <ActiveBadge active={brand.is_active} />
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit Brand
            </Button>
          </>
        }
      />

      {/* Brand Processes & Operating Rules */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-border px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Processes &amp; Operating Rules
            </h2>
            <p className="text-xs text-muted-foreground">
              Each process under this brand maintains its own working rule and
              minimum staffing requirement.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={`/working-rules?brand_id=${brand.id}`}>
                Configure Rules
              </Link>
            </Button>
            <Button
              size="sm"
              onClick={() => setAddProcOpen(true)}
              disabled={availableProcesses.length === 0}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Process
            </Button>
          </div>
        </div>

        {brand.brand_processes.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No processes linked to this brand yet. Click "Add Process" to configure
            operations.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Process</th>
                  <th className="px-5 py-2.5">Operating Pattern</th>
                  <th className="px-5 py-2.5">Min Staff</th>
                  <th className="px-5 py-2.5">Holidays</th>
                  <th className="px-5 py-2.5">Shift</th>
                  <th className="px-5 py-2.5">Assigned Staff</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {brand.brand_processes.map((bp) => {
                  const rule = bp.working_rule;
                  const activeAsgns = (bp.assignments || []).filter((a) => a.is_active);
                  return (
                    <tr key={bp.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="font-medium text-foreground">
                          {bp.process?.name || 'Process'}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {bp.process?.process_code}{' '}
                          {!bp.is_active && '(Archived)'}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {rule ? (
                          OPERATING_PATTERN_LABELS[rule.operating_pattern]
                        ) : (
                          <Badge variant="warning">Rule not set</Badge>
                        )}
                      </td>
                      <td className="px-5 py-3 font-medium text-foreground">
                        {rule ? rule.minimum_staff : '—'}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {rule
                          ? rule.works_on_public_holidays
                            ? 'Working'
                            : 'Closed'
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {rule?.shift_start && rule?.shift_end
                          ? `${formatTime(rule.shift_start)}–${formatTime(rule.shift_end)}`
                          : '—'}
                      </td>
                      <td className="px-5 py-3">
                        {activeAsgns.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            Unassigned
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {activeAsgns.map((a) => (
                              <Link
                                key={a.id}
                                to={`/employees/${a.employee_id}`}
                              >
                                <Badge
                                  variant={
                                    a.assignment_type === 'primary'
                                      ? 'primary'
                                      : 'outline'
                                  }
                                  className="hover:border-primary"
                                >
                                  {a.employee?.full_name || 'Employee'} (
                                  {a.allocation_percentage}%)
                                </Badge>
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="hover:text-destructive"
                          title="Remove process from brand"
                          aria-label="Remove process"
                          onClick={() => setRemovingBp(bp)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Quick link to assign employees */}
      <Card className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Manage Resource Assignments
          </h3>
          <p className="text-xs text-muted-foreground">
            Assign primary or backup employees to {brand.name} processes with
            allocation percentages and shift times.
          </p>
        </div>
        <Button asChild size="sm">
          <Link to={`/assignments?brand_id=${brand.id}`}>
            Assign Employees
          </Link>
        </Button>
      </Card>

      <BrandFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        brand={brand}
        onSaved={load}
      />

      <Dialog open={addProcOpen} onOpenChange={setAddProcOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Add Process to {brand.name}</DialogTitle>
            <DialogDescription>
              Link an operational process so you can configure rules and assign
              employees.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddProcess}>
            <DialogBody>
              <FormField label="Select Process" htmlFor="add_bp_proc" required>
                <Select
                  id="add_bp_proc"
                  value={selectedProcessId}
                  onChange={(e) => setSelectedProcessId(e.target.value)}
                >
                  <option value="">Choose a process...</option>
                  {availableProcesses.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.process_code})
                    </option>
                  ))}
                </Select>
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddProcOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!selectedProcessId || addingProc}>
                {addingProc && <Loader2 className="h-4 w-4 animate-spin" />}
                Add Process
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(removingBp)}
        onOpenChange={(open) => !open && setRemovingBp(null)}
        title={`Remove ${removingBp?.process?.name || 'process'}?`}
        description="If active assignments or working rules exist, the link will be archived safely instead of permanently deleted."
        confirmLabel="Remove"
        onConfirm={confirmRemoveBp}
      />
    </div>
  );
}
