import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getCurrentUser, hasPermission } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { parseId, isValidEmail, passwordError, MAX } from '@/lib/apiGuards.js';
import { PERM_KEYS, DEFAULT_PERMS } from '@/lib/permissions.js';

export async function GET() {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const res = await query(
    `SELECT u.id, u.email, u.full_name, u.department_id, u.is_active,
            ${PERM_KEYS.map((k) => `u.${k}`).join(', ')}, d.name as department_name,
            u.created_at
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     ORDER BY u.full_name`
  );

  return NextResponse.json({ users: res.rows });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!hasPermission(user, 'can_manage_users')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { password, ...perms } = body;
  const email = String(body.email ?? '').trim().toLowerCase();
  const full_name = String(body.full_name ?? '').trim();

  if (!email || !full_name || !password) {
    return NextResponse.json({ error: 'Email, full name, and password are required' }, { status: 400 });
  }
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 });
  }
  if (full_name.includes('\u0000')) {
    return NextResponse.json({ error: 'Name contains an invalid character' }, { status: 400 });
  }
  if (full_name.length > MAX.fullName) {
    return NextResponse.json({ error: `Full name is too long. Maximum is ${MAX.fullName} characters.` }, { status: 400 });
  }
  const pwErr = passwordError(password);
  if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });

  let department_id = null;
  if (body.department_id !== null && body.department_id !== undefined && body.department_id !== '') {
    department_id = parseId(body.department_id);
    const dept = department_id ? await query('SELECT id FROM departments WHERE id = $1', [department_id]) : { rows: [] };
    if (dept.rows.length === 0) {
      return NextResponse.json({ error: 'Selected department does not exist' }, { status: 400 });
    }
  }

  const badFlag = Object.keys(perms).find((k) => k.startsWith('can_') && typeof perms[k] !== 'boolean');
  if (badFlag) {
    return NextResponse.json({ error: `${badFlag} must be true or false` }, { status: 400 });
  }

  const hash = await bcrypt.hash(password, 10);


  try {
    const res = await query(
      `INSERT INTO users (email, full_name, password_hash, department_id, ${PERM_KEYS.join(', ')})
       VALUES (${Array.from({ length: PERM_KEYS.length + 4 }, (_, i) => `$${i + 1}`).join(',')}) RETURNING id`,
      [
        email, full_name, hash,
        department_id,
        ...PERM_KEYS.map((f) => (typeof perms[f] === 'boolean' ? perms[f] : DEFAULT_PERMS[f])),
      ]
    );

    return NextResponse.json({ id: res.rows[0].id }, { status: 201 });
  } catch (err) {
    if (err.code === '23505') {
      return NextResponse.json({ error: 'Email already exists' }, { status: 409 });
    }
    throw err;
  }
}
