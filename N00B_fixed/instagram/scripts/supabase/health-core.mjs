// Pure logic of the health alert (no network): what is checked, how an answer is judged, and what the GitHub issue says.
export const ISSUE_TITLE = 'NOOB is not working';
export const REMIND_MS = 55 * 60 * 1000;   // while it stays broken, the issue gets a new comment at most once an hour (not every 15 minutes)

/** one probe = { id, label, url, init, judge(res, text) -> true | 'reason' } ; the list is built from the project's address and key */
export function buildProbes({ site, supabaseUrl, key }) {
  const sb = (p, init = {}) => ({ url: `${supabaseUrl}${p}`, init: { ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) } } });
  return [
    { id: 'website', label: 'The website (noobsocials.com)', url: `${site}/app-version.json?hc=${Date.now()}`, init: { headers: { 'Cache-Control': 'no-cache' } }, judge: (r, t) => {
      if (r.ok && /\{/.test(t)) return true;
      // GitHub's machines are cloud computers, and Cloudflare's bot protection sometimes answers them with a "prove you are human" page (403) instead of the
      // file. That answer comes from the running site's own front door, so the site is up: it is not counted as a failure.
      const cf = (r.headers.get('cf-mitigated') || '') + ' ' + (r.headers.get('server') || '');
      if ((r.status === 403 || r.status === 503) && (/challenge/i.test(cf) || (/cloudflare/i.test(cf) && /challenge|just a moment|cf-chl|attention required|error 1020|access denied/i.test(t)))) return true;
      return `HTTP ${r.status}${/cloudflare/i.test(cf) ? ' from Cloudflare' : ''} [${cf.trim()}] ${String(t).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)}`;
    } },
    { id: 'signin', label: 'Sign-in service', ...sb('/auth/v1/health'), judge: (r) => r.ok || `HTTP ${r.status}` },
    { id: 'database', label: 'Database', ...sb('/rest/v1/rpc/usage_probe', { method: 'POST', body: '{}' }), judge: (r, t) => { if (!r.ok) return `HTTP ${r.status}`; try { return Number.isFinite(Number(JSON.parse(t)?.db_bytes)) || 'unexpected answer'; } catch { return 'unexpected answer'; } } },
    { id: 'storage', label: 'File storage (photos, videos, uploads)', ...sb('/storage/v1/bucket'), judge: (r, t) => { if (!r.ok) return `HTTP ${r.status}`; try { return Array.isArray(JSON.parse(t)) || 'unexpected answer'; } catch { return 'unexpected answer'; } } }
  ];
}

/** run one probe with a time limit; never throws. `fetchImpl` is a parameter so tests can fake the network. */
export async function runProbe(p, fetchImpl = fetch, timeoutMs = 12000) {
  const t0 = Date.now();
  let timer;
  try {
    const ctl = new AbortController();
    timer = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetchImpl(p.url, { ...p.init, signal: ctl.signal, cache: 'no-store' });
    const text = await res.text().catch(() => '');
    const verdict = p.judge(res, text);
    const restricted = !res.ok && /restrict|quota|exceed|402/i.test(`${res.status} ${text}`);
    return { id: p.id, label: p.label, ok: verdict === true, detail: verdict === true ? `ok (${Date.now() - t0} ms)` : `${verdict}${restricted ? ' (looks like a usage limit)' : ''}`, ms: Date.now() - t0 };
  } catch (e) {
    return { id: p.id, label: p.label, ok: false, detail: e && e.name === 'AbortError' ? `no answer in ${Math.round(timeoutMs / 1000)} s` : `could not connect (${String((e && e.message) || e).slice(0, 80)})`, ms: Date.now() - t0 };
  } finally { if (timer) clearTimeout(timer); }
}

export const failing = (results) => results.filter((r) => !r.ok);

export function issueBody(results, when = new Date()) {
  const bad = failing(results);
  return `Checked ${when.toISOString().replace('T', ' ').slice(0, 16)} UTC, twice, a minute apart.\n\n${results.map((r) => `- ${r.ok ? 'OK ' : '**NOT WORKING**'} ${r.label}: ${r.detail}`).join('\n')}\n\n${bad.length} of ${results.length} parts are not answering. ${bad.some((r) => /usage limit/.test(r.detail)) ? 'One looks like a Supabase usage limit: open Supabase > Usage.' : 'Open the Supabase dashboard and Cloudflare to look; /status shows the same checks live.'}`;
}

export const recoveredBody = (results, when = new Date()) => `Everything answers again (checked ${when.toISOString().replace('T', ' ').slice(0, 16)} UTC): ${results.map((r) => r.label).join(', ')}. Closing this issue.`;

export const shouldRemind = (existingUpdatedAt, now = Date.now()) => !existingUpdatedAt || now - Date.parse(existingUpdatedAt) >= REMIND_MS;
