'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { errorText, downloadCSV } from '@/lib/clientApi.js';
import TaskComment from '@/components/tasks/TaskComment.js';
import ReopenDialog from '@/components/tasks/ReopenDialog.js';
import LogFilters, { istToday } from './LogFilters.js';

export default function CompletedLogClient({ user }) {
  const today = istToday();
  const [filters, setFilters] = useState({
    from: today, to: today, deptId: '', completedBy: '', assignedTo: '', frequency: '', timing: '', taskSearch: '',
  });
  const [meta, setMeta] = useState({ departments: [], people: [], allDepts: false, users: [] });
  const [data, setData] = useState({ rows: [], truncated: false, maxRows: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [reopenTarget, setReopenTarget] = useState(null);
  const canReopen = user?.can_reopen_tasks === true;

  // Filter options (departments, people who completed tasks, all active users for "assigned to").
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [m, l] = await Promise.all([fetch('/api/admin/completed-log?meta=1'), fetch('/api/admin/org/lookup')]);
        if (!m.ok) throw new Error(await errorText(m, 'Failed to load filters'));
        const mj = await m.json();
        const lj = l.ok ? await l.json() : { users: [] };
        if (!cancelled) setMeta({ ...mj, users: lj.users || [] });
      } catch (e) {
        if (!cancelled) setError(e.message || 'Cannot reach the server. Please refresh.');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Load the log whenever the filters change (search text is debounced by LogFilters).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
      try {
        const res = await fetch(`/api/admin/completed-log?${qs}`);
        if (cancelled) return;
        if (!res.ok) { setError(await errorText(res, 'Failed to load the log')); setLoading(false); return; }
        const j = await res.json();
        if (cancelled) return;
        setData(j);
        setError(null);
      } catch {
        if (!cancelled) setError('Cannot reach the server. Please refresh.');
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [filters, reloadKey]);

  const update = useCallback((patch) => {
    setLoading(true);
    setFilters((f) => ({ ...f, ...patch }));
  }, []);

  const stats = useMemo(() => {
    const late = data.rows.filter((r) => r.days_late > 0).length;
    const total = data.rows.length;
    return { total, late, onTime: total - late, pct: total ? Math.round(((total - late) / total) * 100) : 0 };
  }, [data.rows]);

  function exportCSV() {
    const headers = ['Task ID', 'Task', 'Description', 'Frequency', 'Start Date', 'Due Date', 'Completed At',
      'Assigned To', 'Completed By', 'Department', 'Timing', 'Days Late', 'Remarks', 'Comment'];
    const rows = data.rows.map((r) => [
      r.id, r.title, r.description || '', r.frequency, r.start_date, r.due_date, r.completed_at_text,
      r.assigned_user_names?.length ? r.assigned_user_names.join(', ') : 'Dept-wide', r.completed_by_name || '', r.department_name,
      r.days_late > 0 ? 'Late' : 'On time', r.days_late > 0 ? r.days_late : 0, r.remarks || '', (r.comments || []).map((c) => `${c.author} (${c.created_at}): ${c.body}`).join(' | '),
    ]);
    downloadCSV(`completed-log_${filters.from}_to_${filters.to}.csv`, headers, rows);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Completed Log</h1>
          <p className="text-sm text-slate-500">Who completed what, and when (IST). On time = done by 11:59 pm on the due date.</p>
        </div>
        <button onClick={exportCSV} disabled={loading || data.rows.length === 0}
          className="px-4 py-2 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-900 disabled:opacity-40">
          Export CSV ({data.rows.length})
        </button>
      </div>

      <LogFilters filters={filters} meta={meta} today={today} onChange={update} />

      {error && <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
      {data.truncated && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
          Showing the latest {data.maxRows.toLocaleString('en-IN')} completions only. Narrow the dates or filters to see the rest.
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[['Completed', stats.total, 'text-slate-900'], ['On time', stats.onTime, 'text-green-700'],
          ['Late', stats.late, 'text-red-600'], ['On-time rate', `${stats.pct}%`, 'text-blue-700']].map(([label, val, cls]) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">{label}</p>
            <p className={`text-2xl font-bold mt-0.5 ${cls}`}>{val}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium whitespace-nowrap">Task ID</th>
              <th className="px-4 py-3 font-medium">Task</th>
              <th className="px-4 py-3 font-medium" title="On time if done by 11:59 pm on this date">Due</th>
              <th className="px-4 py-3 font-medium whitespace-nowrap">Completed At</th>
              <th className="px-4 py-3 font-medium">Assigned To</th>
              <th className="px-4 py-3 font-medium">Completed By</th>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Timing</th>
              {canReopen && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={canReopen ? 9 : 8} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
            ) : data.rows.length === 0 ? (
              <tr><td colSpan={canReopen ? 9 : 8} className="px-4 py-8 text-center text-slate-400">No completed tasks for these filters</td></tr>
            ) : data.rows.map((r) => (
              <tr key={r.id} className="border-b border-slate-100 last:border-0 align-top">
                <td className="px-4 py-3 text-slate-500 whitespace-nowrap tabular-nums">#{r.id}</td>
                <td className="px-4 py-3 max-w-md">
                  <p className="font-medium text-slate-900 break-words">{r.title}</p>
                  {r.description && <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-wrap break-words">{r.description}</p>}
                  <p className="text-[11px] text-slate-400 mt-0.5">{r.frequency}</p>
                  {r.remarks && <p className="text-xs text-green-700 mt-1 break-words"><span className="font-medium">Remarks:</span> {r.remarks}</p>}
                  <TaskComment key={r.id} task={r} canComment={user?.can_add_comments === true} userId={user?.id} />
                </td>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.start_date !== r.due_date ? `${r.start_date} → ` : ''}{r.due_date}</td>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{r.completed_at_text}</td>
                <td className="px-4 py-3 text-slate-600">{r.assigned_user_names?.length ? r.assigned_user_names.join(', ') : 'Dept-wide'}</td>
                <td className="px-4 py-3 text-slate-700">{r.completed_by_name || '—'}</td>
                <td className="px-4 py-3 text-slate-600">{r.department_name}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {r.days_late > 0
                    ? <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-red-100 text-red-700">Late {r.days_late}d</span>
                    : <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 text-green-700">On time</span>}
                </td>
                {canReopen && (
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setReopenTarget(r)} className="text-xs text-amber-700 hover:text-amber-900 font-medium">Reopen</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reopenTarget && (
        <ReopenDialog task={reopenTarget} onClose={() => setReopenTarget(null)}
          onDone={() => { setReopenTarget(null); setLoading(true); setReloadKey((k) => k + 1); }} />
      )}
      <p className="text-xs text-slate-400 mt-2">Showing completions from {filters.from} to {filters.to}, newest first.</p>
    </div>
  );
}
