import React, { useCallback, useEffect, useState } from 'react';
import { probeService, type ProbeResult } from '../../services/serviceHealth';

// /status: a plain page anyone can open (no login). It tests, right now and from your own device, whether the website and the sign-in / data service answer. It keeps no history
// and says so: it is a live check, not an uptime record.
type Level = 'checking' | 'ok' | 'slow' | 'limited' | 'down';
interface Row { id: string; name: string; hint: string; level: Level; detail: string }

const LABEL: Record<Level, string> = { checking: 'Checking...', ok: 'Working', slow: 'Slow', limited: 'Running with limits', down: 'Not answering' };

async function timed(url: string): Promise<{ ok: boolean; ms: number; text?: string }> {
  const t0 = performance.now();
  try {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(url, { cache: 'no-store', signal: ctl.signal });
    window.clearTimeout(timer);
    const text = res.ok ? await res.text() : undefined;
    return { ok: res.ok, ms: Math.round(performance.now() - t0), text };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - t0) };
  }
}

const StatusPage: React.FC = () => {
  const [rows, setRows] = useState<Row[]>([
    { id: 'site', name: 'Website', hint: 'noobsocials.com', level: 'checking', detail: '' },
    { id: 'data', name: 'Sign-in and data', hint: 'Accounts, posts, chats', level: 'checking', detail: '' }
  ]);
  const [version, setVersion] = useState('');
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    setRows((r) => r.map((x) => ({ ...x, level: 'checking' as Level, detail: '' })));
    const [site, data] = await Promise.all([timed('/app-version.json?s=' + Date.now()), probeService() as Promise<ProbeResult>]);
    let build = '';
    try { build = site.text ? String((JSON.parse(site.text) as { latestBuild?: number | string }).latestBuild ?? '') : ''; } catch { /* not json */ }
    setVersion(build);
    setRows([
      { id: 'site', name: 'Website', hint: 'noobsocials.com', level: !site.ok ? 'down' : site.ms > 2500 ? 'slow' : 'ok', detail: site.ok ? `Answered in ${site.ms} ms` : 'No answer from this device' },
      { id: 'data', name: 'Sign-in and data', hint: 'Accounts, posts, chats', level: data === 'up' ? 'ok' : data === 'restricted' ? 'limited' : 'down', detail: data === 'up' ? 'Answering' : data === 'restricted' ? 'Answering, but with a usage limit in place' : 'No answer from this device' }
    ]);
    setCheckedAt(new Date());
    setBusy(false);
  }, []);
  useEffect(() => { void run(); }, [run]);

  const checking = rows.some((r) => r.level === 'checking');
  const worst: Level = rows.some((r) => r.level === 'down') ? 'down' : rows.some((r) => r.level === 'limited') ? 'limited' : rows.some((r) => r.level === 'slow') ? 'slow' : 'ok';
  const headline = checking ? 'Checking NOOB...' : worst === 'ok' ? 'Everything is working' : worst === 'down' ? 'Something is not answering' : worst === 'limited' ? 'Working, with some limits' : 'Working, but slower than usual';

  return (
    <main className="nz-status" data-testid="status-page">
      <style>{`
        .nz-status{min-height:100vh;box-sizing:border-box;padding:28px 16px 48px;background:var(--page,#0a0a0a);color:var(--text,#f5f5fa);font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
        :root[data-theme="light"] .nz-status{--text:#15151f;--card:#fff;--line:rgba(20,20,40,.12);--mute:#6d6d82}
        .nz-status{--card:#141418;--line:rgba(255,255,255,.12);--mute:#9b9bb0}
        .nz-st-wrap{max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
        .nz-st-head{display:flex;align-items:center;gap:10px}.nz-st-head img{width:40px;height:40px;border-radius:12px}
        .nz-st-head b{font-size:20px;letter-spacing:-.02em}
        .nz-st-banner{display:flex;align-items:center;gap:12px;padding:16px;border-radius:20px;border:1px solid var(--line);background:var(--card);font-size:18px;font-weight:800}
        .nz-dot{width:12px;height:12px;border-radius:99px;flex:0 0 auto;background:#8a8a99}
        .nz-dot.ok{background:#2fbf71;box-shadow:0 0 0 4px rgba(47,191,113,.2)}.nz-dot.slow,.nz-dot.limited{background:#f0a020;box-shadow:0 0 0 4px rgba(240,160,32,.2)}.nz-dot.down{background:#e5484d;box-shadow:0 0 0 4px rgba(229,72,77,.2)}
        .nz-dot.checking{animation:nzp 1s ease-in-out infinite}@keyframes nzp{50%{opacity:.3}}
        .nz-st-list{border:1px solid var(--line);border-radius:20px;background:var(--card);overflow:hidden}
        .nz-st-row{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--line)}.nz-st-row:last-child{border-bottom:0}
        .nz-st-row div{flex:1;min-width:0}.nz-st-row b{display:block;font-size:15px}.nz-st-row span{display:block;font-size:12.5px;color:var(--mute)}
        .nz-st-row em{font-style:normal;font-size:13px;font-weight:700}
        .nz-st-btn{height:44px;border:0;border-radius:99px;background:linear-gradient(135deg,#7c5cff,#ff4d8d 60%,#ffae42);color:#fff;font-size:15px;font-weight:800;cursor:pointer}
        .nz-st-btn:disabled{opacity:.6}.nz-st-note{font-size:12.5px;line-height:1.55;color:var(--mute)}.nz-st-note a{color:inherit;text-decoration:underline}
      `}</style>
      <div className="nz-st-wrap">
        <div className="nz-st-head"><img src="/noob-logo-circle.png" alt="" width={40} height={40} /><b>NOOB status</b></div>
        <div className="nz-st-banner" role="status"><i className={`nz-dot ${checking ? 'checking' : worst}`} />{headline}</div>
        <div className="nz-st-list">
          {rows.map((r) => (
            <div className="nz-st-row" key={r.id} data-testid={`status-${r.id}`}>
              <i className={`nz-dot ${r.level}`} />
              <div><b>{r.name}</b><span>{r.detail || r.hint}</span></div>
              <em>{LABEL[r.level]}</em>
            </div>
          ))}
        </div>
        <button type="button" className="nz-st-btn" onClick={() => void run()} disabled={busy} data-testid="status-recheck">{busy ? 'Checking...' : 'Check again'}</button>
        <p className="nz-st-note">
          {checkedAt ? `Checked ${checkedAt.toLocaleTimeString()}. ` : ''}{version ? `Latest app build: ${version}. ` : ''}
          This is a live check made from your own device, right now. It does not keep a history, so it can not show past downtime. If something is wrong, use Customer Support in the app, or the <a href="/grievance">complaint form</a>. See also <a href="/trust">Trust and safety</a>.
        </p>
      </div>
    </main>
  );
};

export default StatusPage;
