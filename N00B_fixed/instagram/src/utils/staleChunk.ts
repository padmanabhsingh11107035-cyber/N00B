// An app that has been open since before a new version was published asks for page files with the OLD names, and during the minute or two a new version is being spread
// around the world the new files may not be everywhere yet. The cure is always the same: load the new version. One reload is not always enough (the first one can land on a
// server that does not have the new files yet), so it is tried up to 4 times with growing waits (now, 4 s, 10 s, 20 s), then the "Reload NOOB" button is left to the person.
// All the places that notice a missing file (the crash screen, the lazy pages) share this one counter, so together they never reload more than that.
const KEY = 'noob.chunkTry';
const WAITS = [0, 4000, 10000, 20000];
const WINDOW_MS = 3 * 60 * 1000;

/** Asks for the app to be reloaded for the new version. `reload` is what reloads it (hardReload). Returns true when a reload was scheduled. */
export function scheduleStaleChunkReload(reload: () => void): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;   // offline: a reload would only show the browser's "no internet" page
  let n = 0, at = 0;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null') as { n?: number; at?: number } | null;
    if (saved && typeof saved.n === 'number' && typeof saved.at === 'number' && Date.now() - saved.at < WINDOW_MS) { n = saved.n; at = saved.at; }
  } catch { /* no storage: one try is still fine */ }
  if (n >= WAITS.length) return false;
  if (n > 0 && Date.now() - at < 2500) return false;   // a reload was just scheduled by another place for the same problem
  try { sessionStorage.setItem(KEY, JSON.stringify({ n: n + 1, at: Date.now() })); } catch { /* ignore */ }
  window.setTimeout(reload, WAITS[n]);
  return true;
}
