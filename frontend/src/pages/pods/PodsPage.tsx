import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Eye, Loader2, Pencil, Plus, Users } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { archivePod, createPod, listPods, updatePod } from '@/services/podService';
import { useToast } from '@/context/ToastContext';
import type { Pod } from '@/types';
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

const podSchema = z.object({
  pod_code: z.string().trim().min(2, 'Pod code is required.').max(30),
  name: z.string().trim().min(2, 'Pod name is required.').max(100),
  description: z.string().max(1000),
  is_active: z.enum(['active', 'inactive']),
});

type PodFormValues = z.infer<typeof podSchema>;

export function PodsPage() {
  const toast = useToast();
  const [pods, setPods] = useState<Pod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Pod | null>(null);
  const [archiving, setArchiving] = useState<Pod | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PodFormValues>({
    resolver: zodResolver(podSchema),
    defaultValues: { pod_code: '', name: '', description: '', is_active: 'active' },
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPods(await listPods());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pods.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    reset({ pod_code: '', name: '', description: '', is_active: 'active' });
    setModalOpen(true);
  };

  const openEdit = (pod: Pod) => {
    setEditing(pod);
    reset({
      pod_code: pod.pod_code,
      name: pod.name,
      description: pod.description || '',
      is_active: pod.is_active ? 'active' : 'inactive',
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: PodFormValues) => {
    try {
      const payload = {
        pod_code: values.pod_code,
        name: values.name,
        description: values.description || null,
        is_active: values.is_active === 'active',
      };
      if (editing) {
        await updatePod(editing.id, payload);
        toast.success('Pod updated', `${values.name} saved.`);
      } else {
        await createPod(payload);
        toast.success(
          'Pod created',
          'Add or move employees into this pod, then assign a pod lead.'
        );
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(
        editing ? 'Failed to update pod' : 'Failed to create pod',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const confirmArchive = async () => {
    if (!archiving) return;
    setArchiveBusy(true);
    try {
      await archivePod(archiving.id);
      toast.success('Pod archived', `${archiving.name} is now inactive.`);
      setArchiving(null);
      load();
    } catch (err) {
      toast.error(
        'Cannot archive pod',
        err instanceof Error ? err.message : 'Reassign active members first.'
      );
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Pods"
        description="Organize employees into operational pods managed by pod leads."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Pod
          </Button>
        }
      />

      {loading ? (
        <LoadingState label="Loading pods..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : pods.length === 0 ? (
        <EmptyState
          title="No pods created"
          description="Create an operational pod before onboarding employees."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add Pod
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-2">
          {pods.map((pod) => (
            <Card key={pod.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      to={`/pods/${pod.id}`}
                      className="text-base font-semibold text-foreground hover:text-primary"
                    >
                      {pod.name}
                    </Link>
                    <p className="font-mono text-xs text-muted-foreground">
                      {pod.pod_code}
                    </p>
                  </div>
                  <ActiveBadge active={pod.is_active} />
                </div>

                {pod.description && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {pod.description}
                  </p>
                )}

                <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md border border-border bg-slate-50 p-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Pod Lead</dt>
                    <dd className="mt-0.5 font-medium text-foreground">
                      {pod.lead_employee ? (
                        <Link
                          to={`/employees/${pod.lead_employee.id}`}
                          className="hover:text-primary"
                        >
                          {pod.lead_employee.full_name}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">Not assigned</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Active Members</dt>
                    <dd className="mt-0.5 flex items-center gap-1 font-medium text-foreground">
                      <Users className="h-3.5 w-3.5 text-muted-foreground" />
                      {pod.active_employee_count ?? 0}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 flex items-center justify-end gap-1.5 border-t border-border pt-3">
                <Button asChild variant="outline" size="sm">
                  <Link to={`/pods/${pod.id}`}>
                    <Eye className="h-3.5 w-3.5" />
                    Manage Members
                  </Link>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${pod.name}`}
                  onClick={() => openEdit(pod)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                {pod.is_active && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="hover:text-destructive"
                    aria-label={`Archive ${pod.name}`}
                    onClick={() => setArchiving(pod)}
                  >
                    <Archive className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Pod' : 'Add Pod'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'Update pod metadata. Assign pod leads from the pod members view.'
                : 'You can assign a pod lead after adding employees to this pod.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <DialogBody className="space-y-4">
              <FormField
                label="Pod Code"
                htmlFor="pod_code"
                required
                error={errors.pod_code?.message}
              >
                <Input
                  id="pod_code"
                  placeholder="e.g. POD-EPSILON"
                  {...register('pod_code')}
                />
              </FormField>
              <FormField
                label="Pod Name"
                htmlFor="pod_name"
                required
                error={errors.name?.message}
              >
                <Input
                  id="pod_name"
                  placeholder="e.g. Pod Epsilon"
                  {...register('name')}
                />
              </FormField>
              <FormField
                label="Description"
                htmlFor="pod_desc"
                error={errors.description?.message}
              >
                <Textarea
                  id="pod_desc"
                  placeholder="Optional pod responsibilities..."
                  {...register('description')}
                />
              </FormField>
              <FormField label="Status" htmlFor="pod_status">
                <Select id="pod_status" {...register('is_active')}>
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
                {editing ? 'Save Changes' : 'Create Pod'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => !open && setArchiving(null)}
        title={`Archive ${archiving?.name || 'pod'}?`}
        description="Pods with active employees cannot be archived until all active members are moved to another pod."
        confirmLabel="Archive Pod"
        loading={archiveBusy}
        onConfirm={confirmArchive}
      />
    </div>
  );
}
