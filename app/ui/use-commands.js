'use client';

// /plugin and /mcp, which Homebot does itself: the terminal's screens for them do not exist here.
import { useState } from 'react';
import { homebotCommand, runHomebotCommand } from '../../lib/chat';

export function useCommands({ provider, cwd, onCustomize, onDone }) {
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  // null: not one of them, send it to the agent. Otherwise resolves to false when the text should go back in the box.
  function run(text, files) {
    setNotice(''); setError('');
    const command = !files.length && homebotCommand(text, provider, cwd);
    if (!command) return null;
    if (command.open) { onCustomize?.(command.open); return Promise.resolve(true); }
    if (command.error) { setError(command.error); return Promise.resolve(false); }
    setNotice('Working…');
    return runHomebotCommand(command, provider, cwd).then(
      (said) => { setNotice(said); onDone?.(); return true; },
      (e) => { setNotice(''); setError(e.message); return false; });
  }
  return { run, notice, error };
}
