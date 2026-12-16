'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { errorText, downloadCSV } from '@/lib/clientApi.js';
import TaskComment from '@/components/tasks/TaskComment.js';
import ReopenDialog from '@/components/tasks/ReopenDialog.js';
import EditCompletionDialog from '@/components/tasks/EditCompletionDialog.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { actionBtn } from '@/components/ui/actionButton.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';
import LogFilters, { istToday } from './LogFilters.js';

async function fetchLog(filters) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
  let res;
  try { res = await fetch(`/api/admin/completed-log?${qs}`); } catch { throw new Error('Cannot reach the server. Please refresh.'); }
  if (!res.ok) throw new Error(await errorText(res, 'Failed to load the log'));
  return res.json();
}

export default function CompletedLogClient({ user }) {
  const today = istToday();
  const [filters, setFilters] = useState({
    from: today, to: today, deptId: '', completedBy: '', assignedTo: '', frequency: '', timing: '', taskSearch: '',
  });
  const [meta, setMeta] = useState({ departments: [], people: [], allDepts: false, users: [] });
  const [data, setData] = useState({ rows: [], truncated: false, maxRows: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reopenTarget, setReopenTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const canReopen = user?.can_reopen_tasks === true;
  const canEdit = user?.is_super_admin === true;
  const showActions = canReopen || canEdit;
  const cols = showActions ? 9 : 8;
  const filtersRef = useRef(filters);
  useEffect(() => { filtersRef.current = filters; });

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
    fetchLog(filters)
      .then((j) => { if (!cancelled) { setData(j); setError(null); } })
      .catch((e) => { if (!cancelled) setError(e.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [filters]);

  // Quiet re-load with the filters on screen; dropped if the filters changed meanwhile.
  const refresh = useCallback(async () => {
    const f = filtersRef.current;
    const j = await fetchLog(f);
    if (filtersRef.current === f) { setData(j); setError(null); }
  }, []);
  const auto = useAutoRefresh(refresh, { paused: reopenTarget !== null || editTarget !== null });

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
        <div className="flex items-center gap-2">
          <RefreshControl {...auto} />
          <button onClick={exportCSV} disabled={loading || data.rows.length === 0}
            className="px-4 py-2 bg-slate-800 text-white text-sm font-medium rounded-lg hover:bg-slate-900 disabled:opacity-40 whitespace-nowrap">
            Export CSV ({data.rows.length})
          </button>
        </div>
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
              {showActions && <th className="px-4 py-3 font-medium text-right">Action</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
            ) : data.rows.length === 0 ? (
              <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-400">No completed tasks for these filters</td></tr>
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
                {showActions && (
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {canEdit && <button onClick={() => setEditTarget(r)} className={actionBtn('neutral')}>Edit</button>}
                      {canReopen && <button onClick={() => setReopenTarget(r)} className={actionBtn('warn')}>Reopen</button>}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reopenTarget && (
        <ReopenDialog task={reopenTarget} onClose={() => setReopenTarget(null)}
          onDone={() => { setReopenTarget(null); auto.refreshNow(); }} />
      )}
      {editTarget && (
        <EditCompletionDialog task={editTarget} users={meta.users} onClose={() => setEditTarget(null)}
          onDone={() => { setEditTarget(null); auto.refreshNow(); }} />
      )}
      <p className="text-xs text-slate-400 mt-2">Showing completions from {filters.from} to {filters.to}, newest first.</p>
    </div>
  );
}
