import {
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  MAX_EMPLOYEE_CAPACITY,
  type GeneratedAllocation,
  type SchedAssignment,
} from './types.js';

export function normalizeHHMM(time: string | null | undefined): string | null {
  if (!time) return null;
  const trimmed = time.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed.slice(0, 5);
  if (/^\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  return trimmed;
}

export function parseTimeToMinutes(time: string): number {
  const norm = normalizeHHMM(time);
  if (!norm || !/^\d{2}:\d{2}$/.test(norm)) return NaN;
  const [h, m] = norm.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return NaN;
  return h * 60 + m;
}

export interface ShiftValidationResult {
  valid: boolean;
  start: string;
  end: string;
  error?: string;
}

/**
 * Validates same-day shifts only (Phase 2). Rejects overnight shifts explicitly
 * rather than silently miscalculating overlaps.
 */
export function resolveAndValidateShift(
  shiftStart: string | null | undefined,
  shiftEnd: string | null | undefined,
  defaultStart = DEFAULT_SHIFT_START,
  defaultEnd = DEFAULT_SHIFT_END
): ShiftValidationResult {
  const start = normalizeHHMM(shiftStart) || defaultStart;
  const end = normalizeHHMM(shiftEnd) || defaultEnd;
  const sMin = parseTimeToMinutes(start);
  const eMin = parseTimeToMinutes(end);

  if (Number.isNaN(sMin) || Number.isNaN(eMin)) {
    return { valid: false, start, end, error: `Invalid shift time format (${start}–${end}).` };
  }
  if (eMin <= sMin) {
    return {
      valid: false,
      start,
      end,
      error: `Overnight shifts (${start}–${end}) are not supported in Phase 2.`,
    };
  }
  return { valid: true, start, end };
}

export function isAssignmentEffectiveOnDate(
  assignment: SchedAssignment,
  date: string
): boolean {
  if (!assignment.is_active) return false;
  if (assignment.effective_from > date) return false;
  if (assignment.effective_to && assignment.effective_to < date) return false;
  return true;
}

export function shiftsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  const as = parseTimeToMinutes(aStart);
  const ae = parseTimeToMinutes(aEnd);
  const bs = parseTimeToMinutes(bStart);
  const be = parseTimeToMinutes(bEnd);
  if ([as, ae, bs, be].some(Number.isNaN)) return false;
  return as < be && bs < ae;
}

/**
 * Evaluates whether a set of daily allocations violates employee capacity (100%)
 * or has incompatible shifts. Note: compatible partial multi-process allocations
 * (e.g. 50% + 30% + 20% = 100%) ARE valid even when shift windows overlap!
 * Only simultaneous >100% capacity or invalid/overnight shifts trigger conflicts.
 */
export function evaluateEmployeeAllocations(
  allocations: GeneratedAllocation[],
  defaultStart = DEFAULT_SHIFT_START,
  defaultEnd = DEFAULT_SHIFT_END
): {
  totalAllocation: number;
  capacityExceeded: boolean;
  shiftIssues: string[];
  incompatibleShift: boolean;
} {
  let totalAllocation = 0;
  const shiftIssues: string[] = [];
  let incompatibleShift = false;

  const resolved: Array<{ start: string; end: string; pct: number }> = [];

  for (const alloc of allocations) {
    totalAllocation += alloc.allocation_percentage;
    const shiftCheck = resolveAndValidateShift(
      alloc.shift_start,
      alloc.shift_end,
      defaultStart,
      defaultEnd
    );
    if (!shiftCheck.valid) {
      incompatibleShift = true;
      shiftIssues.push(shiftCheck.error || 'Invalid shift');
    } else {
      resolved.push({
        start: shiftCheck.start,
        end: shiftCheck.end,
        pct: alloc.allocation_percentage,
      });
    }
  }

  // Also detect two distinct full-time (100%) allocations or overlapping peak sum > 100%
  let maxConcurrent = totalAllocation;
  if (resolved.length > 1) {
    // Sweep line across shift boundaries for exact concurrent capacity
    const events: Array<{ minute: number; delta: number }> = [];
    for (const r of resolved) {
      events.push({ minute: parseTimeToMinutes(r.start), delta: r.pct });
      events.push({ minute: parseTimeToMinutes(r.end), delta: -r.pct });
    }
    events.sort((a, b) => (a.minute === b.minute ? a.delta - b.delta : a.minute - b.minute));
    let running = 0;
    let peak = 0;
    for (const ev of events) {
      running += ev.delta;
      if (running > peak) peak = running;
    }
    maxConcurrent = Math.max(peak, 0);
  }

  // Treat total daily allocation > 100% as capacity exceeded to stay conservative and predictable
  const capacityExceeded =
    totalAllocation > MAX_EMPLOYEE_CAPACITY || maxConcurrent > MAX_EMPLOYEE_CAPACITY;

  return {
    totalAllocation,
    capacityExceeded,
    shiftIssues,
    incompatibleShift,
  };
}
