'use client';

import { useState } from 'react';
import { send } from '@/lib/clientApi.js';
import { windowText } from './TaskWindow.js';

const REASON_MAX = 500;

// Popup to reopen a completed task. A reason is required; it is saved as a comment.
export default function ReopenDialog({ task, onDone, onClose }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const r = await send(`/api/admin/tasks/${task.id}/reopen`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: reason.trim() }),
    }, 'Failed to reopen the task');
    setSaving(false);
    if (r.ok) onDone(); else setError(r.error);
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={saving ? undefined : onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 text-left">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Reopen completed task</h3>
          <p className="text-sm text-slate-500 mt-0.5 break-words">{task.title}</p>
          {task.due_date && <p className="text-xs text-slate-400">{windowText(task)}</p>}
          {task.completed_by_name && <p className="text-xs text-slate-500 mt-1">Marked done by {task.completed_by_name}</p>}
        </div>
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          The task goes back to Pending (or Overdue if its last day has passed) and counts as not done in KRA/KPI until it is done again.
          Your reason and who had marked it done are saved as a comment.
        </p>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Why is it being reopened? *</label>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} autoFocus required minLength={3}
            maxLength={REASON_MAX} placeholder="e.g. Checked on site, the work was not actually done"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
          <p className="text-xs mt-1 text-slate-400">{reason.length}/{REASON_MAX}</p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving}
            className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800">Cancel</button>
          <button type="submit" disabled={saving || reason.trim().length < 3}
            className="px-4 py-2 bg-amber-600 text-white text-sm font-medium rounded-lg hover:bg-amber-700 disabled:opacity-50">
            {saving ? 'Reopening...' : 'Reopen task'}
          </button>
        </div>
      </form>
    </div>
  );
}
