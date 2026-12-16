'use client';

import { useState, useEffect } from 'react';
import { errorText, downloadCSV } from '@/lib/clientApi.js';

const DETAIL = {
  on_time: 'Done by 11:59 pm on the last day',
  late: 'Done after the last day',
  not_done: 'Last day has passed and it is still not done',
  open: 'Not done yet, last day is today or later (not scored yet)',
};

// Popup listing the tasks behind one KRA box, with the same filters as the page.
export default function KraTaskList({ kind, label, color, filters, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '')), list: kind });
    fetch(`/api/kra?${qs}`).then(async (r) => {
      if (cancelled) return;
      if (r.ok) setData(await r.json()); else setError(await errorText(r, 'Failed to load the tasks'));
    }).catch(() => { if (!cancelled) setError('Cannot reach the server. Please refresh.'); });
    return () => { cancelled = true; };
  }, [kind, filters]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const needle = q.trim().toLowerCase().replace(/^#/, '');
  const rows = (data?.tasks || []).filter((t) => !needle
    || String(t.id) === needle
    || t.title.toLowerCase().includes(needle)
    || (t.assigned_user_names || []).join(' ').toLowerCase().includes(needle)
    || (t.department_name || '').toLowerCase().includes(needle));
  const done = kind === 'on_time' || kind === 'late';

  function exportCSV() {
    downloadCSV(`kra_${kind}_${filters.from}_to_${filters.to}.csv`,
      ['Task ID', 'Task', 'Frequency', 'Start Date', 'Due Date', done ? 'Completed At' : 'Status', 'Assigned To', 'Completed By', 'Department', 'Days late'],
      rows.map((t) => [t.id, t.title, t.frequency, t.start_date, t.due_date, done ? t.completed_at_text : t.status,
        t.assigned_user_names.length ? t.assigned_user_names.join(', ') : 'Dept-wide', t.completed_by_name || '', t.department_name,
        kind === 'open' ? '' : t.days_late]));
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <span className="w-3 h-3 rounded-sm" style={{ background: color }} />
          <div className="mr-auto">
            <h2 className="text-lg font-bold text-slate-900">{label} <span className="text-slate-400 font-normal">({data ? rows.length : '…'})</span></h2>
            <p className="text-xs text-slate-500">{DETAIL[kind]} · last day between {filters.from} and {filters.to}</p>
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find by ID, task, person, dept..." maxLength={100}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-56" />
          <button onClick={exportCSV} disabled={!rows.length}
            className="px-3 py-1.5 text-sm text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40">Export CSV</button>
          <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 text-lg">&times;</button>
        </div>
        {error && <p className="px-6 py-3 text-sm text-red-600">{error}</p>}
        {data?.truncated && <p className="px-6 py-2 text-xs text-amber-700 bg-amber-50">Showing the first {data.maxRows.toLocaleString('en-IN')} tasks. Narrow the dates to see the rest.</p>}
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600 text-left sticky top-0">
              <tr>
                <th className="px-4 py-2.5 font-medium whitespace-nowrap">Task ID</th>
                <th className="px-4 py-2.5 font-medium">Task</th>
                <th className="px-4 py-2.5 font-medium">Due</th>
                <th className="px-4 py-2.5 font-medium whitespace-nowrap">{done ? 'Completed At' : 'Status'}</th>
                <th className="px-4 py-2.5 font-medium">Assigned To</th>
                {done && <th className="px-4 py-2.5 font-medium">Completed By</th>}
                <th className="px-4 py-2.5 font-medium">Department</th>
                {kind !== 'open' && kind !== 'on_time' && <th className="px-4 py-2.5 font-medium whitespace-nowrap">Days late</th>}
              </tr>
            </thead>
            <tbody>
              {!data && !error ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">No tasks</td></tr>
              ) : rows.map((t) => (
                <tr key={t.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-2.5 text-slate-500 tabular-nums">#{t.id}</td>
                  <td className="px-4 py-2.5 max-w-sm">
                    <p className="font-medium text-slate-900 break-words">{t.title}</p>
                    {t.description && <p className="text-xs text-slate-500 break-words line-clamp-2">{t.description}</p>}
                    <p className="text-[11px] text-slate-400">{t.frequency}</p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{t.start_date !== t.due_date ? `${t.start_date} → ` : ''}{t.due_date}</td>
                  <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{done ? t.completed_at_text : t.status}</td>
                  <td className="px-4 py-2.5 text-slate-600">{t.assigned_user_names.length ? t.assigned_user_names.join(', ') : 'Dept-wide'}</td>
                  {done && <td className="px-4 py-2.5 text-slate-600">{t.completed_by_name || '—'}</td>}
                  <td className="px-4 py-2.5 text-slate-600">{t.department_name}</td>
                  {kind !== 'open' && kind !== 'on_time' && <td className="px-4 py-2.5 text-red-600 tabular-nums">{t.days_late}d</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
