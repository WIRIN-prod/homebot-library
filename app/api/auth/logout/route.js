import { NextResponse } from 'next/server';
import { COOKIE_NAME } from '../../../../lib/auth';
import { sameOrigin } from '../../../../lib/guard';

export async function POST(request) {
  if (!sameOrigin(request.headers.get('origin'), request.headers.get('x-forwarded-host') ?? request.headers.get('host'))) {
    return NextResponse.json({ error: 'That request did not come from Homebot.' }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(COOKIE_NAME, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
