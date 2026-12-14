import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { query } from './db.js';

const COOKIE_NAME = 'mis_token';
const SECRET = new TextEncoder().encode(process.env.JWT_SECRET);

export async function signToken(userId) {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('12h')
    .setIssuedAt()
    .sign(SECRET);
}

export async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload;
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload?.userId) return null;

  const res = await query(
    `SELECT u.id, u.emp_code, u.full_name, u.department_id, u.is_active,
            u.can_view_my_tasks, u.can_complete_tasks, u.can_view_all_tasks,
            u.can_reassign_tasks, u.can_view_all_depts, u.can_manage_schedules,
            u.can_manage_users, d.name as department_name
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.id = $1 AND u.is_active = true`,
    [payload.userId]
  );

  if (res.rows.length === 0) return null;

  const user = res.rows[0];

  const groupRes = await query(
    `SELECT g.id, g.name FROM groups g
     JOIN user_groups ug ON ug.group_id = g.id
     WHERE ug.user_id = $1`,
    [user.id]
  );
  user.groups = groupRes.rows;
  user.group_ids = groupRes.rows.map((g) => g.id);

  return user;
}

export function hasPermission(user, permission) {
  if (!user || !user.is_active) return false;
  return user[permission] === true;
}
