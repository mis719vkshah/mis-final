import { query } from './db.js';

export const MIN_PASSWORD_LENGTH = 6;

// Same sizes as the DB columns in scripts/schema.sql (and LIMITS in clientApi.js).
export const MAX = { title: 255, description: 5000, email: 255, fullName: 100, deptName: 100, comment: 2000, remarks: 1000 };

// Days a task stays open after it starts (1 = same day only).
export function daysToCompleteError(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' && typeof v !== 'string') return 'Days to complete must be a whole number';
  if (!/^\d{1,2}$/.test(String(v).trim()) || Number(v) < 1 || Number(v) > 60) return 'Days to complete must be between 1 and 60';
  return null;
}

export function templateTextError(title, description) {
  if (title.includes('\u0000') || (description && description.includes('\u0000'))) return 'Text contains an invalid character';
  if (title.length > MAX.title) {
    return `Task name is too long: ${title.length} characters. Maximum is ${MAX.title}.`;
  }
  if (description && description.length > MAX.description) {
    return `Description is too long: ${description.length} characters. Maximum is ${MAX.description}.`;
  }
  return null;
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Positive 32-bit integer id from a route param or body value, else null.
export function parseId(value) {
  const s = String(value ?? '').trim();
  if (!/^\d{1,10}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 2147483647 ? n : null;
}

export function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 255 && !email.includes('\u0000') && EMAIL_RE.test(email.trim());
}

// Real calendar date only: rejects 2026-02-31, 2026-13-01, etc. (Date.parse alone accepts Feb 31).
export function isValidDateStr(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function passwordError(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (password.length > 72) return 'Password must be at most 72 characters';
  return null;
}

// A user without can_view_all_depts may only act on their own department.
export function canActOnDept(user, deptId) {
  return user.can_view_all_depts === true || user.department_id === deptId;
}

// Can this user see (and so comment on) this task instance? Mirrors who sees it in My Tasks / All Tasks / Completed Log.
export function canSeeTask(user, task) {
  const ids = Array.isArray(task.assigned_user_ids) ? task.assigned_user_ids : [];
  if (ids.includes(user.id)) return true;
  if (ids.length === 0 && task.department_id === user.department_id && user.can_view_my_tasks) return true;
  if (!canActOnDept(user, task.department_id)) return false;
  if (user.can_view_all_tasks) return true;
  return user.can_view_completed_log === true && task.status === 'COMPLETED';
}

// Loads task instances by id and returns them only if every one is in a dept the user may touch.
export async function loadScopedTasks(user, ids) {
  const res = await query(
    'SELECT id, status, department_id, template_id FROM task_instances WHERE id = ANY($1::int[])',
    [ids]
  );
  if (res.rows.length !== ids.length) return { error: 'Task not found', status: 404 };
  if (res.rows.some((t) => !canActOnDept(user, t.department_id))) {
    return { error: 'Task belongs to another department', status: 403 };
  }
  return { tasks: res.rows };
}
