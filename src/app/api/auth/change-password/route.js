import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getCurrentUser, signToken, setSessionCookie } from '@/lib/auth.js';
import { query } from '@/lib/db.js';
import { passwordError } from '@/lib/apiGuards.js';

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const { currentPassword, newPassword } = await request.json().catch(() => ({}));

  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || !currentPassword || !newPassword) {
    return NextResponse.json({ error: 'Current and new password are required' }, { status: 400 });
  }
  const pwErr = passwordError(newPassword);
  if (pwErr) return NextResponse.json({ error: `New password: ${pwErr.toLowerCase()}` }, { status: 400 });
  if (newPassword === currentPassword) {
    return NextResponse.json({ error: 'New password must be different from the current one' }, { status: 400 });
  }

  const res = await query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  if (res.rows.length === 0) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const valid = await bcrypt.compare(currentPassword, res.rows[0].password_hash);
  if (!valid) {
    return NextResponse.json({ error: 'Current password is incorrect' }, { status: 403 });
  }

  const hash = await bcrypt.hash(newPassword, 10);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, user.id]);

  // Old sessions (other browsers) are now invalid; keep this one signed in with a fresh token.
  const response = NextResponse.json({ success: true });
  setSessionCookie(response, await signToken(user.id, hash));
  return response;
}
