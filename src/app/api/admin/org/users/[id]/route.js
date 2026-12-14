import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query, getClient } from '@/lib/db.js';

export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id } = await params;
  const body = await request.json();

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const fields = [];
    const values = [];
    let idx = 1;

    const allowed = [
      'full_name', 'department_id', 'is_active',
      'can_view_my_tasks', 'can_complete_tasks', 'can_view_all_tasks',
      'can_reassign_tasks', 'can_view_all_depts', 'can_manage_schedules', 'can_manage_users',
    ];

    for (const key of allowed) {
      if (key in body) {
        fields.push(`${key} = $${idx}`);
        values.push(body[key]);
        idx++;
      }
    }

    if (body.password) {
      fields.push(`password_hash = $${idx}`);
      values.push(await bcrypt.hash(body.password, 10));
      idx++;
    }

    if (fields.length > 0) {
      values.push(id);
      await client.query(`UPDATE users SET ${fields.join(', ')} WHERE id = $${idx}`, values);
    }

    if ('group_ids' in body) {
      await client.query('DELETE FROM user_groups WHERE user_id = $1', [id]);
      for (const gid of (body.group_ids || [])) {
        await client.query(
          'INSERT INTO user_groups (user_id, group_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [id, gid]
        );
      }
    }

    await client.query('COMMIT');
    return NextResponse.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
