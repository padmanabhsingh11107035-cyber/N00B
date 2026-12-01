import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Home, Loader2, VenetianMask } from 'lucide-react';
import type { User } from '../../types';
import { fetchMyAnonFeed, type AnonMessage } from '../../services/api';
import { AnonCard, loadStats, useCanManagePolls } from '../Feed/HomeMix';
import '../Feed/home.css';
import './fun.css';

// "My anonymous posts" (/my-anonymous): the anonymous posts I wrote, newest first. Each one shows my own name on it, to me only - the public feed and everyone else's screen
// never get it. From here I can delete a whole post or a single picture.
export const MyAnonymousPage: React.FC<{ currentUser: User | null; onBack: () => void; onHome: () => void; onLogin?: () => void }> = ({ currentUser, onBack, onHome, onLogin }) => {
  const [items, setItems] = useState<AnonMessage[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const canManage = useCanManagePolls(!!currentUser);

  const load = useCallback(async (append: boolean) => {
    if (!currentUser) return;
    setBusy(true);
    try {
      const last = append ? items[items.length - 1] : undefined;
      const page = await fetchMyAnonFeed({ limit: 20, before: last ? { createdAt: last.createdAt, id: last.id } : undefined });
      setItems((cur) => (append ? [...cur, ...page.messages] : page.messages));
      setMore(page.hasMore);
      setState('ok');
      if (page.messages.length) loadStats('anon', page.messages.map((m) => m.id));
    } catch { setState('error'); } finally { setBusy(false); }
  }, [currentUser, items]);

  useEffect(() => { if (currentUser) void load(false); else setState('ok'); }, [currentUser?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fx-root fixed inset-0 edge-own z-[96] overflow-y-auto overscroll-contain hm-thought" data-fx="my-anonymous" data-noob-keep="1" role="region" aria-label="My anonymous posts" data-testid="my-anonymous-page">
      <div className="fx-bar">
        <div className="fx-wrap">
          <div className="fx-bar-row">
            <button type="button" onClick={onBack} aria-label="Go back" className="fx-ib"><ArrowLeft className="w-5 h-5" aria-hidden="true" /></button>
            <h1 className="fx-bar-title">My anonymous posts</h1>
            <button type="button" onClick={onHome} aria-label="Back to the Home page" title="Home" className="fx-ib"><Home className="w-5 h-5" aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      <div className="fx-wrap">
        <div className="fx-body" style={{ paddingTop: 16 }}>
          {!currentUser && (
            <div className="hm-card" style={{ margin: 0, textAlign: 'center' }}>
              <VenetianMask className="w-8 h-8 mx-auto" aria-hidden="true" style={{ opacity: .6 }} />
              <p className="hm-body" style={{ marginTop: 10 }}>Log in to see the anonymous posts you wrote.</p>
              {onLogin && <button type="button" onClick={onLogin} className="hm-vote">Log in</button>}
            </div>
          )}
          {currentUser && state === 'loading' && <p className="hm-note" role="status">Loading…</p>}
          {currentUser && state === 'error' && <p className="hm-note" role="alert">Could not load your posts. Please check your connection and try again.</p>}
          {currentUser && state === 'ok' && items.length === 0 && (
            <div className="hm-card" data-testid="my-anonymous-empty" style={{ margin: 0, textAlign: 'center' }}>
              <VenetianMask className="w-8 h-8 mx-auto" aria-hidden="true" style={{ opacity: .6 }} />
              <p className="hm-body" style={{ marginTop: 10 }}>You haven't posted anything anonymously yet. Anonymous thoughts and photos you share will be listed here, with your name on them for your eyes only.</p>
            </div>
          )}
          {currentUser && items.length > 0 && (
            <>
              <p className="hm-note" style={{ marginBottom: 8 }}>Only you can see that these are yours. To everyone else they stay anonymous.</p>
              <div style={{ margin: '0 -10px' }}>
                {items.map((m) => (
                  <AnonCard key={m.id} m={m} currentUser={currentUser} canManage={canManage} onRemoved={() => setItems((cur) => cur.filter((x) => x.id !== m.id))} />
                ))}
              </div>
              {more && <button type="button" onClick={() => void load(true)} disabled={busy} className="hm-vote" style={{ margin: '8px auto 24px', display: 'block' }}>{busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : 'Show more'}</button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default MyAnonymousPage;
