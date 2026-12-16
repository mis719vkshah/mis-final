import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { query } from '@/lib/db.js';
import { signToken, setSessionCookie } from '@/lib/auth.js';
import { lockedMinutes, recordFailure, clearFailures } from '@/lib/rateLimit.js';

// Compared against when the email is unknown, so response time does not reveal which accounts exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = typeof body.email === 'string' && !body.email.includes('\u0000') ? body.email.trim().toLowerCase().slice(0, 255) : '';
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    const locked = lockedMinutes(email);
    if (locked > 0) {
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${locked} minute${locked === 1 ? '' : 's'}.` },
        { status: 429 }
      );
    }

    // Count the attempt BEFORE any await: check + count run with no gap, so parallel
    // requests cannot slip past the limit. A successful login clears the count.
    recordFailure(email);

    const res = await query('SELECT id, password_hash, is_active FROM users WHERE email = $1', [email]);
    const user = res.rows[0];

    const valid = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !valid) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    // Only tell a user their account is deactivated once they have proved the password.
    if (!user.is_active) {
      return NextResponse.json({ error: 'Account is deactivated. Contact your administrator.' }, { status: 403 });
    }

    clearFailures(email);
    const token = await signToken(user.id, user.password_hash);
    const response = NextResponse.json({ success: true });
    setSessionCookie(response, token);
    return response;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
