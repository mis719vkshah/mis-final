'use client';

const sel = 'px-3 py-1.5 border border-slate-300 rounded-lg text-sm';

export const EMPTY_SCHEDULE_FILTERS = { search: '', deptId: '', personId: '', frequency: '', status: '', window: '' };

// Filtering happens in the browser: the schedule list is small and already loaded.
export function filterSchedules(templates, f) {
  const q = f.search.trim().toLowerCase().replace(/^#/, '');
  return templates.filter((t) => {
    if (q && !t.title.toLowerCase().includes(q) && !(t.description || '').toLowerCase().includes(q) && String(t.id) !== q) return false;
    if (f.deptId && String(t.department_id) !== String(f.deptId)) return false;
    if (f.personId === 'dept' && (t.assigned_user_ids || []).length > 0) return false;
    if (f.personId && f.personId !== 'dept' && !(t.assigned_user_ids || []).map(String).includes(String(f.personId))) return false;
    if (f.frequency && t.frequency !== f.frequency) return false;
    if (f.status === 'active' && !t.is_active) return false;
    if (f.status === 'paused' && t.is_active) return false;
    if (f.window === 'one' && (t.days_to_complete || 1) > 1) return false;
    if (f.window === 'multi' && (t.days_to_complete || 1) <= 1) return false;
    return true;
  });
}

export default function ScheduleFilters({ f, onChange, templates, depts, users, frequencies, shown }) {
  const people = f.deptId ? users.filter((u) => String(u.department_id) === String(f.deptId)) : users;
  const count = (fn) => templates.filter(fn).length;
  const any = Object.keys(EMPTY_SCHEDULE_FILTERS).some((k) => f[k]);

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap gap-2 items-end">
      <input value={f.search} onChange={(e) => onChange({ search: e.target.value })} maxLength={100}
        placeholder="Search title, description or ID..." className={`${sel} w-60`} />
      <select value={f.deptId} onChange={(e) => onChange({ deptId: e.target.value, personId: '' })} className={sel}>
        <option value="">All departments</option>
        {depts.map((d) => <option key={d.id} value={d.id}>{d.name} ({count((t) => t.department_id === d.id)})</option>)}
      </select>
      <select value={f.personId} onChange={(e) => onChange({ personId: e.target.value })} className={sel}>
        <option value="">Assigned to: anyone</option>
        <option value="dept">Entire department (no named person)</option>
        {people.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
      </select>
      <select value={f.frequency} onChange={(e) => onChange({ frequency: e.target.value })} className={sel}>
        <option value="">All frequencies</option>
        {frequencies.map((fr) => <option key={fr} value={fr}>{fr} ({count((t) => t.frequency === fr)})</option>)}
      </select>
      <select value={f.status} onChange={(e) => onChange({ status: e.target.value })} className={sel}>
        <option value="">Active + paused</option>
        <option value="active">Active ({count((t) => t.is_active)})</option>
        <option value="paused">Paused ({count((t) => !t.is_active)})</option>
      </select>
      <select value={f.window} onChange={(e) => onChange({ window: e.target.value })} className={sel}>
        <option value="">Any window</option>
        <option value="one">Same-day tasks</option>
        <option value="multi">Multi-day window</option>
      </select>
      {any && (
        <button onClick={() => onChange(EMPTY_SCHEDULE_FILTERS)}
          className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 border border-slate-200 rounded-lg">
          Clear filters
        </button>
      )}
      <span className="ml-auto text-xs text-slate-400">Showing {shown} of {templates.length}</span>
    </div>
  );
}
