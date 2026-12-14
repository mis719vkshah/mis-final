import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query, getClient } from '@/lib/db.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const res = await query(
    `SELECT u.id, u.emp_code, u.full_name, u.department_id, u.is_active,
            u.can_view_my_tasks, u.can_complete_tasks, u.can_view_all_tasks,
            u.can_reassign_tasks, u.can_view_all_depts, u.can_manage_schedules,
            u.can_manage_users, d.name as department_name,
            u.created_at
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     ORDER BY u.full_name`
  );

  for (const row of res.rows) {
    const gRes = await query(
      'SELECT group_id FROM user_groups WHERE user_id = $1',
      [row.id]
    );
    row.group_ids = gRes.rows.map((g) => g.group_id);
  }

  return NextResponse.json({ users: res.rows });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const { emp_code, full_name, password, department_id, group_ids, ...perms } = body;

  if (!emp_code || !full_name || !password) {
    return NextResponse.json({ error: 'emp_code, full_name, and password are required' }, { status: 400 });
  }

  const hash = await bcrypt.hash(password, 10);

  const permFlags = [
    'can_view_my_tasks', 'can_complete_tasks', 'can_view_all_tasks',
    'can_reassign_tasks', 'can_view_all_depts', 'can_manage_schedules', 'can_manage_users',
  ];

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const res = await client.query(
      `INSERT INTO users (emp_code, full_name, password_hash, department_id,
        can_view_my_tasks, can_complete_tasks, can_view_all_tasks,
        can_reassign_tasks, can_view_all_depts, can_manage_schedules, can_manage_users)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [
        emp_code.trim().toUpperCase(), full_name, hash,
        department_id || null,
        ...permFlags.map((f) => perms[f] ?? (f === 'can_view_my_tasks' || f === 'can_complete_tasks')),
      ]
    );

    const newId = res.rows[0].id;

    if (group_ids && group_ids.length > 0) {
      for (const gid of group_ids) {
        await client.query(
          'INSERT INTO user_groups (user_id, group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [newId, gid]
        );
      }
    }

    await client.query('COMMIT');
    return NextResponse.json({ id: newId }, { status: 201 });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') {
      return NextResponse.json({ error: 'Employee code already exists' }, { status: 409 });
    }
    throw err;
  } finally {
    client.release();
  }
}
