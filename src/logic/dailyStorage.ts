import type { PauseInput } from './worktime';

export const DAILY_STORAGE_KEY = 'arbeitszeitrechner:daily:v1';

export interface DailyEntry {
  startTime: string;
  endTime: string;
  pauses: PauseInput[];
}

interface StoredDailyPayload extends DailyEntry {
  dateKey: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidPause(value: unknown): value is PauseInput {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.start === 'string' &&
    typeof candidate.end === 'string'
  );
}

/**
 * Loads today's saved timestamps if they belong to `todayKey` (YYYY-MM-DD).
 * Automatically deletes entries from previous days or corrupted payloads.
 */
export function loadDailyEntry(
  todayKey: string,
  storage: StorageLike | null = getDefaultStorage(),
): DailyEntry | null {
  if (!storage) return null;

  try {
    const raw = storage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      storage.removeItem(DAILY_STORAGE_KEY);
      return null;
    }

    const payload = parsed as Record<string, unknown>;
    if (
      payload.dateKey !== todayKey ||
      typeof payload.startTime !== 'string' ||
      typeof payload.endTime !== 'string' ||
      !Array.isArray(payload.pauses) ||
      !payload.pauses.every(isValidPause)
    ) {
      storage.removeItem(DAILY_STORAGE_KEY);
      return null;
    }

    return {
      startTime: payload.startTime,
      endTime: payload.endTime,
      pauses: payload.pauses,
    };
  } catch {
    try {
      storage.removeItem(DAILY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

/**
 * Saves the current day's timestamps keyed to `todayKey` (YYYY-MM-DD).
 */
export function saveDailyEntry(
  todayKey: string,
  entry: DailyEntry,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;

  const payload: StoredDailyPayload = {
    dateKey: todayKey,
    startTime: entry.startTime,
    endTime: entry.endTime,
    pauses: entry.pauses,
  };

  try {
    storage.setItem(DAILY_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

/**
 * Clears the stored daily entry immediately.
 */
export function clearDailyEntry(
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(DAILY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
