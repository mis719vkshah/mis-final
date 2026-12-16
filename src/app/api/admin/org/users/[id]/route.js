import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { getISTDateString } from '@/lib/dates.js';
import { parseId, isValidEmail, passwordError, MAX } from '@/lib/apiGuards.js';
import { PERM_KEYS, SUPER_ADMIN_EMAIL } from '@/lib/permissions.js';

const SUPER_ADMIN = SUPER_ADMIN_EMAIL;
const PERM_FLAGS = PERM_KEYS;

export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const id = parseId((await params).id);
  if (!id) return NextResponse.json({ error: 'Invalid user id' }, { status: 400 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const targetRes = await query('SELECT id, email FROM users WHERE id = $1', [id]);
  if (targetRes.rows.length === 0) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }
  const isTargetAdmin = targetRes.rows[0].email === SUPER_ADMIN;
  if (isTargetAdmin && user.email !== SUPER_ADMIN) {
    return NextResponse.json({ error: 'Only the super admin can edit their own account' }, { status: 403 });
  }

  // Never let someone lock themselves (or the super admin) out.
  if (id === user.id || isTargetAdmin) {
    if (body.is_active === false) {
      return NextResponse.json({ error: 'You cannot deactivate this account' }, { status: 400 });
    }
    if (isTargetAdmin && PERM_FLAGS.some((f) => body[f] === false)) {
      return NextResponse.json({ error: 'The super admin keeps every permission' }, { status: 400 });
    }
    if (body.can_manage_users === false) {
      return NextResponse.json({ error: 'You cannot remove user-management rights from this account' }, { status: 400 });
    }
    if (isTargetAdmin && 'email' in body && String(body.email).trim().toLowerCase() !== SUPER_ADMIN) {
      return NextResponse.json({ error: 'The super admin email cannot be changed' }, { status: 400 });
    }
  }

  const fields = [];
  const values = [];
  const set = (col, val) => { values.push(val); fields.push(`${col} = $${values.length}`); };

  if ('email' in body) {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!isValidEmail(email)) return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 });
    set('email', email);
  }
  if ('full_name' in body) {
    const name = String(body.full_name ?? '').trim();
    if (!name) return NextResponse.json({ error: 'Full name is required' }, { status: 400 });
    if (name.includes('\u0000')) return NextResponse.json({ error: 'Name contains an invalid character' }, { status: 400 });
    if (name.length > MAX.fullName) {
      return NextResponse.json({ error: `Full name is too long. Maximum is ${MAX.fullName} characters.` }, { status: 400 });
    }
    set('full_name', name);
  }
  if ('department_id' in body) {
    if (body.department_id === null || body.department_id === '') {
      set('department_id', null);
    } else {
      const deptId = parseId(body.department_id);
      const dept = deptId ? await query('SELECT id FROM departments WHERE id = $1', [deptId]) : { rows: [] };
      if (dept.rows.length === 0) return NextResponse.json({ error: 'Selected department does not exist' }, { status: 400 });
      set('department_id', deptId);
    }
  }
  if ('is_active' in body) {
    if (typeof body.is_active !== 'boolean') return NextResponse.json({ error: 'is_active must be true or false' }, { status: 400 });
    set('is_active', body.is_active);
  }
  for (const flag of PERM_FLAGS) {
    if (flag in body) {
      if (typeof body[flag] !== 'boolean') return NextResponse.json({ error: `${flag} must be true or false` }, { status: 400 });
      set(flag, body[flag]);
    }
  }
  if (body.password) {
    if (user.email !== SUPER_ADMIN) {
      return NextResponse.json({ error: 'Only super admin can reset passwords' }, { status: 403 });
    }
    const pwErr = passwordError(body.password);
    if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });
    set('password_hash', await bcrypt.hash(body.password, 10));
  }

  if (fields.length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
  }

  // Deactivating: refuse if they are the only assignee of an active schedule; otherwise drop them from shared ones.
  if (body.is_active === false) {
    // Paused schedules count too: emptying their list would make them dept-wide when resumed.
    const sole = await query(
      `SELECT title, is_active FROM task_templates
       WHERE assigned_user_ids = ARRAY[$1]::int[] ORDER BY title LIMIT 10`,
      [id]
    );
    if (sole.rows.length > 0) {
      const titles = sole.rows.map((r) => `"${r.title}"${r.is_active ? '' : ' (paused)'}`).join(', ');
      return NextResponse.json(
        { error: `Reassign these schedules first: this person is their only assignee: ${titles}` },
        { status: 409 }
      );
    }
    const soloTasks = await query(
      `SELECT COUNT(*)::int AS n FROM task_instances
       WHERE assigned_user_ids = ARRAY[$1]::int[] AND status IN ('PENDING', 'IN_PROGRESS', 'OVERDUE')`,
      [id]
    );
    if (soloTasks.rows[0].n > 0) {
      return NextResponse.json(
        { error: `Reassign this person's ${soloTasks.rows[0].n} open task(s) first (All Tasks List page): nobody else would see them.` },
        { status: 409 }
      );
    }
    await query(
      `UPDATE task_templates SET assigned_user_ids = array_remove(assigned_user_ids, $1)
       WHERE $1 = ANY(assigned_user_ids)`,
      [id]
    );
    await query(
      `UPDATE task_instances SET assigned_user_ids = array_remove(assigned_user_ids, $1)
       WHERE $1 = ANY(assigned_user_ids) AND due_date >= $2
         AND status IN ('PENDING', 'IN_PROGRESS', 'SKIPPED') AND cardinality(assigned_user_ids) > 1`,
      [id, getISTDateString()]
    );
  }

  values.push(id);
  try {
    await query(`UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length}`, values);
  } catch (err) {
    if (err.code === '23505') return NextResponse.json({ error: 'Email already exists' }, { status: 409 });
    throw err;
  }

  return NextResponse.json({ success: true });
}
