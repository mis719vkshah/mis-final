'use client';

function timeText(d) {
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
}

// "Updated 5:02 pm  [Refresh]" for the top of a screen. Pass what useAutoRefresh returns.
export default function RefreshControl({ refreshNow, refreshing, lastUpdated, failed, auto = true, pausedNote = null }) {
  let note = '';
  if (failed) note = 'Could not refresh';
  else if (pausedNote) note = pausedNote;
  else if (lastUpdated) note = `Updated ${timeText(lastUpdated)}`;
  else if (auto) note = 'Updates every minute';
  return (
    <div className="flex items-center gap-2">
      {note && <span className={`text-xs whitespace-nowrap ${failed ? 'text-red-600 font-medium' : pausedNote ? 'text-amber-700' : 'hidden lg:inline text-slate-400'}`}>{note}</span>}
      <button type="button" onClick={refreshNow} disabled={refreshing} title="Load the latest data now"
        className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap">
        <svg className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
        {refreshing ? 'Refreshing' : 'Refresh'}
      </button>
    </div>
  );
}
