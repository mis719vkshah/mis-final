import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const res = await query(
    `SELECT g.*, d.name as department_name FROM groups g
     JOIN departments d ON d.id = g.department_id ORDER BY g.name`
  );
  return NextResponse.json({ groups: res.rows });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const { name, department_id } = await request.json();
  if (!name || !department_id) return NextResponse.json({ error: 'Name and department required' }, { status: 400 });
  const res = await query(
    'INSERT INTO groups (name, department_id) VALUES ($1, $2) RETURNING *',
    [name, department_id]
  );
  return NextResponse.json(res.rows[0], { status: 201 });
}
