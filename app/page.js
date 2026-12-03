import { cookies } from 'next/headers';
import { COOKIE_NAME, isValidSession } from '../lib/auth';
import Shell from './ui/shell';
import Login from './login';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const jar = await cookies();
  const signedIn = isValidSession(jar.get(COOKIE_NAME)?.value);
  return signedIn ? <Shell hostRoot={process.env.HOST_DOCS_ROOT || '/home/w1'} home={process.env.AGENT_HOME || ''} /> : <Login />;
}
