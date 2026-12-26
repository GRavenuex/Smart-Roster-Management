export function parseDateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function calculateInclusiveDays(startDate: string, endDate: string): number {
  const start = parseDateOnly(startDate).getTime();
  const end = parseDateOnly(endDate).getTime();
  const diffDays = Math.round((end - start) / 86_400_000);
  return diffDays + 1;
}

export function dateRangesOverlap(
  aStart: string,
  aEnd: string | null,
  bStart: string,
  bEnd: string | null
): boolean {
  const effAEnd = aEnd || '9999-12-31';
  const effBEnd = bEnd || '9999-12-31';
  return aStart <= effBEnd && bStart <= effAEnd;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const OPERATING_PATTERN_DAYS: Record<
  '365_days' | 'daily_except_holidays' | 'sundays_and_holidays_off',
  { workingDays: number[]; worksOnPublicHolidays: boolean }
> = {
  '365_days': {
    workingDays: [1, 2, 3, 4, 5, 6, 7],
    worksOnPublicHolidays: true,
  },
  daily_except_holidays: {
    workingDays: [1, 2, 3, 4, 5, 6, 7],
    worksOnPublicHolidays: false,
  },
  sundays_and_holidays_off: {
    workingDays: [1, 2, 3, 4, 5, 6],
    worksOnPublicHolidays: false,
  },
};

export function normalizeTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const trimmed = time.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed.slice(0, 5);
  return trimmed;
}
