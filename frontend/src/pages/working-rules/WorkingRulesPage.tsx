import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  createWorkingRule,
  deleteWorkingRule,
  listWorkingRules,
  updateWorkingRule,
} from '@/services/workingRuleService';
import { listBrandProcesses, listBrands } from '@/services/brandService';
import { listProcesses } from '@/services/processService';
import { useToast } from '@/context/ToastContext';
import type {
  Brand,
  BrandProcess,
  DateStaffingOverride,
  OperatingPattern,
  ProcessType,
  WorkingRule,
} from '@/types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Badge, Card } from '@/components/ui/card-badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Checkbox, Switch } from '@/components/ui/controls';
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
  OPERATING_PATTERNS,
  OPERATING_PATTERN_LABELS,
  WEEKDAYS,
} from '@/utils/constants';
import { formatTime } from '@/utils/format';

export function WorkingRulesPage() {
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const [rules, setRules] = useState<WorkingRule[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [processes, setProcesses] = useState<ProcessType[]>([]);
  const [brandProcesses, setBrandProcesses] = useState<BrandProcess[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [brandFilter, setBrandFilter] = useState(searchParams.get('brand_id') || '');
  const [processFilter, setProcessFilter] = useState('');
  const [patternFilter, setPatternFilter] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkingRule | null>(null);
  const [formBrandId, setFormBrandId] = useState('');
  const [formBpId, setFormBpId] = useState('');
  const [pattern, setPattern] = useState<OperatingPattern>('sundays_and_holidays_off');
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [worksHolidays, setWorksHolidays] = useState(false);
  const [minStaff, setMinStaff] = useState('1');
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('18:00');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [weekdayOverrides, setWeekdayOverrides] = useState<Record<string, string>>({});
  const [dateOverrides, setDateOverrides] = useState<DateStaffingOverride[]>([]);
  const [newOverrideDate, setNewOverrideDate] = useState('');
  const [newOverrideMin, setNewOverrideMin] = useState('2');
  const [newOverrideReason, setNewOverrideReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<WorkingRule | null>(null);

  useEffect(() => {
    Promise.all([
      listBrands({ limit: 200 }),
      listProcesses(),
      listBrandProcesses({ active_only: true }),
    ])
      .then(([brandRes, procList, bpList]) => {
        setBrands(brandRes.items);
        setProcesses(procList);
        setBrandProcesses(bpList);
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRules(
        await listWorkingRules({
          brand_id: brandFilter,
          process_id: processFilter,
          pattern: patternFilter,
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load working rules.');
    } finally {
      setLoading(false);
    }
  }, [brandFilter, processFilter, patternFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const applyPattern = (nextPattern: OperatingPattern) => {
    setPattern(nextPattern);
    const meta = OPERATING_PATTERNS.find((p) => p.value === nextPattern);
    if (meta?.workingDays) setWorkingDays([...meta.workingDays]);
    if (meta?.worksOnPublicHolidays !== null && meta?.worksOnPublicHolidays !== undefined) {
      setWorksHolidays(meta.worksOnPublicHolidays);
    }
  };

  const toggleDay = (day: number) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
    setPattern('custom');
  };

  const openCreate = () => {
    setEditing(null);
    setFormBrandId(brandFilter || '');
    setFormBpId('');
    setPattern('sundays_and_holidays_off');
    setWorkingDays([1, 2, 3, 4, 5, 6]);
    setWorksHolidays(false);
    setMinStaff('1');
    setShiftStart('09:00');
    setShiftEnd('18:00');
    setWeekdayOverrides({});
    setDateOverrides([]);
    setShowAdvanced(false);
    setModalOpen(true);
  };

  const openEdit = (rule: WorkingRule) => {
    setEditing(rule);
    setFormBrandId(rule.brand_process?.brand_id || '');
    setFormBpId(rule.brand_process_id);
    setPattern(rule.operating_pattern);
    setWorkingDays([...rule.working_days].sort((a, b) => a - b));
    setWorksHolidays(rule.works_on_public_holidays);
    setMinStaff(String(rule.minimum_staff));
    setShiftStart(rule.shift_start ? rule.shift_start.slice(0, 5) : '');
    setShiftEnd(rule.shift_end ? rule.shift_end.slice(0, 5) : '');
    const wdMap: Record<string, string> = {};
    for (const [k, v] of Object.entries(rule.weekday_staffing_overrides || {})) {
      wdMap[k] = String(v);
    }
    setWeekdayOverrides(wdMap);
    setDateOverrides(rule.date_staffing_overrides || []);
    setShowAdvanced(
      Object.keys(wdMap).length > 0 || (rule.date_staffing_overrides || []).length > 0
    );
    setModalOpen(true);
  };

  const addDateOverride = () => {
    if (!newOverrideDate) return;
    const minVal = Number(newOverrideMin);
    if (!Number.isInteger(minVal) || minVal < 1) {
      toast.error('Invalid minimum staff', 'Must be a positive whole number.');
      return;
    }
    if (dateOverrides.some((d) => d.date === newOverrideDate)) {
      toast.error('Duplicate date', 'An override already exists for this date.');
      return;
    }
    setDateOverrides((prev) =>
      [...prev, { date: newOverrideDate, minimum_staff: minVal, reason: newOverrideReason.trim() || undefined }].sort(
        (a, b) => a.date.localeCompare(b.date)
      )
    );
    setNewOverrideDate('');
    setNewOverrideReason('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing && !formBpId) {
      toast.error('Brand & process required', 'Select a brand and process.');
      return;
    }
    if (workingDays.length === 0) {
      toast.error('Operating days required', 'Select at least one weekday.');
      return;
    }
    const minNum = Number(minStaff);
    if (!Number.isInteger(minNum) || minNum < 1) {
      toast.error('Invalid minimum staff', 'Minimum staff must be a positive integer.');
      return;
    }
    if (Boolean(shiftStart) !== Boolean(shiftEnd)) {
      toast.error('Incomplete shift', 'Enter both shift start and end times, or leave both blank.');
      return;
    }

    const wdPayload: Record<string, number> = {};
    for (const [k, val] of Object.entries(weekdayOverrides)) {
      if (val.trim() !== '' && workingDays.includes(Number(k))) {
        const parsed = Number(val);
        if (!Number.isInteger(parsed) || parsed < 1) {
          toast.error('Invalid weekday override', 'Values must be positive integers.');
          return;
        }
        wdPayload[k] = parsed;
      }
    }

    setBusy(true);
    try {
      const common = {
        operating_pattern: pattern,
        working_days: workingDays,
        works_on_public_holidays: worksHolidays,
        minimum_staff: minNum,
        weekday_staffing_overrides: wdPayload,
        date_staffing_overrides: dateOverrides,
        shift_start: shiftStart || null,
        shift_end: shiftEnd || null,
      };
      if (editing) {
        await updateWorkingRule(editing.id, common);
        toast.success('Working rule updated');
      } else {
        await createWorkingRule({ brand_process_id: formBpId, ...common });
        toast.success('Working rule created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(
        'Failed to save working rule',
        err instanceof Error ? err.message : 'Please review your configuration.'
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await deleteWorkingRule(deleting.id);
      toast.success('Working rule deleted');
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(
        'Failed to delete working rule',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const bpsForFormBrand = brandProcesses.filter(
    (bp) => bp.brand_id === formBrandId && bp.is_active
  );

  return (
    <div>
      <PageHeader
        title="Working Rules"
        description="Define operating days, holiday coverage, and minimum staffing requirements per brand process."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Working Rule
          </Button>
        }
      />

      <Card className="mb-4 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="w-48"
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
            onChange={(e) => setProcessFilter(e.target.value)}
            className="w-48"
            aria-label="Filter by process"
          >
            <option value="">All Processes</option>
            {processes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <Select
            value={patternFilter}
            onChange={(e) => setPatternFilter(e.target.value)}
            className="w-52"
            aria-label="Filter by operating pattern"
          >
            <option value="">All Patterns</option>
            {OPERATING_PATTERNS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {loading ? (
        <LoadingState label="Loading working rules..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : rules.length === 0 ? (
        <EmptyState
          title="No working rules configured"
          description="Define operating schedules and minimum staffing requirements for your brand processes."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" />
              Add Working Rule
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="border-b border-border bg-slate-50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Brand</th>
                  <th className="px-4 py-2.5">Process</th>
                  <th className="px-4 py-2.5">Operating Pattern</th>
                  <th className="px-4 py-2.5 text-center">Min Staff</th>
                  <th className="px-4 py-2.5">Sundays</th>
                  <th className="px-4 py-2.5">Public Holidays</th>
                  <th className="px-4 py-2.5">Shift</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rules.map((rule) => {
                  const hasOverrides =
                    Object.keys(rule.weekday_staffing_overrides || {}).length > 0 ||
                    (rule.date_staffing_overrides || []).length > 0;
                  return (
                    <tr key={rule.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        {rule.brand_process?.brand?.name || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {rule.brand_process?.process?.name || '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline">
                          {OPERATING_PATTERN_LABELS[rule.operating_pattern]}
                        </Badge>
                        {hasOverrides && (
                          <Badge variant="primary" className="ml-1.5">
                            Overrides
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center font-medium text-foreground">
                        {rule.minimum_staff}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={rule.working_days.includes(7) ? 'success' : 'default'}
                        >
                          {rule.working_days.includes(7) ? 'Working' : 'Closed'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={rule.works_on_public_holidays ? 'success' : 'default'}
                        >
                          {rule.works_on_public_holidays ? 'Working' : 'Closed'}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {rule.shift_start && rule.shift_end
                          ? `${formatTime(rule.shift_start)}–${formatTime(rule.shift_end)}`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Edit working rule"
                            onClick={() => openEdit(rule)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="hover:text-destructive"
                            aria-label="Delete working rule"
                            onClick={() => setDeleting(rule)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Working Rule Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Edit Working Rule' : 'Add Working Rule'}
            </DialogTitle>
            <DialogDescription>
              Configure operating weekdays, public holiday policy, and minimum
              staffing for a single brand-process combination.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <DialogBody className="space-y-4">
              {!editing ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label="Brand" htmlFor="wr_brand" required>
                    <Select
                      id="wr_brand"
                      value={formBrandId}
                      onChange={(e) => {
                        setFormBrandId(e.target.value);
                        setFormBpId('');
                      }}
                    >
                      <option value="">Select brand</option>
                      {brands.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label="Process" htmlFor="wr_proc" required>
                    <Select
                      id="wr_proc"
                      value={formBpId}
                      disabled={!formBrandId}
                      onChange={(e) => setFormBpId(e.target.value)}
                    >
                      <option value="">Select process</option>
                      {bpsForFormBrand.map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.process?.name} ({bp.process?.process_code})
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </div>
              ) : (
                <div className="rounded-md border border-border bg-slate-50 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">Rule for: </span>
                  <span className="font-semibold text-foreground">
                    {editing.brand_process?.brand?.name} —{' '}
                    {editing.brand_process?.process?.name}
                  </span>
                </div>
              )}

              <FormField label="Operating Pattern" htmlFor="wr_pattern" required>
                <Select
                  id="wr_pattern"
                  value={pattern}
                  onChange={(e) => applyPattern(e.target.value as OperatingPattern)}
                >
                  {OPERATING_PATTERNS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </FormField>

              {/* 7-day checkbox group */}
              <div>
                <div className="mb-2 text-xs font-medium text-foreground">
                  Operating Weekdays <span className="text-destructive">*</span>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {WEEKDAYS.map((d) => {
                    const checked = workingDays.includes(d.value);
                    return (
                      <label
                        key={d.value}
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-white px-2 py-2 text-xs hover:bg-slate-50"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleDay(d.value)}
                        />
                        <span>{d.short}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
                  <div>
                    <div className="text-xs font-medium text-foreground">
                      Operates on Public Holidays
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Enable for 365-day or holiday-staffed processes
                    </div>
                  </div>
                  <Switch
                    checked={worksHolidays}
                    onCheckedChange={(checked) => {
                      setWorksHolidays(checked);
                      setPattern('custom');
                    }}
                  />
                </div>

                <FormField
                  label="Default Minimum Required Staff"
                  htmlFor="wr_min_staff"
                  required
                >
                  <Input
                    id="wr_min_staff"
                    type="number"
                    min={1}
                    value={minStaff}
                    onChange={(e) => setMinStaff(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Operating Shift Start" htmlFor="wr_shift_start">
                  <Input
                    id="wr_shift_start"
                    type="time"
                    value={shiftStart}
                    onChange={(e) => setShiftStart(e.target.value)}
                  />
                </FormField>
                <FormField label="Operating Shift End" htmlFor="wr_shift_end">
                  <Input
                    id="wr_shift_end"
                    type="time"
                    value={shiftEnd}
                    onChange={(e) => setShiftEnd(e.target.value)}
                  />
                </FormField>
              </div>

              {/* Collapsible Advanced Overrides */}
              <div className="rounded-md border border-border">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-slate-50"
                >
                  <span>Advanced: Weekday &amp; Date Staffing Overrides</span>
                  {showAdvanced ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
                {showAdvanced && (
                  <div className="space-y-4 border-t border-border p-4">
                    <div>
                      <p className="mb-2 text-xs text-muted-foreground">
                        Override minimum staff for specific operating weekdays (leave
                        blank to use default):
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {WEEKDAYS.filter((d) => workingDays.includes(d.value)).map(
                          (d) => (
                            <FormField key={d.value} label={d.label}>
                              <Input
                                type="number"
                                min={1}
                                placeholder={minStaff}
                                value={weekdayOverrides[String(d.value)] || ''}
                                onChange={(e) =>
                                  setWeekdayOverrides((prev) => ({
                                    ...prev,
                                    [String(d.value)]: e.target.value,
                                  }))
                                }
                              />
                            </FormField>
                          )
                        )}
                      </div>
                    </div>

                    <div className="border-t border-border pt-3">
                      <p className="mb-2 text-xs text-muted-foreground">
                        Date-specific staffing overrides (e.g. peak sale days):
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[150px_90px_1fr_auto]">
                        <Input
                          type="date"
                          value={newOverrideDate}
                          onChange={(e) => setNewOverrideDate(e.target.value)}
                          aria-label="Override date"
                        />
                        <Input
                          type="number"
                          min={1}
                          value={newOverrideMin}
                          onChange={(e) => setNewOverrideMin(e.target.value)}
                          placeholder="Min"
                          aria-label="Override minimum staff"
                        />
                        <Input
                          value={newOverrideReason}
                          onChange={(e) => setNewOverrideReason(e.target.value)}
                          placeholder="Reason (optional)"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={addDateOverride}
                        >
                          Add
                        </Button>
                      </div>
                      {dateOverrides.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {dateOverrides.map((ov) => (
                            <div
                              key={ov.date}
                              className="flex items-center justify-between rounded border border-border bg-slate-50 px-3 py-1.5 text-xs"
                            >
                              <span>
                                <strong>{ov.date}</strong>: min{' '}
                                <strong>{ov.minimum_staff}</strong> staff
                                {ov.reason ? ` — ${ov.reason}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDateOverrides((prev) =>
                                    prev.filter((d) => d.date !== ov.date)
                                  )
                                }
                                className="text-muted-foreground hover:text-destructive"
                                aria-label={`Remove override for ${ov.date}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? 'Save Changes' : 'Create Rule'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete working rule?"
        description="This removes the operating rule configuration for this brand process."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
      />
    </div>
  );
}
