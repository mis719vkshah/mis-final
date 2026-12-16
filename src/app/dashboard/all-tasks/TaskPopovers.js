'use client';

import { useState } from 'react';
import { LIMITS } from '@/lib/clientApi.js';

// Inline popovers used by the All Tasks List rows.
export function MarkDonePopover({ users, depts, taskDeptId, onDone, onCancel }) {
  const [selectedUser, setSelectedUser] = useState('');
  const [deptId, setDeptId] = useState(taskDeptId);
  const [remarks, setRemarks] = useState('');

  const deptUsers = deptId
    ? users.filter((u) => String(u.department_id) === String(deptId))
    : users;

  return (
    <div className="inline-flex flex-col gap-2 bg-white border border-green-200 rounded-lg p-2.5 shadow-sm text-left">
      <span className="text-[11px] font-medium text-green-700">Mark Done — select who completed it</span>
      <div className="flex flex-wrap items-center gap-2">
        <select value={deptId} onChange={(e) => { setDeptId(e.target.value); setSelectedUser(''); }}
          className="px-2 py-1 border border-slate-300 rounded text-xs">
          <option value="">All Depts</option>
          {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}
          className="px-2 py-1 border border-slate-300 rounded text-xs min-w-[140px]">
          <option value="">Select employee...</option>
          {deptUsers.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
        </select>
        <button onClick={() => { if (selectedUser) onDone(parseInt(selectedUser, 10), remarks.trim()); }}
          disabled={!selectedUser}
          className="px-2.5 py-1 bg-green-600 text-white text-xs rounded disabled:opacity-50">
          Done
        </button>
        <button onClick={onCancel} className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700">
          Cancel
        </button>
      </div>
      <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} maxLength={LIMITS.remarks}
        placeholder="Remarks (optional)" className="w-full px-2 py-1 border border-slate-300 rounded text-xs" />
    </div>
  );
}

export function ReassignPopover({ users, depts, initialDeptId = '', onReassign, onCancel }) {
  const [deptId, setDeptId] = useState(initialDeptId);
  const [scope, setScope] = useState('USERS');
  const [selectedUserIds, setSelectedUserIds] = useState([]);

  const deptUsers = deptId
    ? users.filter((u) => String(u.department_id) === String(deptId))
    : [];

  function handleDeptChange(newDeptId) {
    setDeptId(newDeptId);
    setSelectedUserIds([]);
  }

  function toggleUser(uid) {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  const canSubmit = deptId && (scope === 'DEPT' || selectedUserIds.length > 0);

  return (
    <div className="inline-flex flex-col gap-2 bg-white border border-slate-200 rounded-lg p-2.5 shadow-sm text-left">
      <div className="flex flex-wrap items-center gap-2">
        <select value={deptId} onChange={(e) => handleDeptChange(e.target.value)}
          className="px-2 py-1 border border-slate-300 rounded text-xs">
          <option value="">Select Dept...</option>
          {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>

        <select disabled={!deptId} value={scope} onChange={(e) => {
          setScope(e.target.value);
          if (e.target.value === 'DEPT') setSelectedUserIds([]);
        }}
          className="px-2 py-1 border border-slate-300 rounded text-xs disabled:bg-slate-100">
          {!deptId ? (
            <option value="USERS">Dept first...</option>
          ) : (
            <>
              <option value="USERS">Specific User(s)</option>
              <option value="DEPT">Entire Dept</option>
            </>
          )}
        </select>

        <button onClick={() => { if (canSubmit) onReassign(deptId, scope === 'DEPT' ? [] : selectedUserIds); }}
          disabled={!canSubmit}
          className="px-2.5 py-1 bg-blue-600 text-white text-xs rounded disabled:opacity-50">
          Go
        </button>
        {onCancel && (
          <button onClick={onCancel} className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700">
            Cancel
          </button>
        )}
      </div>

      {deptId && scope === 'USERS' && (
        <div className="flex flex-wrap gap-1.5 max-w-xs">
          {deptUsers.length === 0 ? (
            <span className="text-[11px] text-amber-600">No active users in this dept</span>
          ) : deptUsers.map((u) => {
            const checked = selectedUserIds.includes(u.id);
            return (
              <label key={u.id}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs cursor-pointer
                  ${checked ? 'bg-blue-50 border-blue-400 text-blue-700' : 'border-slate-200 text-slate-600'}`}>
                <input type="checkbox" checked={checked} onChange={() => toggleUser(u.id)} className="rounded" />
                {u.full_name}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
