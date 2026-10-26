import { NextResponse } from 'next/server';
import { COOKIE_NAME, createSession, validPassword } from '../../../../lib/auth';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const { password } = await request.json();
    if (!validPassword(password)) return NextResponse.json({ error: 'That passphrase did not match.' }, { status: 401 });
    const session = createSession();
    const response = NextResponse.json({ ok: true });
    response.cookies.set(COOKIE_NAME, session.value, {
      httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: session.maxAge,
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'Could not sign in.' }, { status: 400 });
  }
}
