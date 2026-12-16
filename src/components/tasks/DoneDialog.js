'use client';

import { useState } from 'react';
import { LIMITS } from '@/lib/clientApi.js';
import { windowText } from './TaskWindow.js';

// Popup shown when a user clicks Done: optional remarks, then confirm.
// onConfirm(remarks) must return an error string, or null on success.
export default function DoneDialog({ task, onConfirm, onClose }) {
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const err = await onConfirm(remarks.trim());
    setSaving(false);
    if (err) setError(err);
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={saving ? undefined : onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Mark as done</h3>
          <p className="text-sm text-slate-500 mt-0.5 break-words">{task.title}</p>
          {task.due_date && <p className="text-xs text-slate-400">{windowText(task)}</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Remarks (optional)</label>
          <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={3} autoFocus
            maxLength={LIMITS.remarks} placeholder="What was done, any notes..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
          <p className={`text-xs mt-1 ${remarks.length >= LIMITS.remarks ? 'text-red-600 font-medium' : 'text-slate-400'}`}>
            {remarks.length}/{LIMITS.remarks}
          </p>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving}
            className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800">Cancel</button>
          <button type="submit" disabled={saving}
            className="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 disabled:opacity-50">
            {saving ? 'Saving...' : 'Done'}
          </button>
        </div>
      </form>
    </div>
  );
}
