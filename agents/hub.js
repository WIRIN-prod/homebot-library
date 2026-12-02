// The live chats. Providers own the history; this only holds what is running or waiting for you.
import { fail } from './check.js';

const KEEP = 400; // items sent to a screen

export function createHub(providers, { idleMs = 600_000, cacheMs = 5000 } = {}) {
  const lists = new Map();
  const listed = (name) => {
    const hit = lists.get(name);
    if (hit && Date.now() - hit.at < cacheMs) return hit.value;
    const value = providers[name].list();
    lists.set(name, { at: Date.now(), value });
    value.catch(() => lists.delete(name));
    return value;
  };
  const live = new Map(), watchers = new Map(), done = new Set();
  let asks = 0;
  let known = () => undefined; // set by the workspace: the conversations that are open sessions
  const split = (key) => { const at = key.indexOf(':'); return [providers[key.slice(0, at)], key.slice(at + 1), key.slice(0, at)]; };
  const tell = (key, event) => { if (key) for (const fn of watchers.get(key) || []) fn(event); };
  const snapshot = (items, chat) => ({ type: 'snapshot', items: items.slice(-KEEP), asks: chat ? [...chat.asks.values()].map((a) => a.ask) : [], state: chat?.working ? 'working' : 'idle', mode: chat?.mode || 'ask' });
  const askList = (chat) => tell(chat.key, { type: 'asks', asks: [...chat.asks.values()].map((a) => a.ask) });

  async function info(key) {
    const [provider, id, name] = split(key);
    const pinned = provider && known(key);
    if (pinned) return { ...pinned, id, provider: name };
    const found = provider && (await provider.list()).find((c) => c.id === id);
    if (!found) throw fail(404, 'No such chat.');
    return { ...found, provider: name };
  }

  function settle(chat) {
    chat.working = false;
    for (const a of chat.asks.values()) a.resolve({ decision: 'deny' });
    chat.asks.clear();
  }

  // an idle conversation that is not an open session gives its process back; the next message resumes it
  function rest(chat) {
    clearTimeout(chat.timer);
    if (known(chat.key)) return;
    chat.timer = setTimeout(() => { if (!chat.working && !chat.asks.size && !known(chat.key)) { chat.session?.close(); live.delete(chat.key); } }, idleMs);
    chat.timer.unref?.();
  }

  function handlers(chat, identified) {
    return {
      emit(event) {
        if (event.type === 'id') {
          if (!chat.key) { chat.key = `${chat.provider}:${event.id}`; live.set(chat.key, chat); }
          identified?.(chat.key);
          return;
        }
        if (event.type === 'item') chat.items.set(event.item.id, { ...event.item });
        if (event.type === 'delta') { const it = chat.items.get(event.id); if (!it) return; it.text += event.text; }
        if (event.type === 'state') {
          const finished = chat.working && event.state === 'idle';
          chat.working = event.state === 'working';
          if (finished) { settle(chat); askList(chat); if (!watchers.get(chat.key)?.size) done.add(chat.key); rest(chat); }
        }
        if (event.type === 'closed') {
          chat.session = null;
          if (event.error) { const it = { id: `x${Date.now()}`, kind: 'note', text: event.error }; chat.items.set(it.id, it); tell(chat.key, { type: 'item', item: it }); }
          settle(chat); askList(chat); tell(chat.key, { type: 'state', state: 'idle' });
          identified?.(null, event.error);
          return;
        }
        chat.updated = Date.now();
        tell(chat.key, event);
      },
      ask(ask, signal) {
        return new Promise((resolve) => {
          const id = `ask${++asks}`;
          const answer = (reply) => { chat.asks.delete(id); resolve(reply); };
          chat.asks.set(id, { ask: { ...ask, id }, resolve: answer });
          signal?.addEventListener('abort', () => { answer({ decision: 'deny' }); askList(chat); }, { once: true });
          askList(chat);
        });
      },
    };
  }

  // resolves once the agent has said which conversation this is; `opened` once it can take a message
  function connect(chat, id) {
    let identified;
    const known = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(fail(502, 'The agent did not start.')), 60_000);
      timer.unref?.();
      identified = (key, error) => { clearTimeout(timer); if (key) resolve(key); else reject(fail(502, error || 'The agent did not start.')); };
    });
    known.catch(() => {});
    const opened = providers[chat.provider].open({ id, cwd: chat.cwd, mode: chat.mode, model: chat.model, ...handlers(chat, identified) })
      .then((session) => { chat.session = session; }, (e) => { identified(null, e.message); throw fail(502, e.message); });
    return { opened, known };
  }

  const blank = (provider, cwd, mode, model) => ({ key: '', provider, cwd, mode, model, items: new Map(), asks: new Map(), working: false, title: '', created: Date.now(), updated: Date.now(), session: null, timer: null });

  return {
    providers: Object.keys(providers),
    info,
    use(lookup) { known = lookup; },
    state(key) {
      const chat = live.get(key);
      if (!chat) return { state: done.has(key) ? 'done' : 'idle', line: '' };
      const asking = chat.asks.values().next().value?.ask;
      const last = [...chat.items.values()].findLast((i) => (i.kind === 'assistant' || i.kind === 'note') && i.text);
      return { state: asking ? 'needs' : chat.working ? 'working' : done.has(key) ? 'done' : 'idle', line: (asking?.questions?.[0]?.question || asking?.detail || last?.text.replace(/[*_`#>\[\]]+/g, '') || '').slice(0, 140) };
    },
    release(key) {
      const chat = live.get(key);
      if (!chat) return;
      clearTimeout(chat.timer);
      live.delete(key); done.delete(key);
      lists.clear(); // so a closed session shows up in history at once
      const working = chat.working;
      settle(chat); askList(chat);
      if (working) chat.session?.stop();
      chat.session?.close();
      tell(key, { type: 'state', state: 'idle' });
    },
    async list() {
      const chats = new Map(), errors = [];
      await Promise.all(Object.keys(providers).map(async (name) => {
        try { for (const c of await listed(name)) chats.set(`${name}:${c.id}`, { ...c, id: `${name}:${c.id}`, provider: name, state: done.has(`${name}:${c.id}`) ? 'done' : 'idle', line: '' }); }
        catch (e) { errors.push(`${name}: ${e.message}`); }
      }));
      for (const [key, chat] of live) {
        chats.set(key, { title: chat.title || [...chat.items.values()].find((i) => i.kind === 'user')?.text.slice(0, 80) || 'New chat', created: chat.created, ...chats.get(key), id: key, provider: chat.provider, cwd: chat.cwd, updated: chat.updated, ...this.state(key) });
      }
      // newest conversation first, by when it began: rows never move just because you opened one
      return { chats: [...chats.values()].sort((a, b) => b.created - a.created), errors };
    },
    async create({ provider, cwd, text, mode, model }) {
      const chat = blank(provider, cwd, mode, model);
      const { opened, known } = connect(chat);
      await opened;
      chat.session.send(text);
      return known;
    },
    async send(key, text, mode) {
      let chat = live.get(key);
      if (!chat) {
        const found = await info(key);
        const [provider, id] = split(key);
        chat = live.get(key) || blank(found.provider, found.cwd, mode || found.mode || 'ask', found.model);
        Object.assign(chat, { key, title: found.title, created: found.created });
        const history = await provider.history(id);
        if (live.has(key)) chat = live.get(key); // another message got here first: share its chat
        else {
          for (const it of history) chat.items.set(it.id, it);
          live.set(key, chat);
        }
      }
      if (chat.working || chat.asks.size) throw fail(409, 'It is still replying. Stop it first, or wait.');
      clearTimeout(chat.timer);
      if (mode && mode !== chat.mode) { chat.session?.close(); chat.session = null; chat.mode = mode; }
      chat.working = true; // claimed before any await, so two messages cannot both get through
      done.delete(key);
      try { if (!chat.session) await connect(chat, split(key)[1]).opened; }
      catch (e) { chat.working = false; throw e; }
      chat.session.send(text);
    },
    stop(key) {
      const chat = live.get(key);
      if (!chat) throw fail(404, 'Nothing is running in that chat.');
      for (const a of chat.asks.values()) a.resolve({ decision: 'deny' });
      askList(chat);
      chat.session?.stop();
    },
    answer(key, askId, reply) {
      const chat = live.get(key);
      const waiting = chat?.asks.get(askId);
      if (!waiting) throw fail(404, 'That question is no longer waiting.');
      waiting.resolve(reply);
      askList(chat);
    },
    // sends the current state, then every change; returns the way to stop
    async subscribe(key, fn) {
      const chat = live.get(key);
      let first;
      if (chat) first = snapshot([...chat.items.values()], chat);
      else {
        await info(key);
        const [provider, id] = split(key);
        const history = await provider.history(id);
        const now = live.get(key); // it may have started while we were reading
        first = snapshot(now ? [...now.items.values()] : history, now);
      }
      done.delete(key);
      if (!watchers.has(key)) watchers.set(key, new Set());
      fn(first);
      watchers.get(key).add(fn);
      return () => watchers.get(key)?.delete(fn);
    },
    close() {
      for (const chat of live.values()) { clearTimeout(chat.timer); chat.session?.close(); }
      live.clear();
      for (const p of Object.values(providers)) p.close?.();
    },
  };
}
