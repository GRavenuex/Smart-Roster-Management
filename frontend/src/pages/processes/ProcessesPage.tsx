import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Eye, Loader2, Pencil, Plus, Search } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  archiveProcess,
  createProcess,
  listProcesses,
  updateProcess,
} from '@/services/processService';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/context/ToastContext';
import type { ProcessType } from '@/types';
import {
  ActiveBadge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Card } from '@/components/ui/card-badge';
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

const processSchema = z.object({
  process_code: z.string().trim().min(2, 'Short code is required.').max(20),
  name: z.string().trim().min(2, 'Process name is required.').max(120),
  description: z.string().max(1000),
  is_active: z.enum(['active', 'inactive']),
});

type ProcessFormValues = z.infer<typeof processSchema>;

export function ProcessesPage() {
  const toast = useToast();
  const [processes, setProcesses] = useState<ProcessType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProcessType | null>(null);
  const [archiving, setArchiving] = useState<ProcessType | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProcessFormValues>({
    resolver: zodResolver(processSchema),
    defaultValues: { process_code: '', name: '', description: '', is_active: 'active' },
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProcesses(await listProcesses({ search: debouncedSearch }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load processes.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    reset({ process_code: '', name: '', description: '', is_active: 'active' });
    setModalOpen(true);
  };

  const openEdit = (proc: ProcessType) => {
    setEditing(proc);
    reset({
      process_code: proc.process_code,
      name: proc.name,
      description: proc.description || '',
      is_active: proc.is_active ? 'active' : 'inactive',
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: ProcessFormValues) => {
    try {
      const payload = {
        process_code: values.process_code.toUpperCase(),
        name: values.name,
        description: values.description || null,
        is_active: values.is_active === 'active',
      };
      if (editing) {
        await updateProcess(editing.id, payload);
        toast.success('Process updated', `${values.name} saved.`);
      } else {
        await createProcess(payload);
        toast.success('Process created', `${values.name} added.`);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(
        editing ? 'Failed to update process' : 'Failed to create process',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const confirmArchive = async () => {
    if (!archiving) return;
    setArchiveBusy(true);
    try {
      await archiveProcess(archiving.id);
      toast.success('Process archived', `${archiving.name} is now inactive.`);
      setArchiving(null);
      load();
    } catch (err) {
      toast.error(
        'Failed to archive process',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Processes"
        description="Configure operational process types that can be linked to any D2C brand."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Process
          </Button>
        }
      />

      <Card className="mb-4 p-3.5">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search processes by name or code..."
            className="pl-9"
          />
        </div>
      </Card>

      {loading ? (
        <LoadingState label="Loading processes..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : processes.length === 0 ? (
        <EmptyState
          title="No processes found"
          description="Create operational process types such as Customer Support, ACC, or NDR."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add Process
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Process Name</th>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-center">Associated Brands</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {processes.map((proc) => (
                  <tr key={proc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      <Link
                        to={`/processes/${proc.id}`}
                        className="hover:text-primary"
                      >
                        {proc.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">
                      {proc.process_code}
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-muted-foreground">
                      {proc.description || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-center font-medium text-foreground">
                      {proc.brand_count ?? 0}
                    </td>
                    <td className="px-4 py-2.5">
                      <ActiveBadge active={proc.is_active} />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button asChild variant="ghost" size="icon">
                          <Link
                            to={`/processes/${proc.id}`}
                            aria-label={`View ${proc.name}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${proc.name}`}
                          onClick={() => openEdit(proc)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {proc.is_active && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="hover:text-destructive"
                            aria-label={`Archive ${proc.name}`}
                            onClick={() => setArchiving(proc)}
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
        </Card>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Process' : 'Add Process'}</DialogTitle>
            <DialogDescription>
              Process names and short codes must be unique.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <DialogBody className="space-y-4">
              <FormField
                label="Process Name"
                htmlFor="proc_name"
                required
                error={errors.name?.message}
              >
                <Input
                  id="proc_name"
                  placeholder="e.g. Escalation Desk"
                  {...register('name')}
                />
              </FormField>
              <FormField
                label="Short Code"
                htmlFor="proc_code"
                required
                error={errors.process_code?.message}
              >
                <Input
                  id="proc_code"
                  placeholder="e.g. ESC"
                  {...register('process_code')}
                />
              </FormField>
              <FormField
                label="Description"
                htmlFor="proc_desc"
                error={errors.description?.message}
              >
                <Textarea
                  id="proc_desc"
                  placeholder="Describe the operational workflow..."
                  {...register('description')}
                />
              </FormField>
              <FormField label="Status" htmlFor="proc_status">
                <Select id="proc_status" {...register('is_active')}>
                  <option value="active">Active</option>
                  <option value="inactive">Archived</option>
                </Select>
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
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? 'Save Changes' : 'Create Process'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => !open && setArchiving(null)}
        title={`Archive ${archiving?.name || 'process'}?`}
        description="This marks the process as inactive while preserving existing brand mappings."
        confirmLabel="Archive Process"
        loading={archiveBusy}
        onConfirm={confirmArchive}
      />
    </div>
  );
}
