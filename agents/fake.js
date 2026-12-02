// A stand-in provider for tests and the test copy: no model, no cost. The words in a message pick what it does.
export function fakeProvider(name) {
  const chats = new Map();
  let n = 0;
  return {
    async list() { return [...chats.values()].map(({ items, ...c }) => c); },
    async history(id) { return [...(chats.get(id)?.items.values() || [])]; },
    async open({ id, cwd, emit, ask }) {
      const chatId = id || `${name}-${Date.now().toString(36)}-${++n}`;
      const chat = chats.get(chatId) || { id: chatId, title: '', cwd, created: Date.now(), updated: Date.now(), items: new Map() };
      chats.set(chatId, chat);
      let stopped = false, abort = new AbortController();
      const item = (it) => { chat.items.set(it.id, it); emit({ type: 'item', item: { ...it } }); };
      const say = (text) => {
        const key = `a${++n}`;
        item({ id: key, kind: 'assistant', text: '' });
        chat.items.get(key).text = text;
        for (const part of text.match(/[\s\S]{1,8}/g)) emit({ type: 'delta', id: key, text: part });
      };
      const run = async (text) => {
        if (/wait/.test(text)) return;
        if (/run/.test(text)) {
          const tool = { id: `t${++n}`, kind: 'tool', name: 'Bash', summary: 'npm test', files: [], status: 'running', output: '' };
          item(tool);
          const { decision } = await ask({ kind: 'permission', title: 'Allow Bash?', detail: 'npm test', canAlways: true }, abort.signal);
          if (stopped) return;
          item({ ...tool, status: decision === 'deny' ? 'error' : 'ok', output: decision === 'deny' ? 'denied' : '8 passed' });
          say(decision === 'deny' ? 'Okay, I did not run it.' : 'All done.');
        } else if (/colour/.test(text)) {
          const reply = await ask({ kind: 'question', title: `${name} has a question`, questions: [{ key: 'q', header: 'Colour', question: 'Red or blue?', multiSelect: false, options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cool' }] }] }, abort.signal);
          if (stopped) return;
          say(`You chose ${reply.answers?.q?.[0] || 'nothing'}.`);
        } else if (/edit/.test(text)) {
          item({ id: `t${++n}`, kind: 'tool', name: 'Edit', summary: `${chat.cwd}/note.md`, files: [`${chat.cwd}/note.md`], status: 'ok', output: '' });
          say('I **edited** [the note](note.md).\n\n![tracker](https://example.invalid/p.png)\n\n<img src=x onerror="window.__pwned=1">');
        } else say(`You said: ${text}`);
        emit({ type: 'state', state: 'idle' });
      };
      const finish = (text) => run(text).then(() => { if (!/wait/.test(text) && !stopped && /run|colour/.test(text)) emit({ type: 'state', state: 'idle' }); });
      emit({ type: 'id', id: chatId });
      return {
        send(text) {
          stopped = false; abort = new AbortController();
          chat.title ||= text.slice(0, 60); chat.updated = Date.now();
          item({ id: `u${++n}`, kind: 'user', text });
          emit({ type: 'state', state: 'working' });
          setTimeout(() => finish(text), 30);
        },
        stop() { stopped = true; abort.abort(); item({ id: `s${++n}`, kind: 'note', text: 'Stopped' }); emit({ type: 'state', state: 'idle' }); },
        close() { stopped = true; abort.abort(); },
      };
    },
  };
}
