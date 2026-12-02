// The sessions you have open, one tap apart. Closing a tab never ends its session.
export const addTab = (tabs, name) => (tabs.includes(name) ? tabs : [...tabs, name].slice(-12));

// next: the session to show afterwards ('' = none left)
export function closeTab(tabs, name, current) {
  const rest = tabs.filter((t) => t !== name);
  const next = name === current ? rest[Math.min(tabs.indexOf(name), rest.length - 1)] || '' : current;
  return { tabs: rest, next };
}
