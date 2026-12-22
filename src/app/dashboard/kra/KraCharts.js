'use client';

import { useState } from 'react';

// Status colours (fixed): never used for anything else. Always shown with a text label too.
export const RESULT = [
  { key: 'on_time', label: 'On time', color: '#0aac23' },
  { key: 'late', label: 'Not Done On Time', color: '#fbb315' },
  { key: 'not_done', label: 'Not done / Overdue', color: '#dc3c3d' },
];
const GRID = '#e7e7e7';
const AXIS = '#c2c2c2';

// Negative-first scoring: 0% = every task done on time; each delayed or not-done task pulls it down.
// e.g. 60% on time -> -40%. Parts: delayed % + not-done % = the minus.
export function scored(r) { return (r.on_time || 0) + (r.late || 0) + (r.not_done || 0); }
// One decimal. A part with at least one task is never shown as 0 (minimum -0.1%).
function part(count, n) { return count ? -Math.max(0.1, Math.round((count / n) * 1000) / 10) : 0; }
export function partsOf(r) {
  const n = scored(r);
  return n ? { delayed: part(r.late || 0, n), notDone: part(r.not_done || 0, n) } : { delayed: null, notDone: null };
}
// The score is the sum of its two parts, so the three numbers always add up. null = nothing scored yet.
export function scoreOf(r) {
  const p = partsOf(r);
  if (p.delayed === null) return null;
  const v = Math.max(-100, Math.round((p.delayed + p.notDone) * 10) / 10);
  return v === 0 ? 0 : v;
}
// Best first: closest to 0%; people with nothing scored yet go last.
export function byScore(a, b) {
  const sa = scoreOf(a), sb = scoreOf(b);
  if (sa === null || sb === null) return (sa === null) - (sb === null);
  return sb - sa;
}
export function scoreClass(v) { return v === null ? 'text-slate-400' : v === 0 ? 'text-green-700' : 'text-red-600'; }
export function fmtPct(v) { return v === null || v === undefined ? '—' : `${Number.isInteger(v) ? v : v.toFixed(1)}%`; }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function periodLabel(p, bucket) {
  const [y, m, d] = p.split('-').map(Number);
  if (bucket === 'month') return `${MON[m - 1]} ${y}`;
  return `${bucket === 'week' ? 'w/c ' : ''}${d} ${MON[m - 1]}`;
}

export function Legend() {
  return (
    <div className="flex flex-wrap gap-4 text-xs text-slate-600">
      {RESULT.map((r) => (
        <span key={r.key} className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ background: r.color }} />{r.label}
        </span>
      ))}
    </div>
  );
}

function Tip({ x, y, children, below = false }) {
  return (
    <div className="pointer-events-none absolute z-10 bg-slate-900 text-white text-xs rounded-lg px-3 py-2 shadow-lg whitespace-nowrap"
      style={{ left: x, top: y, transform: below ? 'translate(-50%, 8px)' : 'translate(-50%, calc(-100% - 8px))' }}>
      {children}
    </div>
  );
}

function TipBody({ title, row }) {
  const s = scoreOf(row);
  return (
    <>
      <p className="font-semibold mb-0.5">{title}</p>
      {RESULT.map((r) => <p key={r.key}><span style={{ color: r.color }}>■</span> {r.label}: {row[r.key] || 0}</p>)}
      {row.open > 0 && <p className="text-slate-300">Still open: {row.open}</p>}
      <p className="mt-0.5">Score: {fmtPct(s)} <span className="text-slate-300">(0% = all on time)</span></p>
    </>
  );
}

// Every period from `from` to `to`, so days with no tasks (Sundays, holidays, quiet days) still get a slot.
function addDays(d, n) { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); }
function periodStart(d, bucket) {
  if (bucket === 'month') return `${d.slice(0, 8)}01`;
  if (bucket === 'week') { const [y, m, dd] = d.split('-').map(Number); return addDays(d, -((new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7)); }
  return d;
}
function nextPeriod(p, bucket) {
  if (bucket === 'day') return addDays(p, 1);
  if (bucket === 'week') return addDays(p, 7);
  const [y, m] = p.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}
export function fillPeriods(trend, bucket, from, to) {
  const byKey = Object.fromEntries(trend.map((r) => [r.period, r]));
  const out = [];
  for (let p = periodStart(from, bucket); p <= to && out.length < 400; p = nextPeriod(p, bucket)) {
    out.push(byKey[p] || { period: p, on_time: 0, late: 0, not_done: 0, open: 0 });
  }
  return out;
}

// Three bars per period (day, or week/month for long ranges): on time, delayed, not done.
// One count axis; hover a period to see all its numbers.
export function DailyBars({ trend: raw, bucket, from, to }) {
  const [hoverRaw, setHover] = useState(null);
  const trend = from && to ? fillPeriods(raw, bucket, from, to) : raw;
  // The range can change while the mouse rests on a bar: ignore a position that no longer exists.
  const hover = hoverRaw !== null && hoverRaw < trend.length ? hoverRaw : null;
  const W = 960, H = 240, L = 40, R = 12, T = 14, B = 30;
  const n = trend.length;
  if (!raw.length) return <p className="text-sm text-slate-400 py-10 text-center">No tasks were due in these dates.</p>;
  const step = (W - L - R) / n;
  const maxCount = Math.max(1, ...trend.flatMap((r) => RESULT.map((res) => r[res.key] || 0)));
  const y = (v) => T + (H - T - B) * (1 - v / maxCount);
  const gap = 2;
  const barW = Math.max(2, Math.min(16, (step - 6) / 3 - gap));
  const groupW = barW * 3 + gap * 2;
  const labelEvery = Math.ceil(n / 16);
  const ticks = [0, Math.round(maxCount / 2), maxCount].filter((v, i, a) => a.indexOf(v) === i);
  const cx = (i) => L + step * i + step / 2;

  return (
    <div className="relative">
      <p className="text-sm font-medium text-slate-700 mb-1">
        Tasks per {bucket === 'day' ? 'day' : bucket === 'week' ? 'week (long range)' : 'month (long range)'} by result
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="On time, not done on time and not done tasks per period">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? AXIS : GRID} />
            <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#64748b">{v}</text>
          </g>
        ))}
        {trend.map((r, i) => (i % labelEvery === 0 ? (
          <text key={`l${r.period}`} x={cx(i)} y={H - 10} textAnchor="middle" fontSize="10" fill="#64748b">{periodLabel(r.period, bucket)}</text>
        ) : null))}
        {trend.map((r, i) => RESULT.map((res, k) => {
          const v = r[res.key] || 0;
          if (!v) return null;
          const x = cx(i) - groupW / 2 + k * (barW + gap);
          return <rect key={res.key + r.period} x={x} y={y(v)} width={barW} height={Math.max(1, y(0) - y(v))} rx="1.5"
            fill={res.color} opacity={hover === null || hover === i ? 1 : 0.4} />;
        }))}
        {trend.map((r, i) => (
          <rect key={`h${r.period}`} x={L + step * i} y={T} width={step} height={H - T - B} fill="transparent"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
      {hover !== null && (
        <Tip below x={`${(cx(hover) / W) * 100}%`} y={30}><TipBody title={periodLabel(trend[hover].period, bucket)} row={trend[hover]} /></Tip>
      )}
    </div>
  );
}

// One row per department or person: a 100% bar split on time / late / not done, score on the right.
export function RankBars({ rows, nameKey, onPick, empty }) {
  const [hover, setHover] = useState(null);
  if (!rows.length) return <p className="text-sm text-slate-400 py-6 text-center">{empty}</p>;
  return (
    <div className="space-y-1.5">
      {rows.map((r) => {
        const n = scored(r);
        const s = scoreOf(r);
        return (
          <div key={r.id} className={`relative flex items-center gap-3 rounded-lg px-2 py-1 ${onPick ? 'cursor-pointer hover:bg-slate-50' : ''}`}
            onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)} onClick={onPick ? () => onPick(r) : undefined}>
            <span className="w-40 shrink-0 truncate text-sm text-slate-700" title={r[nameKey]}>{r[nameKey]}</span>
            <div className="flex-1 flex h-4 rounded overflow-hidden bg-slate-100 gap-[2px]">
              {n > 0 && RESULT.map((res) => (r[res.key] ? (
                <div key={res.key} style={{ width: `${(r[res.key] / n) * 100}%`, background: res.color }} />
              ) : null))}
            </div>
            <span className="w-32 shrink-0 text-right text-base font-bold text-slate-900 tabular-nums">
              {fmtPct(s)} <span className="text-sm font-normal text-slate-500">of {n}</span>
            </span>
            {hover === r.id && <Tip x="50%" y={0}><TipBody title={r[nameKey]} row={r} /></Tip>}
          </div>
        );
      })}
    </div>
  );
}
