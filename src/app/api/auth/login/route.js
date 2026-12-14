import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { query } from '@/lib/db.js';
import { signToken } from '@/lib/auth.js';

const COOKIE_NAME = 'mis_token';

export async function POST(request) {
  try {
    const { emp_code, password } = await request.json();

    if (!emp_code || !password) {
      return NextResponse.json(
        { error: 'Employee code and password are required' },
        { status: 400 }
      );
    }

    const res = await query(
      'SELECT id, password_hash, is_active FROM users WHERE emp_code = $1',
      [emp_code.trim().toUpperCase()]
    );

    if (res.rows.length === 0) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }

    const user = res.rows[0];

    if (!user.is_active) {
      return NextResponse.json(
        { error: 'Account is deactivated. Contact your administrator.' },
        { status: 403 }
      );
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }

    const token = await signToken(user.id);

    const response = NextResponse.json({ success: true });
    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    });

    return response;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
