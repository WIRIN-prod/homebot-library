// Wheel batching, touch gestures and phone keyboards, from tmuxlab (public/js/term.js).

// Collects wheel and swipe lines for a moment, so one request carries them all. Negative = back in history.
export function scrollQueue(run) {
  let acc = 0, timer = null;
  return (lines) => {
    acc += lines;
    if (timer) return;
    timer = setTimeout(() => { const n = acc; acc = 0; timer = null; if (n) run(n); }, 60);
  };
}

const vibrate = (ms = 6) => navigator.vibrate?.(ms);

// Copy / Select line / Paste at the finger, after a long-press
function holdMenu(root, { term, copy, pasteClipboard }, x, y) {
  const screen = root.querySelector('.xterm-screen').getBoundingClientRect(), buf = term.buffer.active;
  const col = Math.floor((x - screen.left) / (screen.width / term.cols)), row = Math.floor((y - screen.top) / (screen.height / term.rows)) + buf.viewportY;
  const line = buf.getLine(row)?.translateToString(true) ?? '';
  if (line[col] && /\S/.test(line[col])) {
    let a = col, z = col;
    while (a > 0 && /\S/.test(line[a - 1])) a--;
    while (z < line.length - 1 && /\S/.test(line[z + 1])) z++;
    term.select(a, row, z - a + 1);
  }
  document.querySelector('.term-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'term-menu';
  menu.setAttribute('role', 'menu');
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', outside, true); };
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  const item = (label, run) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('role', 'menuitem');
    b.onclick = () => { close(); run(); };
    menu.append(b);
  };
  if (term.hasSelection()) {
    item('Copy', () => { copy(term.getSelection()); term.clearSelection(); });
    item('Select line', () => term.selectLines(row, row));
  }
  item('Paste', pasteClipboard);
  document.body.append(menu);
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y + 10, innerHeight - menu.offsetHeight - 8))}px`;
  document.addEventListener('pointerdown', outside, true);
}

// Termius-style gestures: swipe scrolls with momentum; pinch resizes the text; long-press then drag = arrow keys
// (further = faster, hold = repeat); long-press and let go = select the word and offer Copy/Paste; double-tap = Tab;
// three-finger tap = paste
export function touchScroll(root, ctx) {
  const { term, scroll, input, fit } = ctx;
  let y0 = null, acc = 0, pinch = null, samples = [], fling = 0;
  let hold = null, press = null, tapAt = 0, three = 0, downAt = 0, x0 = 0, ty0 = 0;
  root.addEventListener('contextmenu', (e) => { if (matchMedia('(pointer: coarse)').matches) e.preventDefault(); }); // a long-press is ours
  const stopHold = () => { clearTimeout(press); press = null; if (hold) { clearInterval(hold.tick); hold = null; } };
  ctx.stop = () => { stopHold(); cancelAnimationFrame(fling); document.querySelector('.term-menu')?.remove(); };
  const cell = () => term.options.fontSize * 1.3;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const move = (dy) => { // finger down = back in history
    acc += dy;
    const lines = Math.trunc(acc / cell());
    if (lines) { acc -= lines * cell(); scroll(-lines); }
  };
  // capture phase: we see the gesture even if xterm handles the touch itself
  const o = { passive: true, capture: true };
  root.addEventListener('touchstart', (e) => {
    cancelAnimationFrame(fling); stopHold();
    if (e.touches.length === 3) { three = performance.now(); y0 = null; pinch = null; return; }
    if (e.touches.length === 2) { pinch = { d: dist(e.touches), size: term.options.fontSize }; y0 = null; three = 0; }
    else if (e.touches.length === 1) {
      y0 = ty0 = e.touches[0].clientY; x0 = e.touches[0].clientX; acc = 0; downAt = performance.now(); samples = [[downAt, y0]];
      press = setTimeout(() => { // held still: from here the finger steers the cursor instead of scrolling
        press = null; y0 = null; vibrate();
        hold = { x: x0, y: ty0, cx: x0, cy: ty0, sent: false, last: 0 };
        hold.tick = setInterval(() => {
          const dx = hold.cx - hold.x, dy = hold.cy - hold.y, d = Math.hypot(dx, dy), now = performance.now();
          if (d < 16 || now - hold.last < (d < 48 ? 260 : d < 96 ? 100 : 35)) return; // three gears
          hold.last = now; hold.sent = true;
          const k = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'C' : 'D') : (dy > 0 ? 'B' : 'A');
          input(`\x1b${term.modes.applicationCursorKeysMode ? 'O' : '['}${k}`); vibrate(4);
        }, 30);
      }, 450);
    }
  }, o);
  root.addEventListener('touchmove', (e) => {
    if (hold) { hold.cx = e.touches[0].clientX; hold.cy = e.touches[0].clientY; return; }
    if (press && Math.hypot(e.touches[0].clientX - x0, e.touches[0].clientY - ty0) > 10) { clearTimeout(press); press = null; } // a drag, not a press
    if (pinch && e.touches.length === 2) {
      const n = Math.max(8, Math.min(28, Math.round(pinch.size * dist(e.touches) / pinch.d)));
      if (n !== term.options.fontSize) { term.options.fontSize = n; localStorage.setItem('homebot-term-font', n); fit(); }
      return;
    }
    if (y0 == null) return;
    const y = e.touches[0].clientY;
    move(y - y0); y0 = y;
    samples.push([performance.now(), y]); if (samples.length > 5) samples.shift();
  }, o);
  root.addEventListener('touchend', (e) => {
    if (three && performance.now() - three < 600) { three = 0; vibrate(); ctx.pasteClipboard(); return; }
    three = 0;
    if (hold) { const h = hold; stopHold(); if (!h.sent) setTimeout(() => holdMenu(root, ctx, h.cx, h.cy), 120); return; } // after the browser's own mouse events, which clear a selection
    if (press) { // a quick tap: two in a row send Tab
      stopHold(); const now = performance.now();
      if (now - downAt < 250 && !e.touches.length) { if (now - tapAt < 320) { tapAt = 0; input('\t'); vibrate(); } else tapAt = now; }
    }
    if (e.touches.length < 2) pinch = null;
    if (e.touches.length || y0 == null) return;
    y0 = null;
    // momentum, like native lists: keep going at the release speed, slowing down
    const [t0, ya] = samples[0], [t1, yb] = samples.at(-1);
    let v = t1 - t0 > 0 && performance.now() - t1 < 80 ? (yb - ya) / (t1 - t0) : 0; // px per ms
    if (Math.abs(v) < 0.3 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let last = performance.now();
    const step = (now) => {
      const dt = now - last; last = now;
      move(v * dt); v *= Math.pow(0.996, dt);
      if (Math.abs(v) > 0.05) fling = requestAnimationFrame(step);
    };
    fling = requestAnimationFrame(step);
  }, o);
}

// Android keyboards edit whole words (autocorrect, predictions), which xterm misreads: backspace could bring the
// deleted text back. So on touch screens we read what the keyboard did to the text box and send the difference:
// one DEL per removed character, then the new text. Real key presses (Enter, arrows, a hardware keyboard) still go to xterm.
const PAD = '  '; // keeps something in the box, so backspace on an "empty" line still reaches us
export function softKeyboard(root, send) {
  const ta = root.querySelector('textarea'); if (!ta) return;
  let prev = ta.value = PAD, composing = false;
  const reset = () => { ta.value = prev = PAD; };
  const mine = (e) => e.target === ta;
  root.addEventListener('keydown', (e) => { if (mine(e) && (e.keyCode === 229 || e.isComposing)) e.stopPropagation(); }, true);
  for (const ev of ['compositionstart', 'compositionupdate', 'compositionend']) {
    root.addEventListener(ev, (e) => {
      if (!mine(e)) return;
      e.stopPropagation(); composing = ev !== 'compositionend';
      if (!composing) setTimeout(() => { if (!composing && ta.value === prev && /\s$/.test(prev)) reset(); });
    }, true);
  }
  root.addEventListener('input', (e) => {
    if (!mine(e)) return;
    e.stopPropagation();
    const v = ta.value;
    let k = 0; while (k < v.length && k < prev.length && v[k] === prev[k]) k++;
    const out = '\x7f'.repeat(prev.length - k) + v.slice(k).replace(/\r?\n/g, '\r');
    prev = v;
    if (out) send(out);
    if (!composing && (v.length < PAD.length || /[\s]$/.test(v) || v.length > 200)) reset(); // between words: start fresh
  }, true);
  root.addEventListener('focusin', (e) => { if (mine(e) && !composing) reset(); }, true);
}
