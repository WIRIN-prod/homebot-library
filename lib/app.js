// The Android app: it puts window.HomebotNative on Homebot's pages (android/.../MainActivity.java).
export const native = () => (typeof window === 'undefined' ? null : window.HomebotNative || null);

export function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// latest: the build this server holds; installed: the running app's version, or null in a browser
export function appOffer(latest, installed) {
  if (!latest) return null;
  if (!installed) return 'Get the Android app';
  return newer(latest, installed) ? `Update app to ${latest}` : null;
}
