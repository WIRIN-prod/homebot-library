// Caddy asks here (forward_auth) before passing anything on to the terminal server.
import { NextResponse } from 'next/server';
import { requestIsAuthorized } from '../../../lib/auth';
import { terminalAccess } from '../../../lib/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const h = (name) => request.headers.get(name);
  const { status, error } = terminalAccess({
    signedIn: requestIsAuthorized(request), password: process.env.DOCS_PASSWORD,
    uri: h('x-forwarded-uri') || '', method: h('x-forwarded-method') || 'GET',
    origin: h('origin'), host: h('x-forwarded-host') ?? h('host'),
  });
  return error ? NextResponse.json({ error }, { status }) : new NextResponse(null, { status });
}
