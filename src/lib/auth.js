import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { createHash } from 'node:crypto';
import { query } from './db.js';
import { PERM_KEYS } from './permissions.js';

const PERM_COLS = PERM_KEYS.map((k) => `u.${k}`).join(', ');

const COOKIE_NAME = 'mis_token';
const SESSION_DAYS = 7;
const SECRET = new TextEncoder().encode(process.env.JWT_SECRET);

// Short fingerprint of the password hash, stored in the token. When the password changes
// (by the user or an admin reset), every older session stops working.
function passwordVersion(passwordHash) {
  return createHash('sha256').update(String(passwordHash)).digest('hex').slice(0, 16);
}

export async function signToken(userId, passwordHash) {
  return new SignJWT({ userId, pv: passwordVersion(passwordHash) })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime(`${SESSION_DAYS}d`)
    .setIssuedAt()
    .sign(SECRET);
}

export function setSessionCookie(response, token) {
  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: false, // LAN over plain HTTP; set true if the app is ever served over HTTPS
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * SESSION_DAYS,
  });
}

export async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, SECRET, { algorithms: ['HS256'] });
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
  if (!payload?.userId || !payload.pv) return null;

  const res = await query(
    `SELECT u.id, u.email, u.full_name, u.department_id, u.is_active, u.password_hash,
            ${PERM_COLS}, d.name as department_name
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.id = $1 AND u.is_active = true`,
    [payload.userId]
  );

  if (res.rows.length === 0) return null;

  const { password_hash, ...user } = res.rows[0];
  if (passwordVersion(password_hash) !== payload.pv) return null; // password changed since login
  return user;
}

export function hasPermission(user, permission) {
  if (!user || !user.is_active) return false;
  return user[permission] === true;
}
