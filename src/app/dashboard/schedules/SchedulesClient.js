'use client';

import { useState, useEffect, useCallback } from 'react';
import { LIMITS, send, errorText } from '@/lib/clientApi.js';
import ScheduleFilters, { EMPTY_SCHEDULE_FILTERS, filterSchedules } from './ScheduleFilters.js';
import RefreshControl from '@/components/ui/RefreshControl.js';
import { useAutoRefresh } from '@/lib/useAutoRefresh.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
const USES_DAY_OF_MONTH = ['MONTHLY', 'QUARTERLY', 'YEARLY'];
const USES_MONTH = ['QUARTERLY', 'YEARLY'];

const EMPTY_FORM = {
  title: '', description: '', frequency: 'DAILY',
  start_date: '', days_of_week: [],
  day_of_month: '', month_of_year: '', due_time: '18:00', days_to_complete: '1',
  department_id: '', assignment_scope: 'DEPT', assigned_user_ids: [],
};

export default function SchedulesClient() {
  const [templates, setTemplates] = useState([]);
  const [depts, setDepts] = useState([]);
  const [users, setUsers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [filters, setFilters] = useState(EMPTY_SCHEDULE_FILTERS);
  const [loadError, setLoadError] = useState(null);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [tRes, oRes] = await Promise.all([
        fetch('/api/admin/templates'),
        fetch('/api/admin/org/lookup'),
      ]);
      if (!tRes.ok) { setLoadError(await errorText(tRes, 'Failed to load schedules')); setLoading(false); return false; }
      if (!oRes.ok) { setLoadError(await errorText(oRes, 'Failed to load departments and users')); setLoading(false); return false; }
      const tData = await tRes.json();
      const oData = await oRes.json();
      setLoadError(null);
      setTemplates(tData.templates || []);
      setDepts(oData.departments || []);
      setUsers(oData.users || []);
    } catch (err) {
      console.error('Failed to load:', err);
      setLoadError('Cannot reach the server. Please refresh the page.');
      setLoading(false);
      return false;
    }
    setLoading(false);
    return true;
  }, []);

  useEffect(() => { loadData(); }, [loadData]);
  // Paused while the new/edit form is open, so its department and people lists do not change under the user.
  const auto = useAutoRefresh(() => loadData({ silent: true }), { paused: showForm });

  const deptUsers = form.department_id
    ? users.filter((u) => String(u.department_id) === String(form.department_id))
    : [];

  function handleDepartmentChange(deptId) {
    setForm((f) => ({
      ...f,
      department_id: deptId,
      assignment_scope: 'DEPT',
      assigned_user_ids: [],
    }));
  }

  function handleScopeChange(scope) {
    setForm((f) => ({
      ...f,
      assignment_scope: scope,
      assigned_user_ids: scope === 'DEPT' ? [] : f.assigned_user_ids,
    }));
  }

  function toggleUserSelection(userId) {
    setForm((f) => {
      const exists = f.assigned_user_ids.includes(userId);
      const next = exists
        ? f.assigned_user_ids.filter((id) => id !== userId)
        : [...f.assigned_user_ids, userId];
      return { ...f, assigned_user_ids: next };
    });
  }

  function openEdit(t) {
    setEditingId(t.id);
    setForm({
      title: t.title || '',
      description: t.description || '',
      frequency: t.frequency || 'DAILY',
      start_date: t.start_date ? String(t.start_date).slice(0, 10) : '',
      days_of_week: t.days_of_week || [],
      day_of_month: t.day_of_month ? String(t.day_of_month) : '',
      month_of_year: t.month_of_year ? String(t.month_of_year) : '',
      due_time: t.due_time || '18:00',
      days_to_complete: String(t.days_to_complete || 1),
      department_id: t.department_id ? String(t.department_id) : '',
      assignment_scope: (t.assigned_user_ids && t.assigned_user_ids.length > 0) ? 'USERS' : 'DEPT',
      assigned_user_ids: t.assigned_user_ids || [],
    });
    setShowForm(true);
  }

  function cancelForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (form.frequency === 'WEEKLY' && form.days_of_week.length === 0) {
      alert('Please select at least one day of the week for a WEEKLY schedule.');
      return;
    }

    if (form.assignment_scope === 'USERS' && form.assigned_user_ids.length === 0) {
      alert('Please select at least one user, or switch assignment to Entire Department.');
      return;
    }

    const payload = {
      title: form.title,
      description: form.description,
      frequency: form.frequency,
      due_time: form.due_time,
      days_to_complete: parseInt(form.days_to_complete, 10) || 1,
      department_id: parseInt(form.department_id, 10),
      assigned_user_ids: form.assignment_scope === 'USERS' ? form.assigned_user_ids : [],
    };

    if (form.frequency === 'ONCE' && form.start_date) {
      payload.start_date = form.start_date;
    }
    if (form.frequency === 'DAILY' || form.frequency === 'WEEKLY') {
      payload.days_of_week = form.days_of_week;
    }
    if (USES_DAY_OF_MONTH.includes(form.frequency) && form.day_of_month) {
      payload.day_of_month = parseInt(form.day_of_month, 10);
    }
    if (USES_MONTH.includes(form.frequency) && form.month_of_year) {
      payload.month_of_year = parseInt(form.month_of_year, 10);
    }

    const url = editingId ? `/api/admin/templates/${editingId}` : '/api/admin/templates';
    const method = editingId ? 'PATCH' : 'POST';

    const r = await send(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, editingId ? 'Failed to update schedule' : 'Failed to create schedule');

    if (r.ok) {
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      loadData();
    } else {
      alert(r.error);
    }
  }

  async function toggleActive(id, currentlyActive) {
    const r = await send(`/api/admin/templates/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !currentlyActive }),
    }, currentlyActive ? 'Failed to pause schedule' : 'Failed to resume schedule');
    if (!r.ok) alert(r.error);
    loadData();
  }

  async function deleteSchedule(id, title) {
    if (!confirm(`Delete schedule "${title}" and all its task instances?`)) return;
    const r = await send(`/api/admin/templates/${id}`, { method: 'DELETE' }, 'Failed to delete schedule');
    if (!r.ok) alert(r.error);
    loadData();
  }

  function toggleDay(day) {
    setForm((f) => {
      const days = f.days_of_week.includes(day)
        ? f.days_of_week.filter((d) => d !== day)
        : [...f.days_of_week, day].sort((a, b) => a - b);
      return { ...f, days_of_week: days };
    });
  }

  const filteredTemplates = filterSchedules(templates, filters);

  if (loading) {
    return <p className="text-slate-500">Loading schedules...</p>;
  }

  return (
    <div>
      {loadError && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{loadError}</div>
      )}
      <div className="sticky top-0 z-10 bg-slate-50 -mx-6 px-6 -mt-6 pt-6 pb-4">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold text-slate-900">Task Schedules</h1>
          <div className="flex items-center gap-2">
          <RefreshControl {...auto} />
          <button
            onClick={() => { if (showForm) { cancelForm(); } else { setEditingId(null); setForm(EMPTY_FORM); setShowForm(true); } }}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg
                       hover:bg-blue-700 transition-colors"
          >
            {showForm ? 'Cancel' : '+ New Schedule'}
          </button>
          </div>
        </div>

        <ScheduleFilters f={filters} onChange={(patch) => setFilters((p) => ({ ...p, ...patch }))}
          templates={templates} depts={depts} users={users} frequencies={FREQUENCIES} shown={filteredTemplates.length} />
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={cancelForm}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 rounded-t-2xl flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Schedule' : 'New Schedule'}
              </h2>
              <button onClick={cancelForm} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 text-lg">
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Title *</label>
                  <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                    required maxLength={LIMITS.title}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                  <p className={`text-xs mt-1 ${form.title.length >= LIMITS.title ? 'text-red-600 font-medium' : 'text-slate-400'}`}>
                    {form.title.length >= LIMITS.title
                      ? `Maximum ${LIMITS.title} characters reached`
                      : `${form.title.length}/${LIMITS.title} characters`}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Frequency *</label>
                  <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                    {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={2} maxLength={LIMITS.description} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
              </div>

              {(form.frequency === 'DAILY' || form.frequency === 'WEEKLY') && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-sm font-medium text-slate-700">
                      Days of Week {form.frequency === 'WEEKLY' ? '*' : '(optional — leave empty for Mon–Sat)'}
                    </label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setForm({ ...form, days_of_week: [1, 2, 3, 4, 5, 6] })}
                        className="text-xs text-blue-600 hover:text-blue-800">Mon–Sat</button>
                      <button type="button" onClick={() => setForm({ ...form, days_of_week: [0, 1, 2, 3, 4, 5, 6] })}
                        className="text-xs text-blue-600 hover:text-blue-800">All 7 Days</button>
                      <button type="button" onClick={() => setForm({ ...form, days_of_week: [] })}
                        className="text-xs text-slate-500 hover:text-slate-700">Clear</button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((label, i) => (
                      <button key={i} type="button" onClick={() => toggleDay(i)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors
                          ${form.days_of_week.includes(i)
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-600 border-slate-300 hover:border-blue-400'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {form.frequency === 'ONCE' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
                  <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    required className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                </div>
              )}

              {USES_DAY_OF_MONTH.includes(form.frequency) && (
                <div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Day of Month *</label>
                      <input type="number" min="1" max="31" value={form.day_of_month}
                        onChange={(e) => setForm({ ...form, day_of_month: e.target.value })} required
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                    </div>
                    {USES_MONTH.includes(form.frequency) && (
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                          {form.frequency === 'QUARTERLY' ? 'First month (repeats every 3 months) *' : 'Month *'}
                        </label>
                        <select value={form.month_of_year}
                          onChange={(e) => setForm({ ...form, month_of_year: e.target.value })} required
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                          <option value="">Select month...</option>
                          {MONTHS.map((name, idx) => (
                            <option key={name} value={idx + 1}>{name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Days 29–31 automatically fall back to the last day in shorter months (e.g., Feb 28/29).
                  </p>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Days to complete *</label>
                <div className="flex items-center gap-3">
                  <input type="number" min="1" max="60" required value={form.days_to_complete}
                    onChange={(e) => setForm({ ...form, days_to_complete: e.target.value })}
                    className="w-24 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                  <p className="text-xs text-slate-500">
                    {Number(form.days_to_complete) > 1
                      ? `Each task opens on its date and can be marked done until 11:59 pm on day ${form.days_to_complete} (e.g. opens 12 Nov → done by ${new Date(Date.UTC(2026, 10, 11 + Number(form.days_to_complete))).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })}).`
                      : 'Task must be done on the same day.'}
                    {' '}No task falls on a Sunday or holiday: daily tasks skip those days, others move to the previous working day.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">1. Department *</label>
                  <select value={form.department_id} onChange={(e) => handleDepartmentChange(e.target.value)}
                    required className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                    <option value="">Select department...</option>
                    {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">2. Assign To *</label>
                  <select
                    disabled={!form.department_id}
                    value={form.assignment_scope}
                    onChange={(e) => handleScopeChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    {!form.department_id ? (
                      <option value="DEPT">Select a department first...</option>
                    ) : (
                      <>
                        <option value="DEPT">Entire Department (All users in department)</option>
                        <option value="USERS">Specific User(s) in this department ({deptUsers.length})</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {form.department_id && form.assignment_scope === 'USERS' && (
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-slate-600">
                      Select User(s) ({form.assigned_user_ids.length} selected)
                    </span>
                    {deptUsers.length > 0 && (
                      <div className="flex gap-3">
                        <button type="button"
                          onClick={() => setForm((f) => ({ ...f, assigned_user_ids: deptUsers.map((u) => u.id) }))}
                          className="text-xs text-blue-600 hover:text-blue-800">
                          Select All
                        </button>
                        <button type="button"
                          onClick={() => setForm((f) => ({ ...f, assigned_user_ids: [] }))}
                          className="text-xs text-slate-500 hover:text-slate-700">
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                  {deptUsers.length === 0 ? (
                    <p className="text-xs text-amber-600">No active users found in this department.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto">
                      {deptUsers.map((u) => {
                        const checked = form.assigned_user_ids.includes(u.id);
                        return (
                          <label key={u.id}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer transition-colors
                              ${checked ? 'bg-blue-50 border-blue-400 text-blue-800' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'}`}>
                            <input type="checkbox" checked={checked} onChange={() => toggleUserSelection(u.id)} className="rounded" />
                            <span className="truncate">{u.full_name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="sticky bottom-0 bg-white border-t border-slate-200 -mx-6 px-6 py-4 -mb-6 rounded-b-2xl flex justify-end gap-3">
                <button type="button" onClick={cancelForm}
                  className="px-4 py-2 text-sm font-medium text-slate-600 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors">
                  Cancel
                </button>
                <button type="submit" className="px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors">
                  {editingId ? 'Update Schedule' : 'Create Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Schedule</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Frequency</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Department</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Assigned To</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Status</th>
              <th className="text-right px-4 py-3 font-medium text-slate-600">Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredTemplates.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                {templates.length === 0 ? 'No schedules yet' : 'No schedules match your search'}
              </td></tr>
            ) : filteredTemplates.map((t) => {
              const names = t.assigned_user_names || [];
              return (
                <tr key={t.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3 align-top max-w-md">
                    <p className="font-medium text-slate-900 break-words"><span className="text-xs font-normal text-slate-400 mr-1.5">#{t.id}</span>{t.title}</p>
                    {t.description && <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-wrap break-words">{t.description}</p>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {t.frequency}
                    {t.days_to_complete > 1 && <span className="ml-1 text-xs text-blue-600">· {t.days_to_complete}-day window</span>}
                    {t.days_of_week && t.days_of_week.length > 0 && (
                      <span className="ml-1 text-xs text-slate-400">
                        ({t.days_of_week.map((d) => DAYS[d]).join(', ')})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{t.department_name}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {names.length > 0 ? names.join(', ') : 'Entire Dept'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded-full
                      ${t.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                      {t.is_active ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button onClick={() => openEdit(t)}
                      className="text-xs text-slate-600 hover:text-slate-800 font-medium">
                      Edit
                    </button>
                    <button onClick={() => toggleActive(t.id, t.is_active)}
                      className="text-xs text-blue-600 hover:text-blue-800 font-medium">
                      {t.is_active ? 'Pause' : 'Resume'}
                    </button>
                    <button onClick={() => deleteSchedule(t.id, t.title)}
                      className="text-xs text-red-600 hover:text-red-800 font-medium">
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
