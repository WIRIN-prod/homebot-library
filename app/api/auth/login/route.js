import { NextResponse } from 'next/server';
import { COOKIE_NAME, createSession, validPassword } from '../../../../lib/auth';
import { sameOrigin } from '../../../../lib/guard';
import { createLimiter } from '../../../../lib/ratelimit';

export const runtime = 'nodejs';
const limiter = createLimiter();

export async function POST(request) {
  try {
    if (!sameOrigin(request.headers.get('origin'), request.headers.get('x-forwarded-host') ?? request.headers.get('host'))) {
      return NextResponse.json({ error: 'That request did not come from Homebot.' }, { status: 403 });
    }
    const { password } = await request.json();
    // Caddy replaces any client-sent X-Forwarded-For, so the first entry is the real peer
    const who = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
    if (!limiter.allowed(who)) return NextResponse.json({ error: 'Too many attempts. Wait 15 minutes and try again.' }, { status: 429 });
    if (!validPassword(password)) {
      limiter.fail(who);
      await new Promise((done) => setTimeout(done, 500));
      return NextResponse.json({ error: 'That passphrase did not match.' }, { status: 401 });
    }
    limiter.succeed(who);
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
