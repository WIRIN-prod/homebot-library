// A stand-in provider for tests and the test copy: no model, no cost. The words in a message pick what it does.
export function fakeProvider(name) {
  const chats = new Map();
  let n = 0;
  const off = new Set(); // MCP servers switched off
  const blank = (chatId, cwd) => ({ id: chatId, title: '', cwd, created: Date.now(), updated: Date.now(), items: new Map() });
  return {
    async list() { return [...chats.values()].map(({ items, ...c }) => c); },
    async usage() {
      if (name === 'codex') throw new Error('Sign in to Codex again: codex login --device-auth');
      return [{ label: '5 hours', used: 68, resets: Date.now() + 70 * 60_000 }, { label: 'Week', used: 85, resets: Date.now() + 3 * 86_400_000 }];
    },
    async catalog() {
      return { models: [{ value: '', label: 'Fake Large', efforts: ['low', 'high'] }, { value: 'fake-small', label: 'Fake Small', efforts: [] }],
        commands: [{ insert: '/shout ', name: '/shout', description: 'Say it loudly' }, { insert: '/review ', name: '/review', description: 'Look it over' }] };
    },
    async fork(id, before) {
      const from = chats.get(id), all = [...from.items.values()];
      const keep = before ? all.slice(0, all.findIndex((i) => i.id === before)) : all;
      if (!keep.length) return '';
      const copy = { ...blank(`${name}-fork-${++n}`, from.cwd), title: from.title, items: new Map(keep.map((i) => [i.id, i])) };
      chats.set(copy.id, copy);
      return copy.id;
    },
    async history(id) { return [...(chats.get(id)?.items.values() || [])]; },
    async open({ id, cwd, emit, ask }) {
      const chatId = id || `${name}-${Date.now().toString(36)}-${++n}`;
      const chat = chats.get(chatId) || blank(chatId, cwd);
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
        if (/exhaust/.test(text)) {
          if (/slowly/.test(text)) await new Promise((r) => setTimeout(r, 250));
          say('You have hit your session limit.');
          emit({ type: 'limit', resets: Date.now() + 3_600_000 });
          return emit({ type: 'state', state: 'idle' });
        }
        if (/many/.test(text)) {
          const step = (name, summary, status = 'ok') => item({ id: `t${++n}`, kind: 'tool', name, summary, files: [], status, output: `${name} output` });
          step('Read', `${chat.cwd}/README.md`); step('Grep', 'createHub'); step('Bash', 'npm test', 'error'); step('Edit', `${chat.cwd}/src/app.js`);
          say('## Found it\n\nThe check in `hub.js` ran **twice**:\n\n- one on open\n- one on [reload](README.md)\n\n```js\n// keep one\nconst open = async (id) => {\n  if (chats.has(id)) return chats.get(id);\n  return start(id, { retries: 3, name: "main" });\n};\n```');
        } else if (/think/.test(text)) { item({ id: `h${++n}`, kind: 'thinking', text: 'Weighing it up.' }); item({ id: `k${++n}`, kind: 'task', task: 'k', text: 'Watch the build', status: 'running', output: '' }); say('Thought about it.'); }
        else if (/run/.test(text)) {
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
        } else if (/links/.test(text)) say(`Done linking: \`nowhere.md\`, the folder \`${chat.cwd}/\` and https://example.com/docs`);
        else if (/edit/.test(text)) {
          item({ id: `t${++n}`, kind: 'tool', name: 'Edit', summary: `${chat.cwd}/note.md`, files: [`${chat.cwd}/note.md`], status: 'ok', output: '', diff: '- old line\n+ new line' });
          say('I **edited** [the note](note.md).\n\n![tracker](https://example.invalid/p.png)\n\n<img src=x onerror="window.__pwned=1">');
        } else say(`You said: ${text}`);
        emit({ type: 'state', state: 'idle' });
      };
      const finish = (text) => run(text).then(() => { if (!/wait/.test(text) && !stopped && /run|colour/.test(text)) emit({ type: 'state', state: 'idle' }); });
      emit({ type: 'id', id: chatId });
      return {
        async control(action, args) {
          if (action === 'context') return { used: 2000, max: 10000, percent: 20, parts: [{ name: 'Messages', tokens: 2000 }] };
          if (action === 'mcp') return [{ name: 'notes', status: off.has('notes') ? 'disabled' : 'connected', tools: 3, error: '', canControl: true }];
          if (action === 'mcpToggle') { if (args.enabled) off.delete(args.name); else off.add(args.name); return null; }
          if (action === 'mcpReconnect') return null;
          if (action === 'compact') { item({ id: `s${++n}`, kind: 'note', text: 'Conversation compacted' }); return null; }
          if (action === 'rewind') return { canRewind: true, filesChanged: [`${chat.cwd}/note.md`], insertions: 1, deletions: 1 };
          if (action === 'stopTask') { const t = [...chat.items.values()].find((i) => i.kind === 'task' && i.status === 'running'); if (t) item({ ...t, status: 'ok', output: 'stopped' }); return null; }
          throw Object.assign(new Error('That is not supported.'), { status: 400 });
        },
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
