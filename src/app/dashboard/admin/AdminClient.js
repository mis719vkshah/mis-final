'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { LIMITS, send } from '@/lib/clientApi.js';
import { PERM_GROUPS, ALL_PERMS, DEFAULT_PERMS } from '@/lib/permissions.js';
import PermissionsModal from './PermissionsModal.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';

function countPerms(user) {
  return ALL_PERMS.filter((p) => user[p.key]).length;
}

const EMPTY_USER = { email: '', full_name: '', password: '', department_id: '', ...DEFAULT_PERMS };

export default function AdminClient({ currentUser }) {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [depts, setDepts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNewUser, setShowNewUser] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [permUser, setPermUser] = useState(null);
  const [newDept, setNewDept] = useState('');
  const [newUser, setNewUser] = useState(EMPTY_USER);
  const [error, setError] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, dRes] = await Promise.all([
        fetch('/api/admin/org/users'),
        fetch('/api/admin/org/departments'),
      ]);
      if (!uRes.ok || !dRes.ok) {
        setError(`Failed to load data (${uRes.status}/${dRes.status})`);
        setLoading(false);
        return false;
      }
      const [uData, dData] = await Promise.all([uRes.json(), dRes.json()]);
      setUsers(uData.users || []);
      setDepts(dData.departments || []);
    } catch (err) {
      console.error('Failed to load:', err);
      setError('Failed to connect to server. Please refresh.');
      setLoading(false);
      return false;
    }
    setLoading(false);
    return true;
  }, []);

  useEffect(() => { loadData(); }, [loadData]);
  // Users change rarely and this screen holds forms: Refresh button only, no timer.
  const auto = useAutoRefresh(loadData, { auto: false });

  function isAdmin(u) { return u.email === 'admin@vkshah.com'; }
  const isMeAdmin = currentUser?.email === 'admin@vkshah.com';

  async function savePermissions(userId, perms) {
    const r = await send(`/api/admin/org/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(perms),
    }, 'Failed to update permissions');
    if (r.ok) {
      setPermUser(null);
      loadData();
    } else {
      alert(r.error);
    }
  }

  async function toggleActive(userId, currentVal) {
    if (users.find((u) => u.id === userId && isAdmin(u))) return;
    const r = await send(`/api/admin/org/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !currentVal }),
    }, currentVal ? 'Failed to deactivate user' : 'Failed to activate user');
    if (!r.ok) alert(r.error);
    loadData();
  }

  async function resetPassword(userId) {
    const pwd = prompt(`Enter new password (${LIMITS.passwordMin}-${LIMITS.passwordMax} characters):`);
    if (!pwd) return;
    if (pwd.length < LIMITS.passwordMin || pwd.length > LIMITS.passwordMax) {
      alert(`Password must be ${LIMITS.passwordMin}-${LIMITS.passwordMax} characters.`);
      return;
    }
    const r = await send(`/api/admin/org/users/${userId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwd }),
    }, 'Failed to update password');
    alert(r.ok ? 'Password updated.' : r.error);
  }

  function startEdit(u) {
    setEditingUser({
      id: u.id, email: u.email, full_name: u.full_name,
      department_id: u.department_id || '', password: '',
    });
  }

  async function saveEdit(e) {
    e.preventDefault();
    const payload = {
      email: editingUser.email,
      full_name: editingUser.full_name,
      department_id: editingUser.department_id ? parseInt(editingUser.department_id, 10) : null,
    };
    if (editingUser.password) payload.password = editingUser.password;
    const r = await send(`/api/admin/org/users/${editingUser.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, 'Failed to update user');
    if (r.ok) { setEditingUser(null); loadData(); }
    else alert(r.error);
  }

  async function createUser(e) {
    e.preventDefault();
    const r = await send('/api/admin/org/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newUser),
    }, 'Failed to create user');
    if (r.ok) {
      setShowNewUser(false);
      setNewUser(EMPTY_USER);
      loadData();
    } else alert(r.error);
  }

  async function createDept(e) {
    e.preventDefault();
    if (!newDept.trim()) return;
    const r = await send('/api/admin/org/departments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newDept.trim() }),
    }, 'Failed to add department');
    if (!r.ok) { alert(r.error); return; }
    setNewDept('');
    loadData();
  }

  if (loading) return <p className="text-slate-500">Loading...</p>;
  if (error) return <p className="text-red-600 font-medium">{error}</p>;

  return (
    <div>
      <div className="flex items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Users &amp; Permissions</h1>
        <RefreshControl {...auto} auto={false} />
      </div>

      <div className="flex gap-1 mb-6">
        {['users', 'departments'].map((t) => (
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
                <input placeholder="Email *" required type="email" maxLength={LIMITS.email} value={newUser.email}
                  onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input placeholder="Full Name *" required maxLength={LIMITS.fullName} value={newUser.full_name}
                  onChange={(e) => setNewUser({...newUser, full_name: e.target.value})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                <input placeholder={`Password * (min ${LIMITS.passwordMin})`} required type="password" minLength={LIMITS.passwordMin} maxLength={LIMITS.passwordMax} value={newUser.password}
                  onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
              </div>
              <div>
                <select value={newUser.department_id} onChange={(e) => setNewUser({...newUser, department_id: e.target.value ? parseInt(e.target.value, 10) : ''})}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                  <option value="">No Department</option>
                  {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-600 mb-2">Permissions (a menu shows only if its first switch is on)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {PERM_GROUPS.map((g) => (
                    <div key={g.group} className="border border-slate-200 rounded-lg p-2">
                      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-1 mb-1">{g.group}</p>
                      {g.perms.map((p) => (
                        <label key={p.key} title={p.desc} className="flex items-center gap-2 text-sm px-1 py-1 rounded hover:bg-slate-50 cursor-pointer">
                          <input type="checkbox" checked={newUser[p.key]}
                            onChange={(e) => setNewUser({...newUser, [p.key]: e.target.checked})}
                            className="rounded border-slate-300" />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  ))}
                </div>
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
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Name</th>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Email</th>
                  <th className="text-left px-4 py-3 font-medium text-slate-600">Department</th>
                  <th className="text-center px-4 py-3 font-medium text-slate-600">Permissions</th>
                  <th className="text-center px-3 py-3 font-medium text-slate-600">Status</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <React.Fragment key={u.id}>
                  <tr className={`border-b border-slate-100 last:border-0 ${!u.is_active ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3">
                      <span className="font-medium text-slate-900">{u.full_name}</span>
                      {isAdmin(u) && (
                        <span className="ml-2 inline-block px-1.5 py-0.5 bg-amber-100 text-amber-700 text-[10px] font-bold rounded">
                          SUPER ADMIN
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{u.email}</td>
                    <td className="px-4 py-3 text-slate-600">{u.department_name || '—'}</td>
                    <td className="px-4 py-3 text-center">
                      <button onClick={() => setPermUser(u)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-slate-50 hover:border-slate-300 transition-colors">
                        <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold
                          ${countPerms(u) === ALL_PERMS.length ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                          {countPerms(u)}
                        </span>
                        <span className="text-slate-700">of {ALL_PERMS.length}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-center">
                      {isAdmin(u) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-50 text-green-700 text-xs font-medium rounded-full">
                          <span className="w-1.5 h-1.5 bg-green-500 rounded-full"></span> Active
                        </span>
                      ) : (
                        <button onClick={() => toggleActive(u.id, u.is_active)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full transition-colors
                            ${u.is_active ? 'bg-green-50 text-green-700 hover:bg-green-100' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${u.is_active ? 'bg-green-500' : 'bg-slate-400'}`}></span>
                          {u.is_active ? 'Active' : 'Inactive'}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {!isAdmin(u) && (
                          <button onClick={() => startEdit(u)}
                            className="px-2.5 py-1 text-xs text-blue-600 hover:bg-blue-50 font-medium rounded">
                            Edit
                          </button>
                        )}
                        {isMeAdmin && (
                          <button onClick={() => resetPassword(u.id)}
                            className="px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 font-medium rounded">
                            Reset Pwd
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {editingUser?.id === u.id && (
                    <tr className="bg-blue-50">
                      <td colSpan={6} className="px-4 py-4">
                        <form onSubmit={saveEdit} className="flex flex-wrap items-end gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
                            <input type="email" required maxLength={LIMITS.email} value={editingUser.email}
                              onChange={(e) => setEditingUser({...editingUser, email: e.target.value})}
                              className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-48" />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
                            <input required maxLength={LIMITS.fullName} value={editingUser.full_name}
                              onChange={(e) => setEditingUser({...editingUser, full_name: e.target.value})}
                              className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-48" />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Department</label>
                            <select value={editingUser.department_id}
                              onChange={(e) => setEditingUser({...editingUser, department_id: e.target.value})}
                              className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm">
                              <option value="">No Department</option>
                              {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                            </select>
                          </div>
                          {isMeAdmin && (
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">New Password</label>
                              <input type="password" placeholder="Leave blank to keep" minLength={LIMITS.passwordMin} maxLength={LIMITS.passwordMax}
                                value={editingUser.password}
                                onChange={(e) => setEditingUser({...editingUser, password: e.target.value})}
                                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-44" />
                            </div>
                          )}
                          <button type="submit"
                            className="px-4 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700">
                            Save
                          </button>
                          <button type="button" onClick={() => setEditingUser(null)}
                            className="px-4 py-1.5 bg-white text-slate-600 text-sm font-medium rounded-lg border border-slate-300 hover:bg-slate-50">
                            Cancel
                          </button>
                        </form>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'departments' && (
        <div>
          <form onSubmit={createDept} className="flex gap-2 mb-4">
            <input placeholder="Department name" maxLength={LIMITS.deptName} value={newDept} onChange={(e) => setNewDept(e.target.value)}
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

      {permUser && (
        <PermissionsModal
          user={permUser}
          isAdmin={isAdmin(permUser)}
          onClose={() => setPermUser(null)}
          onSave={savePermissions}
        />
      )}
    </div>
  );
}
