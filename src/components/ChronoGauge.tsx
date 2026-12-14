import { formatDuration, formatTime, type WorktimeCalculation } from '../logic/worktime';

interface ChronoGaugeProps {
  calc: WorktimeCalculation;
  nowMinutes: number;
}

const CX = 160;
const CY = 152;
const R = 112;
const START_DEG = 160;
const SWEEP_DEG = 220; // 160° (bottom-left) clockwise over top (270°) to 380° (bottom-right)

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const diff = endDeg - startDeg;
  if (diff <= 0.01) return '';
  const clampedEnd = Math.min(endDeg, startDeg + 359.9);
  const start = polar(cx, cy, r, startDeg);
  const end = polar(cx, cy, r, clampedEnd);
  const largeArc = clampedEnd - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function ChronoGauge({ calc, nowMinutes }: ChronoGaugeProps) {
  const start = calc.effectiveStart;
  const scaleEnd = Math.max(calc.maxEndTime, calc.effectiveEnd, start + 1);
  const span = Math.max(1, scaleEnd - start);

  const toAngle = (minute: number) => {
    const frac = Math.max(0, Math.min(1, (minute - start) / span));
    return START_DEG + frac * SWEEP_DEG;
  };

  const progressMinute = calc.isBeforeStart ? start : Math.min(calc.effectiveEnd, scaleEnd);
  const progressAngle = toAngle(progressMinute);
  const hasProgress = progressAngle > START_DEG + 0.5;

  const targetAngle = calc.targetEndTime !== null ? toAngle(calc.targetEndTime) : null;
  const maxAngle = calc.effectiveEnd > calc.maxEndTime ? toAngle(calc.maxEndTime) : null;

  const trackPath = describeArc(CX, CY, R, START_DEG, START_DEG + SWEEP_DEG);
  const progressPath = hasProgress ? describeArc(CX, CY, R, START_DEG, progressAngle) : '';
  const tipPoint = polar(CX, CY, R, progressAngle);

  const tone: 'sky' | 'emerald' | 'rose' = calc.exceedsMaxWork
    ? 'rose'
    : calc.saldoMinutes >= 0
      ? 'emerald'
      : 'sky';

  const gradientId = `chrono-grad-${tone}`;
  const glowColor =
    tone === 'rose'
      ? 'rgba(244, 63, 94, 0.45)'
      : tone === 'emerald'
        ? 'rgba(16, 185, 129, 0.45)'
        : 'rgba(56, 189, 248, 0.42)';

  const tipFill =
    tone === 'rose' ? '#fb7185' : tone === 'emerald' ? '#34d399' : '#38bdf8';

  const saldoColor = calc.isBeforeStart
    ? 'text-zinc-400 dark:text-zinc-500'
    : calc.exceedsMaxWork
      ? 'text-rose-600 dark:text-rose-400'
      : calc.saldoMinutes > 0
        ? 'text-emerald-600 dark:text-emerald-400'
        : calc.saldoMinutes < 0
          ? 'text-zinc-900 dark:text-white'
          : 'text-emerald-600 dark:text-emerald-400';

  // 45 crisp bezel ticks along the 220° sweep
  const ticks = Array.from({ length: 45 }, (_, i) => {
    const deg = START_DEG + (i / 44) * SWEEP_DEG;
    const isMajor = i % 4 === 0;
    const p1 = polar(CX, CY, R + 12, deg);
    const p2 = polar(CX, CY, R + (isMajor ? 19 : 15.5), deg);
    const active = deg <= progressAngle;
    return { i, p1, p2, isMajor, active };
  });

  const endLabel =
    calc.effectiveEnd > calc.maxEndTime
      ? `${calc.isLive ? 'Jetzt' : 'Geht'} ${formatTime(calc.effectiveEnd)}`
      : `Max ${formatTime(calc.maxEndTime)}`;

  return (
    <div className="relative mx-auto w-full max-w-[340px] select-none">
      <svg
        viewBox="0 0 320 218"
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label={`Tagesfortschritt von ${formatTime(start)} bis ${formatTime(scaleEnd)}`}
      >
        <defs>
          <linearGradient id="chrono-grad-sky" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="55%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#38bdf8" />
          </linearGradient>
          <linearGradient id="chrono-grad-emerald" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
          <linearGradient id="chrono-grad-rose" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="68%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#f43f5e" />
          </linearGradient>
          <filter id="chrono-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="4.5" floodColor={glowColor} />
          </filter>
        </defs>

        {/* Precision outer bezel ticks */}
        <g>
          {ticks.map((t) => (
            <line
              key={t.i}
              x1={t.p1.x}
              y1={t.p1.y}
              x2={t.p2.x}
              y2={t.p2.y}
              strokeWidth={t.isMajor ? 1.5 : 1}
              strokeLinecap="round"
              className={
                t.active
                  ? t.isMajor
                    ? 'stroke-zinc-500/80 dark:stroke-zinc-400/80'
                    : 'stroke-zinc-400/50 dark:stroke-zinc-600/70'
                  : t.isMajor
                    ? 'stroke-zinc-300 dark:stroke-zinc-800'
                    : 'stroke-zinc-200 dark:stroke-zinc-800/60'
              }
            />
          ))}
        </g>

        {/* Recessed base track */}
        <path
          d={trackPath}
          fill="none"
          strokeWidth={11}
          strokeLinecap="round"
          className="stroke-zinc-200/90 dark:stroke-zinc-800/90"
        />

        {/* Luminous progress arc */}
        {hasProgress && (
          <path
            d={progressPath}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth={11}
            strokeLinecap="round"
            filter="url(#chrono-glow)"
          />
        )}

        {/* Manual pauses carved cleanly along the arc */}
        {calc.plannedPauses.map((pause, idx) => {
          const a1 = toAngle(pause.start);
          const a2 = toAngle(pause.end);
          if (a2 - a1 < 0.8) return null;
          const pausePath = describeArc(CX, CY, R, a1, a2);
          return (
            <g key={`${pause.start}-${pause.end}-${idx}`}>
              <path
                d={pausePath}
                fill="none"
                strokeWidth={12}
                strokeLinecap="butt"
                className="stroke-white dark:stroke-zinc-950"
              />
              <path
                d={pausePath}
                fill="none"
                strokeWidth={4}
                strokeLinecap="round"
                strokeDasharray="2 5"
                className="stroke-amber-500/85 dark:stroke-amber-400/85"
              />
            </g>
          );
        })}

        {/* Target marker pin (Regelende) */}
        {targetAngle !== null && (
          <g>
            {(() => {
              const pInner = polar(CX, CY, R - 8, targetAngle);
              const pOuter = polar(CX, CY, R + 8, targetAngle);
              return (
                <line
                  x1={pInner.x}
                  y1={pInner.y}
                  x2={pOuter.x}
                  y2={pOuter.y}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  className="stroke-zinc-900 dark:stroke-white"
                />
              );
            })()}
          </g>
        )}

        {/* 10h max-work marker if exceeded */}
        {maxAngle !== null && (
          <g>
            {(() => {
              const pInner = polar(CX, CY, R - 7, maxAngle);
              const pOuter = polar(CX, CY, R + 7, maxAngle);
              return (
                <line
                  x1={pInner.x}
                  y1={pInner.y}
                  x2={pOuter.x}
                  y2={pOuter.y}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  className="stroke-amber-500 dark:stroke-amber-400"
                />
              );
            })()}
          </g>
        )}

        {/* Active tip indicator dot */}
        {hasProgress && (
          <circle
            cx={tipPoint.x}
            cy={tipPoint.y}
            r={4.2}
            fill={tipFill}
            className="stroke-white dark:stroke-zinc-950"
            strokeWidth={2}
          />
        )}

        {/* Scale start / end anchors */}
        <text
          x={44}
          y={211}
          textAnchor="middle"
          className="fill-zinc-400 text-[10.5px] font-medium tabular-nums dark:fill-zinc-500"
        >
          {formatTime(start)}
        </text>
        <text
          x={276}
          y={211}
          textAnchor="middle"
          className="fill-zinc-400 text-[10.5px] font-medium tabular-nums dark:fill-zinc-500"
        >
          {endLabel}
        </text>
      </svg>

      {/* Crisp HTML center readout positioned inside the arc cradle */}
      <div className="pointer-events-none absolute inset-x-0 top-[68px] flex flex-col items-center text-center">
        {/* Mode / Live badge */}
        <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200/80 bg-white/80 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wider text-zinc-600 uppercase backdrop-blur-md dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
          {calc.isLive ? (
            <>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  calc.isInPauseNow
                    ? 'bg-amber-400'
                    : 'animate-pulse bg-emerald-400'
                }`}
              />
              <span className="tabular-nums">
                {calc.isInPauseNow
                  ? `Pause · ${formatTime(nowMinutes)}`
                  : `Live · ${formatTime(nowMinutes)}`}
              </span>
            </>
          ) : (
            <span className="tabular-nums">Geht · {formatTime(calc.rawEnd)}</span>
          )}
        </div>

        {/* Hero Saldo */}
        <div
          className={`mt-2 text-[44px] leading-none font-semibold tracking-tight tabular-nums sm:text-[48px] ${saldoColor}`}
        >
          {calc.isBeforeStart ? '—' : formatDuration(calc.saldoMinutes, true)}
        </div>

        {/* Sub-metrics */}
        <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
          {calc.isBeforeStart ? (
            <span>Startet ab {formatTime(calc.effectiveStart)}</span>
          ) : (
            <>
              <span>
                Ist{' '}
                <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                  {formatDuration(calc.netMinutes)} h
                </strong>
              </span>
              <span className="opacity-35">·</span>
              <span>Soll {formatDuration(calc.config.targetMinutes)} h</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
