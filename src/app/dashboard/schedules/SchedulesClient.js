'use client';

import { useState, useEffect, useCallback } from 'react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FREQUENCIES = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

export default function SchedulesClient() {
  const [templates, setTemplates] = useState([]);
  const [depts, setDepts] = useState([]);
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    title: '', description: '', frequency: 'DAILY',
    start_date: '', days_of_week: [],
    day_of_month: '', month_of_year: '', due_time: '18:00',
    department_id: '', assigned_user_id: '', assigned_group_id: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, oRes] = await Promise.all([
        fetch('/api/admin/templates'),
        fetch('/api/admin/org/lookup'),
      ]);
      const tData = await tRes.json();
      const oData = await oRes.json();
      setTemplates(tData.templates || []);
      setDepts(oData.departments || []);
      setUsers(oData.users || []);
      setGroups(oData.groups || []);
    } catch (err) {
      console.error('Failed to load:', err);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  async function handleCreate(e) {
    e.preventDefault();
    const payload = { ...form };
    if (!payload.start_date) delete payload.start_date;
    if (!payload.day_of_month) delete payload.day_of_month;
    else payload.day_of_month = parseInt(payload.day_of_month);
    if (!payload.month_of_year) delete payload.month_of_year;
    else payload.month_of_year = parseInt(payload.month_of_year);
    if (!payload.assigned_user_id) delete payload.assigned_user_id;
    else payload.assigned_user_id = parseInt(payload.assigned_user_id);
    if (!payload.assigned_group_id) delete payload.assigned_group_id;
    else payload.assigned_group_id = parseInt(payload.assigned_group_id);
    payload.department_id = parseInt(payload.department_id);

    if (payload.frequency !== 'DAILY' && payload.frequency !== 'WEEKLY') {
      delete payload.days_of_week;
    }

    const res = await fetch('/api/admin/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      setShowForm(false);
      setForm({
        title: '', description: '', frequency: 'DAILY',
        start_date: '', days_of_week: [],
        day_of_month: '', month_of_year: '', due_time: '18:00',
        department_id: '', assigned_user_id: '', assigned_group_id: '',
      });
      loadData();
    } else {
      const data = await res.json();
      alert(data.error || 'Failed to create');
    }
  }

  async function toggleActive(id, currentlyActive) {
    await fetch(`/api/admin/templates/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !currentlyActive }),
    });
    loadData();
  }

  function toggleDay(day) {
    setForm((f) => {
      const days = f.days_of_week.includes(day)
        ? f.days_of_week.filter((d) => d !== day)
        : [...f.days_of_week, day].sort();
      return { ...f, days_of_week: days };
    });
  }

  if (loading) {
    return <p className="text-slate-500">Loading schedules...</p>;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Schedules</h1>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg
                     hover:bg-blue-700 transition-colors"
        >
          {showForm ? 'Cancel' : '+ New Schedule'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-6 mb-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Title *</label>
              <input value={form.title} onChange={(e) => setForm({...form, title: e.target.value})}
                required className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Frequency *</label>
              <select value={form.frequency} onChange={(e) => setForm({...form, frequency: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea value={form.description} onChange={(e) => setForm({...form, description: e.target.value})}
              rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
          </div>

          {(form.frequency === 'DAILY' || form.frequency === 'WEEKLY') && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Days of Week</label>
              <div className="flex gap-2">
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
              <input type="date" value={form.start_date} onChange={(e) => setForm({...form, start_date: e.target.value})}
                required className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
            </div>
          )}

          {(form.frequency === 'MONTHLY' || form.frequency === 'YEARLY') && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Day of Month *</label>
                <input type="number" min="1" max="31" value={form.day_of_month}
                  onChange={(e) => setForm({...form, day_of_month: e.target.value})} required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
              </div>
              {form.frequency === 'YEARLY' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Month *</label>
                  <input type="number" min="1" max="12" value={form.month_of_year}
                    onChange={(e) => setForm({...form, month_of_year: e.target.value})} required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500" />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Department *</label>
              <select value={form.department_id} onChange={(e) => setForm({...form, department_id: e.target.value})}
                required className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                <option value="">Select...</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Assign to User</label>
              <select value={form.assigned_user_id} onChange={(e) => setForm({...form, assigned_user_id: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                <option value="">All in Dept</option>
                {users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Assign to Group</label>
              <select value={form.assigned_group_id} onChange={(e) => setForm({...form, assigned_group_id: e.target.value})}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500">
                <option value="">None</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors">
              Create Schedule
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Title</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Frequency</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Department</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Assigned To</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Status</th>
              <th className="text-right px-4 py-3 font-medium text-slate-600">Action</th>
            </tr>
          </thead>
          <tbody>
            {templates.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No schedules yet</td></tr>
            ) : templates.map((t) => (
              <tr key={t.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium text-slate-900">{t.title}</td>
                <td className="px-4 py-3 text-slate-600">
                  {t.frequency}
                  {t.days_of_week && t.days_of_week.length > 0 && (
                    <span className="ml-1 text-xs text-slate-400">
                      ({t.days_of_week.map((d) => DAYS[d]).join(', ')})
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-slate-600">{t.department_name}</td>
                <td className="px-4 py-3 text-slate-600">
                  {t.assigned_user_name || t.assigned_group_name || 'Entire Dept'}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-block px-2 py-0.5 text-xs font-medium rounded-full
                    ${t.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                    {t.is_active ? 'Active' : 'Paused'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => toggleActive(t.id, t.is_active)}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium">
                    {t.is_active ? 'Pause' : 'Resume'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
