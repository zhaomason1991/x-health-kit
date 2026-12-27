import React from 'react';
import { PlainBarCompare, PlainPer1kStage } from '../../engine/plainReport';
import { Badge } from '../ui/primitives';

/* ==================== RESTRAINED SLATE-BASELINE VS SEMANTIC DELTA BAR ==================== */
export const PlainReachBarCard: React.FC<{ data: PlainBarCompare; featured?: boolean }> = ({
  data,
  featured = false,
}) => {
  const maxVal = Math.max(data.baselineValue, data.currentValue, 1);
  const basePct = Math.max(6, Math.min(100, (data.baselineValue / maxVal) * 100));
  const curPct = Math.max(6, Math.min(100, (data.currentValue / maxVal) * 100));

  const currentBarColor =
    data.diffTone === 'risk'
      ? 'var(--bar-risk)'
      : data.diffTone === 'warn'
        ? 'var(--bar-warn)'
        : 'var(--text-primary)';

  return (
    <div className={`inset-groove ${featured ? 'p-4 sm:p-5' : 'p-4'} flex flex-col justify-between gap-3.5`}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] leading-snug">{data.title}</span>
        {data.diffBadge && (
          <Badge tone={data.diffTone === 'neutral' ? 'neutral' : data.diffTone} className="shrink-0">
            {data.diffBadge}
          </Badge>
        )}
      </div>

      <div className="space-y-3 text-xs">
        {/* Normal Baseline Track — Calm neutral slate (zero gaudy green-vs-red clash) */}
        <div className="space-y-1.5">
          <div className="flex justify-between items-baseline gap-2">
            <span className="text-[var(--text-secondary)]">{data.baselineLabel}</span>
            <span className="font-tabular font-semibold text-sm text-[var(--text-primary)] shrink-0">
              {data.baselineText}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[var(--bg-subcard)] overflow-hidden">
            <div
              className="h-full rounded-full bar-transition"
              style={{ width: `${basePct}%`, backgroundColor: 'var(--bar-baseline)' }}
            />
          </div>
        </div>

        {/* Current / Affected Track — Highlighted with single semantic accent when dropped */}
        <div className="space-y-1.5">
          <div className="flex justify-between items-baseline gap-2">
            <span className="text-[var(--text-secondary)]">{data.currentLabel}</span>
            <span
              className={`font-tabular font-semibold text-sm shrink-0 ${
                data.diffTone === 'risk'
                  ? 'text-[var(--signal-risk)]'
                  : data.diffTone === 'warn'
                    ? 'text-[var(--signal-warn)]'
                    : 'text-[var(--text-primary)]'
              }`}
            >
              {data.currentText}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[var(--bg-subcard)] overflow-hidden">
            <div
              className="h-full rounded-full bar-transition"
              style={{ width: `${curPct}%`, backgroundColor: currentBarColor }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== PER-1,000-VIEWS HUMAN ENGAGEMENT STRIP (Independent Per-Card Scale) ==================== */
export const Per1kEngagementStrip: React.FC<{
  title: string;
  beforePrefix: string;
  stages: PlainPer1kStage[];
}> = ({ title, beforePrefix, stages }) => (
  <div className="inset-groove p-4 sm:p-5 space-y-3.5">
    <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">{title}</div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {stages.map((st) => {
        const cardPeak = Math.max(st.recentVal, st.baselineVal, 1);
        const recW = Math.max(8, Math.min(100, (st.recentVal / cardPeak) * 100));
        const baseW = Math.max(8, Math.min(100, (st.baselineVal / cardPeak) * 100));
        return (
          <div key={st.label} className="subcard-raised p-3.5 flex flex-col justify-between gap-2.5">
            <div>
              <div className="text-xs font-semibold text-[var(--text-primary)]">{st.label}</div>
              {st.note && <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{st.note}</div>}
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex items-baseline justify-between gap-2 font-tabular">
                <span
                  className={`text-lg font-semibold leading-none ${
                    st.dropped ? 'text-[var(--signal-risk)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {st.recentText}
                </span>
                <span className="text-xs text-[var(--text-muted)]">
                  {beforePrefix} {st.baselineText}
                </span>
              </div>

              <div className="space-y-1 pt-0.5">
                <div className="h-1.5 w-full rounded-full bg-[var(--bg-groove)] overflow-hidden">
                  <div
                    className="h-full rounded-full bar-transition"
                    style={{
                      width: `${recW}%`,
                      backgroundColor: st.dropped ? 'var(--bar-risk)' : 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="h-1 w-full rounded-full bg-[var(--bg-groove)] overflow-hidden">
                  <div
                    className="h-full rounded-full bar-transition"
                    style={{ width: `${baseW}%`, backgroundColor: 'var(--bar-baseline)' }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

/* ==================== SVG SCORE GAUGE RING (Pre-Flight Composer) ==================== */
export const ScoreGaugeRing: React.FC<{ score: number; overall: 'clear' | 'warn' | 'risk' }> = ({
  score,
  overall,
}) => {
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    overall === 'risk' ? 'var(--bar-risk)' : overall === 'warn' ? 'var(--bar-warn)' : 'var(--bar-ok)';

  return (
    <div className="relative inline-flex items-center justify-center w-20 h-20 shrink-0">
      <svg className="w-20 h-20 -rotate-90" viewBox="0 0 88 88" aria-hidden="true">
        <circle cx="44" cy="44" r={radius} fill="none" stroke="var(--bg-groove)" strokeWidth="7" />
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="gauge-transition"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center font-tabular">
        <span className="text-2xl font-semibold leading-none tracking-tight">{clamped}</span>
        <span className="text-[10px] text-[var(--text-muted)] pt-0.5">/ 100</span>
      </div>
    </div>
  );
};
