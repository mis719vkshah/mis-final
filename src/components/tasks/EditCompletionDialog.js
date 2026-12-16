'use client';

import { useState } from 'react';
import { send, LIMITS } from '@/lib/clientApi.js';
import { windowText } from './TaskWindow.js';

const REASON_MAX = 500;

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

// Super admin only: correct when a completed task was done, by whom, and its remarks.
export default function EditCompletionDialog({ task, users, onDone, onClose }) {
  const [date, setDate] = useState((task.completed_at_text || '').slice(0, 10));
  const [time, setTime] = useState((task.completed_at_text || '').slice(11, 16));
  const [by, setBy] = useState(task.completed_by ? String(task.completed_by) : '');
  const [remarks, setRemarks] = useState(task.remarks || '');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const people = users.some((u) => u.id === task.completed_by) || !task.completed_by
    ? users
    : [{ id: task.completed_by, full_name: `${task.completed_by_name || 'Current person'} (inactive)` }, ...users];
  const late = date && task.due_date ? daysBetween(task.due_date, date) : 0;
  const remarksMax = LIMITS.remarks;

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const r = await send(`/api/admin/tasks/${task.id}/completion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, time, completedBy: by, remarks: remarks.trim(), reason: reason.trim() }),
    }, 'Failed to save the change');
    setSaving(false);
    if (r.ok) onDone(); else setError(r.error);
  }

  const field = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500';
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={saving ? undefined : onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 space-y-4 text-left max-h-[92vh] overflow-y-auto">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Edit completed task <span className="text-slate-400 font-normal">#{task.id}</span></h3>
          <p className="text-sm text-slate-600 mt-0.5 break-words">{task.title}</p>
          {task.due_date && <p className="text-xs text-slate-400">{windowText(task)}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Completed on *</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required min={task.start_date} className={field} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Time (IST) *</label>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required className={field} />
          </div>
        </div>
        {date && (
          <p className={`text-xs -mt-2 ${late > 0 ? 'text-red-600' : 'text-green-700'}`}>
            {late > 0 ? `Will count as late by ${late} day${late === 1 ? '' : 's'}` : 'Will count as on time'}
          </p>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Completed by *</label>
          <select value={by} onChange={(e) => setBy(e.target.value)} required className={field}>
            <option value="">Choose a person</option>
            {people.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Remarks</label>
          <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} maxLength={remarksMax} className={field} />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Why is this being changed? *</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} required minLength={3} maxLength={REASON_MAX}
            placeholder="e.g. Done on time but marked late because the system was down" className={field} />
          <p className="text-xs mt-1 text-slate-400">Saved with the old values as a history note on the task. {reason.length}/{REASON_MAX}</p>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800">Cancel</button>
          <button type="submit" disabled={saving || reason.trim().length < 3 || !date || !time || !by}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
