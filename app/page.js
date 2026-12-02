import { cookies } from 'next/headers';
import { COOKIE_NAME, isValidSession } from '../lib/auth';
import Reader from './reader';
import Login from './login';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const jar = await cookies();
  const signedIn = isValidSession(jar.get(COOKIE_NAME)?.value);
  return signedIn ? <Reader hostRoot={process.env.HOST_DOCS_ROOT || '/home/w1'} /> : <Login />;
}
