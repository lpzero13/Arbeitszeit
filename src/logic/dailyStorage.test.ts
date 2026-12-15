import { describe, expect, it } from 'vitest';
import {
  clearDailyEntry,
  DAILY_STORAGE_KEY,
  loadDailyEntry,
  saveDailyEntry,
  type StorageLike,
} from './dailyStorage';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe('dailyStorage (single-day persistence)', () => {
  it('saves and restores start time, end time and pauses on the same day', () => {
    const storage = createMemoryStorage();
    const today = '2026-12-15';

    saveDailyEntry(
      today,
      {
        startTime: '06:12',
        endTime: '',
        pauses: [{ id: 'p1', start: '11:00', end: '12:00' }],
      },
      storage,
    );

    const restored = loadDailyEntry(today, storage);
    expect(restored).toEqual({
      startTime: '06:12',
      endTime: '',
      pauses: [{ id: 'p1', start: '11:00', end: '12:00' }],
    });
  });

  it('automatically clears stored timestamps on the next day', () => {
    const storage = createMemoryStorage();

    saveDailyEntry(
      '2026-12-15',
      {
        startTime: '06:05',
        endTime: '15:10',
        pauses: [{ id: 'p1', start: '11:30', end: '12:00' }],
      },
      storage,
    );

    const nextDayResult = loadDailyEntry('2026-12-16', storage);
    expect(nextDayResult).toBeNull();
    expect(storage.store.has(DAILY_STORAGE_KEY)).toBe(false);
  });

  it('clears corrupted JSON safely and returns null', () => {
    const storage = createMemoryStorage();
    storage.setItem(DAILY_STORAGE_KEY, '{broken json');

    expect(loadDailyEntry('2026-12-15', storage)).toBeNull();
    expect(storage.store.has(DAILY_STORAGE_KEY)).toBe(false);
  });

  it('clears stored data explicitly via clearDailyEntry', () => {
    const storage = createMemoryStorage();
    saveDailyEntry(
      '2026-12-15',
      { startTime: '06:30', endTime: '', pauses: [] },
      storage,
    );

    clearDailyEntry(storage);
    expect(loadDailyEntry('2026-12-15', storage)).toBeNull();
  });
});
