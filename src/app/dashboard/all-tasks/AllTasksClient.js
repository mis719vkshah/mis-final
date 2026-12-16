'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { send, downloadCSV, errorText } from '@/lib/clientApi.js';
import TaskComment from '@/components/tasks/TaskComment.js';
import TaskWindow from '@/components/tasks/TaskWindow.js';
import ReopenDialog from '@/components/tasks/ReopenDialog.js';
import { MarkDonePopover, ReassignPopover } from './TaskPopovers.js';
import TaskFilters, { EMPTY_TASK_FILTERS } from './TaskFilters.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { actionBtn } from '@/components/ui/actionButton.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';

const STATUS_COLORS = {
  PENDING: 'bg-yellow-100 text-yellow-700',
  COMPLETED: 'bg-green-100 text-green-700',
  OVERDUE: 'bg-red-100 text-red-700',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
};

function getTodayIST() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export default function AllTasksClient({ user }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [today] = useState(getTodayIST);
  const [filters, setFilters] = useState(() => ({ from: today, to: today, ...EMPTY_TASK_FILTERS }));
  const [truncated, setTruncated] = useState(null);
  const [reopenTarget, setReopenTarget] = useState(null);
  const [depts, setDepts] = useState([]);
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [reassignTarget, setReassignTarget] = useState(null);
  const [markDoneTarget, setMarkDoneTarget] = useState(null);
  const [lookupError, setLookupError] = useState(null);

  useEffect(() => {
    fetch('/api/admin/org/lookup')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`server error ${r.status}`))))
      .then((d) => {
        setDepts(d.departments || []);
        setUsers(d.users || []);
      })
      .catch((err) => setLookupError(`Failed to load departments and users (${err.message}). Filters and reassign may be empty; please refresh.`));
  }, []);

  const [error, setError] = useState(null);

  // silent = automatic refresh: keep the table and ticked boxes on screen while new data loads.
  // Only the newest request may update the screen (filters can change while one is in flight).
  const latestReq = useRef(0);
  const loadTasks = useCallback(async ({ silent = false } = {}) => {
    const req = ++latestReq.current;
    if (!silent) { setLoading(true); setError(null); }
    try {
      const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
      const res = await fetch(`/api/admin/tasks?${params}`);
      if (req !== latestReq.current) return true;
      if (!res.ok) {
        const msg = await errorText(res, 'Failed to load tasks');
        if (!silent) { setError(msg); setLoading(false); }
        return false;
      }
      const data = await res.json();
      if (req !== latestReq.current) return true;
      const list = data.tasks || [];
      setTasks(list);
      setTruncated(data.truncated ? data.maxRows : null);
      setError(null);
      if (silent) {
        const ids = new Set(list.map((t) => t.id));
        setSelected((prev) => new Set([...prev].filter((id) => ids.has(id))));
      } else {
        setSelected(new Set());
      }
    } catch (err) {
      console.error('Failed to load tasks:', err);
      if (!silent && req === latestReq.current) { setError('Failed to connect to server. Please refresh.'); setLoading(false); }
      return false;
    }
    if (req === latestReq.current) setLoading(false);
    return true;
  }, [filters]);

  const updateFilters = useCallback((patch) => setFilters((f) => ({ ...f, ...patch })), []);

  useEffect(() => { loadTasks(); }, [loadTasks]);
  const auto = useAutoRefresh(() => loadTasks({ silent: true }),
    { paused: markDoneTarget !== null || reassignTarget !== null || reopenTarget !== null || selected.size > 0 });

  function toggleSelect(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selected.size === tasks.length) setSelected(new Set());
    else setSelected(new Set(tasks.map((t) => t.id)));
  }

  async function handleReassign(taskId, departmentId, assignedUserIds) {
    const r = await send(`/api/admin/tasks/${taskId}/reassign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ departmentId: parseInt(departmentId, 10), assignedUserIds }),
    }, 'Failed to reassign');
    if (!r.ok) { alert(r.error); return; }
    setReassignTarget(null);
    loadTasks();
  }

  async function handleBulkReassign(departmentId, assignedUserIds) {
    const r = await send('/api/admin/tasks/bulk-reassign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskIds: [...selected],
        departmentId: parseInt(departmentId, 10),
        assignedUserIds,
      }),
    }, 'Failed to bulk reassign');
    if (!r.ok) { alert(r.error); return; }
    setReassignTarget(null);
    loadTasks();
  }

  async function deleteTask(taskId, title) {
    if (!confirm(`Delete task "${title}"?`)) return;
    const r = await send(`/api/admin/tasks/${taskId}`, { method: 'DELETE' }, 'Failed to delete task');
    if (!r.ok) alert(r.error);
    loadTasks();
  }

  async function handleMarkDone(taskId, completedBy, remarks) {
    const r = await send(`/api/admin/tasks/${taskId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completedBy, remarks }),
    }, 'Failed to mark done');
    if (!r.ok) { alert(r.error); return; }
    setMarkDoneTarget(null);
    loadTasks();
  }

  function exportCSV() {
    const headers = ['Task ID', 'Title', 'Description', 'Frequency', 'Start Date', 'End Date', 'Status', 'Department', 'Assigned To', 'Completed By', 'Completed At', 'Timing', 'Remarks', 'Comment'];
    const rows = tasks.map((t) => [
      t.id,
      t.title,
      t.description || '',
      t.frequency,
      t.start_date,
      t.due_date,
      t.status,
      t.department_name,
      t.assigned_user_names?.length > 0 ? t.assigned_user_names.join(', ') : 'Dept-wide',
      t.completed_by_name || '',
      t.completed_at_text || '',
      t.status === 'COMPLETED' ? (t.days_late > 0 ? `Late ${t.days_late}d` : 'On time') : '',
      t.remarks || '',
      (t.comments || []).map((c) => `${c.author} (${c.created_at}): ${c.body}`).join(' | '),
    ]);
    downloadCSV(`tasks_${filters.from}_to_${filters.to}.csv`, headers, rows);
  }

  const showActions = user.can_reassign_tasks || user.can_mark_done_others || user.can_delete_tasks || user.can_reopen_tasks;
  const cols = 5 + (user.can_reassign_tasks ? 1 : 0) + (showActions ? 1 : 0);

  return (
    <div>
      {lookupError && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{lookupError}</div>
      )}
      <div className="sticky top-0 z-10 bg-slate-50 -mx-6 px-6 -mt-6 pt-6 pb-4">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">All Tasks List</h1>
            <p className="text-sm text-slate-500">Tasks open at any time between the From and To dates</p>
          </div>
          <div className="flex items-center gap-2">
            <RefreshControl {...auto} pausedNote={selected.size > 0 ? 'Paused while rows are ticked' : null} />
            <button onClick={exportCSV} disabled={loading || tasks.length === 0}
              className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap">
              Export CSV ({tasks.length})
            </button>
          </div>
        </div>

        <TaskFilters filters={filters} depts={depts} users={users} allDepts={user.can_view_all_depts === true}
          today={today} onChange={updateFilters} />
      </div>

      {truncated && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800">
          Showing the first {truncated.toLocaleString('en-IN')} tasks only. Narrow the dates or filters to see the rest.
        </div>
      )}

      {selected.size > 0 && user.can_reassign_tasks && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4 flex flex-wrap items-center gap-4">
          <span className="text-sm font-medium text-blue-700">{selected.size} selected</span>
          <ReassignPopover users={users} depts={depts}
            onReassign={(di, uids) => handleBulkReassign(di, uids)} />
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {user.can_reassign_tasks && (
                <th className="w-28 px-3 py-3">
                  <label className="flex items-center gap-1.5 cursor-pointer" title="Select tasks to reassign">
                    <input type="checkbox" checked={selected.size === tasks.length && tasks.length > 0}
                      onChange={toggleAll} className="rounded" />
                    <span className="text-[10px] font-medium text-slate-400 leading-tight">Reassign</span>
                  </label>
                </th>
              )}
              <th className="text-left px-4 py-3 font-medium text-slate-600">Task</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Department</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Assigned To</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Status</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Completed By</th>
              {showActions && (
                <th className="text-right px-4 py-3 font-medium text-slate-600">Action</th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
            ) : error ? (
              <tr><td colSpan={cols} className="px-4 py-8 text-center text-red-600 font-medium">{error}</td></tr>
            ) : tasks.length === 0 ? (
              <tr><td colSpan={cols} className="px-4 py-8 text-center text-slate-400">No tasks found</td></tr>
            ) : tasks.map((t) => (
              <tr key={t.id} className="border-b border-slate-100 last:border-0">
                {user.can_reassign_tasks && (
                  <td className="px-3 py-3">
                    <input type="checkbox" checked={selected.has(t.id)}
                      onChange={() => toggleSelect(t.id)} className="rounded" />
                  </td>
                )}
                <td className="px-4 py-3 align-top max-w-md">
                  <p className="font-medium text-slate-900 break-words"><span className="text-xs font-normal text-slate-400 mr-1.5 tabular-nums">#{t.id}</span>{t.title}</p>
                  {t.description && (
                    <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-wrap break-words">{t.description}</p>
                  )}
                  {t.remarks && (
                    <p className="text-xs text-green-700 mt-1 break-words"><span className="font-medium">Remarks:</span> {t.remarks}</p>
                  )}
                  <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-x-2"><TaskWindow task={t} /></p>
                  <TaskComment key={t.id} task={t} canComment={user.can_add_comments === true} userId={user.id} />
                </td>
                <td className="px-4 py-3 text-slate-600">{t.department_name}</td>
                <td className="px-4 py-3 text-slate-600">
                  {t.assigned_user_names?.length > 0 ? t.assigned_user_names.join(', ') : 'Dept-wide'}
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${STATUS_COLORS[t.status] || ''}`}>
                    {t.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs">{t.completed_by_name || '—'}</td>
                {showActions && (
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {markDoneTarget === t.id && user.can_mark_done_others ? (
                      <MarkDonePopover users={users} depts={depts}
                        taskDeptId={String(t.dept_id || '')}
                        onDone={(uid, remarks) => handleMarkDone(t.id, uid, remarks)}
                        onCancel={() => setMarkDoneTarget(null)} />
                    ) : reassignTarget === t.id && user.can_reassign_tasks ? (
                      <ReassignPopover users={users} depts={depts}
                        initialDeptId={String(t.dept_id || '')}
                        onReassign={(di, uids) => handleReassign(t.id, di, uids)}
                        onCancel={() => setReassignTarget(null)} />
                    ) : (
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {t.status !== 'COMPLETED' && user.can_mark_done_others && (
                          <button onClick={() => { setMarkDoneTarget(t.id); setReassignTarget(null); }} className={actionBtn('done')}>
                            Mark done
                          </button>
                        )}
                        {t.status !== 'COMPLETED' && user.can_reassign_tasks && (
                          <button onClick={() => { setReassignTarget(t.id); setMarkDoneTarget(null); }} className={actionBtn('neutral')}>
                            Reassign
                          </button>
                        )}
                        {t.status === 'COMPLETED' && user.can_reopen_tasks && (
                          <button onClick={() => setReopenTarget(t)} className={actionBtn('warn')}>
                            Reopen
                          </button>
                        )}
                        {t.status !== 'COMPLETED' && user.can_delete_tasks && (
                          <button onClick={() => deleteTask(t.id, t.title)} className={actionBtn('danger')}>
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reopenTarget && (
        <ReopenDialog task={reopenTarget} onClose={() => setReopenTarget(null)}
          onDone={() => { setReopenTarget(null); loadTasks(); }} />
      )}
    </div>
  );
}
