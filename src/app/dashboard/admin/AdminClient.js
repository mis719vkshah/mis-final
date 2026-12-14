'use client';

import { useState, useEffect, useCallback } from 'react';

const PERM_FLAGS = [
  { key: 'can_view_my_tasks', label: 'My Tasks' },
  { key: 'can_complete_tasks', label: 'Complete' },
  { key: 'can_view_all_tasks', label: 'All Tasks' },
  { key: 'can_reassign_tasks', label: 'Reassign' },
  { key: 'can_view_all_depts', label: 'All Depts' },
  { key: 'can_manage_schedules', label: 'Schedules' },
  { key: 'can_manage_users', label: 'Admin' },
];

export default function AdminClient() {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [depts, setDepts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNewUser, setShowNewUser] = useState(false);
  const [newDept, setNewDept] = useState('');
  const [newGroup, setNewGroup] = useState({ name: '', department_id: '' });
  const [newUser, setNewUser] = useState({
    emp_code: '', full_name: '', password: '', department_id: '',
    can_view_my_tasks: true, can_complete_tasks: true,
    can_view_all_tasks: false, can_reassign_tasks: false,
    can_view_all_depts: false, can_manage_schedules: false, can_manage_users: false,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    const [uRes, dRes, gRes] = await Promise.all([
      fetch('/api/admin/org/users').then((r) => r.json()),
      fetch('/api/admin/org/departments').then((r) => r.json()),
      fetch('/api/admin/org/groups').then((r) => r.json()),
    ]);
    setUsers(uRes.users || []);
    setDepts(dRes.departments || []);
    setGroups(gRes.groups || []);
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  async function togglePerm(userId, perm, currentVal) {
    await fetch(`/api/admin/org/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [perm]: !currentVal }),
    });
    loadData();
  }

  async function toggleActive(userId, currentVal) {
    await fetch(`/api/admin/org/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !currentVal }),
    });
    loadData();
  }

  async function resetPassword(userId) {
    const pwd = prompt('Enter new password:');
    if (!pwd) return;
    await fetch(`/api/admin/org/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwd }),
    });
    alert('Password updated.');
  }

  async function createUser(e) {
    e.preventDefault();
    const res = await fetch('/api/admin/org/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newUser),
    });
    if (res.ok) {
      setShowNewUser(false);
      setNewUser({
        emp_code: '', full_name: '', password: '', department_id: '',
        can_view_my_tasks: true, can_complete_tasks: true,
        can_view_all_tasks: false, can_reassign_tasks: false,
        can_view_all_depts: false, can_manage_schedules: false, can_manage_users: false,
      });
      loadData();
    } else {
      const data = await res.json();
      alert(data.error || 'Failed');
    }
  }

  async function createDept(e) {
    e.preventDefault();
    if (!newDept) return;
    await fetch('/api/admin/org/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newDept }),
    });
    setNewDept('');
    loadData();
  }

  async function createGroup(e) {
    e.preventDefault();
    if (!newGroup.name || !newGroup.department_id) return;
    await fetch('/api/admin/org/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newGroup),
    });
    setNewGroup({ name: '', department_id: '' });
    loadData();
  }

  if (loading) return <p className="text-slate-500">Loading...</p>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Users &amp; Permissions</h1>

      <div className="flex gap-1 mb-6">
        {['users', 'departments', 'groups'].map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors capitalize
              ${tab === t ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <div>
          <div className="flex justify-end mb-4">
            <button onClick={() => setShowNewUser(!showNewUser)}
              className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
              {showNewUser ? 'Cancel' : '+ New User'}
            </button>
          </div>

          {showNewUser && (
            <form onSubmit={createUser} className="bg-white rounded-xl border border-slate-200 p-6 mb-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input placeholder="Employee Code *" required value={newUser.emp_code}
                  onChange={(e) => setNewUser({...newUser, emp_code: e.target.value})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input placeholder="Full Name *" required value={newUser.full_name}
                  onChange={(e) => setNewUser({...newUser, full_name: e.target.value})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input placeholder="Password *" required type="password" value={newUser.password}
                  onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <select value={newUser.department_id} onChange={(e) => setNewUser({...newUser, department_id: e.target.value ? parseInt(e.target.value) : ''})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                  <option value="">No Department</option>
                  {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap gap-3">
                {PERM_FLAGS.map((p) => (
                  <label key={p.key} className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" checked={newUser[p.key]}
                      onChange={(e) => setNewUser({...newUser, [p.key]: e.target.checked})}
                      className="rounded" />
                    {p.label}
                  </label>
                ))}
              </div>
              <button type="submit" className="px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
                Create User
              </button>
            </form>
          )}

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Code</th>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Name</th>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Dept</th>
                  {PERM_FLAGS.map((p) => (
                    <th key={p.key} className="px-2 py-3 font-medium text-slate-600 text-center text-xs">{p.label}</th>
                  ))}
                  <th className="text-center px-3 py-3 font-medium text-slate-600">Active</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className={`border-b border-slate-100 last:border-0 ${!u.is_active ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{u.emp_code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{u.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.department_name || '—'}</td>
                    {PERM_FLAGS.map((p) => (
                      <td key={p.key} className="px-2 py-3 text-center">
                        <button onClick={() => togglePerm(u.id, p.key, u[p.key])}
                          className={`w-5 h-5 rounded border-2 inline-flex items-center justify-center transition-colors
                            ${u[p.key] ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 hover:border-blue-400'}`}>
                          {u[p.key] && <span className="text-xs">✓</span>}
                        </button>
                      </td>
                    ))}
                    <td className="px-3 py-3 text-center">
                      <button onClick={() => toggleActive(u.id, u.is_active)}
                        className={`w-5 h-5 rounded-full border-2 inline-block transition-colors
                          ${u.is_active ? 'bg-green-500 border-green-500' : 'border-slate-300'}`} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => resetPassword(u.id)}
                        className="text-xs text-blue-600 hover:text-blue-800 font-medium">
                        Reset Pwd
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div>
          <form onSubmit={createDept} className="flex gap-2 mb-4">
            <input placeholder="Department name" value={newDept} onChange={(e) => setNewDept(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm flex-1" />
            <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">Add</button>
          </form>
          <div className="bg-white rounded-xl border border-slate-200">
            {depts.map((d) => (
              <div key={d.id} className="px-4 py-3 border-b border-slate-100 last:border-0 text-sm text-slate-700">
                {d.name}
              </div>
            ))}
            {depts.length === 0 && <p className="p-4 text-sm text-slate-400">No departments</p>}
          </div>
        </div>
      )}

      {tab === 'groups' && (
        <div>
          <form onSubmit={createGroup} className="flex gap-2 mb-4">
            <input placeholder="Group name" value={newGroup.name} onChange={(e) => setNewGroup({...newGroup, name: e.target.value})}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm flex-1" />
            <select value={newGroup.department_id} onChange={(e) => setNewGroup({...newGroup, department_id: e.target.value})}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="">Department...</option>
              {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button type="submit" className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">Add</button>
          </form>
          <div className="bg-white rounded-xl border border-slate-200">
            {groups.map((g) => (
              <div key={g.id} className="px-4 py-3 border-b border-slate-100 last:border-0 text-sm text-slate-700">
                {g.name} <span className="text-slate-400">({g.department_name})</span>
              </div>
            ))}
            {groups.length === 0 && <p className="p-4 text-sm text-slate-400">No groups</p>}
          </div>
        </div>
      )}
    </div>
  );
}
