'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { errorText, downloadCSV } from '@/lib/clientApi.js';
import { istToday, shiftDays } from '../completed-log/LogFilters.js';
import KraTaskList from './KraTaskList.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';
import { DailyBars, RankBars, Legend, RESULT, scoreOf, scored, partsOf, fmtPct, byScore, scoreClass } from './KraCharts.js';

const sel = 'px-3 py-1.5 border border-slate-300 rounded-lg text-sm';

async function fetchScores(f) {
  let res;
  try { res = await fetch(`/api/kra?${new URLSearchParams(Object.entries(f).filter(([, v]) => v !== ''))}`); }
  catch { throw new Error('Cannot reach the server. Please refresh.'); }
  if (!res.ok) throw new Error(await errorText(res, 'Failed to load scores'));
  return res.json();
}

function ranges(today) {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = shiftDays(monthStart, -1);
  const pad = (n) => String(n).padStart(2, '0');
  const q = new Date(Date.UTC(y, m - 3, 1));
  const weekStart = shiftDays(today, -((dow + 6) % 7)); // Monday of this week
  return [
    ['This week', weekStart, today],
    ['Last week', shiftDays(weekStart, -7), shiftDays(weekStart, -1)], // Monday to Sunday
    ['This month', monthStart, today],
    ['Last month', `${lastMonthEnd.slice(0, 8)}01`, lastMonthEnd],
    ['Last 3 months', `${q.getUTCFullYear()}-${pad(q.getUTCMonth() + 1)}-01`, today],
    ['This year', `${y}-01-01`, today],
  ];
}

export default function KraClient({ user }) {
  const today = istToday();
  const presets = ranges(today);
  const month = presets.find(([label]) => label === 'This month');
  const DEFAULTS = { from: month[1], to: month[2], deptId: '', userId: '' };
  const [f, setF] = useState(DEFAULTS);
  const [listKind, setListKind] = useState(null);
  const changed = Object.keys(DEFAULTS).some((k) => f[k] !== DEFAULTS[k]);
  const [meta, setMeta] = useState({ team: false, allDepts: false, departments: [], people: [] });
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const set = (patch) => { setLoading(true); setF((p) => ({ ...p, ...patch })); };

  useEffect(() => {
    if (!user.team) return;
    fetch('/api/kra?meta=1').then(async (r) => {
      if (r.ok) setMeta(await r.json()); else setError(await errorText(r, 'Failed to load filters'));
    }).catch(() => setError('Cannot reach the server. Please refresh.'));
  }, [user.team]);

  useEffect(() => {
    let cancelled = false;
    fetchScores(f)
      .then((j) => { if (!cancelled) { setData(j); setError(null); } })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [f]);

  // Quiet re-load with the filters on screen; dropped if the filters changed meanwhile.
  const fRef = useRef(f);
  useEffect(() => { fRef.current = f; });
  const refresh = useCallback(async () => {
    const cur = fRef.current;
    const j = await fetchScores(cur);
    if (fRef.current === cur) { setData(j); setError(null); }
  }, []);
  const auto = useAutoRefresh(refresh);

  const people = useMemo(() => [...(data?.byPerson || [])].sort((a, b) =>
    byScore(a, b) || scored(b) - scored(a) || a.full_name.localeCompare(b.full_name)), [data]);
  const depts = useMemo(() => [...(data?.byDept || [])].sort((a, b) => byScore(a, b) || a.name.localeCompare(b.name)), [data]);
  const deptPeople = f.deptId ? meta.people.filter((p) => String(p.department_id) === String(f.deptId)) : meta.people;
  const s = data?.summary || {};
  const sp = partsOf(s);
  const picked = f.userId ? meta.people.find((p) => String(p.id) === String(f.userId)) : null;

  function exportCSV() {
    const headers = ['Person', 'Department', 'On time', 'Not Done On Time', 'Not done / Overdue', 'Still open', 'Not Done On Time %', 'Not done %', 'Score % (0 = all on time)'];
    downloadCSV(`kra_${f.from}_to_${f.to}.csv`, headers, people.map((p) => {
      const pt = partsOf(p);
      return [p.full_name, p.department_name || '', p.on_time, p.late, p.not_done, p.open, pt.delayed ?? '', pt.notDone ?? '', scoreOf(p) ?? ''];
    }));
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">KRA / KPI</h1>
          <p className="text-sm text-slate-500">
            {user.team ? (picked ? `Scores for ${picked.full_name}` : 'Scores from task completion') : `Your scores, ${user.full_name}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshControl {...auto} />
          <button onClick={exportCSV} disabled={loading || people.length === 0}
            className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap">
            Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-wrap items-end gap-2">
        {presets.map(([label, from, to]) => (
          <button key={label} onClick={() => set({ from, to })}
            className={`px-3 py-1.5 text-xs font-medium rounded-full ${f.from === from && f.to === to ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
            {label}
          </button>
        ))}
        <label className="text-xs text-slate-500 ml-2">From
          <input type="date" value={f.from} max={f.to} className={`${sel} block mt-0.5`} onChange={(e) => e.target.value && set({ from: e.target.value })} />
        </label>
        <label className="text-xs text-slate-500">To
          <input type="date" value={f.to} min={f.from} className={`${sel} block mt-0.5`} onChange={(e) => e.target.value && set({ to: e.target.value })} />
        </label>
        {user.team && meta.allDepts && (
          <select value={f.deptId} onChange={(e) => set({ deptId: e.target.value, userId: '' })} className={sel}>
            <option value="">All departments</option>
            {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        {user.team && (
          <select value={f.userId} onChange={(e) => set({ userId: e.target.value })} className={sel}>
            <option value="">Everyone</option>
            {deptPeople.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        )}
        {changed && (
          <button onClick={() => set(DEFAULTS)}
            className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 border border-slate-200 rounded-lg">
            Clear
          </button>
        )}
      </div>

      {error && <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
        {[
          ['Score', fmtPct(scoreOf(s)), '0% = all on time', scoreClass(scoreOf(s))],
          ['Not Done On Time', s.late ?? 0, 'done after last day', 'text-slate-900', RESULT[1].color, 'late', sp.delayed],
          ['Not done / Overdue', s.not_done ?? 0, 'last day passed', 'text-slate-900', RESULT[2].color, 'not_done', sp.notDone],
          ['On time', s.on_time ?? 0, `of ${scored(s)} scored tasks`, 'text-slate-900', RESULT[0].color, 'on_time'],
          ['Still open', s.open ?? 0, 'not scored yet', 'text-slate-500', '#94a3b8', 'open'],
        ].map(([label, val, sub, cls, dot, kind, pct]) => {
          const body = (
            <>
              <p className="text-sm font-medium text-slate-600 flex items-center gap-1.5">
                {dot && <span className="w-2.5 h-2.5 rounded-sm" style={{ background: dot }} />}{label}
              </p>
              <p className={`text-2xl font-bold mt-0.5 tabular-nums ${cls}`}>{loading ? '…' : val}</p>
              {pct !== undefined && (
                <p className={`text-base font-semibold tabular-nums ${pct ? 'text-red-600' : 'text-green-700'}`}>{loading ? '' : fmtPct(pct)}</p>
              )}
              <p className="text-xs text-slate-500 mt-0.5">{sub}</p>
              {kind && <p className="text-xs text-blue-600 mt-1">View tasks ›</p>}
            </>
          );
          return kind ? (
            <button key={label} onClick={() => setListKind({ kind, label, color: dot })}
              className="text-left bg-white rounded-xl border border-slate-200 p-4 hover:border-blue-400 hover:shadow-sm transition">
              {body}
            </button>
          ) : (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-4">{body}</div>
          );
        })}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4">
        <div className="flex justify-end mb-2"><Legend /></div>
        {data && <DailyBars trend={data.trend} bucket={data.bucket} from={data.from} to={data.to} />}
      </div>

      {user.team && !f.userId && (
        <div className={`grid grid-cols-1 ${depts.length > 1 ? 'xl:grid-cols-2' : ''} gap-4 mb-4`}>
          {depts.length > 1 && (
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-medium text-slate-700 mb-2">Departments (click to filter)</p>
              <RankBars rows={depts} nameKey="name" empty="No tasks"
                onPick={meta.allDepts ? (d) => set({ deptId: String(d.id), userId: '' }) : null} />
            </div>
          )}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-medium text-slate-700 mb-2">People, closest to 0% first (click a name for their trend)</p>
            <RankBars rows={people} nameKey="full_name" empty="No tasks assigned to named people in these dates"
              onPick={(p) => set({ userId: String(p.id) })} />
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto mb-2">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="text-left px-4 py-3 font-medium">Person</th>
              <th className="text-left px-4 py-3 font-medium">Department</th>
              {RESULT.map((r) => <th key={r.key} className="text-right px-4 py-3 font-medium">{r.label}</th>)}
              <th className="text-right px-4 py-3 font-medium">Still open</th>
              <th className="text-right px-4 py-3 font-medium">Not Done On Time %</th>
              <th className="text-right px-4 py-3 font-medium">Not done %</th>
              <th className="text-right px-4 py-3 font-medium">Score</th>
            </tr>
          </thead>
          <tbody>
            {people.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-6 text-center text-slate-400">{loading ? 'Loading...' : 'No tasks in these dates'}</td></tr>
            ) : people.map((p) => (
              <tr key={p.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-2.5 text-slate-900">{p.full_name}</td>
                <td className="px-4 py-2.5 text-slate-600">{p.department_name || '—'}</td>
                {RESULT.map((r) => <td key={r.key} className="px-4 py-2.5 text-right tabular-nums">{p[r.key]}</td>)}
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{p.open}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-800">{fmtPct(partsOf(p).delayed)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-800">{fmtPct(partsOf(p).notDone)}</td>
                <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${scoreClass(scoreOf(p))}`}>{fmtPct(scoreOf(p))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        Counts tasks whose last day falls between From and To. Score starts at 0% (everything done on time) and goes down:
        Score = −(not done on time + not done) ÷ (on time + not done on time + not done). Example: 6 of 10 on time = −40%.
        Tasks still open before their last day are not scored yet. Department-wide tasks count only in department figures.
      </p>
      {listKind && (
        <KraTaskList kind={listKind.kind} label={listKind.label} color={listKind.color} filters={f} onClose={() => setListKind(null)} />
      )}
    </div>
  );
}
