'use client';

import { useState } from 'react';
import { Eye, EyeOff, FolderKanban } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';

export default function Login() {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not sign in.');
      window.location.reload();
    } catch (e) { setError(e.message); setBusy(false); }
  }

  return <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-muted p-6">
    <div className="flex items-center gap-2 font-medium">
      <div className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground"><FolderKanban className="size-4"/></div>
      Homebot
    </div>
    <Card className="w-full max-w-sm">
      <CardHeader className="text-center">
        <CardTitle>Welcome back</CardTitle>
        <CardDescription>Your files stay on your server. Sign in to continue.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={signIn}>
          <FieldGroup>
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor="password">Library passphrase</FieldLabel>
              <InputGroup>
                <InputGroupInput id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={error ? true : undefined} required autoFocus/>
                <InputGroupAddon align="inline-end">
                  <InputGroupButton size="icon-xs" aria-label={visible ? 'Hide passphrase' : 'Show passphrase'} onClick={() => setVisible((v) => !v)}>{visible ? <EyeOff/> : <Eye/>}</InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </Field>
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <Button type="submit" disabled={busy || !password}>{busy && <Spinner data-icon="inline-start"/>}{busy ? 'Opening…' : 'Sign in'}</Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  </main>;
}
