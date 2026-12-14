import type { DayType } from './holidays';

export interface PauseInput {
  id: string;
  start: string; // "HH:MM"
  end: string; // "HH:MM"
}

export interface MinuteInterval {
  start: number;
  end: number;
}

export interface DayConfig {
  label: string;
  shortLabel: string;
  targetMinutes: number;
  frameStart: number;
  frameEnd: number;
  maxNetMinutes: number;
}

export const FRAME_START = 6 * 60; // 06:00
export const FRAME_END_NORMAL = 20 * 60; // 20:00
export const FRAME_END_FASCHING = 12 * 60; // 12:00
export const PAUSE_THRESHOLD = 6 * 60; // 6:00 h
export const REQUIRED_PAUSE = 30; // 30 min (auch > 9h im Z400)
export const MAX_NET_WORK = 10 * 60; // 10:00 h netto max

export const DAY_CONFIGS: Record<DayType, DayConfig> = {
  monThu: {
    label: 'Montag – Donnerstag',
    shortLabel: 'Mo–Do',
    targetMinutes: 8 * 60 + 15, // 8:15
    frameStart: FRAME_START,
    frameEnd: FRAME_END_NORMAL,
    maxNetMinutes: MAX_NET_WORK,
  },
  fri: {
    label: 'Freitag',
    shortLabel: 'Fr',
    targetMinutes: 7 * 60, // 7:00
    frameStart: FRAME_START,
    frameEnd: FRAME_END_NORMAL,
    maxNetMinutes: MAX_NET_WORK,
  },
  fasching: {
    label: 'Faschingsdienstag',
    shortLabel: 'Faschingsdi.',
    targetMinutes: 4 * 60 + 8, // 4:08
    frameStart: FRAME_START,
    frameEnd: FRAME_END_FASCHING,
    maxNetMinutes: MAX_NET_WORK,
  },
};

export interface WorktimeCalculation {
  valid: boolean;
  error?: string;
  config: DayConfig;
  rawStart: number;
  effectiveStart: number;
  cappedStartMinutes: number;

  // Reference end time (explicit "Geht" or current live time)
  isLive: boolean;
  rawEnd: number;
  effectiveEnd: number;
  cappedEndMinutes: number;
  isBeforeStart: boolean;
  isInPauseNow: boolean;

  // Current / evaluated work at effectiveEnd
  grossMinutes: number;
  manualPauseApplied: number;
  autoPauseApplied: number;
  totalPauseApplied: number;
  netMinutes: number;
  saldoMinutes: number; // netMinutes - targetMinutes
  exceedsMaxWork: boolean;
  overMaxMinutes: number;

  // Projections for the day (accounting for all valid planned pauses)
  plannedPauses: MinuteInterval[];
  totalPlannedPauseMinutes: number;
  targetEndTime: number | null; // null if unreachable before frameEnd
  targetAutoPause: number;
  targetTotalPause: number;
  remainingToTargetMinutes: number; // clock minutes remaining from rawEnd (or 0 if reached)

  maxEndTime: number;
  maxReachableNetMinutes: number;
  maxEndLimitedBy: 'maxWork' | 'frameEnd';
  maxSaldoAtFrameEnd: number; // saldo if working until frameEnd (useful when target is unreachable)
}

export function parseTimeToMinutes(value: string): number | null {
  const trimmed = value.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function formatTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(minutes: number, showSign = false): string {
  const rounded = Math.round(minutes);
  const abs = Math.abs(rounded);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const base = `${h}:${String(m).padStart(2, '0')}`;
  if (!showSign) return rounded < 0 ? `-${base}` : base;
  if (rounded > 0) return `+${base}`;
  if (rounded < 0) return `-${base}`;
  return `±0:00`;
}

/**
 * Merges overlapping or adjacent minute intervals and clips them to [minStart, maxEnd].
 */
export function normalizePauses(
  pauses: PauseInput[],
  minStart: number,
  maxEnd: number,
): MinuteInterval[] {
  const parsed: MinuteInterval[] = [];
  for (const p of pauses) {
    const s = parseTimeToMinutes(p.start);
    const e = parseTimeToMinutes(p.end);
    if (s === null || e === null || e <= s) continue;
    const clippedStart = Math.max(minStart, s);
    const clippedEnd = Math.min(maxEnd, e);
    if (clippedEnd > clippedStart) {
      parsed.push({ start: clippedStart, end: clippedEnd });
    }
  }
  if (parsed.length === 0) return [];
  parsed.sort((a, b) => a.start - b.start);

  const merged: MinuteInterval[] = [parsed[0]];
  for (let i = 1; i < parsed.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = parsed[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function overlapMinutes(intervals: MinuteInterval[], start: number, end: number): number {
  if (end <= start) return 0;
  let total = 0;
  for (const iv of intervals) {
    const s = Math.max(start, iv.start);
    const e = Math.min(end, iv.end);
    if (e > s) total += e - s;
  }
  return total;
}

/**
 * Evaluates net working time and Z400 pause deduction for an interval [start, end].
 *
 * Z400 rules verified against time sheets:
 * - Up to 6:00 h net work: 0 min mandatory pause
 * - Above 6:00 h net work: 30 min total pause required (also above 9:00 h; no 45 min step)
 * - Every manual gap counts to the exact minute (even < 15 min)
 * - Missing minutes up to 30 min are deducted automatically
 * - Transition zone (6:00 to 6:00 + missing): net work stays at 6:00 h instead of dipping below
 */
export function evaluateWorkAt(
  effectiveStart: number,
  end: number,
  mergedPauses: MinuteInterval[],
): {
  grossMinutes: number;
  manualPause: number;
  autoPause: number;
  totalPause: number;
  netMinutes: number;
} {
  if (end <= effectiveStart) {
    return {
      grossMinutes: 0,
      manualPause: 0,
      autoPause: 0,
      totalPause: 0,
      netMinutes: 0,
    };
  }

  const grossMinutes = end - effectiveStart;
  const manualPause = overlapMinutes(mergedPauses, effectiveStart, end);
  const rawWork = Math.max(0, grossMinutes - manualPause);

  if (rawWork <= PAUSE_THRESHOLD) {
    return {
      grossMinutes,
      manualPause,
      autoPause: 0,
      totalPause: manualPause,
      netMinutes: rawWork,
    };
  }

  const missingPause = Math.max(0, REQUIRED_PAUSE - manualPause);
  if (rawWork < PAUSE_THRESHOLD + missingPause) {
    const autoPause = rawWork - PAUSE_THRESHOLD;
    return {
      grossMinutes,
      manualPause,
      autoPause,
      totalPause: manualPause + autoPause,
      netMinutes: PAUSE_THRESHOLD,
    };
  }

  return {
    grossMinutes,
    manualPause,
    autoPause: missingPause,
    totalPause: manualPause + missingPause,
    netMinutes: rawWork - missingPause,
  };
}

/**
 * Finds the earliest clock minute t in [effectiveStart, frameEnd]
 * where net working time reaches at least goalNetMinutes.
 */
function findEndTimeForNetGoal(
  effectiveStart: number,
  frameEnd: number,
  mergedPauses: MinuteInterval[],
  goalNetMinutes: number,
): number | null {
  if (goalNetMinutes <= 0) return effectiveStart;
  const atFrameEnd = evaluateWorkAt(effectiveStart, frameEnd, mergedPauses);
  if (atFrameEnd.netMinutes < goalNetMinutes) {
    return null;
  }

  // Binary search on monotonic netMinutes(t)
  let lo = effectiveStart;
  let hi = frameEnd;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const res = evaluateWorkAt(effectiveStart, mid, mergedPauses);
    if (res.netMinutes >= goalNetMinutes) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return lo;
}

export function calculateWorktime(params: {
  dayType: DayType;
  startTime: string;
  endTime: string; // empty string => live mode using nowMinutes
  pauses: PauseInput[];
  nowMinutes: number;
}): WorktimeCalculation {
  const config = DAY_CONFIGS[params.dayType];
  const rawStart = parseTimeToMinutes(params.startTime);

  const emptyResult = (error?: string): WorktimeCalculation => ({
    valid: false,
    error,
    config,
    rawStart: 0,
    effectiveStart: config.frameStart,
    cappedStartMinutes: 0,
    isLive: params.endTime.trim() === '',
    rawEnd: params.nowMinutes,
    effectiveEnd: config.frameStart,
    cappedEndMinutes: 0,
    isBeforeStart: false,
    isInPauseNow: false,
    grossMinutes: 0,
    manualPauseApplied: 0,
    autoPauseApplied: 0,
    totalPauseApplied: 0,
    netMinutes: 0,
    saldoMinutes: -config.targetMinutes,
    exceedsMaxWork: false,
    overMaxMinutes: 0,
    plannedPauses: [],
    totalPlannedPauseMinutes: 0,
    targetEndTime: null,
    targetAutoPause: 0,
    targetTotalPause: 0,
    remainingToTargetMinutes: 0,
    maxEndTime: config.frameEnd,
    maxReachableNetMinutes: 0,
    maxEndLimitedBy: 'frameEnd',
    maxSaldoAtFrameEnd: -config.targetMinutes,
  });

  if (rawStart === null) {
    return emptyResult('Bitte eine gültige Startzeit eingeben.');
  }

  if (rawStart >= config.frameEnd) {
    return emptyResult(
      `Die Arbeitszeit endet spätestens um ${formatTime(config.frameEnd)} Uhr.`,
    );
  }

  const effectiveStart = Math.max(config.frameStart, rawStart);
  const cappedStartMinutes = Math.max(0, effectiveStart - rawStart);

  const isLive = params.endTime.trim() === '';
  const parsedEnd = isLive ? params.nowMinutes : parseTimeToMinutes(params.endTime);

  if (parsedEnd === null) {
    return emptyResult('Bitte eine gültige Geht-Zeit eingeben.');
  }

  const rawEnd = parsedEnd;
  const effectiveEnd = Math.min(config.frameEnd, rawEnd);
  const cappedEndMinutes = Math.max(0, rawEnd - config.frameEnd);
  const isBeforeStart = effectiveEnd < effectiveStart;

  const plannedPauses = normalizePauses(params.pauses, effectiveStart, config.frameEnd);
  const totalPlannedPauseMinutes = plannedPauses.reduce(
    (sum, p) => sum + (p.end - p.start),
    0,
  );

  const isInPauseNow =
    isLive &&
    !isBeforeStart &&
    rawEnd <= config.frameEnd &&
    plannedPauses.some((p) => rawEnd >= p.start && rawEnd < p.end);

  // Evaluate current/chosen work interval
  const evaluated = isBeforeStart
    ? { grossMinutes: 0, manualPause: 0, autoPause: 0, totalPause: 0, netMinutes: 0 }
    : evaluateWorkAt(effectiveStart, effectiveEnd, plannedPauses);

  const saldoMinutes = evaluated.netMinutes - config.targetMinutes;
  const exceedsMaxWork = evaluated.netMinutes > config.maxNetMinutes;
  const overMaxMinutes = Math.max(0, evaluated.netMinutes - config.maxNetMinutes);

  // Target end time (Regelende)
  const targetEndTime = findEndTimeForNetGoal(
    effectiveStart,
    config.frameEnd,
    plannedPauses,
    config.targetMinutes,
  );

  const atTarget =
    targetEndTime !== null
      ? evaluateWorkAt(effectiveStart, targetEndTime, plannedPauses)
      : null;

  const remainingToTargetMinutes =
    targetEndTime !== null ? Math.max(0, targetEndTime - Math.max(rawEnd, effectiveStart)) : 0;

  // Max end time (min of 10:00 net work and frameEnd)
  const atFrameEnd = evaluateWorkAt(effectiveStart, config.frameEnd, plannedPauses);
  const maxByWorkTime = findEndTimeForNetGoal(
    effectiveStart,
    config.frameEnd,
    plannedPauses,
    config.maxNetMinutes,
  );

  let maxEndTime: number;
  let maxReachableNetMinutes: number;
  let maxEndLimitedBy: 'maxWork' | 'frameEnd';

  if (maxByWorkTime !== null && maxByWorkTime < config.frameEnd) {
    maxEndTime = maxByWorkTime;
    maxReachableNetMinutes = config.maxNetMinutes;
    maxEndLimitedBy = 'maxWork';
  } else {
    maxEndTime = config.frameEnd;
    maxReachableNetMinutes = Math.min(config.maxNetMinutes, atFrameEnd.netMinutes);
    maxEndLimitedBy =
      maxByWorkTime === config.frameEnd && atFrameEnd.netMinutes >= config.maxNetMinutes
        ? 'maxWork'
        : 'frameEnd';
  }

  return {
    valid: true,
    config,
    rawStart,
    effectiveStart,
    cappedStartMinutes,
    isLive,
    rawEnd,
    effectiveEnd,
    cappedEndMinutes,
    isBeforeStart,
    isInPauseNow,
    grossMinutes: evaluated.grossMinutes,
    manualPauseApplied: evaluated.manualPause,
    autoPauseApplied: evaluated.autoPause,
    totalPauseApplied: evaluated.totalPause,
    netMinutes: evaluated.netMinutes,
    saldoMinutes,
    exceedsMaxWork,
    overMaxMinutes,
    plannedPauses,
    totalPlannedPauseMinutes,
    targetEndTime,
    targetAutoPause: atTarget?.autoPause ?? 0,
    targetTotalPause: atTarget?.totalPause ?? 0,
    remainingToTargetMinutes,
    maxEndTime,
    maxReachableNetMinutes,
    maxEndLimitedBy,
    maxSaldoAtFrameEnd: atFrameEnd.netMinutes - config.targetMinutes,
  };
}
