'use client';

import { useState } from 'react';
import { PERM_GROUPS, ALL_PERMS } from '@/lib/permissions.js';

// Popup listing every permission, grouped by the menu it belongs to.
export default function PermissionsModal({ user, onClose, onSave, isAdmin }) {
  const [perms, setPerms] = useState(() => {
    const p = {};
    ALL_PERMS.forEach((perm) => { p[perm.key] = !!user[perm.key]; });
    return p;
  });
  const [saving, setSaving] = useState(false);

  function toggle(key) {
    if (isAdmin) return;
    setPerms((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleSave() {
    setSaving(true);
    await onSave(user.id, perms);
    setSaving(false);
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 rounded-t-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Permissions</h2>
              <p className="text-sm text-slate-500">{user.full_name} &middot; {user.department_name || 'No department'}</p>
            </div>
            <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 text-lg">
              &times;
            </button>
          </div>
          {isAdmin && (
            <div className="mt-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 font-medium">
              Super Admin &mdash; all permissions are locked on
            </div>
          )}
        </div>

        <div className="px-6 py-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
          {PERM_GROUPS.map((group) => (
            <div key={group.group}>
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">{group.group}</h3>
              <div className="space-y-1">
                {group.perms.map((perm) => (
                  <button key={perm.key} onClick={() => toggle(perm.key)} disabled={isAdmin}
                    className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors
                      ${isAdmin ? 'cursor-not-allowed opacity-70' : 'hover:bg-slate-50 cursor-pointer'}`}>
                    <div className={`mt-0.5 w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors
                      ${perms[perm.key] ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300'}`}>
                      {perms[perm.key] && <span className="text-xs font-bold">&#10003;</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-900">{perm.label}</div>
                      <div className="text-xs text-slate-500 leading-snug">{perm.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {!isAdmin && (
          <div className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 rounded-b-2xl flex justify-end gap-2">
            <button onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50">
              Cancel
            </button>
            <button onClick={handleSave} disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving...' : 'Save Permissions'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
