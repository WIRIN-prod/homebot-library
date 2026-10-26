'use client';

import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Fingerprint, FolderKanban, LockKeyhole, Sparkles } from 'lucide-react';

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

  return <main className="login-screen">
    <div className="login-glow login-glow-a"/><div className="login-glow login-glow-b"/>
    <section className="login-card">
      <div className="login-brand"><span className="brand-mark"><FolderKanban size={21}/></span><span>homebot<span className="brand-light"> / library</span></span></div>
      <div className="login-art" aria-hidden="true"><div className="art-window"><div className="art-dots"><i/><i/><i/></div><div className="art-line art-line-long"/><div className="art-line art-line-mid"/><div className="art-code"><b/><b/><b/><b/></div><div className="art-note"><span>✦</span><div><b>your files, in focus</b><small>markdown · code · ideas</small></div></div></div><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-star"><Sparkles size={17}/></div></div>
      <div className="login-copy"><div className="eyebrow"><Fingerprint size={14}/> YOUR PRIVATE LIBRARY</div><h1>A little space<br/>to <em>think clearly.</em></h1><p>Your files stay on your server. Sign in to pick up where you left off.</p></div>
      <form onSubmit={signIn} className="login-form">
        <label htmlFor="password">Library passphrase</label>
        <div className="password-wrap"><LockKeyhole size={17}/><input id="password" type={visible?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your passphrase" required autoFocus/><button type="button" aria-label={visible?'Hide passphrase':'Show passphrase'} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
        {error&&<div className="form-error">{error}</div>}
        <button className="sign-in-button" type="submit" disabled={busy||!password}>{busy?'Opening your library…':<>Enter library <ArrowRight size={17}/></>}</button>
      </form>
      <div className="login-foot"><span className="privacy-dot"/> READ-ONLY ACCESS <span className="foot-sep">·</span> LOCAL FILES ONLY</div>
    </section>
  </main>;
}
