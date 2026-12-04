// A poll that brings nothing new must not redraw anything: keep the old value, and React stops there.
export const same = (old, next) => (JSON.stringify(old) === JSON.stringify(next) ? old : next);
