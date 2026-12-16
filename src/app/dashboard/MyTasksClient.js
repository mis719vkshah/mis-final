'use client';

import { useState, useEffect, useCallback } from 'react';
import { send, errorText } from '@/lib/clientApi.js';
import TaskComment from '@/components/tasks/TaskComment.js';
import DoneDialog from '@/components/tasks/DoneDialog.js';
import TaskWindow from '@/components/tasks/TaskWindow.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';

export default function MyTasksClient({ user }) {
  const [today, setToday] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [todayIST, setTodayIST] = useState('');
  const [tab, setTab] = useState('today_overdue');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [doneTarget, setDoneTarget] = useState(null);

  const loadTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/tasks/my');
      if (res.status === 401) { window.location.href = '/login'; return false; }
      if (!res.ok) {
        setLoadError(await errorText(res, 'Could not refresh your tasks; the list may be out of date'));
        setLoading(false);
        return false;
      }
      const data = await res.json();
      setLoadError(null);
      setToday(data.today || []);
      setUpcoming(data.upcoming || []);
      setOverdue(data.overdue || []);
      setTodayIST(data.todayIST || '');
    } catch (err) {
      console.error('Failed to load tasks:', err);
      setLoadError('Cannot reach the server; your task list may be out of date.');
      setLoading(false);
      return false;
    }
    setLoading(false);
    return true;
  }, []);

  useEffect(() => { loadTasks(); }, [loadTasks]);
  const auto = useAutoRefresh(loadTasks, { paused: doneTarget !== null });

  async function markComplete(taskId, remarks) {
    const r = await send(`/api/tasks/${taskId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remarks }),
    }, 'Failed to mark task done');
    if (!r.ok) return r.error;
    setDoneTarget(null);
    loadTasks();
    return null;
  }

  async function undoComplete(taskId) {
    const r = await send(`/api/tasks/${taskId}/undo`, { method: 'POST' }, 'Cannot undo');
    if (!r.ok) alert(r.error);
    loadTasks();
  }

  const tasks = tab === 'today_overdue' ? [...overdue, ...today]
    : tab === 'today' ? today
    : tab === 'upcoming' ? upcoming
    : overdue;
  const filtered = filter === 'all' ? tasks : tasks.filter((t) => {
    const hasAssignedUsers = Array.isArray(t.assigned_user_ids) && t.assigned_user_ids.length > 0;
    if (filter === 'personal') return hasAssignedUsers && t.assigned_user_ids.includes(user.id);
    if (filter === 'dept') return !hasAssignedUsers;
    return true;
  });

  const todayDone = today.filter((t) => t.status === 'COMPLETED').length;
  const openOverdue = overdue.filter((t) => t.status !== 'COMPLETED');
  const totalOverdue = openOverdue.length + today.filter((t) => t.status === 'OVERDUE').length;

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Tasks</h1>
          <p className="text-slate-500 mt-1">{user.full_name} &middot; {user.department_name}</p>
        </div>
        <RefreshControl {...auto} />
      </div>
      {loadError && (
        <div className="mt-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{loadError}</div>
      )}

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-sm text-slate-500">Today</p>
          <p className="text-3xl font-bold text-slate-900 mt-1">{todayDone}/{today.length}</p>
          <p className="text-xs text-slate-400 mt-1">completed</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-sm text-slate-500">Upcoming (7 days)</p>
          <p className="text-3xl font-bold text-slate-900 mt-1">{upcoming.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <p className="text-sm text-slate-500">Overdue</p>
          <p className="text-3xl font-bold text-red-600 mt-1">{totalOverdue}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex bg-white rounded-lg border border-slate-200">
          <button onClick={() => setTab('today_overdue')}
            className={`px-4 py-2 text-sm font-medium transition-colors rounded-l-lg
              ${tab === 'today_overdue' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            Today {openOverdue.length > 0 && (
              <span className="ml-1 text-[10px] font-bold bg-red-500 text-white px-1.5 py-0.5 rounded-full">
                +{openOverdue.length}
              </span>
            )}
          </button>
          <button onClick={() => setTab('upcoming')}
            className={`px-4 py-2 text-sm font-medium transition-colors
              ${tab === 'upcoming' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            Upcoming ({upcoming.length})
          </button>
          <button onClick={() => setTab('overdue')}
            className={`px-4 py-2 text-sm font-medium transition-colors rounded-r-lg
              ${tab === 'overdue' ? 'bg-red-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            Overdue ({openOverdue.length})
            {openOverdue.length > 0 && tab !== 'overdue' && (
              <span className="ml-1.5 inline-block w-2 h-2 bg-red-500 rounded-full animate-pulse" />
            )}
          </button>
        </div>
        <div className="flex gap-1">
          {['all', 'personal', 'dept'].map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors
                ${filter === f ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
              {f === 'all' ? 'All' : f === 'personal' ? 'Assigned to Me' : 'Department'}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {loading ? (
          <p className="text-slate-400 py-8 text-center">Loading...</p>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-12 text-center text-slate-400">
            No tasks to show
          </div>
        ) : filtered.map((task) => {
          const assignedNames = task.assigned_user_names || [];
          return (
            <div key={task.id}
              className={`bg-white rounded-xl border p-4 flex items-start justify-between gap-4
                ${task.status === 'COMPLETED' ? 'border-green-200 bg-green-50/50' :
                  (task.status === 'OVERDUE' || (todayIST && task.due_date < todayIST)) ? 'border-red-200 bg-red-50/50' : 'border-slate-200'}`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className={`font-medium ${task.status === 'COMPLETED' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                    {task.title}
                  </p>
                  {(task.status === 'OVERDUE' || (tab === 'overdue' && task.status !== 'COMPLETED') || (tab === 'today_overdue' && task.due_date < todayIST && task.status !== 'COMPLETED')) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold text-red-700 bg-red-100 rounded-full">
                      <span className="w-1.5 h-1.5 bg-red-500 rounded-full" />
                      OVERDUE
                    </span>
                  )}
                </div>
                {task.description && (
                  <p className="text-sm text-slate-500 mt-0.5 whitespace-pre-wrap break-words">{task.description}</p>
                )}
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-slate-400">
                  <span>{task.department_name}</span>
                  <span>{task.frequency}</span>
                  <span>
                    {assignedNames.length === 0
                      ? 'Dept-wide'
                      : assignedNames.length > 1
                        ? `Shared: ${assignedNames.join(', ')}`
                        : assignedNames[0]}
                  </span>
                  <TaskWindow task={task} today={todayIST} />
                  {task.completed_by_name && <span>Done by {task.completed_by_name}</span>}
                </div>
                {task.remarks && (
                  <p className="text-xs text-green-700 mt-1 break-words"><span className="font-medium">Remarks:</span> {task.remarks}</p>
                )}
                <TaskComment key={task.id} task={task} canComment={user.can_add_comments === true} userId={user.id} />
              </div>
              <div>
                {task.status === 'COMPLETED' ? (task.can_undo && (
                  <button onClick={() => undoComplete(task.id)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-500 border border-slate-300
                               rounded-lg hover:bg-slate-100 transition-colors">
                    Undo
                  </button>
                )) : user.can_complete_tasks && task.start_date <= todayIST ? (
                  <button onClick={() => setDoneTarget(task)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg
                               hover:bg-green-700 transition-colors">
                    Done
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {doneTarget && (
        <DoneDialog task={doneTarget}
          onConfirm={(remarks) => markComplete(doneTarget.id, remarks)}
          onClose={() => setDoneTarget(null)} />
      )}
    </div>
  );
}
