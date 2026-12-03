import React, { useEffect, useState } from 'react';
import {
  Activity, BadgeCheck, BarChart3, ChevronRight, Crown, Eye, Fingerprint, Lock, LifeBuoy, type LucideIcon, Mail, MessageCircle, Moon, Package, ShieldCheck, Smartphone, Sparkles, StickyNote, Sun, UserCog
} from 'lucide-react';
import { fetchMyLoginApproval, fetchTwoDeviceSetting } from '../../services/api';
import { loadLock } from '../../utils/appLock';
import type { SettingsContext } from './types';
import type { RowDef } from './registry';

// The front of Settings: a "control deck". One panel shows how well the account is protected (a ring around the picture fills as protections are switched on), a switchboard of six
// keys shows the live state of the things people change most (a lit LED = on), and every group of settings is a module with its own glyph, name and count. Tapping a module opens
// that group's list. All of it only READS the same settings the pages below use; the Dark mode key is the one key that changes something itself.

/** how well this account is protected: login approval by email, the App lock on this phone, an email on the account (the same three as the Security checkup) */
export function useDeckState(ctx: SettingsContext) {
  const [approval, setApproval] = useState<boolean | null>(null);
  const [two, setTwo] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void fetchMyLoginApproval().then((r) => { if (live) setApproval(r ? !!r.enabled : null); }).catch(() => undefined);
    void fetchTwoDeviceSetting().then((v) => { if (live) setTwo(v); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const lockOn = !!loadLock(ctx.currentUser.id);
  const hasEmail = !!ctx.currentUser.email;
  const on = [approval === true, lockOn, hasEmail].filter(Boolean).length;
  return { approval, two, lockOn, hasEmail, on };
}

export const DeckHero: React.FC<{ ctx: SettingsContext; state: ReturnType<typeof useDeckState>; onOpen: () => void }> = ({ ctx, state, onOpen }) => {
  const u = ctx.currentUser;
  return (
    <button type="button" className="nst-deck-hero" onClick={onOpen} data-testid="settings-me">
      <img className="nst-deck-av" src={u.avatar || '/noob-logo-circle.png'} alt="" draggable={false} />
      <span className="nst-deck-who">
        <b>{u.displayName || u.username}</b>
        <small>@{u.username}</small>
        <span className="nst-meter" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i < state.on ? 'is-on' : ''} />)}</span>
        <span className="nst-deck-status">{state.on === 3 ? 'Fully protected' : `${state.on} of 3 protections on`}</span>
        <span className="nst-tags">
          {u.isVerified && <em className="nst-tag"><BadgeCheck />Verified</em>}
          {u.proTier && <em className="nst-tag nst-tag--pro"><Crown />Pro</em>}
          <em className="nst-tag">{u.accountType === 'private' ? <Lock /> : <Eye />}{u.accountType === 'private' ? 'Private' : 'Public'}</em>
        </span>
      </span>
      <ChevronRight className="nst-chev" />
    </button>
  );
};

/** a small caption above a group of bars: a mono label, a hairline and a count on the right */
export const DeckLabel: React.FC<{ text: string; note?: string }> = ({ text, note }) => (
  <div className="nst-cap"><span>{text}</span><i aria-hidden="true" />{note && <em>{note}</em>}</div>
);

export interface KeyDef { id: string; label: string; sub: string; icon: LucideIcon; on: boolean | null; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void }

export const KeyGrid: React.FC<{ keys: KeyDef[] }> = ({ keys }) => (
  <div className="nst-bars" role="group" aria-label="Quick switches">
    {keys.map((k) => (
      <button key={k.id} type="button" className={`nst-bar${k.on ? ' is-on' : ''}`} onClick={k.onClick} data-testid={`key-${k.id}`} aria-pressed={k.on === null ? undefined : k.on}>
        <span className="nst-bar-ico"><k.icon /></span>
        <span className="nst-bar-t"><b>{k.label}</b><small>{k.sub}</small></span>
        {k.id === 'dark'
          ? <span className="nst-switch" data-on={!!k.on} aria-hidden="true"><i /></span>
          : <span className="nst-bar-v"><i className="nst-led" aria-hidden="true" />{k.on === null ? '...' : k.on ? 'On' : 'Off'}</span>}
        {k.id !== 'dark' && <ChevronRight className="nst-chev" />}
      </button>
    ))}
  </div>
);

export const buildKeys = (ctx: SettingsContext, st: ReturnType<typeof useDeckState>, dark: boolean, flipDark: (e: React.MouseEvent<HTMLButtonElement>) => void, go: (p: string) => void, has: (p: string) => boolean): KeyDef[] => {
  const keys: KeyDef[] = [
    { id: 'dark', label: 'Dark mode', sub: dark ? 'Easy on the eyes' : 'The paper look', icon: dark ? Moon : Sun, on: dark, onClick: flipDark },
    { id: 'private', label: 'Private account', sub: 'Only people you approve see your posts', icon: Lock, on: ctx.currentUser.accountType === 'private', onClick: () => go('privacy') },
    { id: 'lock', label: 'App lock', sub: 'Face, finger or screen lock before NOOB opens', icon: Fingerprint, on: st.lockOn, onClick: () => go('app-lock') },
    { id: 'approval', label: 'Login approval', sub: 'An email asks "Is this you?" at new logins', icon: Mail, on: st.approval, onClick: () => go('account') },
    { id: 'two', label: '2 devices at once', sub: 'Stay logged in on two devices', icon: Smartphone, on: st.two, onClick: () => go('account') },
    { id: 'pro', label: 'NOOB Pro', sub: 'Your plan and what it includes', icon: Crown, on: !!ctx.currentUser.proTier, onClick: () => go('subscription-history') }
  ];
  return keys.filter((k) => k.id === 'dark' || k.id === 'two' || k.id === 'approval' || has(k.id === 'private' ? 'privacy' : k.id === 'lock' ? 'app-lock' : 'subscription-history'));
};

// the name, the glyph and the width of each group's module
const MODULES: Record<string, { name: string; icon: LucideIcon }> = {
  'Quick tools': { name: 'Tools', icon: StickyNote },
  'Your account': { name: 'Your account', icon: UserCog },
  'How you use NOOB': { name: 'How you use NOOB', icon: Activity },
  'Your insights and tools': { name: 'Insights', icon: BarChart3 },
  'Subscriptions': { name: 'Plans', icon: Crown },
  'Who can see your content': { name: 'Privacy', icon: Lock },
  'How others can interact with you': { name: 'Interactions', icon: MessageCircle },
  'What you see': { name: 'What you see', icon: Eye },
  'Your app and media': { name: 'App and media', icon: Smartphone },
  'Your orders and payments': { name: 'Orders', icon: Package },
  'More info and support': { name: 'Help and info', icon: LifeBuoy },
  'More from NOOB': { name: 'More from NOOB', icon: Sparkles },
  'Login': { name: 'Login and devices', icon: ShieldCheck }
};
export const moduleName = (section: string): string => MODULES[section]?.name || section;

export const Modules: React.FC<{ sections: Array<{ title: string; rows: RowDef[] }>; onOpen: (title: string) => void }> = ({ sections, onOpen }) => {
  const shown = sections.filter((s) => s.rows.length > 0);
  const list = [...shown.filter((s) => s.title !== 'Quick tools'), ...shown.filter((s) => s.title === 'Quick tools')];   // the account leads, the little tools come last
  return (
    <div className="nst-bars nst-bars--mods">
      {list.map((s, i) => {
        const m = MODULES[s.title] || { name: s.title, icon: ShieldCheck };
        return (
          <button key={s.title} type="button" className="nst-bar" onClick={() => onOpen(s.title)} data-testid={`module-${i}`} style={{ ['--i' as string]: Math.min(i, 12) } as React.CSSProperties}>
            <span className="nst-bar-ico"><m.icon /></span>
            <span className="nst-bar-t"><b>{m.name}</b><small>{s.rows.slice(0, 3).map((r) => r.label).join(', ')}</small></span>
            <span className="nst-bar-n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
            <span className="nst-bar-c">{s.rows.length}</span>
            <ChevronRight className="nst-chev" />
          </button>
        );
      })}
    </div>
  );
};
