import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  getRosterEntryDetail,
  previewRosterEntryEdit,
  updateRosterEntry,
  type EditImpactPreview,
  type EntryDetailPayload,
} from '@/services/rosterService';
import { useToast } from '@/context/ToastContext';
import type { RosterAllocationItem, RosterWorkStatus } from '@/types';
import { Badge } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { FormField, LoadingState } from '@/components/common';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDate } from '@/utils/format';
import { STATUS_META } from './rosterConstants';

export function RosterEntryEditModal({
  open,
  onOpenChange,
  rosterId,
  entryId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rosterId: string | null;
  entryId: string | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<EntryDetailPayload | null>(null);
  const [workStatus, setWorkStatus] = useState<RosterWorkStatus>('WORKING');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<RosterAllocationItem[]>([]);
  const [addBpId, setAddBpId] = useState('');
  const [preview, setPreview] = useState<EditImpactPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !rosterId || !entryId) return;
    setLoading(true);
    setPreview(null);
    getRosterEntryDetail(rosterId, entryId)
      .then((data) => {
        setDetail(data);
        setWorkStatus(data.entry.work_status);
        setNotes(data.entry.notes || '');
        setAllocations(
          data.entry.allocations.map((a) => ({
            employee_assignment_id: a.employee_assignment_id,
            brand_process_id: a.brand_process_id,
            allocation_percentage: a.allocation_percentage,
            shift_start: a.shift_start ? a.shift_start.slice(0, 5) : '09:00',
            shift_end: a.shift_end ? a.shift_end.slice(0, 5) : '18:00',
            brand_name: a.brand_name,
            process_name: a.process_name,
            process_code: a.process_code,
          }))
        );
        setAddBpId('');
      })
      .catch((err) => {
        toast.error(
          'Failed to load roster cell',
          err instanceof Error ? err.message : 'Please try again.'
        );
        onOpenChange(false);
      })
      .finally(() => setLoading(false));
  }, [open, rosterId, entryId, onOpenChange, toast]);

  const isReadOnly = detail?.rosterStatus !== 'draft';
  const totalAllocation =
    workStatus === 'WORKING'
      ? allocations.reduce((sum, a) => sum + Number(a.allocation_percentage || 0), 0)
      : 0;

  const handleAddAllocation = () => {
    if (!detail || !addBpId) return;
    const asgn = detail.eligibleAssignments.find((a) => a.brand_process_id === addBpId);
    if (!asgn) return;
    if (allocations.some((a) => a.brand_process_id === addBpId)) {
      toast.info('Already allocated to this process on this date.');
      return;
    }
    const remaining = Math.max(0, 100 - totalAllocation);
    setAllocations((prev) => [
      ...prev,
      {
        employee_assignment_id: asgn.id,
        brand_process_id: asgn.brand_process_id,
        allocation_percentage: Math.min(asgn.allocation_percentage, remaining || asgn.allocation_percentage),
        shift_start: asgn.shift_start ? asgn.shift_start.slice(0, 5) : '09:00',
        shift_end: asgn.shift_end ? asgn.shift_end.slice(0, 5) : '18:00',
        brand_name: asgn.brand_name,
        process_name: asgn.process_name,
        process_code: asgn.process_code,
      },
    ]);
    setAddBpId('');
    setPreview(null);
  };

  const handlePreview = async () => {
    if (!rosterId || !entryId) return;
    setPreviewBusy(true);
    try {
      const impact = await previewRosterEntryEdit(rosterId, entryId, {
        work_status: workStatus,
        notes: notes.trim() || null,
        allocations: workStatus === 'WORKING' ? allocations : [],
      });
      setPreview(impact);
    } catch (err) {
      toast.error(
        'Cannot preview edit',
        err instanceof Error ? err.message : 'Check status and allocations.'
      );
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleSave = async () => {
    if (!rosterId || !entryId || !detail) return;
    setSaving(true);
    try {
      await updateRosterEntry(rosterId, entryId, {
        work_status: workStatus,
        notes: notes.trim() || null,
        allocations: workStatus === 'WORKING' ? allocations : [],
        expected_updated_at: detail.entry.updated_at,
        acknowledge_impact: true,
      });
      toast.success('Roster entry updated', 'Affected dates and conflicts revalidated.');
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error(
        'Cannot save roster edit',
        err instanceof Error ? err.message : 'Please review constraints.'
      );
    } finally {
      setSaving(false);
    }
  };

  const availableToAdd =
    detail?.eligibleAssignments.filter(
      (a) => !allocations.some((x) => x.brand_process_id === a.brand_process_id)
    ) || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {detail?.employee?.full_name || 'Roster Entry'}
            {detail?.entry.roster_date && (
              <span className="ml-2 font-normal text-muted-foreground">
                · {formatDate(detail.entry.roster_date)}
              </span>
            )}
          </DialogTitle>
          <DialogDescription>
            {detail?.employee?.employee_code} · {detail?.employee?.pod_name || 'Pod'}
            {detail?.entry.is_manual_override && ' · Manually edited'}
            {isReadOnly && ' · Read-only (published roster)'}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {loading || !detail ? (
            <LoadingState label="Loading entry details..." />
          ) : (
            <>
              {/* Availability banner */}
              {detail.availability.status !== 'AVAILABLE' && (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong>Mandatory constraint:</strong> {detail.availability.status.replace('_', ' ')}
                    {detail.availability.reason ? ` — ${detail.availability.reason}` : ''}.
                    Working status cannot override approved leaves or mandatory unavailability.
                  </div>
                </div>
              )}

              {detail.availability.isPreferredOff && detail.availability.status === 'AVAILABLE' && (
                <div className="rounded-md border border-blue-200 bg-blue-50 p-2.5 text-xs text-blue-800">
                  This is the employee’s preferred weekly-off day (soft preference).
                </div>
              )}

              {/* Status & notes */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Daily Work Status" htmlFor="entry_status" required>
                  <Select
                    id="entry_status"
                    value={workStatus}
                    disabled={isReadOnly}
                    onChange={(e) => {
                      const next = e.target.value as RosterWorkStatus;
                      setWorkStatus(next);
                      setPreview(null);
                    }}
                  >
                    {(Object.keys(STATUS_META) as RosterWorkStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].short} — {STATUS_META[st].label}
                      </option>
                    ))}
                  </Select>
                </FormField>

                <FormField
                  label="Allocated Capacity"
                  hint={
                    workStatus === 'WORKING'
                      ? `${100 - totalAllocation}% remaining`
                      : 'Non-working days cannot carry active allocations'
                  }
                >
                  <div className="flex h-9 items-center rounded-md border border-border bg-slate-50 px-3 text-sm font-semibold">
                    <span className={totalAllocation > 100 ? 'text-destructive' : 'text-foreground'}>
                      {totalAllocation}% / 100%
                    </span>
                  </div>
                </FormField>
              </div>

              {workStatus === 'LEAVE' && detail.availability.status !== 'LEAVE' && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                  No approved leave record exists for this date yet.{' '}
                  <Link to="/leaves-holidays?action=new-leave" className="font-medium underline">
                    Create an approved leave record
                  </Link>{' '}
                  so future validations treat it as mandatory.
                </div>
              )}

              {/* Allocations editor when WORKING */}
              {workStatus === 'WORKING' && (
                <div className="space-y-2 rounded-md border border-border p-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-foreground">
                      Daily Brand-Process Allocations
                    </h3>
                    <span className="text-[11px] text-muted-foreground">
                      Eligible assignments only
                    </span>
                  </div>

                  {allocations.length === 0 ? (
                    <p className="py-2 text-xs text-muted-foreground">
                      No brand-process allocations (employee marked standby / internal work).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {allocations.map((alloc, idx) => (
                        <div
                          key={alloc.brand_process_id}
                          className="grid grid-cols-1 items-center gap-2 rounded border border-border bg-slate-50/70 p-2.5 sm:grid-cols-[1fr_80px_95px_95px_auto]"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-foreground">
                              {alloc.brand_name || 'Brand'} — {alloc.process_name || alloc.process_code || 'Process'}
                            </div>
                          </div>
                          <Input
                            type="number"
                            min={1}
                            max={100}
                            disabled={isReadOnly}
                            value={alloc.allocation_percentage}
                            aria-label="Allocation percentage"
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setAllocations((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, allocation_percentage: val } : item
                                )
                              );
                              setPreview(null);
                            }}
                          />
                          <Input
                            type="time"
                            disabled={isReadOnly}
                            value={alloc.shift_start || '09:00'}
                            aria-label="Shift start"
                            onChange={(e) => {
                              setAllocations((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, shift_start: e.target.value } : item
                                )
                              );
                              setPreview(null);
                            }}
                          />
                          <Input
                            type="time"
                            disabled={isReadOnly}
                            value={alloc.shift_end || '18:00'}
                            aria-label="Shift end"
                            onChange={(e) => {
                              setAllocations((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, shift_end: e.target.value } : item
                                )
                              );
                              setPreview(null);
                            }}
                          />
                          {!isReadOnly && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="hover:text-destructive"
                              onClick={() => {
                                setAllocations((prev) => prev.filter((_, i) => i !== idx));
                                setPreview(null);
                              }}
                              aria-label="Remove allocation"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {!isReadOnly && availableToAdd.length > 0 && (
                    <div className="flex items-center gap-2 pt-1">
                      <Select
                        value={addBpId}
                        onChange={(e) => setAddBpId(e.target.value)}
                        className="flex-1"
                        aria-label="Add eligible process"
                      >
                        <option value="">Add eligible brand-process...</option>
                        {availableToAdd.map((a) => (
                          <option key={a.brand_process_id} value={a.brand_process_id}>
                            {a.brand_name} — {a.process_name} ({a.assignment_type}, {a.allocation_percentage}%)
                            {!a.is_operating ? ' [Closed today]' : ''}
                          </option>
                        ))}
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!addBpId}
                        onClick={handleAddAllocation}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <FormField label="Notes" htmlFor="entry_notes">
                <Textarea
                  id="entry_notes"
                  disabled={isReadOnly}
                  placeholder="Optional note explaining this override..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </FormField>

              {/* Related Conflicts */}
              {detail.relatedConflicts.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-foreground">
                    Related Open Conflicts ({detail.relatedConflicts.length})
                  </h3>
                  {detail.relatedConflicts.map((c) => (
                    <div
                      key={c.id}
                      className="rounded border border-amber-200 bg-amber-50/70 p-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 font-medium text-foreground">
                        <Badge variant={c.severity === 'critical' ? 'destructive' : 'warning'}>
                          {c.severity}
                        </Badge>
                        <span>{c.title || c.conflict_type}</span>
                      </div>
                      <p className="mt-1 text-muted-foreground">{c.description}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Impact preview */}
              {preview && (
                <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3.5 text-xs">
                  <div className="mb-2 font-semibold text-blue-900">
                    Impact Preview: {preview.previousStatus} → {preview.newStatus}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <span className="text-muted-foreground">Coverage: </span>
                      <strong>
                        {preview.coverageBefore !== null ? `${preview.coverageBefore}%` : 'N/A'} →{' '}
                        {preview.coverageAfter !== null ? `${preview.coverageAfter}%` : 'N/A'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Affected processes: </span>
                      <strong>{preview.affectedProcesses.length}</strong>
                    </div>
                  </div>
                  {preview.newCriticalConflicts.length > 0 && (
                    <div className="mt-2 space-y-1 text-red-800">
                      <div className="font-semibold">
                        <AlertTriangle className="mr-1 inline h-3.5 w-3.5" />
                        New critical conflicts ({preview.newCriticalConflicts.length}):
                      </div>
                      {preview.newCriticalConflicts.map((nc, i) => (
                        <div key={i}>• {nc.title}: {nc.description}</div>
                      ))}
                    </div>
                  )}
                  {preview.resolvedConflicts.length > 0 && (
                    <div className="mt-2 space-y-1 text-green-800">
                      <div className="font-semibold">
                        <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                        Resolved conflicts ({preview.resolvedConflicts.length}):
                      </div>
                      {preview.resolvedConflicts.map((rc, i) => (
                        <div key={i}>• {rc.title}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {!isReadOnly && (
            <>
              <Button
                variant="outline"
                onClick={handlePreview}
                disabled={previewBusy || loading}
              >
                {previewBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
                Preview Impact
              </Button>
              <Button onClick={handleSave} disabled={saving || loading}>
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save &amp; Revalidate
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
