import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.js';
import { getClient } from '@/lib/db.js';
import { parseId, isValidDateStr, canActOnDept, MAX } from '@/lib/apiGuards.js';
import { isSuperAdmin } from '@/lib/permissions.js';
import { EDIT_NOTE_PREFIX } from '@/lib/taskSql.js';

const REASON_MAX = 500;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
// Remarks can be 1000 characters each; shorten them in the note so the whole note fits.
const clip = (v) => (v.length > 300 ? `${v.slice(0, 300)}…` : v);

// "YYYY-MM-DD HH:MM" for now in IST (same format as to_char(completed_at, 'YYYY-MM-DD HH24:MI')).
function istNowText() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Super admin only: correct a completed task's completion time, who completed it, and the remarks.
// The task stays completed; on time / late follows the new date. The old values and the reason
// are saved as a locked history note, so the change can always be traced.
export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!user) return bad('Not authenticated', 401);
  if (!isSuperAdmin(user)) return bad('Only the super admin can edit a completed task', 403);

  const id = parseId((await params).id);
  if (!id) return bad('Invalid task id');

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return bad('Invalid request');
  const { date, time } = body;
  if (!isValidDateStr(date)) return bad('Enter a valid completion date');
  if (typeof time !== 'string' || !TIME_RE.test(time)) return bad('Enter a valid completion time (HH:MM)');
  const completedBy = parseId(body.completedBy);
  if (!completedBy) return bad('Choose who completed the task');

  if (body.remarks != null && typeof body.remarks !== 'string') return bad('Remarks must be text');
  const remarks = (body.remarks || '').trim() || null;
  if (remarks && remarks.includes('\u0000')) return bad('Remarks contain an invalid character');
  if (remarks && remarks.length > MAX.remarks) return bad(`Remarks are too long: ${remarks.length} characters. Maximum is ${MAX.remarks}.`);

  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (reason.length < 3) return bad('Please write why this is being changed');
  if (reason.includes('\u0000')) return bad('Reason contains an invalid character');
  if (reason.length > REASON_MAX) return bad(`Reason is too long: ${reason.length} characters. Maximum is ${REASON_MAX}.`);

  const newAt = `${date} ${time}`;
  if (newAt > istNowText()) return bad('The completion time cannot be in the future');

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const cur = await client.query(
      `SELECT ti.id, ti.status, ti.department_id, ti.remarks, ti.completed_by,
              to_char(ti.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(ti.completed_at, 'YYYY-MM-DD HH24:MI') AS at_text, cu.full_name AS by_name
       FROM task_instances ti LEFT JOIN users cu ON cu.id = ti.completed_by
       WHERE ti.id = $1 FOR UPDATE OF ti`,
      [id]
    );
    const t = cur.rows[0];
    if (!t || !canActOnDept(user, t.department_id)) {
      await client.query('ROLLBACK');
      return bad('Task not found', 404);
    }
    if (t.status !== 'COMPLETED') {
      await client.query('ROLLBACK');
      return bad('This task is no longer completed (it may have been reopened). Refresh the list.', 409);
    }
    if (date < t.start_date) {
      await client.query('ROLLBACK');
      return bad(`The completion date cannot be before the task's first day (${t.start_date})`);
    }

    const who = await client.query('SELECT id, full_name, is_active FROM users WHERE id = $1', [completedBy]);
    const person = who.rows[0];
    if (!person || (!person.is_active && person.id !== t.completed_by)) {
      await client.query('ROLLBACK');
      return bad('Choose an active user as the person who completed it');
    }

    const changes = [];
    const atChanged = newAt !== t.at_text;
    if (atChanged) changes.push(`completed at ${t.at_text || 'unknown'} → ${newAt}`);
    if (person.id !== t.completed_by) changes.push(`completed by ${t.by_name || 'unknown'} → ${person.full_name}`);
    if ((t.remarks || null) !== remarks) changes.push(`remarks "${clip(t.remarks || '')}" → "${clip(remarks || '')}"`);
    if (changes.length === 0) {
      await client.query('ROLLBACK');
      return bad('Nothing was changed');
    }

    // Keep the stored seconds when the minute shown was not changed.
    await client.query(
      `UPDATE task_instances
       SET completed_at = CASE WHEN $5 THEN $2::timestamp ELSE completed_at END,
           completed_by = $3, remarks = $4
       WHERE id = $1 AND status = 'COMPLETED'`,
      [id, `${newAt}:00`, person.id, remarks, atChanged]
    );
    const note = `${EDIT_NOTE_PREFIX} ${reason} (${changes.join('; ')})`;
    await client.query(
      'INSERT INTO task_comments (task_instance_id, user_id, body, locked) VALUES ($1, $2, $3, true)',
      [id, user.id, note.slice(0, MAX.comment)]
    );
    await client.query('COMMIT');
    return NextResponse.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
