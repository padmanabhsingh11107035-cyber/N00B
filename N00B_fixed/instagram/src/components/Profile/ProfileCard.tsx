import React, { useEffect, useState } from 'react';
import { forceStripColour } from '../../utils/statusStrip';
import { ArrowLeft, Check, Link2, Pencil, QrCode, UserCircle2, UserPlus, UserCheck, Clock } from 'lucide-react';
import { User } from '../../types';
import { siteOrigin } from '../../utils/siteUrl';
import { ProfileQrModal } from './ProfileQrModal';
import './profileCard.css';

// What opens when a profile is tapped: the person's picture as a big circle over a blurred copy of itself, and four round buttons at the bottom (Follow / Share / Copy link / QR code).
// It fills the whole screen (above the bottom bar), one colour, no scroll.
interface Props {
  target: User;
  isOwn: boolean;
  following: boolean;
  requested: boolean;
  followsMe: boolean;
  onToggleFollow: () => void;
  onEdit: () => void;
  onBack?: () => void;
  onChat: () => void;
}

export const ProfileCard: React.FC<Props> = ({ target, isOwn, following, requested, followsMe, onToggleFollow, onEdit, onBack, onChat }) => {
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState(false);
  // the whole screen is this page: nothing behind it scrolls, and the strip behind the clock takes its colour
  useEffect(() => {
    const html = document.documentElement, body = document.body;
    const was = { h: html.style.overflow, b: body.style.overflow };
    html.style.overflow = 'hidden'; body.style.overflow = 'hidden';
    forceStripColour('#232427');
    return () => { html.style.overflow = was.h; body.style.overflow = was.b; forceStripColour(null); };
  }, []);
  const url = `${siteOrigin()}/?profile=${encodeURIComponent(target.username)}`;
  const pic = target.avatar || '/noob-logo-circle.png';

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); } catch { /* the phone may refuse: nothing else to do */ }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: `${target.displayName || target.username} on NOOB`, url }); return; }
    } catch { return; }
    void copy();
  };

  const first = isOwn
    ? { label: 'Edit profile', icon: <Pencil />, on: onEdit, state: '' }
    : following ? { label: 'Following', icon: <UserCheck />, on: onToggleFollow, state: 'is-on' }
      : requested ? { label: 'Requested', icon: <Clock />, on: onToggleFollow, state: 'is-on' }
        : { label: followsMe ? 'Follow back' : 'Follow', icon: <UserPlus />, on: onToggleFollow, state: '' };

  return (
    <div
      className="pc"
      data-testid="profile-pic-card"
    >
      <div className="pc-bg" aria-hidden="true" style={{ backgroundImage: `url("${pic}")` }} />
      {onBack && <button type="button" className="pc-back" onClick={onBack} aria-label="Back" data-testid="profile-card-back"><ArrowLeft /></button>}
      <div className="pc-pic" data-testid="profile-card-pic">
        <img src={pic} alt="" draggable={false} referrerPolicy="no-referrer" />
      </div>
      <div className="pc-acts">
        <button type="button" className={`pc-act ${first.state}`} onClick={first.on} data-testid="profile-card-follow"><i>{first.icon}</i><span>{first.label}</span></button>
        <button type="button" className="pc-act" onClick={() => void share()} data-testid="profile-card-sharebtn"><i><UserCircle2 /></i><span>Share</span></button>
        <button type="button" className={`pc-act ${copied ? 'is-on' : ''}`} onClick={() => void copy()} data-testid="profile-card-copy"><i>{copied ? <Check /> : <Link2 />}</i><span>{copied ? 'Copied' : 'Copy link'}</span></button>
        <button type="button" className="pc-act" onClick={() => setQr(true)} data-testid="profile-card-qr"><i><QrCode /></i><span>QR code</span></button>
      </div>
      {qr && <ProfileQrModal targetUser={target} onSendInChat={() => { setQr(false); onChat(); }} onClose={() => setQr(false)} />}
    </div>
  );
};
