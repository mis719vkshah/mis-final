'use client';

import { useState } from 'react';
import { LIMITS, send } from '@/lib/clientApi.js';

const sig = (list) => (list || []).map((c) => `${c.id}:${c.edited ? 1 : 0}:${c.body.length}`).join('|');

// Comments on one task: every comment shows its author and time.
// Users with "Add Comments" can write; each person can edit/delete only their own.
export default function TaskComment({ task, canComment = false, userId = null }) {
  const [list, setList] = useState(task.comments || []);
  const [seen, setSeen] = useState(sig(task.comments));
  const [draft, setDraft] = useState(null);   // null = not writing; { id?, text }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // A list refresh brought changes from others: take them, but never while this user is typing.
  const incoming = sig(task.comments);
  if (incoming !== seen && draft === null && !busy) {
    setSeen(incoming);
    setList(task.comments || []);
  }

  async function save() {
    setBusy(true);
    setError(null);
    const editing = Boolean(draft.id);
    const r = await send(
      editing ? `/api/tasks/${task.id}/comments/${draft.id}` : `/api/tasks/${task.id}/comments`,
      { method: editing ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: draft.text }) },
      'Failed to save comment'
    );
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    const { comment } = await r.res.json();
    setList((l) => (editing ? l.map((c) => (c.id === comment.id ? comment : c)) : [...l, comment]));
    setDraft(null);
  }

  async function remove(c) {
    if (!confirm('Delete your comment?')) return;
    const r = await send(`/api/tasks/${task.id}/comments/${c.id}`, { method: 'DELETE' }, 'Failed to delete comment');
    if (!r.ok) { alert(r.error); return; }
    setList((l) => l.filter((x) => x.id !== c.id));
  }

  return (
    <div className="mt-1.5 w-full" onClick={(e) => e.stopPropagation()}>
      {list.length > 0 && (
        <ul className="space-y-1">
          {list.map((c) => (
            <li key={c.id} className="text-xs bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-700">{c.author || 'Unknown'}</span>
                <span>{c.created_at}{c.edited ? ' (edited)' : ''}</span>
                {c.locked && <span className="px-1.5 rounded bg-slate-200 text-slate-600 text-[10px] font-medium">history</span>}
                {c.user_id === userId && canComment && !c.locked && draft === null && (
                  <span className="ml-auto flex gap-2">
                    <button onClick={() => { setDraft({ id: c.id, text: c.body }); setError(null); }} className="text-blue-600 hover:underline">Edit</button>
                    <button onClick={() => remove(c)} className="text-red-600 hover:underline">Delete</button>
                  </span>
                )}
              </div>
              <p className="text-slate-700 whitespace-pre-wrap break-words mt-0.5">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      {draft !== null ? (
        <div className="mt-1">
          <textarea value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} maxLength={LIMITS.comment}
            rows={2} autoFocus placeholder="Write a comment (your name will be shown)..."
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
          <div className="flex items-center gap-2 mt-1">
            <button onClick={save} disabled={busy || !draft.text.trim()}
              className="px-2.5 py-1 bg-blue-600 text-white text-xs font-medium rounded disabled:opacity-50">
              {busy ? 'Saving...' : draft.id ? 'Save' : 'Post'}
            </button>
            <button onClick={() => setDraft(null)} disabled={busy} className="px-2 py-1 text-xs text-slate-500 hover:text-slate-700">Cancel</button>
            <span className={`text-[11px] ml-auto ${draft.text.length >= LIMITS.comment ? 'text-red-600 font-medium' : 'text-slate-400'}`}>
              {draft.text.length}/{LIMITS.comment}
            </span>
          </div>
          {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        </div>
      ) : canComment && (
        <button onClick={() => { setDraft({ text: '' }); setError(null); }} className="mt-1 text-xs text-blue-600 hover:underline">
          + Add comment
        </button>
      )}
    </div>
  );
}
