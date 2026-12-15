import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Coffee,
  Moon,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { getDayStatus, toDateKey } from './logic/holidays';
import {
  clearDailyEntry,
  loadDailyEntry,
  saveDailyEntry,
} from './logic/dailyStorage';
import {
  calculateWorktime,
  formatDuration,
  formatTime,
  parseTimeToMinutes,
  type PauseInput,
} from './logic/worktime';
import { ChronoGauge } from './components/ChronoGauge';

const DATE_HEADER_FMT = new Intl.DateTimeFormat('de-DE', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
});

const DEFAULT_START_TIME = '06:00';

function getCurrentMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export default function App() {
  const [now, setNow] = useState<Date>(() => new Date());
  const dayStatus = useMemo(() => getDayStatus(now), [
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ]);

  const [initialSaved] = useState(() => loadDailyEntry(toDateKey(new Date())));
  const prevDateKeyRef = useRef<string>(dayStatus.dateKey);

  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [overrideFreeDay, setOverrideFreeDay] = useState<boolean>(false);
  const [startTime, setStartTime] = useState<string>(
    () => initialSaved?.startTime ?? DEFAULT_START_TIME,
  );
  const [endTime, setEndTime] = useState<string>(() => initialSaved?.endTime ?? '');
  const [pauses, setPauses] = useState<PauseInput[]>(() => initialSaved?.pauses ?? []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Keep live clock updated every 15s
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  // Automatically clear and reset if the calendar day changes while the tab stays open
  useEffect(() => {
    if (prevDateKeyRef.current !== dayStatus.dateKey) {
      prevDateKeyRef.current = dayStatus.dateKey;
      clearDailyEntry();
      setOverrideFreeDay(false);
      setStartTime(DEFAULT_START_TIME);
      setEndTime('');
      setPauses([]);
    }
  }, [dayStatus.dateKey]);

  // Persist inputs for the current calendar day only (cleared automatically next day or on reset)
  useEffect(() => {
    const hasCustomData =
      startTime !== DEFAULT_START_TIME || endTime !== '' || pauses.length > 0;
    if (hasCustomData) {
      saveDailyEntry(dayStatus.dateKey, { startTime, endTime, pauses });
    } else {
      clearDailyEntry();
    }
  }, [dayStatus.dateKey, startTime, endTime, pauses]);

  const isFreeDayToday =
    dayStatus.isWeekend || dayStatus.holiday?.type === 'free';
  const showFreeDayScreen = isFreeDayToday && !overrideFreeDay;

  // 100% automatic day type detection from today's date
  const dayType = dayStatus.defaultDayType;
  const nowMinutes = getCurrentMinutes(now);

  const calc = useMemo(
    () =>
      calculateWorktime({
        dayType,
        startTime,
        endTime,
        pauses,
        nowMinutes,
      }),
    [dayType, startTime, endTime, pauses, nowMinutes],
  );

  const isModified =
    startTime !== DEFAULT_START_TIME || endTime !== '' || pauses.length > 0;

  const handleSetNowStart = () => {
    setStartTime(formatTime(getCurrentMinutes(new Date())));
  };

  const handleAddPause = () => {
    const lastPause = pauses[pauses.length - 1];
    let defaultStart = '11:00';
    let defaultEnd = '12:00';

    if (lastPause) {
      const lastEndMin = parseTimeToMinutes(lastPause.end);
      if (lastEndMin !== null && lastEndMin + 90 <= calc.config.frameEnd) {
        defaultStart = formatTime(lastEndMin + 60);
        defaultEnd = formatTime(lastEndMin + 90);
      }
    }

    setPauses((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        start: defaultStart,
        end: defaultEnd,
      },
    ]);
  };

  const handleUpdatePause = (id: string, field: 'start' | 'end', value: string) => {
    setPauses((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  };

  const handleRemovePause = (id: string) => {
    setPauses((prev) => prev.filter((p) => p.id !== id));
  };

  const handleReset = () => {
    setNow(new Date());
    clearDailyEntry();
    setStartTime(DEFAULT_START_TIME);
    setEndTime('');
    setPauses([]);
  };

  // Ambient aura shifts smoothly with live workday status
  const ambientGlowClass = showFreeDayScreen
    ? 'from-indigo-500/22 via-violet-500/10 to-transparent dark:from-indigo-500/18 dark:via-violet-500/8'
    : !calc.valid || calc.exceedsMaxWork || calc.targetEndTime === null
      ? 'from-rose-500/20 via-amber-500/10 to-transparent dark:from-rose-500/16 dark:via-amber-500/8'
      : calc.saldoMinutes >= 0
        ? 'from-emerald-500/20 via-teal-500/10 to-transparent dark:from-emerald-500/16 dark:via-teal-500/8'
        : 'from-sky-500/20 via-cyan-500/10 to-transparent dark:from-sky-500/16 dark:via-cyan-500/8';

  const pauseHint = useMemo(() => {
    if (!calc.valid) return 'Auto 30 Min ab > 6:00 h';
    if (calc.totalPlannedPauseMinutes === 0) {
      return calc.config.targetMinutes > 360
        ? 'Auto 30 Min ab > 6:00 h'
        : 'Keine Pflichtpause bis 6:00 h';
    }
    if (calc.targetAutoPause > 0) {
      return `${calc.totalPlannedPauseMinutes} + ${calc.targetAutoPause} Min Auto`;
    }
    return `${calc.totalPlannedPauseMinutes} Min · Pflicht erfüllt`;
  }, [calc]);

  const statusChips = useMemo(() => {
    if (!calc.valid) return [];
    const items: Array<{ tone: 'amber' | 'rose' | 'neutral'; text: string }> = [];

    if (calc.cappedStartMinutes > 0) {
      items.push({
        tone: 'amber',
        text: `${calc.cappedStartMinutes} Min vor 06:00 gekappt`,
      });
    }
    if (calc.cappedEndMinutes > 0) {
      items.push({
        tone: 'amber',
        text: `${calc.cappedEndMinutes} Min nach ${formatTime(calc.config.frameEnd)} gekappt`,
      });
    }
    if (calc.exceedsMaxWork) {
      items.push({
        tone: 'rose',
        text: `10:00 h Max um ${formatDuration(calc.overMaxMinutes)} überschritten`,
      });
    }
    if (calc.autoPauseApplied > 0 && calc.manualPauseApplied > 0) {
      items.push({
        tone: 'neutral',
        text: `Pause ${calc.manualPauseApplied} + ${calc.autoPauseApplied} Min Auto`,
      });
    } else if (calc.autoPauseApplied > 0) {
      items.push({
        tone: 'neutral',
        text: `${calc.autoPauseApplied} Min Pflichtpause abgezogen`,
      });
    } else if (calc.manualPauseApplied > 0) {
      items.push({
        tone: 'neutral',
        text: `${calc.manualPauseApplied} Min Pause eingerechnet`,
      });
    }

    return items;
  }, [calc]);

  return (
    <div className="bg-dot-grid relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-zinc-100 px-3.5 py-5 text-zinc-900 transition-colors duration-500 sm:px-6 dark:bg-[#07080a] dark:text-zinc-100">
      {/* Dynamic ambient lighting */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 -top-24 mx-auto h-[460px] w-full max-w-2xl rounded-full bg-radial blur-3xl transition-all duration-700 ${ambientGlowClass}`}
      />

      <div className="relative z-10 w-full max-w-[460px] space-y-3.5">
        {/* Whisper-quiet top bar: auto-detected date + Soll + minimal icon controls */}
        <header className="flex items-center justify-between px-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-medium text-zinc-700 dark:text-zinc-200">
              {DATE_HEADER_FMT.format(now)}
            </span>
            {!showFreeDayScreen && (
              <span className="shrink-0 rounded-full border border-zinc-300/80 bg-white/70 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums backdrop-blur-md dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-300">
                {dayStatus.holiday?.type === 'half'
                  ? `Faschingsdi. · ${formatDuration(calc.config.targetMinutes)}`
                  : `Soll ${formatDuration(calc.config.targetMinutes)}`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isModified && !showFreeDayScreen && (
              <button
                type="button"
                onClick={handleReset}
                className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-200/80 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
                title="Zurücksetzen"
                aria-label="Zurücksetzen"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-200/80 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
              title={darkMode ? 'Helles Design' : 'Dunkles Design'}
              aria-label="Design wechseln"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Main Frosted Glass Surface */}
        <main className="relative overflow-hidden rounded-[28px] border border-white/80 bg-white/80 p-5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.12)] backdrop-blur-2xl sm:p-6 dark:border-white/[0.08] dark:bg-zinc-900/70 dark:shadow-[0_24px_70px_-20px_rgba(0,0,0,0.85)]">
          {/* Specular hairline highlight along top edge */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/90 to-transparent dark:via-white/25"
          />

          {showFreeDayScreen ? (
            /* Automatic Bavarian Holiday / Weekend View */
            <div className="flex flex-col items-center py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-500 dark:text-indigo-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                Heute dienstfrei
              </h1>
              <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                {dayStatus.holiday
                  ? `${dayStatus.holiday.name} · Bayern`
                  : `${dayStatus.weekdayName} · Wochenende`}
              </p>
              <button
                type="button"
                onClick={() => setOverrideFreeDay(true)}
                className="mt-7 rounded-full border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-700 shadow-xs transition hover:border-zinc-300 hover:bg-zinc-50 active:scale-95 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/10"
              >
                Trotzdem Zeit berechnen
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Hero Chrono Dial */}
              {calc.valid ? (
                <ChronoGauge calc={calc} nowMinutes={nowMinutes} />
              ) : (
                <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/80 px-4 py-8 text-center text-sm text-zinc-500 dark:border-white/[0.06] dark:bg-white/[0.03] dark:text-zinc-400">
                  {calc.error}
                </div>
              )}

              {/* 2 Bento Key Metrics (always side-by-side, mobile-ready) */}
              {calc.valid && (
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Regelende */}
                  <div className="rounded-2xl border border-zinc-200/70 bg-zinc-50/75 px-3.5 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                        Regelende
                      </span>
                      {calc.targetEndTime !== null && calc.saldoMinutes >= 0 && (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums dark:text-white">
                      {calc.targetEndTime !== null
                        ? formatTime(calc.targetEndTime)
                        : '—'}
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-zinc-500 tabular-nums dark:text-zinc-400">
                      {calc.targetEndTime === null ? (
                        <span className="text-rose-600 dark:text-rose-400">
                          Bis {formatTime(calc.config.frameEnd)} nicht möglich
                        </span>
                      ) : calc.saldoMinutes >= 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Erreicht
                        </span>
                      ) : (
                        <span>noch {formatDuration(calc.remainingToTargetMinutes)} h</span>
                      )}
                    </div>
                  </div>

                  {/* Max. Ende */}
                  <div className="rounded-2xl border border-zinc-200/70 bg-zinc-50/75 px-3.5 py-3 dark:border-white/[0.06] dark:bg-white/[0.03]">
                    <div className="text-[10.5px] font-semibold tracking-wider text-zinc-400 uppercase dark:text-zinc-500">
                      Max. Ende
                    </div>
                    <div className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums dark:text-white">
                      {formatTime(calc.maxEndTime)}
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-zinc-500 tabular-nums dark:text-zinc-400">
                      {calc.maxEndLimitedBy === 'maxWork'
                        ? `max. ${formatDuration(calc.maxReachableNetMinutes)} h netto`
                        : `Rahmen · max. ${formatDuration(calc.maxReachableNetMinutes)} h`}
                    </div>
                  </div>
                </div>
              )}

              {/* Subtle separator */}
              <div className="h-px bg-gradient-to-r from-transparent via-zinc-200 to-transparent dark:via-white/[0.08]" />

              {/* Tactile 2-Column Time Inputs (compact side-by-side even on mobile) */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* Kommt */}
                <div className="group rounded-2xl border border-zinc-200/80 bg-zinc-50/80 px-3.5 py-2.5 transition focus-within:border-sky-500/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/15 dark:border-white/[0.07] dark:bg-black/30 dark:focus-within:border-sky-400/50 dark:focus-within:bg-black/45">
                  <div className="flex min-h-5 items-center justify-between gap-1">
                    <label
                      htmlFor="start-time"
                      className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      Kommt
                    </label>
                    <button
                      type="button"
                      onClick={handleSetNowStart}
                      className="rounded-full bg-zinc-200/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 transition hover:bg-zinc-300/80 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/15"
                    >
                      Jetzt
                    </button>
                  </div>
                  <input
                    id="start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1 w-full bg-transparent text-xl font-semibold tracking-tight text-zinc-900 tabular-nums outline-none sm:text-2xl dark:text-white"
                  />
                </div>

                {/* Geht */}
                <div className="group rounded-2xl border border-zinc-200/80 bg-zinc-50/80 px-3.5 py-2.5 transition focus-within:border-sky-500/60 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/15 dark:border-white/[0.07] dark:bg-black/30 dark:focus-within:border-sky-400/50 dark:focus-within:bg-black/45">
                  <div className="flex min-h-5 items-center justify-between gap-1">
                    <label
                      htmlFor="end-time"
                      className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
                    >
                      Geht
                    </label>
                    {endTime !== '' ? (
                      <button
                        type="button"
                        onClick={() => setEndTime('')}
                        className="inline-flex items-center gap-0.5 rounded-full bg-zinc-200/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 transition hover:bg-zinc-300/80 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/15"
                      >
                        <X className="h-2.5 w-2.5" />
                        Live
                      </button>
                    ) : (
                      <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        Live
                      </span>
                    )}
                  </div>
                  <input
                    id="end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 w-full bg-transparent text-xl font-semibold tracking-tight text-zinc-900 tabular-nums outline-none sm:text-2xl dark:text-white"
                  />
                </div>
              </div>

              {/* Pausen */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="flex min-w-0 items-center gap-1.5 text-xs">
                    <Coffee className="h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
                    <span className="font-medium text-zinc-600 dark:text-zinc-300">
                      Pausen
                    </span>
                    <span className="truncate text-[11px] text-zinc-400 dark:text-zinc-500">
                      · {pauseHint}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPause}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-zinc-200/90 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 active:scale-95 dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/12"
                  >
                    <Plus className="h-3 w-3" />
                    Pause
                  </button>
                </div>

                {pauses.length > 0 && (
                  <div className="space-y-2">
                    {pauses.map((pause) => {
                      const s = parseTimeToMinutes(pause.start);
                      const e = parseTimeToMinutes(pause.end);
                      const dur = s !== null && e !== null && e > s ? e - s : null;
                      const invalid = s !== null && e !== null && e <= s;

                      return (
                        <div
                          key={pause.id}
                          className={`animate-fade-slide-in flex items-center gap-2 rounded-2xl border px-3.5 py-2 transition ${
                            invalid
                              ? 'border-rose-500/40 bg-rose-500/5'
                              : 'border-zinc-200/80 bg-zinc-50/80 dark:border-white/[0.07] dark:bg-black/30'
                          }`}
                        >
                          <input
                            type="time"
                            aria-label="Pause von"
                            value={pause.start}
                            onChange={(ev) =>
                              handleUpdatePause(pause.id, 'start', ev.target.value)
                            }
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-zinc-900 tabular-nums outline-none dark:text-zinc-100"
                          />
                          <span className="text-xs text-zinc-400">–</span>
                          <input
                            type="time"
                            aria-label="Pause bis"
                            value={pause.end}
                            onChange={(ev) =>
                              handleUpdatePause(pause.id, 'end', ev.target.value)
                            }
                            className="w-full min-w-0 bg-transparent text-sm font-semibold text-zinc-900 tabular-nums outline-none dark:text-zinc-100"
                          />
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${
                              invalid
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {dur !== null ? `${dur} Min` : 'ungültig'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemovePause(pause.id)}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-200/80 hover:text-zinc-700 dark:hover:bg-white/10 dark:hover:text-zinc-200"
                            aria-label="Pause entfernen"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Contextual Status Pills (only when relevant) */}
              {statusChips.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                  {statusChips.map((item, idx) => (
                    <span
                      key={idx}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        item.tone === 'rose'
                          ? 'bg-rose-500/12 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                          : item.tone === 'amber'
                            ? 'bg-amber-500/12 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                            : 'bg-zinc-200/70 text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-400'
                      }`}
                    >
                      {(item.tone === 'rose' || item.tone === 'amber') && (
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                      )}
                      {item.text}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Minimal footer */}
        <footer className="flex items-center justify-between px-2 text-[11px] text-zinc-500 dark:text-zinc-500">
          <span>
            Rahmen {formatTime(calc.config.frameStart)}–
            {formatTime(calc.config.frameEnd)}
          </span>
          <span>Tagesspeicher · Bayern</span>
        </footer>
      </div>
    </div>
  );
}
