'use client';

import { useState, useEffect, useCallback } from 'react';
import { send, errorText } from '@/lib/clientApi.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';

const WEEKDAY = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
const NICE = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

function Impact({ p }) {
  if (!p) return null;
  const nothing = p.removed === 0 && p.moved === 0 && p.added === 0 && !p.extended;
  return (
    <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
      {p.past && <p className="text-amber-700">This date has passed: existing tasks on it are kept as they are.</p>}
      {nothing ? <p className="text-slate-600">No tasks are affected.</p> : (
        <>
          {p.removed > 0 && <p><b>{p.removed}</b> daily task(s) will be skipped (kept hidden; they come back if the holiday is removed).</p>}
          {p.moved > 0 && <p><b>{p.moved}</b> task(s) will move to another working day.</p>}
          {p.extended > 0 && <p><b>{p.extended}</b> open task(s) get their last day extended.</p>}
          {p.added > 0 && <p><b>{p.added}</b> task(s) will be created.</p>}
          {p.movedSample?.length > 0 && (
            <ul className="text-xs text-slate-500 list-disc ml-5 max-h-32 overflow-y-auto">
              {p.movedSample.map((m, i) => <li key={i}>{m.title}: {NICE(m.from)} → {NICE(m.to)}</li>)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export default function HolidaysClient() {
  const [year, setYear] = useState(() => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()).slice(0, 4)));
  const [list, setList] = useState({ holidays: [], canManage: false, today: '' });
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ date: '', name: '' });
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (y) => {
    try {
      const res = await fetch(`/api/holidays?year=${y}`);
      if (!res.ok) { setError(await errorText(res, 'Failed to load holidays')); return false; }
      setList(await res.json());
      setError(null);
      return true;
    } catch { setError('Cannot reach the server. Please refresh.'); return false; }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => { if (!cancelled) await load(year); })();
    return () => { cancelled = true; };
  }, [year, load]);

  // Holidays rarely change: Refresh button only, no timer.
  const auto = useAutoRefresh(() => load(year), { auto: false });

  async function checkImpact(e) {
    e.preventDefault();
    setBusy(true);
    const r = await send('/api/holidays', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, preview: true }),
    }, 'Failed to check this holiday');
    setBusy(false);
    if (!r.ok) { alert(r.error); return; }
    setPreview(await r.res.json());
  }

  async function confirmAdd() {
    setBusy(true);
    const r = await send('/api/holidays', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
    }, 'Failed to add holiday');
    setBusy(false);
    if (!r.ok) { alert(r.error); return; }
    const d = await r.res.json();
    alert(`Holiday added. ${d.removed} task(s) skipped, ${d.moved} moved, ${d.added} created.`);
    setForm({ date: '', name: '' });
    setPreview(null);
    const y = Number(form.date.slice(0, 4));
    if (y !== year) setYear(y); else load(year);
  }

  async function remove(h) {
    const p = await send(`/api/holidays/${h.id}?preview=1`, { method: 'DELETE' }, 'Failed to check impact');
    if (!p.ok) { alert(p.error); return; }
    const pv = await p.res.json();
    const msg = `Remove holiday "${h.name}" on ${NICE(h.date)}?\n\n${pv.added} task(s) will be created and ${pv.moved} moved back to their own date.`;
    if (!confirm(msg)) return;
    const r = await send(`/api/holidays/${h.id}`, { method: 'DELETE' }, 'Failed to remove holiday');
    if (!r.ok) { alert(r.error); return; }
    load(year);
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Holidays</h1>
          <p className="text-sm text-slate-500">Company-wide. No task falls on a holiday or a Sunday: daily tasks are skipped, other tasks move to the previous working day.</p>
        </div>
        <div className="flex items-center gap-1">
          <RefreshControl {...auto} auto={false} />
          <span className="w-2" />
          <button onClick={() => setYear(year - 1)} className="px-2 py-1 border border-slate-300 rounded text-sm">‹</button>
          <span className="px-3 font-medium">{year}</span>
          <button onClick={() => setYear(year + 1)} className="px-2 py-1 border border-slate-300 rounded text-sm">›</button>
        </div>
      </div>

      {error && <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

      {list.canManage && (
        <form onSubmit={checkImpact} className="bg-white rounded-xl border border-slate-200 p-4 mb-4 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-500">Date
              <input type="date" required value={form.date} className="block mt-0.5 px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                onChange={(e) => { setForm({ ...form, date: e.target.value }); setPreview(null); }} />
            </label>
            <label className="text-xs text-slate-500 flex-1 min-w-[200px]">Name
              <input required maxLength={100} value={form.name} placeholder="e.g. Durga Puja (Saptami)"
                className="block w-full mt-0.5 px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                onChange={(e) => { setForm({ ...form, name: e.target.value }); setPreview(null); }} />
            </label>
            <button type="submit" disabled={busy} className="px-4 py-1.5 bg-blue-600 text-white text-sm font-medium rounded-lg disabled:opacity-50">
              {busy && !preview ? 'Checking...' : 'Check impact'}
            </button>
          </div>
          {preview && (
            <>
              <Impact p={preview} />
              <div className="flex gap-2">
                <button type="button" onClick={confirmAdd} disabled={busy}
                  className="px-4 py-1.5 bg-green-600 text-white text-sm font-medium rounded-lg disabled:opacity-50">
                  {busy ? 'Saving...' : 'Confirm & add holiday'}
                </button>
                <button type="button" onClick={() => setPreview(null)} className="px-3 py-1.5 text-sm text-slate-500">Cancel</button>
              </div>
            </>
          )}
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Holiday</th>
              <th className="px-4 py-3 font-medium">Added by</th>
              {list.canManage && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {list.holidays.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">No holidays in {year}</td></tr>
            ) : list.holidays.map((h) => (
              <tr key={h.id} className={`border-b border-slate-100 last:border-0 ${h.date < list.today ? 'text-slate-400' : ''}`}>
                <td className="px-4 py-3 whitespace-nowrap">{NICE(h.date)} <span className="text-xs text-slate-400">{WEEKDAY(h.date)}</span></td>
                <td className="px-4 py-3 font-medium">{h.name}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{h.created_by_name || '—'}</td>
                {list.canManage && (
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => remove(h)} className="text-xs text-red-600 hover:text-red-800 font-medium">Remove</button>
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
