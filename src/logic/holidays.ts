export type DayType = 'monThu' | 'fri' | 'fasching';

export interface HolidayInfo {
  dateKey: string; // YYYY-MM-DD
  date: Date;
  name: string;
  type: 'free' | 'half';
  note?: string;
}

export interface DayStatus {
  date: Date;
  dateKey: string;
  weekdayName: string;
  isWeekend: boolean;
  holiday: HolidayInfo | null;
  defaultDayType: DayType;
}

const WEEKDAYS_DE = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
];

export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes Easter Sunday for any Gregorian year using the Anonymous Gregorian algorithm.
 */
export function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Returns all Bavarian holidays (Kalender KATM, inkl. Mariä Himmelfahrt),
 * plus Heiligabend, Silvester (dienstfrei) and Faschingsdienstag (halber Arbeitstag).
 */
export function getBavarianHolidays(year: number): HolidayInfo[] {
  const easter = getEasterSunday(year);

  const items: Array<{ date: Date; name: string; type: 'free' | 'half'; note?: string }> = [
    { date: new Date(year, 0, 1), name: 'Neujahr', type: 'free' },
    { date: new Date(year, 0, 6), name: 'Heilige Drei Könige', type: 'free' },
    {
      date: addDays(easter, -47),
      name: 'Faschingsdienstag',
      type: 'half',
      note: 'Halber Tag · 4:08 Std. · bis 12:00',
    },
    { date: addDays(easter, -2), name: 'Karfreitag', type: 'free' },
    { date: addDays(easter, 1), name: 'Ostermontag', type: 'free' },
    { date: new Date(year, 4, 1), name: 'Tag der Arbeit', type: 'free' },
    { date: addDays(easter, 39), name: 'Christi Himmelfahrt', type: 'free' },
    { date: addDays(easter, 50), name: 'Pfingstmontag', type: 'free' },
    { date: addDays(easter, 60), name: 'Fronleichnam', type: 'free' },
    { date: new Date(year, 7, 15), name: 'Mariä Himmelfahrt', type: 'free' },
    { date: new Date(year, 9, 3), name: 'Tag der Deutschen Einheit', type: 'free' },
    { date: new Date(year, 10, 1), name: 'Allerheiligen', type: 'free' },
    {
      date: new Date(year, 11, 24),
      name: 'Heiligabend',
      type: 'free',
      note: 'Dienstfrei',
    },
    { date: new Date(year, 11, 25), name: '1. Weihnachtstag', type: 'free' },
    { date: new Date(year, 11, 26), name: '2. Weihnachtstag', type: 'free' },
    {
      date: new Date(year, 11, 31),
      name: 'Silvester',
      type: 'free',
      note: 'Dienstfrei',
    },
  ];

  return items
    .map((item) => ({
      ...item,
      dateKey: toDateKey(item.date),
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function getHolidayForDate(date: Date): HolidayInfo | null {
  const key = toDateKey(date);
  return getBavarianHolidays(date.getFullYear()).find((h) => h.dateKey === key) ?? null;
}

export function getDayStatus(date: Date): DayStatus {
  const dow = date.getDay();
  const isWeekend = dow === 0 || dow === 6;
  const holiday = getHolidayForDate(date);

  let defaultDayType: DayType = 'monThu';
  if (holiday?.type === 'half') {
    defaultDayType = 'fasching';
  } else if (dow === 5) {
    defaultDayType = 'fri';
  }

  return {
    date,
    dateKey: toDateKey(date),
    weekdayName: WEEKDAYS_DE[dow],
    isWeekend,
    holiday,
    defaultDayType,
  };
}
