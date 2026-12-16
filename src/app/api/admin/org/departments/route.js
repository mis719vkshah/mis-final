import { NextResponse } from 'next/server';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { MAX } from '@/lib/apiGuards.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const res = await query('SELECT * FROM departments ORDER BY name');
  return NextResponse.json({ departments: res.rows });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const body = await request.json().catch(() => ({}));
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name) return NextResponse.json({ error: 'Department name is required' }, { status: 400 });
  if (name.includes('\u0000')) return NextResponse.json({ error: 'Name contains an invalid character' }, { status: 400 });
  if (name.length > MAX.deptName) {
    return NextResponse.json({ error: `Department name is too long. Maximum is ${MAX.deptName} characters.` }, { status: 400 });
  }
  try {
    const res = await query('INSERT INTO departments (name) VALUES ($1) RETURNING *', [name]);
    return NextResponse.json(res.rows[0], { status: 201 });
  } catch (err) {
    if (err.code === '23505') {
      return NextResponse.json({ error: `Department "${name}" already exists` }, { status: 409 });
    }
    throw err;
  }
}
