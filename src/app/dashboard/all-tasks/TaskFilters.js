'use client';

import { useState, useEffect } from 'react';
import { quickRanges, shiftDays } from '../completed-log/LogFilters.js';

const FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
const sel = 'px-3 py-1.5 border border-slate-300 rounded-lg text-sm';

export const EMPTY_TASK_FILTERS = {
  deptId: '', assignedTo: '', completedBy: '', status: '', frequency: '', timing: '', taskSearch: '',
};

// Same layout as the Completed Log filters, plus Status and an upcoming range.
export default function TaskFilters({ filters, depts, users, allDepts, today, onChange }) {
  const [search, setSearch] = useState(filters.taskSearch);

  // Debounce typing so the list reloads once the user pauses.
  useEffect(() => {
    if (search === filters.taskSearch) return undefined;
    const t = setTimeout(() => onChange({ taskSearch: search.trim() }), 400);
    return () => clearTimeout(t);
  }, [search, filters.taskSearch, onChange]);

  const ranges = [...quickRanges(today), ['Next 7 days', today, shiftDays(today, 6)]];
  const deptUsers = filters.deptId
    ? users.filter((u) => String(u.department_id) === String(filters.deptId))
    : users;
  const anyFilter = Object.keys(EMPTY_TASK_FILTERS).some((k) => filters[k]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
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
            <input type="date" value={filters.to} min={filters.from} className={`${sel} block mt-0.5`}
              onChange={(e) => e.target.value && onChange({ to: e.target.value })} />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {allDepts && (
          <select value={filters.deptId} onChange={(e) => onChange({ deptId: e.target.value, assignedTo: '' })} className={sel}>
            <option value="">All departments</option>
            {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <select value={filters.assignedTo} onChange={(e) => onChange({ assignedTo: e.target.value })} className={sel}>
          <option value="">Assigned to: anyone</option>
          {deptUsers.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <select value={filters.completedBy} onChange={(e) => onChange({ completedBy: e.target.value })} className={sel}>
          <option value="">Completed by: anyone</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <select value={filters.status} onChange={(e) => onChange({ status: e.target.value })} className={sel}>
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="OVERDUE">Overdue</option>
          <option value="COMPLETED">Completed</option>
        </select>
        <select value={filters.frequency} onChange={(e) => onChange({ frequency: e.target.value })} className={sel}>
          <option value="">All frequencies</option>
          {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select value={filters.timing} onChange={(e) => onChange({ timing: e.target.value })} className={sel}
          title="Applies to completed tasks">
          <option value="">Any timing</option>
          <option value="on_time">Done on time</option>
          <option value="late">Done late</option>
        </select>
        <input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100}
          placeholder="Search task or description..." className={`${sel} w-56`} />
        {anyFilter && (
          <button onClick={() => { setSearch(''); onChange(EMPTY_TASK_FILTERS); }}
            className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 border border-slate-200 rounded-lg">
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
