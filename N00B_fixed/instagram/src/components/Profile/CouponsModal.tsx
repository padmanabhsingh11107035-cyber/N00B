import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Check, Ticket, Plus, X, Trash2, BadgeCheck } from 'lucide-react';
import { User } from '../../types';
import { can } from '../../adminAccess';
import { Coupon, fetchMyCoupons, createCoupon, deleteCoupon, redeemCouponCode } from '../../services/api';

interface CouponsModalProps {
  currentUser: User;
  onClose: () => void;
  allUsers?: User[];
}

// may create and delete coupons: the main admin, or an admin who was given the "manage coupons" permission
const isMasterAdmin = (user: User) => can(user, 'manage_coupons');

export const CouponsModal: React.FC<CouponsModalProps> = ({ currentUser, onClose, allUsers = [] }) => {
  const admin = isMasterAdmin(currentUser);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [applyMsg, setApplyMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchMyCoupons();
      setCoupons(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyCode = async () => {
    if (!codeInput.trim()) return;
    const res = await redeemCouponCode(codeInput.trim());
    if (res.success && res.coupon) {
      setApplyMsg({ type: 'success', text: `"${res.coupon.title}" is ready to use below!` });
      setCodeInput('');
      load();
    } else {
      setApplyMsg({ type: 'error', text: res.error || 'Invalid coupon code.' });
    }
  };

  const handleCopy = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
    } catch (e) {}
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((c) => (c === code ? null : c)), 1500);
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black flex flex-col animate-in fade-in duration-200" data-testid="coupons-page">
      {/* Header: back arrow, centred title, one hairline (the Instagram top bar) */}
      <div className="relative flex items-center justify-center h-12 border-b border-zinc-800 shrink-0 pt-[env(safe-area-inset-top)] box-content">
        <button onClick={onClose} aria-label="Back" className="absolute left-2 top-1/2 -translate-y-1/2 mt-[calc(env(safe-area-inset-top)/2)] p-2 rounded-full active:bg-white/10 text-white cursor-pointer">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="text-base font-bold text-white">Coupons</h1>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl w-full mx-auto px-4 py-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {/* Add a code */}
          <p className="text-sm font-bold text-white">Have a code?</p>
          <p className="text-xs text-zinc-400 mt-0.5">Type it here to add the coupon to your list.</p>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                setApplyMsg(null);
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') handleApplyCode(); }}
              placeholder="Coupon code"
              autoCapitalize="characters"
              className="flex-1 min-w-0 w-0 h-11 rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
            />
            <button
              onClick={handleApplyCode}
              disabled={!codeInput.trim()}
              className="shrink-0 h-11 px-5 rounded-xl bg-[#0095f6] text-white text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition"
            >
              Apply
            </button>
          </div>
          {applyMsg && (
            <p className={`text-xs mt-2 ${applyMsg.type === 'success' ? 'text-emerald-400' : 'text-rose-400'}`}>
              {applyMsg.text}
            </p>
          )}

          {admin && (
            <button
              onClick={() => setShowCreate(true)}
              className="w-full mt-4 h-11 rounded-xl bg-zinc-900 border border-zinc-800 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer active:bg-zinc-800 transition-colors"
            >
              <Plus className="w-4 h-4" /> Create new coupon
            </button>
          )}

          <div className="mt-7 flex items-baseline justify-between">
            <h2 className="text-base font-bold text-white">Your offers</h2>
            {!loading && coupons.length > 0 && <span className="text-xs text-zinc-500">{coupons.length}</span>}
          </div>

          {loading ? (
            <div className="mt-3 space-y-3" aria-label="Loading coupons">
              {[0, 1].map((i) => <div key={i} className="h-[76px] rounded-2xl bg-zinc-900 animate-pulse" />)}
            </div>
          ) : coupons.length === 0 ? (
            <div className="flex flex-col items-center text-center py-14 gap-3">
              <div className="w-16 h-16 rounded-full p-[2px] bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]">
                <div className="w-full h-full rounded-full bg-black flex items-center justify-center"><Ticket className="w-7 h-7 text-white" /></div>
              </div>
              <p className="text-base font-bold text-white">No coupons yet</p>
              <p className="text-sm text-zinc-400 max-w-[260px]">Coupons issued by NOOB show up here as soon as you get them.</p>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {coupons.map((c) => (
                <CouponCard
                  key={c.id}
                  coupon={c}
                  expanded={expandedId === c.id}
                  onToggle={() => setExpandedId((id) => (id === c.id ? null : c.id))}
                  onCopy={() => handleCopy(c.code)}
                  copied={copiedCode === c.code}
                  isAdmin={admin}
                  onDelete={async () => {
                    await deleteCoupon(c.id);
                    load();
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <CreateCouponModal
          allUsers={allUsers}
          currentUserId={currentUser.id}
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            load();
          }}
        />
      )}
    </div>
  );
};

const CouponCard: React.FC<{
  coupon: Coupon;
  expanded: boolean;
  onToggle: () => void;
  onCopy: () => void;
  copied: boolean;
  isAdmin: boolean;
  onDelete: () => void;
}> = ({ coupon, expanded, onToggle, onCopy, copied, isAdmin, onDelete }) => {
  const isVerification = coupon.type === 'verification';

  return (
    <div className="rounded-2xl bg-zinc-900 border border-zinc-800 overflow-hidden" data-testid="coupon-card">
      <div className="p-3.5 flex items-center gap-3">
        <div className={`w-12 h-12 rounded-full p-[2px] shrink-0 ${isVerification ? 'bg-[#0095f6]' : 'bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]'}`}>
          <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center text-[13px] font-extrabold text-white">
            {isVerification ? <BadgeCheck className="w-5 h-5 text-[#0095f6]" /> : `${coupon.discountPercent}%`}
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-bold text-white truncate">{coupon.title}</h3>
          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
            {coupon.usedByMe ? (
              <span className="text-xs text-zinc-500">Already used on this account</span>
            ) : (
              <span className="text-xs text-zinc-400">Code <span className="font-mono font-bold text-white tracking-wide">{coupon.code}</span></span>
            )}
            {isVerification && <span className="text-[10px] px-1.5 rounded-full bg-[#0095f6]/15 text-[#0095f6] font-bold">Verification</span>}
            {coupon.usageLimit === 'once' && <span className="text-[10px] px-1.5 rounded-full bg-amber-500/15 text-amber-400 font-bold">One time</span>}
          </div>
        </div>
        {!coupon.usedByMe && (
          <button
            onClick={onCopy}
            className={`shrink-0 h-9 px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.97] transition ${copied ? 'bg-zinc-800 text-white' : 'bg-[#0095f6] text-white'}`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
        {isAdmin && (
          <button onClick={onDelete} className="shrink-0 p-2 text-zinc-500 hover:text-rose-400 cursor-pointer" title="Retire coupon" aria-label="Retire coupon">
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {coupon.terms.length > 0 && (
        <div className="border-t border-dashed border-zinc-700 px-3.5 py-2.5">
          {expanded && (
            <ul className="space-y-1 mb-2">
              {coupon.terms.map((t, i) => (
                <li key={i} className="text-xs text-zinc-400 flex items-start gap-1.5">
                  <span className="mt-1.5 w-1 h-1 rounded-full bg-zinc-500 shrink-0" />
                  {t}
                </li>
              ))}
            </ul>
          )}
          <button onClick={onToggle} className="text-xs font-bold text-[#0095f6] cursor-pointer">
            {expanded ? 'Hide terms' : 'View terms'}
          </button>
        </div>
      )}
    </div>
  );
};

// Common coupon terms to tick instead of typing from scratch — picking one
// appends its exact line to the terms textarea below, which stays a normal
// editable field, so any of these can still be tweaked or removed by hand
// afterward.
const TERMS_TEMPLATES = [
  'Valid for NOOB Pro upgrades only.',
  'Cannot be combined with any other coupon or offer.',
  'Discount applies to the NOOB Points cost only, not real currency.',
  'Limited to one redemption per account.',
  'Non-transferable — cannot be resold, gifted, or shared publicly.',
  'NOOB reserves the right to cancel or modify this coupon at any time.',
  'Must be applied before checkout — cannot be applied retroactively.',
  'Valid only for the account it was issued to.',
  'Expires 30 days after issue if unused.',
  'Void if the account is suspended or under review.'
];

const CreateCouponModal: React.FC<{
  onClose: () => void;
  onCreated: () => void;
  allUsers: User[];
  currentUserId: string;
}> = ({ onClose, onCreated, allUsers, currentUserId }) => {
  const [couponType, setCouponType] = useState<'discount' | 'verification'>('discount');
  const [title, setTitle] = useState('');
  const [discountPercent, setDiscountPercent] = useState('10');
  const [terms, setTerms] = useState('');
  const [usageLimit, setUsageLimit] = useState<'unlimited' | 'once'>('unlimited');
  const [targetMode, setTargetMode] = useState<'all' | 'specific'>('all');
  const [targetUsername, setTargetUsername] = useState('');
  const [showUserPicker, setShowUserPicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const termsLines = terms.split('\n').map((l) => l.trim()).filter(Boolean);
  const toggleTermsTemplate = (line: string) => {
    setTerms((prev) => {
      const lines = prev.split('\n').map((l) => l.trim()).filter(Boolean);
      const next = lines.includes(line) ? lines.filter((l) => l !== line) : [...lines, line];
      return next.join('\n');
    });
  };

  const selectableUsers = allUsers.filter((u) => u.id !== currentUserId);
  const filteredPickerUsers = selectableUsers.filter(
    (u) =>
      !targetUsername.trim() ||
      u.username.toLowerCase().includes(targetUsername.trim().toLowerCase()) ||
      u.displayName?.toLowerCase().includes(targetUsername.trim().toLowerCase())
  );

  // A verification coupon grants the badge outright, not a discount, and
  // must always be tied to one specific account — a global "free
  // verification for everyone" coupon would hand out fake-verified badges
  // at scale.
  const isVerification = couponType === 'verification';
  useEffect(() => {
    if (isVerification) setTargetMode('specific');
  }, [isVerification]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    const pct = Number(discountPercent);
    if (!isVerification && (!Number.isFinite(pct) || pct <= 0 || pct > 100)) {
      setError('Enter a discount between 1 and 100.');
      return;
    }
    if ((targetMode === 'specific' || isVerification) && !targetUsername.trim()) {
      setError(isVerification ? 'A verification coupon must target one specific user.' : 'Enter the username to target.');
      return;
    }

    setSubmitting(true);
    const res = await createCoupon({
      title: title.trim(),
      discountPercent: pct,
      terms,
      targetUsername: targetMode === 'specific' || isVerification ? targetUsername.trim() : undefined,
      type: couponType,
      usageLimit
    });
    setSubmitting(false);
    if (res.success) onCreated();
    else setError(res.error || 'Failed to create coupon.');
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Create Coupon</h2>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-zinc-300 block">Coupon Type</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCouponType('discount')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                couponType === 'discount' ? 'bg-white text-black' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
              }`}
            >
              Discount Coupon
            </button>
            <button
              type="button"
              onClick={() => setCouponType('verification')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 ${
                couponType === 'verification' ? 'bg-blue-500 text-white' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
              }`}
            >
              <BadgeCheck className="w-3.5 h-3.5" /> Verification Badge
            </button>
          </div>
          {isVerification && (
            <p className="text-[11px] text-blue-400/80">
              Grants the verified checkmark to one account for free, one-time use. It won't work as a discount anywhere else.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-zinc-300 block">Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isVerification ? 'e.g. Free Verification for @friend' : 'e.g. Flat 20% Off NOOB Pro'}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-noob"
          />
        </div>

        {!isVerification && (
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300 block">Discount (%)</label>
            <input
              type="number"
              min="1"
              max="100"
              value={discountPercent}
              onChange={(e) => setDiscountPercent(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-noob"
            />
          </div>
        )}

        {!isVerification && (
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-zinc-300 block">Usage Limit</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setUsageLimit('unlimited')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  usageLimit === 'unlimited' ? 'bg-white text-black' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                }`}
              >
                All Time
              </button>
              <button
                type="button"
                onClick={() => setUsageLimit('once')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  usageLimit === 'once' ? 'bg-white text-black' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                }`}
              >
                One Time
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              {usageLimit === 'once'
                ? 'Each account can redeem this coupon once, then it stops working for them (others it\'s issued to can still use it).'
                : 'Can be redeemed as many times as an eligible account likes.'}
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-zinc-300 block">
            Quick Terms <span className="text-zinc-500 font-normal">(tap to add, tap again to remove)</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {TERMS_TEMPLATES.map((line) => {
              const checked = termsLines.includes(line);
              return (
                <button
                  key={line}
                  type="button"
                  onClick={() => toggleTermsTemplate(line)}
                  className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium border cursor-pointer transition-colors text-left ${
                    checked
                      ? 'bg-noob/15 border-noob/50 text-noob'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:border-zinc-600'
                  }`}
                >
                  {checked ? '✓ ' : '+ '}
                  {line}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-zinc-300 block">
            Terms &amp; Conditions <span className="text-zinc-500 font-normal">(one per line — edit freely)</span>
          </label>
          <textarea
            value={terms}
            onChange={(e) => setTerms(e.target.value)}
            rows={4}
            placeholder={'Tap a quick term above, or type your own\nApplicable only on NOOB Pro upgrades'}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-noob resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-zinc-300 block">Applies To</label>
          {isVerification ? (
            <p className="text-[11px] text-zinc-500">
              Verification coupons always target one specific user — enter their username below.
            </p>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTargetMode('all')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  targetMode === 'all' ? 'bg-white text-black' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                }`}
              >
                All Users
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('specific')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  targetMode === 'specific' ? 'bg-white text-black' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                }`}
              >
                Specific User
              </button>
            </div>
          )}
          {(targetMode === 'specific' || isVerification) && (
            <div className="relative mt-1.5">
              <input
                value={targetUsername}
                onChange={(e) => {
                  setTargetUsername(e.target.value);
                  setShowUserPicker(true);
                }}
                onFocus={() => setShowUserPicker(true)}
                onBlur={() => setTimeout(() => setShowUserPicker(false), 150)}
                placeholder="Search or type a username..."
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-noob"
              />
              {showUserPicker && filteredPickerUsers.length > 0 && (
                <div className="absolute z-10 mt-1 w-full max-h-44 overflow-y-auto bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl">
                  {filteredPickerUsers.slice(0, 30).map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setTargetUsername(u.username);
                        setShowUserPicker(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-zinc-800 text-left cursor-pointer"
                    >
                      <img
                        src={u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
                        alt={u.username}
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block truncate">{u.displayName || u.username}</span>
                        <span className="text-[10px] text-zinc-500 block truncate">@{u.username}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-2xl bg-noob text-black font-bold text-xs cursor-pointer disabled:opacity-50 hover:bg-noob/90 transition-colors"
        >
          {submitting ? 'Creating...' : 'Create Coupon'}
        </button>
      </form>
    </div>
  );
};
