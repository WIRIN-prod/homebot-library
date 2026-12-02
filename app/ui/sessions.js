'use client';

import { useCallback, useEffect, useState } from 'react';
import { tmux } from '../../lib/terminal/api';

// The session list, polled while the page is visible. The last list stays on screen through an outage.
export function useSessions() {
  const [state, setState] = useState({ sessions: [], loaded: false, error: '' });
  const refresh = useCallback(async () => {
    try { const sessions = await tmux('/api/sessions'); setState({ sessions, loaded: true, error: '' }); }
    catch (e) { setState((old) => ({ ...old, error: e.message })); }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [refresh]);
  return { ...state, refresh };
}
