'use client';

import { useState, useEffect, useCallback } from 'react';

const STATUS_COLORS = {
  PENDING: 'bg-yellow-100 text-yellow-700',
  COMPLETED: 'bg-green-100 text-green-700',
  OVERDUE: 'bg-red-100 text-red-700',
  IN_PROGRESS: 'bg-blue-100 text-blue-700',
};

export default function AllTasksClient({ user }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [deptFilter, setDeptFilter] = useState('');
  const [empFilter, setEmpFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [depts, setDepts] = useState([]);
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [reassignTarget, setReassignTarget] = useState(null);

  useEffect(() => {
    fetch('/api/admin/org/lookup').then((r) => r.json()).then((d) => {
      setDepts(d.departments || []);
      setUsers(d.users || []);
      setGroups(d.groups || []);
    });
  }, []);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ date });
    if (deptFilter) params.set('deptId', deptFilter);
    if (empFilter) params.set('empName', empFilter);
    if (statusFilter) params.set('status', statusFilter);

    const res = await fetch(`/api/admin/tasks?${params}`);
    const data = await res.json();
    setTasks(data.tasks || []);
    setSelected(new Set());
    setLoading(false);
  }, [date, deptFilter, empFilter, statusFilter]);

  useEffect(() => { loadTasks(); }, [loadTasks]);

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

  async function handleReassign(taskId, targetType, targetId, departmentId) {
    await fetch(`/api/admin/tasks/${taskId}/reassign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType, targetId: parseInt(targetId), departmentId: parseInt(departmentId) }),
    });
    setReassignTarget(null);
    loadTasks();
  }

  async function handleBulkReassign(targetType, targetId, departmentId) {
    await fetch('/api/admin/tasks/bulk-reassign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskIds: [...selected],
        targetType, targetId: parseInt(targetId), departmentId: parseInt(departmentId),
      }),
    });
    setReassignTarget(null);
    loadTasks();
  }

  function exportCSV() {
    const headers = ['Title', 'Date', 'Status', 'Department', 'Assigned To', 'Completed By'];
    const rows = tasks.map((t) => [
      t.title,
      typeof t.due_date === 'string' ? t.due_date.slice(0, 10) : t.due_date,
      t.status,
      t.department_name,
      t.assigned_user_name || t.assigned_group_name || 'Dept-wide',
      t.completed_by_name || '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${(c || '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tasks-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">All Tasks</h1>
        <button onClick={exportCSV} className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50">
          Export CSV
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Date</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
        </div>
        {user.can_view_all_depts && (
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Department</label>
            <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm">
              <option value="">All</option>
              {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Employee</label>
          <input value={empFilter} onChange={(e) => setEmpFilter(e.target.value)} placeholder="Name..."
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-40" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm">
            <option value="">All</option>
            <option value="PENDING">Pending</option>
            <option value="COMPLETED">Completed</option>
            <option value="OVERDUE">Overdue</option>
          </select>
        </div>
      </div>

      {selected.size > 0 && user.can_reassign_tasks && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4 flex items-center gap-4">
          <span className="text-sm font-medium text-blue-700">{selected.size} selected</span>
          <ReassignPopover users={users} groups={groups} depts={depts}
            onReassign={(tt, ti, di) => handleBulkReassign(tt, ti, di)} />
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {user.can_reassign_tasks && (
                <th className="w-10 px-3 py-3">
                  <input type="checkbox" checked={selected.size === tasks.length && tasks.length > 0}
                    onChange={toggleAll} className="rounded" />
                </th>
              )}
              <th className="text-left px-4 py-3 font-medium text-slate-600">Task</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Department</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Assigned To</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Status</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Completed By</th>
              {user.can_reassign_tasks && (
                <th className="text-right px-4 py-3 font-medium text-slate-600">Action</th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
            ) : tasks.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No tasks found</td></tr>
            ) : tasks.map((t) => (
              <tr key={t.id} className="border-b border-slate-100 last:border-0">
                {user.can_reassign_tasks && (
                  <td className="px-3 py-3">
                    <input type="checkbox" checked={selected.has(t.id)}
                      onChange={() => toggleSelect(t.id)} className="rounded" />
                  </td>
                )}
                <td className="px-4 py-3 font-medium text-slate-900">{t.title}</td>
                <td className="px-4 py-3 text-slate-600">{t.department_name}</td>
                <td className="px-4 py-3 text-slate-600">
                  {t.assigned_user_name || t.assigned_group_name || 'Dept-wide'}
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${STATUS_COLORS[t.status] || ''}`}>
                    {t.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs">{t.completed_by_name || '—'}</td>
                {user.can_reassign_tasks && (
                  <td className="px-4 py-3 text-right">
                    {reassignTarget === t.id ? (
                      <ReassignPopover users={users} groups={groups} depts={depts}
                        onReassign={(tt, ti, di) => handleReassign(t.id, tt, ti, di)}
                        onCancel={() => setReassignTarget(null)} />
                    ) : (
                      <button onClick={() => setReassignTarget(t.id)}
                        className="text-xs text-blue-600 hover:text-blue-800 font-medium">
                        Reassign
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReassignPopover({ users, groups, depts, onReassign, onCancel }) {
  const [type, setType] = useState('USER');
  const [targetId, setTargetId] = useState('');
  const [deptId, setDeptId] = useState('');

  return (
    <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2 shadow-sm">
      <select value={type} onChange={(e) => { setType(e.target.value); setTargetId(''); }}
        className="px-2 py-1 border border-slate-300 rounded text-xs">
        <option value="USER">User</option>
        <option value="GROUP">Group</option>
        <option value="DEPARTMENT">Department</option>
      </select>
      {type === 'USER' && (
        <select value={targetId} onChange={(e) => setTargetId(e.target.value)}
          className="px-2 py-1 border border-slate-300 rounded text-xs">
          <option value="">Select user...</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
      )}
      {type === 'GROUP' && (
        <select value={targetId} onChange={(e) => setTargetId(e.target.value)}
          className="px-2 py-1 border border-slate-300 rounded text-xs">
          <option value="">Select group...</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      )}
      <select value={deptId} onChange={(e) => setDeptId(e.target.value)}
        className="px-2 py-1 border border-slate-300 rounded text-xs">
        <option value="">Dept...</option>
        {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select>
      <button onClick={() => { if (deptId) onReassign(type, targetId, deptId); }}
        disabled={!deptId || (type !== 'DEPARTMENT' && !targetId)}
        className="px-2 py-1 bg-blue-600 text-white text-xs rounded disabled:opacity-50">
        Go
      </button>
      {onCancel && (
        <button onClick={onCancel} className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700">
          Cancel
        </button>
      )}
    </div>
  );
}
