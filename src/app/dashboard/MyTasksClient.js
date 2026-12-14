'use client';

import { useState, useEffect, useCallback } from 'react';

export default function MyTasksClient({ user }) {
  const [today, setToday] = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [tab, setTab] = useState('today');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/tasks/my');
      const data = await res.json();
      setToday(data.today || []);
      setUpcoming(data.upcoming || []);
    } catch (err) {
      console.error('Failed to load tasks:', err);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadTasks();
    const interval = setInterval(loadTasks, 30000);
    return () => clearInterval(interval);
  }, [loadTasks]);

  async function markComplete(taskId) {
    await fetch(`/api/tasks/${taskId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    loadTasks();
  }

  async function undoComplete(taskId) {
    const res = await fetch(`/api/tasks/${taskId}/undo`, { method: 'POST' });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || 'Cannot undo');
    }
    loadTasks();
  }

  const tasks = tab === 'today' ? today : upcoming;
  const filtered = filter === 'all' ? tasks : tasks.filter((t) => {
    if (filter === 'personal') return t.assigned_user_id === user.id;
    if (filter === 'group') return t.assigned_group_id && !t.assigned_user_id;
    if (filter === 'dept') return !t.assigned_user_id && !t.assigned_group_id;
    return true;
  });

  const todayDone = today.filter((t) => t.status === 'COMPLETED').length;
  const todayOverdue = today.filter((t) => t.status === 'OVERDUE').length;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">My Tasks</h1>
      <p className="text-slate-500 mt-1">{user.full_name} &middot; {user.department_name}</p>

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
          <p className="text-3xl font-bold text-red-600 mt-1">{todayOverdue}</p>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-4">
        <div className="flex bg-white rounded-lg border border-slate-200 overflow-hidden">
          <button onClick={() => setTab('today')}
            className={`px-4 py-2 text-sm font-medium transition-colors
              ${tab === 'today' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            Today ({today.length})
          </button>
          <button onClick={() => setTab('upcoming')}
            className={`px-4 py-2 text-sm font-medium transition-colors
              ${tab === 'upcoming' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
            Upcoming ({upcoming.length})
          </button>
        </div>
        <div className="flex gap-1">
          {['all', 'personal', 'group', 'dept'].map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors
                ${filter === f ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
              {f === 'all' ? 'All' : f === 'personal' ? 'Personal' : f === 'group' ? 'Group' : 'Department'}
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
        ) : filtered.map((task) => (
          <div key={task.id}
            className={`bg-white rounded-xl border p-4 flex items-center justify-between
              ${task.status === 'COMPLETED' ? 'border-green-200 bg-green-50/50' :
                task.status === 'OVERDUE' ? 'border-red-200 bg-red-50/50' : 'border-slate-200'}`}>
            <div className="flex-1">
              <p className={`font-medium ${task.status === 'COMPLETED' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                {task.title}
              </p>
              <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
                <span>{task.department_name}</span>
                <span>{task.frequency}</span>
                {tab === 'upcoming' && <span>{task.due_date}</span>}
                {task.completed_by_name && <span>Done by {task.completed_by_name}</span>}
              </div>
            </div>
            <div>
              {task.status === 'COMPLETED' ? (
                <button onClick={() => undoComplete(task.id)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-500 border border-slate-300
                             rounded-lg hover:bg-slate-100 transition-colors">
                  Undo
                </button>
              ) : user.can_complete_tasks ? (
                <button onClick={() => markComplete(task.id)}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg
                             hover:bg-green-700 transition-colors">
                  Done
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
