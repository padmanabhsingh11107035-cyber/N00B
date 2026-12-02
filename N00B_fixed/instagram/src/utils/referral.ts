// Invite rewards, the app side. A link like https://noobsocials.com/?ref=<username> is remembered on this device for 14 days; once the new account exists the app asks the server to give the
// reward (the server decides: new accounts only, once, never yourself, a cap per inviter; see supabase/migrations/20261203000002_invite_rewards.sql). Nothing is trusted here.

export const REF_KEY = 'noob_ref';
export const INVITE_REWARD_POINTS = 5000000;   // shown in the share message; the server's invite_reward_amount() is the real number
const KEEP_MS = 14 * 24 * 3600 * 1000;
const MAX_TRIES = 3;
const VALID = /^[A-Za-z0-9._]{1,30}$/;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const local = (): Store | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

/** the share link of a person: always NOOB's own address */
export const inviteLink = (origin: string, username: string): string => (VALID.test(username) ? `${origin}/?ref=${encodeURIComponent(username)}` : origin);

/** run once when the app opens: remembers ?ref=<name> (and removes it from the address bar, nothing else in the address changes) */
export function captureReferral(loc: Pick<Location, 'search' | 'pathname' | 'hash'> = window.location, store: Store | null = local(), replace: (url: string) => void = (u) => window.history.replaceState(null, '', u), now = Date.now()): string | null {
  const params = new URLSearchParams(loc.search || '');
  const ref = params.get('ref');
  if (ref === null) return null;
  params.delete('ref');
  const rest = params.toString();
  try { replace(`${loc.pathname}${rest ? `?${rest}` : ''}${loc.hash || ''}`); } catch { /* the address bar can stay as it is */ }
  if (!VALID.test(ref) || !store) return null;
  try { store.setItem(REF_KEY, JSON.stringify({ ref, at: now, tries: 0 })); } catch { return null; }
  return ref;
}

export interface Pending { ref: string; tries: number }
export function pendingReferral(store: Store | null = local(), now = Date.now()): Pending | null {
  if (!store) return null;
  try {
    const v = JSON.parse(store.getItem(REF_KEY) || 'null') as { ref?: string; at?: number; tries?: number } | null;
    if (!v || typeof v.ref !== 'string' || !VALID.test(v.ref) || typeof v.at !== 'number' || now - v.at > KEEP_MS) { store.removeItem(REF_KEY); return null; }
    if ((v.tries || 0) >= MAX_TRIES) { store.removeItem(REF_KEY); return null; }
    return { ref: v.ref, tries: v.tries || 0 };
  } catch { try { store.removeItem(REF_KEY); } catch { /* ignore */ } return null; }
}
export const clearReferral = (store: Store | null = local()): void => { try { store?.removeItem(REF_KEY); } catch { /* ignore */ } };
export function countTry(store: Store | null = local()): void {
  if (!store) return;
  try { const v = JSON.parse(store.getItem(REF_KEY) || 'null'); if (v) { v.tries = (v.tries || 0) + 1; store.setItem(REF_KEY, JSON.stringify(v)); } } catch { /* ignore */ }
}

/** asks the server once the person is logged in. A definite answer (rewarded or refused) clears the link; a network failure keeps it for up to 3 tries. */
export async function claimPendingReferral(ask: (ref: string) => Promise<{ ok: boolean; reason?: string } | null>, store: Store | null = local()): Promise<'none' | 'rewarded' | 'refused' | 'retry'> {
  const p = pendingReferral(store);
  if (!p) return 'none';
  const res = await ask(p.ref).catch(() => null);
  if (!res) { countTry(store); return 'retry'; }
  clearReferral(store);
  return res.ok ? 'rewarded' : 'refused';
}
