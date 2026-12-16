'use client';

import { useState, useEffect } from 'react';

const FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];

export function istToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export function shiftDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function quickRanges(today) {
  const [y, m, d] = today.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return [
    ['Today', today, today],
    ['Yesterday', shiftDays(today, -1), shiftDays(today, -1)],
    ['This week', shiftDays(today, -((dow + 6) % 7)), today], // week starts Monday
    ['This month', `${today.slice(0, 8)}01`, today],
    ['Last 30 days', shiftDays(today, -29), today],
  ];
}

const sel = 'px-3 py-1.5 border border-slate-300 rounded-lg text-sm';

export default function LogFilters({ filters, meta, today, onChange }) {
  const [search, setSearch] = useState(filters.taskSearch);

  // Debounce typing so the log reloads once the user pauses.
  useEffect(() => {
    if (search === filters.taskSearch) return undefined;
    const t = setTimeout(() => onChange({ taskSearch: search.trim() }), 400);
    return () => clearTimeout(t);
  }, [search, filters.taskSearch, onChange]);

  const ranges = quickRanges(today);
  const deptUsers = filters.deptId
    ? meta.users.filter((u) => String(u.department_id) === String(filters.deptId))
    : meta.users;
  const anyFilter = filters.deptId || filters.completedBy || filters.assignedTo || filters.frequency || filters.timing || filters.taskSearch;

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        {ranges.map(([label, from, to]) => {
          const active = filters.from === from && filters.to === to;
          return (
            <button key={label} onClick={() => onChange({ from, to })}
              className={`px-3 py-1.5 text-xs font-medium rounded-full ${active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
              {label}
            </button>
          );
        })}
        <div className="flex items-end gap-2 ml-auto">
          <label className="text-xs text-slate-500">From
            <input type="date" value={filters.from} max={filters.to} className={`${sel} block mt-0.5`}
              onChange={(e) => e.target.value && onChange({ from: e.target.value })} />
          </label>
          <label className="text-xs text-slate-500">To
            <input type="date" value={filters.to} min={filters.from} max={today} className={`${sel} block mt-0.5`}
              onChange={(e) => e.target.value && onChange({ to: e.target.value })} />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {meta.allDepts && (
          <select value={filters.deptId} onChange={(e) => onChange({ deptId: e.target.value, assignedTo: '' })} className={sel}>
            <option value="">All departments</option>
            {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <select value={filters.completedBy} onChange={(e) => onChange({ completedBy: e.target.value })} className={sel}>
          <option value="">Completed by: anyone</option>
          {meta.people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.is_active ? '' : ' (inactive)'}</option>)}
        </select>
        <select value={filters.assignedTo} onChange={(e) => onChange({ assignedTo: e.target.value })} className={sel}>
          <option value="">Assigned to: anyone</option>
          {deptUsers.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <select value={filters.frequency} onChange={(e) => onChange({ frequency: e.target.value })} className={sel}>
          <option value="">All frequencies</option>
          {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select value={filters.timing} onChange={(e) => onChange({ timing: e.target.value })} className={sel}>
          <option value="">On time + late</option>
          <option value="on_time">On time only</option>
          <option value="late">Late only</option>
        </select>
        <input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100}
          placeholder="Search task or description..." className={`${sel} w-56`} />
        {anyFilter && (
          <button onClick={() => { setSearch(''); onChange({ deptId: '', completedBy: '', assignedTo: '', frequency: '', timing: '', taskSearch: '' }); }}
            className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 border border-slate-200 rounded-lg">
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
