// Sign-in attempt limits. shortcut: counts live in memory and reset when the container restarts; persist them if that matters.
export function createLimiter({ perKey = 5, total = 50, windowMs = 900_000, now = Date.now } = {}) {
  const fails = new Map(); // key -> failure times
  const recent = (key) => {
    const list = (fails.get(key) || []).filter((t) => now() - t < windowMs);
    if (list.length) fails.set(key, list); else fails.delete(key);
    return list;
  };
  return {
    allowed: (key) => recent(key).length < perKey && [...fails.keys()].reduce((n, k) => n + recent(k).length, 0) < total,
    fail: (key) => { fails.set(key, [...recent(key), now()]); },
    succeed: (key) => { fails.delete(key); },
  };
}
