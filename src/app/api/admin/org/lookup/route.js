import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth.js';
import { query } from '@/lib/db.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const [dRes, uRes, gRes] = await Promise.all([
    query('SELECT id, name FROM departments ORDER BY name'),
    query('SELECT id, full_name, department_id FROM users WHERE is_active = true ORDER BY full_name'),
    query('SELECT g.id, g.name, g.department_id, d.name as department_name FROM groups g JOIN departments d ON d.id = g.department_id ORDER BY g.name'),
  ]);

  return NextResponse.json({
    departments: dRes.rows,
    users: uRes.rows,
    groups: gRes.rows,
  });
}
