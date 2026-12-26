import type { CalendarDay, SchedHoliday } from './types.js';

const WEEKDAY_SHORT: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

/** Pad number to 2 digits */
function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Pure date formatting without timezone shifting */
export function formatDateOnly(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}. Must be between 1 and 12.`);
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/** ISO-8601 weekday (1=Mon, 2=Tue, ..., 7=Sun) computed in UTC date-only space */
export function getIsoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

export function addDays(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return formatDateOnly(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Returns Monday YYYY-MM-DD starting the ISO working week (Mon–Sun) */
export function getWeekStartMonday(dateStr: string): string {
  const wd = getIsoWeekday(dateStr);
  return addDays(dateStr, -(wd - 1));
}

export function getWeekDates(weekStartMonday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStartMonday, i));
}

export function getTodayInKolkata(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

export function getAdjacentMonth(
  year: number,
  month: number,
  delta: -1 | 1
): { year: number; month: number } {
  const nextMonth = month + delta;
  if (nextMonth < 1) return { year: year - 1, month: 12 };
  if (nextMonth > 12) return { year: year + 1, month: 1 };
  return { year, month: nextMonth };
}

export function buildMonthCalendar(
  year: number,
  month: number,
  holidays: SchedHoliday[]
): CalendarDay[] {
  const totalDays = getDaysInMonth(year, month);
  const holidayMap = new Map<string, string>();
  for (const h of holidays) {
    holidayMap.set(h.holiday_date, h.name);
  }

  const days: CalendarDay[] = [];
  for (let day = 1; day <= totalDays; day++) {
    const date = formatDateOnly(year, month, day);
    const weekday = getIsoWeekday(date);
    const holidayName = holidayMap.get(date) || null;
    days.push({
      date,
      day,
      weekday,
      weekdayShort: WEEKDAY_SHORT[weekday],
      isSunday: weekday === 7,
      isHoliday: holidayName !== null,
      holidayName,
      weekKey: getWeekStartMonday(date),
    });
  }
  return days;
}

export function groupDaysByWeek(days: CalendarDay[]): Map<string, CalendarDay[]> {
  const weeks = new Map<string, CalendarDay[]>();
  for (const d of days) {
    const bucket = weeks.get(d.weekKey);
    if (bucket) bucket.push(d);
    else weeks.set(d.weekKey, [d]);
  }
  return weeks;
}
