import { describe, expect, it } from 'vitest';
import { getBavarianHolidays, getDayStatus, getEasterSunday } from './holidays';
import { calculateWorktime, formatDuration, formatTime } from './worktime';

describe('Bavarian holidays (Kalender KATM + Heiligabend + Silvester + Faschingsdienstag)', () => {
  it('calculates Easter 2026 and Faschingsdienstag 2026 accurately', () => {
    const easter2026 = getEasterSunday(2026);
    expect(easter2026.getFullYear()).toBe(2026);
    expect(easter2026.getMonth()).toBe(3); // April
    expect(easter2026.getDate()).toBe(5);

    const fasching = getDayStatus(new Date(2026, 1, 17)); // 17.02.2026
    expect(fasching.holiday?.name).toBe('Faschingsdienstag');
    expect(fasching.holiday?.type).toBe('half');
    expect(fasching.defaultDayType).toBe('fasching');
  });

  it('includes Heiligabend, Silvester, Mariä Himmelfahrt, Heilige Drei Könige and Fronleichnam', () => {
    const holidays = getBavarianHolidays(2026);
    const names = holidays.map((h) => h.name);
    expect(names).toContain('Neujahr');
    expect(names).toContain('Heilige Drei Könige');
    expect(names).toContain('Karfreitag');
    expect(names).toContain('Ostermontag');
    expect(names).toContain('Tag der Arbeit');
    expect(names).toContain('Christi Himmelfahrt');
    expect(names).toContain('Pfingstmontag');
    expect(names).toContain('Fronleichnam');
    expect(names).toContain('Mariä Himmelfahrt');
    expect(names).toContain('Tag der Deutschen Einheit');
    expect(names).toContain('Allerheiligen');
    expect(names).toContain('Heiligabend');
    expect(names).toContain('1. Weihnachtstag');
    expect(names).toContain('2. Weihnachtstag');
    expect(names).toContain('Silvester');
    expect(holidays.length).toBe(16);
  });

  it('defaults Monday-Thursday to monThu and Friday to fri', () => {
    expect(getDayStatus(new Date(2026, 11, 14)).defaultDayType).toBe('monThu'); // Mo 14.12.2026
    expect(getDayStatus(new Date(2026, 11, 11)).defaultDayType).toBe('fri'); // Fr 11.12.2026
  });
});

describe('Z400 worktime calculations verified against real time sheets', () => {
  it('caps start before 06:00 and calculates standard Mo-Do day without manual pause', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '05:55',
      endTime: '14:45',
      pauses: [],
      nowMinutes: 14 * 60 + 45,
    });

    expect(res.valid).toBe(true);
    expect(res.cappedStartMinutes).toBe(5);
    expect(formatTime(res.effectiveStart)).toBe('06:00');
    expect(res.autoPauseApplied).toBe(30);
    expect(res.netMinutes).toBe(8 * 60 + 15);
    expect(res.saldoMinutes).toBe(0);
    expect(formatTime(res.targetEndTime!)).toBe('14:45');
    expect(formatTime(res.maxEndTime)).toBe('16:30');
  });

  it('shifts target and max end when user takes a 1h pause (11:00–12:00)', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '06:00',
      endTime: '15:15',
      pauses: [{ id: '1', start: '11:00', end: '12:00' }],
      nowMinutes: 15 * 60 + 15,
    });

    expect(res.manualPauseApplied).toBe(60);
    expect(res.autoPauseApplied).toBe(0);
    expect(res.netMinutes).toBe(8 * 60 + 15);
    expect(res.saldoMinutes).toBe(0);
    expect(formatTime(res.targetEndTime!)).toBe('15:15');
    expect(formatTime(res.maxEndTime)).toBe('17:00');
  });

  it('matches Z400 Mi 04.03.2026: 9 min gap + 21 min auto pause = 30 min', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '06:08',
      endTime: '13:29',
      pauses: [{ id: '1', start: '12:01', end: '12:10' }],
      nowMinutes: 13 * 60 + 29,
    });

    expect(res.manualPauseApplied).toBe(9);
    expect(res.autoPauseApplied).toBe(21);
    expect(res.totalPauseApplied).toBe(30);
    expect(res.netMinutes).toBe(6 * 60 + 51); // 6:51 Istz
    expect(res.saldoMinutes).toBe(-(1 * 60 + 24)); // -1:24 Saldo
  });

  it('matches Z400 Di 10.02.2026: 9 min + 29 min gaps = 38 min => 0 auto pause', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '05:59',
      endTime: '14:50',
      pauses: [
        { id: '1', start: '11:38', end: '11:47' },
        { id: '2', start: '13:17', end: '13:46' },
      ],
      nowMinutes: 14 * 60 + 50,
    });

    expect(res.cappedStartMinutes).toBe(1);
    expect(res.manualPauseApplied).toBe(38);
    expect(res.autoPauseApplied).toBe(0);
    expect(res.netMinutes).toBe(8 * 60 + 12);
  });

  it('matches Z400 Do 03.12.2026: 9:43 net work with 25 min gap + 5 min auto pause (NO 45 min rule)', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '06:02',
      endTime: '16:15',
      pauses: [{ id: '1', start: '08:17', end: '08:42' }],
      nowMinutes: 16 * 60 + 15,
    });

    expect(res.manualPauseApplied).toBe(25);
    expect(res.autoPauseApplied).toBe(5);
    expect(res.totalPauseApplied).toBe(30);
    expect(res.netMinutes).toBe(9 * 60 + 43); // 9:43 Istz
    expect(res.saldoMinutes).toBe(1 * 60 + 28); // +1:28 Saldo
  });

  it('matches Z400 Do 26.03.2026: 07:35–17:52 straight => 30 min pause => 9:47 net work', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '07:35',
      endTime: '17:52',
      pauses: [],
      nowMinutes: 17 * 60 + 52,
    });

    expect(res.autoPauseApplied).toBe(30);
    expect(res.netMinutes).toBe(9 * 60 + 47);
    expect(res.saldoMinutes).toBe(1 * 60 + 32);
  });

  it('matches Z400 Di 17.02.2026 (Faschingsdienstag): 05:55–12:04 => capped to 06:00–12:00, 0 pause, +1:52', () => {
    const res = calculateWorktime({
      dayType: 'fasching',
      startTime: '05:55',
      endTime: '12:04',
      pauses: [],
      nowMinutes: 12 * 60 + 4,
    });

    expect(res.cappedStartMinutes).toBe(5);
    expect(res.cappedEndMinutes).toBe(4);
    expect(res.autoPauseApplied).toBe(0);
    expect(res.netMinutes).toBe(6 * 60);
    expect(res.saldoMinutes).toBe(1 * 60 + 52);
    expect(formatTime(res.targetEndTime!)).toBe('10:08');
    expect(formatTime(res.maxEndTime)).toBe('12:00');
  });

  it('enforces hard 20:00 cap: starting at 16:00 allows max 4:00 h and target is unreachable', () => {
    const res = calculateWorktime({
      dayType: 'monThu',
      startTime: '16:00',
      endTime: '20:00',
      pauses: [],
      nowMinutes: 20 * 60,
    });

    expect(res.valid).toBe(true);
    expect(res.netMinutes).toBe(4 * 60);
    expect(res.autoPauseApplied).toBe(0);
    expect(res.targetEndTime).toBeNull();
    expect(formatTime(res.maxEndTime)).toBe('20:00');
    expect(res.maxReachableNetMinutes).toBe(4 * 60);
    expect(res.maxEndLimitedBy).toBe('frameEnd');
    expect(res.saldoMinutes).toBe(-(4 * 60 + 15));
    expect(formatDuration(res.saldoMinutes, true)).toBe('-4:15');
  });

  it('handles transition zone between 6:00 and 6:30 without dropping below 6:00 net', () => {
    const res = calculateWorktime({
      dayType: 'fri',
      startTime: '06:00',
      endTime: '12:15',
      pauses: [],
      nowMinutes: 12 * 60 + 15,
    });

    expect(res.netMinutes).toBe(6 * 60);
    expect(res.autoPauseApplied).toBe(15);
    expect(res.saldoMinutes).toBe(-60);
  });
});
