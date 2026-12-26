import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft, Loader2 } from 'lucide-react';
import { getPod, listPods, updatePod } from '@/services/podService';
import { updateEmployee } from '@/services/employeeService';
import { useToast } from '@/context/ToastContext';
import type { Employee, Pod } from '@/types';
import {
  ActiveBadge,
  ErrorState,
  FormField,
  LoadingState,
  PageHeader,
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
import { formatWeekday } from '@/utils/format';

export function PodDetailPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();

  const [pod, setPod] = useState<Pod | null>(null);
  const [allPods, setAllPods] = useState<Pod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [savingLead, setSavingLead] = useState(false);

  const [movingEmp, setMovingEmp] = useState<Employee | null>(null);
  const [targetPodId, setTargetPodId] = useState('');
  const [movingBusy, setMovingBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, podList] = await Promise.all([getPod(id), listPods()]);
      setPod(detail);
      setAllPods(podList);
      setSelectedLeadId(detail.lead_employee_id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pod.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveLead = async () => {
    if (!pod) return;
    setSavingLead(true);
    try {
      await updatePod(pod.id, { lead_employee_id: selectedLeadId || null });
      toast.success('Pod lead updated');
      load();
    } catch (err) {
      toast.error(
        'Cannot assign pod lead',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSavingLead(false);
    }
  };

  const handleMoveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingEmp || !targetPodId) return;
    setMovingBusy(true);
    try {
      await updateEmployee(movingEmp.id, { pod_id: targetPodId });
      toast.success('Employee moved', `${movingEmp.full_name} reassigned.`);
      setMovingEmp(null);
      setTargetPodId('');
      load();
    } catch (err) {
      toast.error(
        'Cannot move employee',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setMovingBusy(false);
    }
  };

  if (loading) return <LoadingState label="Loading pod details..." />;
  if (error || !pod) {
    return <ErrorState message={error || 'Pod not found.'} onRetry={load} />;
  }

  const members = pod.members || [];
  const activeMembers = members.filter((m) => m.is_active);
  const otherPods = allPods.filter((p) => p.is_active && p.id !== pod.id);

  return (
    <div className="space-y-5">
      <div className="mb-1">
        <Link
          to="/pods"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Pods
        </Link>
      </div>

      <PageHeader
        title={pod.name}
        description={`${pod.pod_code}${pod.description ? ` — ${pod.description}` : ''}`}
        actions={<ActiveBadge active={pod.is_active} />}
      />

      {/* Pod Lead assignment */}
      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <FormField
            label="Assigned Pod Lead"
            htmlFor="pod_lead_select"
            hint="Pod lead must be an active employee belonging to this pod."
            className="flex-1"
          >
            <Select
              id="pod_lead_select"
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
            >
              <option value="">No pod lead assigned</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.employee_code} — {m.designation})
                </option>
              ))}
            </Select>
          </FormField>
          <Button onClick={handleSaveLead} disabled={savingLead}>
            {savingLead && <Loader2 className="h-4 w-4 animate-spin" />}
            Update Pod Lead
          </Button>
        </div>
      </Card>

      {/* Members Table */}
      <Card className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            Pod Members ({members.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Move non-lead employees between operational pods as staffing needs evolve.
          </p>
        </div>
        {members.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No employees assigned to this pod yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">Employee ID</th>
                  <th className="px-5 py-2.5">Name</th>
                  <th className="px-5 py-2.5">Designation</th>
                  <th className="px-5 py-2.5">Preferred Off</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {members.map((emp) => {
                  const isLead = emp.id === pod.lead_employee_id;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-mono text-xs text-muted-foreground">
                        {emp.employee_code}
                      </td>
                      <td className="px-5 py-2.5 font-medium text-foreground">
                        <Link
                          to={`/employees/${emp.id}`}
                          className="hover:text-primary"
                        >
                          {emp.full_name}
                        </Link>
                        {isLead && (
                          <Badge variant="primary" className="ml-2">
                            Pod Lead
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-2.5 text-muted-foreground">
                        {emp.designation}
                      </td>
                      <td className="px-5 py-2.5 text-muted-foreground">
                        {formatWeekday(emp.preferred_weekly_off)}
                      </td>
                      <td className="px-5 py-2.5">
                        <ActiveBadge active={emp.is_active} />
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={otherPods.length === 0 || isLead}
                          title={
                            isLead
                              ? 'Reassign the pod lead before moving this employee'
                              : 'Move to another pod'
                          }
                          onClick={() => {
                            setMovingEmp(emp);
                            setTargetPodId(otherPods[0]?.id || '');
                          }}
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          Move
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

      <Dialog
        open={Boolean(movingEmp)}
        onOpenChange={(open) => !open && setMovingEmp(null)}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Move {movingEmp?.full_name}</DialogTitle>
            <DialogDescription>
              Reassign this employee from {pod.name} to another active pod.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleMoveEmployee}>
            <DialogBody>
              <FormField label="Destination Pod" htmlFor="target_pod" required>
                <Select
                  id="target_pod"
                  value={targetPodId}
                  onChange={(e) => setTargetPodId(e.target.value)}
                >
                  {otherPods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.pod_code})
                    </option>
                  ))}
                </Select>
              </FormField>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMovingEmp(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!targetPodId || movingBusy}>
                {movingBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Move Employee
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
