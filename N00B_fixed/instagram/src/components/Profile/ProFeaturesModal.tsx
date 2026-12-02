import React, { useEffect, useRef, useState } from 'react';
import { ProReceipt, type ProReceiptData } from './ProReceipt';
import { ProMetalCard } from './ProMetalCard';
import { TIER_LOOK } from './proCardLook';
import { X, ArrowLeft, ChevronRight, Check, Crown, Loader2, RefreshCw, HeartHandshake, Search, Timer, Wallet, Ticket } from 'lucide-react';
import { User } from '../../types';
import { fetchMyCoupons, redeemCouponCode, upgradeProTier, toggleProAutoRenew, requestProPayment, fetchMySentPaymentRequests, cancelPaymentRequest, fetchCurrentUser } from '../../services/api';
import type { SentPaymentRequest, Coupon } from '../../services/api';
import { setVisibleInterval } from '../../utils/visibleInterval';

interface ProFeaturesModalProps {
  currentUser: User;
  onClose: () => void;
  onUserUpdated?: (user: User) => void;
  // everyone, to pick a friend to ask for payment
  allUsers?: User[];
  // opened from an email / link ("Pay with NOOB Points"): jump straight to this plan (and billing) ready to pay
  focusTier?: string;
  focusBilling?: 'monthly' | 'yearly';
}

interface ProTier {
  id: string;
  name: string;
  monthlyPrice: number;
  perks: string[];
  highlight?: boolean;
}

const TIERS: ProTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    monthlyPrice: 5_000_000_000,
    perks: ['Pro badge on profile', 'Ad-free browsing', 'Priority in search results'],
  },
  {
    id: 'plus',
    name: 'Plus',
    monthlyPrice: 7_500_000_000,
    perks: ['Everything in Starter', 'Exclusive profile themes', 'Early access to new mini-games'],
  },
  {
    id: 'pro',
    name: 'Pro',
    monthlyPrice: 10_000_000_000,
    perks: ['Everything in Plus', 'Higher upload limits for posts & reels', 'Custom accent color'],
    highlight: true,
  },
  {
    id: 'elite',
    name: 'Elite',
    monthlyPrice: 12_500_000_000,
    perks: ['Everything in Pro', 'Priority customer support', 'Exclusive Elite-only badge'],
  },
  {
    id: 'ultimate',
    name: 'Ultimate',
    monthlyPrice: 15_000_000_000,
    perks: ['Everything in Elite', 'Animated profile frame', 'Early access to every future feature'],
  },
];

const YEARLY_DISCOUNT = 0.17;

// The colour of each plan's card (cheapest to dearest): silver, blue, violet, gold, black.
export const ProFeaturesModal: React.FC<ProFeaturesModalProps> = ({ currentUser, onClose, onUserUpdated, allUsers = [], focusTier, focusBilling }) => {
  const [cardIdx, setCardIdx] = useState(() => { const i = TIERS.findIndex((t) => t.id === (focusTier || currentUser.proTier || 'pro')); return i < 0 ? 2 : i; });
  const cardIdxRef = useRef(0);
  cardIdxRef.current = cardIdx;
  // the keyboard: up / down (or left / right) arrows, Home and End move the choice
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const last = TIERS.length - 1;
      let next = -1;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = Math.min(last, cardIdxRef.current + 1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = Math.max(0, cardIdxRef.current - 1);
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = last;
      if (next < 0) return;
      e.preventDefault();
      setCardIdx(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [billing, setBilling] = useState<'monthly' | 'yearly'>(focusBilling === 'yearly' ? 'yearly' : 'monthly');
  const [autoRenew, setAutoRenew] = useState(true);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; percent: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  // the coupon picker inside the payment step: a small sheet over it, listing the coupons that lower THIS price
  const [couponSheet, setCouponSheet] = useState(false);
  const [myCoupons, setMyCoupons] = useState<Coupon[] | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const openCoupons = () => {
    setCouponSheet(true);
    setCouponMsg(null);
    fetchMyCoupons().then((l) => setMyCoupons(l)).catch(() => setMyCoupons([]));
  };
  const applyListed = async (c: Coupon) => {
    setApplyingId(c.id);
    setCouponMsg(null);
    const res = await redeemCouponCode(c.code);
    setApplyingId(null);
    if (res.success && res.coupon) {
      setAppliedCoupon({ code: res.coupon.code, percent: res.coupon.discountPercent });
      setCouponSheet(false);
    } else {
      setCouponMsg({ type: 'error', text: res.error || 'This coupon cannot be used right now.' });
    }
  };
  const [subscribingTier, setSubscribingTier] = useState<string | null>(null);
  const [purchaseMsg, setPurchaseMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [currentAutoRenew, setCurrentAutoRenew] = useState(currentUser.proAutoRenew !== false);
  const [savingAutoRenew, setSavingAutoRenew] = useState(false);
  // "Subscribe" opens this sheet: pay from the Wallet, use a coupon, or ask a friend to pay. A "Pay with NOOB Points" link opens it at once.
  const [payTier, setPayTier] = useState<ProTier | null>(() => (focusTier && !currentUser.proTier ? TIERS.find((t) => t.id === focusTier) ?? null : null));

  // ---- ask a friend to pay (the whole price, or only the points I am missing)
  const [askTier, setAskTier] = useState<ProTier | null>(null);
  const [askMode, setAskMode] = useState<'full' | 'topup'>('full');
  const [friendQuery, setFriendQuery] = useState('');
  const [friend, setFriend] = useState<User | null>(null);
  const [askBusy, setAskBusy] = useState(false);
  const [askError, setAskError] = useState('');
  const [askSent, setAskSent] = useState('');
  const [sent, setSent] = useState<SentPaymentRequest[]>([]);
  const [proNotice, setProNotice] = useState('');
  const myPoints = currentUser.noobPoints || 0;
  const fullPrice = (tier: ProTier) => (billing === 'monthly' ? tier.monthlyPrice : Math.round(tier.monthlyPrice * 12 * (1 - YEARLY_DISCOUNT)));
  const candidates = allUsers
    .filter((u) => u.id !== currentUser.id && !u.isAi)
    .filter((u) => (friendQuery.trim() ? u.username.toLowerCase().includes(friendQuery.trim().toLowerCase()) : true))
    .slice(0, 30);

  // Waiting requests: shown with a Cancel button, and checked every few seconds so the plan appears the moment the friend pays.
  useEffect(() => {
    let alive = true;
    let previous: string[] = [];
    const load = async () => {
      const list = await fetchMySentPaymentRequests();
      if (!alive) return;
      const proList = list.filter((r) => r.purchaseType === 'pro' || r.purchaseType === 'pro_topup');
      const gone = previous.filter((id) => !proList.some((r) => r.id === id));
      previous = proList.map((r) => r.id);
      setSent(proList);
      if (gone.length > 0) {
        const fresh = await fetchCurrentUser();
        if (alive && fresh) {
          onUserUpdated?.(fresh);
          if (fresh.proTier) setProNotice('Your NOOB Pro is active — your friend paid. 🎉');
        }
      }
    };
    void load();
    const stop = setVisibleInterval(() => { void load(); }, 12000);
    return () => { alive = false; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Opened from the "Pay with NOOB Points" link in an email: scroll to that plan.
  useEffect(() => {
    if (!focusTier) return;
    const t = setTimeout(() => document.getElementById(`pro-plan-${focusTier}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
    return () => clearTimeout(t);
  }, [focusTier]);

  // The Reload switch belongs to the open tab: on the tab of the plan you already have it is that plan's auto-renew, otherwise it is the choice for the plan being bought.
  const isCurrentPlanTab = !!currentUser.proTier && (currentUser.proBilling === 'yearly' ? 'yearly' : 'monthly') === billing;
  const reloadOn = isCurrentPlanTab ? currentAutoRenew : autoRenew;

  const openAsk = (tier: ProTier) => {
    setPayTier(null);
    setAskTier(tier);
    setAskMode(myPoints < fullPrice(tier) && myPoints > 0 ? 'topup' : 'full');
    setFriend(null);
    setFriendQuery('');
    setAskError('');
    setAskSent('');
  };

  const handleAsk = async () => {
    if (!askTier || !friend || askBusy) return;
    setAskBusy(true);
    setAskError('');
    const res = await requestProPayment(friend.id, askTier.id, billing, askMode, reloadOn);
    setAskBusy(false);
    if (res.success) {
      setAskSent(`Request sent to @${friend.username}. It stays open for 24 hours, and your NOOB Pro ${askTier.name} starts the moment they pay.`);
      setSent(await fetchMySentPaymentRequests().then((l) => l.filter((r) => r.purchaseType === 'pro' || r.purchaseType === 'pro_topup')));
    } else {
      setAskError(res.error || 'Could not send that request.');
    }
  };

  const handleCancelRequest = async (id: string) => {
    const res = await cancelPaymentRequest(id);
    if (res.success) setSent((prev) => prev.filter((r) => r.id !== id));
  };

  const priceFor = (tier: ProTier) => {
    const base = billing === 'monthly' ? tier.monthlyPrice : Math.round(tier.monthlyPrice * 12 * (1 - YEARLY_DISCOUNT));
    const suffix = billing === 'monthly' ? '/month' : '/year';
    const discounted = appliedCoupon ? Math.max(0, Math.round(base * (1 - appliedCoupon.percent / 100))) : base;
    return { base, display: discounted, suffix };
  };

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setCheckingCoupon(true);
    setCouponMsg(null);
    const res = await redeemCouponCode(couponInput.trim());
    setCheckingCoupon(false);
    if (res.success && res.coupon) {
      setAppliedCoupon({ code: res.coupon.code, percent: res.coupon.discountPercent });
      setCouponMsg({ type: 'success', text: `${res.coupon.discountPercent}% off applied to every plan!` });
    } else {
      setCouponMsg({ type: 'error', text: res.error || 'Invalid coupon code.' });
    }
  };

  const [receipt, setReceipt] = useState<ProReceiptData | null>(null);
  const handleSubscribe = async (tier: ProTier) => {
    const quote = priceFor(tier);
    const coupon = appliedCoupon;
    setSubscribingTier(tier.id);
    setPurchaseMsg(null);
    const res = await upgradeProTier({
      tierId: tier.id,
      billing,
      couponCode: appliedCoupon?.code,
      autoRenew: reloadOn
    });
    setSubscribingTier(null);
    if (res.success && res.user) {
      onUserUpdated?.(res.user);
      setCurrentAutoRenew(res.user.proAutoRenew !== false);
      setPurchaseMsg({ type: 'success', text: `You're now on the ${tier.name} plan!` });
      setReceipt({ planName: tier.name, billing, base: quote.base, total: quote.display, couponCode: coupon?.code, couponPercent: coupon?.percent, autoRenew: reloadOn, at: new Date() });
      setPayTier(null);
    } else {
      setPurchaseMsg({ type: 'error', text: res.error || 'Could not complete the upgrade.' });
    }
  };

  const handleToggleCurrentAutoRenew = async () => {
    const next = !currentAutoRenew;
    setSavingAutoRenew(true);
    setCurrentAutoRenew(next);
    const res = await toggleProAutoRenew(next);
    setSavingAutoRenew(false);
    if (!res.success) {
      setCurrentAutoRenew(!next);
    }
  };

  const compact = (n: number) => {
    if (n >= 1e9) return `${(Math.round((n / 1e9) * 10) / 10).toString()}B`;
    if (n >= 1e6) return `${(Math.round((n / 1e6) * 10) / 10).toString()}M`;
    return n.toLocaleString();
  };
  const sel = TIERS[cardIdx] ?? TIERS[0];
  const selPrice = priceFor(sel);
  const selCurrent = currentUser.proTier === sel.id;
  const word = billing === 'yearly' ? 'Yearly' : 'Monthly';
  const per = billing === 'yearly' ? 'year' : 'month';
  const on = reloadOn;

  return (
    <div className="fixed inset-0 z-[100] bg-black flex flex-col" data-testid="pro-page">
      {receipt && <ProReceipt receipt={receipt} onDone={() => setReceipt(null)} />}

      {/* Top bar: back arrow, centred title, one hairline (the Instagram top bar) */}
      <div className="relative flex items-center justify-center h-12 border-b border-zinc-800 shrink-0">
        <button onClick={onClose} aria-label="Back" className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full active:bg-white/10 text-white cursor-pointer">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h2 className="text-base font-bold text-white">Unlock Pro Features</h2>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl w-full mx-auto px-4 pt-6 pb-40 space-y-5">
          {/* The chosen plan, as its metal card, with what it costs */}
          <div className="text-center">
            <ProMetalCard
              key={sel.id}
              tier={sel.id}
              name={sel.name}
              badge={selCurrent ? 'YOUR PLAN' : undefined}
              className="mx-auto w-full max-w-[300px]"
              detail={<>{appliedCoupon && <span className="block line-through opacity-70">{selPrice.base.toLocaleString()}</span>}<span className="block text-[14px] font-bold leading-tight">{selPrice.display.toLocaleString()}</span><span className="block text-[10px]">noobs{selPrice.suffix}</span></>}
            />
            <p className="mt-4 text-xl font-bold text-white">Get more with NOOB Pro</p>
            <p className="mt-1 text-sm text-zinc-400">Pick a plan. You can change or cancel it any time.</p>
          </div>

          {/* Monthly / Yearly */}
          <div className="flex gap-1 p-1 rounded-xl bg-zinc-900" role="tablist" aria-label="Billing">
            {(['monthly', 'yearly'] as const).map((b) => (
              <button
                key={b}
                role="tab"
                aria-selected={billing === b}
                onClick={() => setBilling(b)}
                className={`flex-1 min-w-0 h-10 rounded-lg text-sm font-bold whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${billing === b ? 'bg-zinc-700 text-white' : 'text-zinc-400'}`}
              >
                {b === 'monthly' ? 'Monthly' : 'Yearly'}
                {b === 'yearly' && <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full whitespace-nowrap leading-none" style={{ background:'#fbbf24', color:'#3b2a00' }}>Save 17%</span>}
              </button>
            ))}
          </div>

          {purchaseMsg && !payTier && (
            <div className={`p-3 rounded-xl text-sm font-semibold text-center ${purchaseMsg.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'}`}>{purchaseMsg.text}</div>
          )}
          {proNotice && <div className="p-3 rounded-xl text-sm font-semibold text-center bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">{proNotice}</div>}
          {focusTier && TIERS.some((t) => t.id === focusTier) && !currentUser.proTier && (
            <div className="p-3 rounded-xl bg-[#0095f6]/10 border border-[#0095f6]/30 text-sm text-zinc-200">
              You came here to pay for <span className="font-bold text-white">NOOB Pro {TIERS.find((t) => t.id === focusTier)?.name}</span>. Your Wallet has <span className="font-bold text-white">{myPoints.toLocaleString()}</span> noobs. Press <span className="font-bold">Choose</span> below, or ask a friend to help pay.
            </div>
          )}
          {sent.length > 0 && (
            <div className="space-y-2">
              {sent.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center gap-3">
                  <HeartHandshake className="w-5 h-5 text-amber-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white">
                      Waiting for <span className="font-bold">@{r.payer.username}</span> to pay <span className="font-bold">{Number(r.amount).toLocaleString()}</span> noobs for NOOB Pro {r.planName} ({r.planBilling === 'yearly' ? 'yearly' : 'monthly'})
                      {r.purchaseType === 'pro_topup' ? `, with your own ${Number(r.requesterPays || 0).toLocaleString()} added` : ''}.
                    </p>
                    <p className="text-xs text-amber-400 flex items-center gap-1 mt-0.5"><Timer className="w-3 h-3" /> open until {new Date(r.expiresAt).toLocaleString()}</p>
                  </div>
                  <button onClick={() => handleCancelRequest(r.id)} className="text-xs font-bold text-white px-3 py-1.5 rounded-lg bg-zinc-800 cursor-pointer shrink-0">Cancel</button>
                </div>
              ))}
            </div>
          )}

          {/* The plans: one list, one choice (like Instagram's own subscription screen) */}
          <div data-testid="pro-cards" role="radiogroup" aria-label="NOOB Pro plans: use the arrow keys" className="space-y-2.5">
            {TIERS.map((tier, i) => {
              const price = priceFor(tier);
              const chosen = i === cardIdx;
              const isCurrentTier = currentUser.proTier === tier.id;
              return (
                <button
                  key={tier.id}
                  id={`pro-plan-${tier.id}`}
                  data-testid={`pro-card-${tier.id}`}
                  role="radio"
                  aria-checked={chosen}
                  onClick={() => setCardIdx(i)}
                  className={`w-full flex items-center gap-3 p-3.5 rounded-2xl text-left cursor-pointer transition-colors border ${chosen ? 'bg-zinc-900 border-[#0095f6]' : 'bg-black border-zinc-800 active:bg-zinc-900'} ${focusTier === tier.id ? 'ring-2 ring-[#0095f6]/50' : ''}`}
                >
                  <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${chosen ? 'border-[#0095f6]' : 'border-zinc-600'}`}>
                    {chosen && <span className="w-3 h-3 rounded-full bg-[#0095f6]" />}
                  </span>
                  <span className="w-11 h-7 rounded-md shrink-0 shadow-inner" style={{ background: TIER_LOOK[tier.id].bg }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 max-w-full">
                      <span className="text-[15px] font-bold text-white truncate">{tier.name}</span>
                      {isCurrentTier && <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#0095f6] text-white">YOUR PLAN</span>}
                    </span>
                    <span className="block text-xs text-zinc-400 truncate">{tier.perks[0]}</span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-[15px] font-extrabold text-white tabular-nums whitespace-nowrap">{compact(price.display)}</span>
                    <span className="block text-[11px] text-zinc-400 whitespace-nowrap">noobs{price.suffix}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* What the chosen plan includes */}
          <div data-testid="pro-card-detail" className="rounded-2xl bg-zinc-900 p-4">
            <p className="text-xs font-bold text-zinc-400 mb-3">WHAT YOU GET WITH {sel.name.toUpperCase()}</p>
            <ul className="space-y-3">
              {sel.perks.map((perk, i) => (
                <li key={i} className="flex items-start gap-3 text-sm leading-snug text-white">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-[#0095f6] text-white flex items-center justify-center shrink-0"><Check className="w-3 h-3" strokeWidth={3} /></span>
                  <span className="min-w-0">{perk}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Auto-renew: ONE switch for the open tab. On the tab of the plan you already have it manages that plan; on any other tab it decides whether the plan you buy renews by itself. */}
          <div className="p-4 rounded-2xl bg-zinc-900 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-white">Auto-renew {word}</h4>
              <p className="text-xs text-zinc-400 mt-0.5">
                {on
                  ? `Your Wallet is billed automatically each ${per} to keep Pro active.`
                  : isCurrentPlanTab
                    ? `Pro ends on ${currentUser.proRenewsAt ? new Date(currentUser.proRenewsAt).toLocaleDateString() : 'your renewal date'} unless you turn this back on.`
                    : `Pro ends after one ${per} unless you subscribe again.`}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label={`Auto-renew ${word}`}
              data-testid="pro-autorenew"
              disabled={isCurrentPlanTab && savingAutoRenew}
              onClick={() => (isCurrentPlanTab ? handleToggleCurrentAutoRenew() : setAutoRenew(!on))}
              className="relative shrink-0 w-[52px] h-[30px] rounded-full cursor-pointer transition-colors duration-200 disabled:opacity-60"
              style={{ background: on ? '#0095f6' : '#3f3f46' }}
            >
              <span className="absolute top-[3px] w-6 h-6 rounded-full shadow-md transition-all duration-200" style={{ left: on ? 25 : 3, background: '#ffffff' }} />
            </button>
          </div>

          <p className="text-xs text-zinc-500 text-center">Subscriptions are billed in NOOB Points from your Wallet balance.</p>
        </div>
      </div>

      {/* The bar that stays at the bottom: what you chose, and the one button */}
      <div className="shrink-0 border-t border-zinc-800 bg-black px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-xl mx-auto flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white truncate">{sel.name} · {word}</p>
            <p className="text-xs text-zinc-400 tabular-nums">{compact(selPrice.display)} noobs{selPrice.suffix}</p>
          </div>
          <button
            onClick={() => { setPurchaseMsg(null); setPayTier(sel); }}
            disabled={selCurrent}
            data-testid="pro-choose"
            className="shrink-0 h-12 px-5 rounded-xl whitespace-nowrap bg-[#0095f6] text-white text-sm font-extrabold cursor-pointer disabled:bg-zinc-700 disabled:text-zinc-400 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
          >
            {selCurrent ? 'Current Plan' : `Choose ${sel.name}`}
          </button>
        </div>
      </div>

        {/* Confirm order: a full page (below the clock on an iPhone, the whole screen on Android) */}
        {payTier && (() => {
          const price = priceFor(payTier);
          const enough = myPoints >= price.display;
          const busy = subscribingTier === payTier.id;
          const discount = price.base - price.display;
          return (
            <div className="fixed inset-0 z-[110] bg-black flex flex-col" data-testid="pay-page">
              <div className="relative flex items-center justify-center h-12 border-b border-zinc-800 shrink-0">
                <button onClick={() => { if (!busy) setPayTier(null); }} aria-label="Back" className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full active:bg-white/10 text-white cursor-pointer"><ArrowLeft className="w-6 h-6" /></button>
                <h3 className="text-base font-bold text-white">Confirm order</h3>
              </div>

              <div className="flex-1 overflow-y-auto">
                <div className="max-w-xl w-full mx-auto px-4 py-5 space-y-4">
                  {/* what you are buying */}
                  <div className="rounded-2xl p-4 h-28 flex flex-col justify-between relative overflow-hidden" style={{ background: TIER_LOOK[payTier.id].bg, color: TIER_LOOK[payTier.id].ink }} data-testid="pay-card">
                    <span className="text-xl font-black tracking-[0.2em] leading-none">NOOB</span>
                    <span className="text-xs font-extrabold tracking-wider opacity-80">NOOB PRO · {payTier.name.toUpperCase()}</span>
                  </div>

                  {/* the sum */}
                  <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm text-zinc-400">Plan</span>
                      <span className="text-sm font-semibold text-white text-right">{payTier.name} · {word}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm text-zinc-400">Auto-renew</span>
                      <span className="text-sm font-semibold text-white">{reloadOn ? 'On' : 'Off'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm text-zinc-400">Price</span>
                      <span className="text-sm font-semibold text-white tabular-nums text-right">{price.base.toLocaleString()}</span>
                    </div>
                    {appliedCoupon && (
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <span className="text-sm text-emerald-400 min-w-0 truncate">Coupon {appliedCoupon.code} ({appliedCoupon.percent}% off)</span>
                        <span className="text-sm font-semibold text-emerald-400 tabular-nums text-right">-{discount.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                      <span className="text-base font-bold text-white">Total</span>
                      <span className="text-right">
                        <span className="text-base font-extrabold text-white tabular-nums">{price.display.toLocaleString()}</span>
                        <span className="block text-xs text-zinc-400">noobs{price.suffix}</span>
                      </span>
                    </div>
                  </div>

                  {purchaseMsg && purchaseMsg.type === 'error' && (
                    <p className="p-3 rounded-xl text-sm font-semibold text-center bg-rose-500/10 text-rose-400 border border-rose-500/30">{purchaseMsg.text}</p>
                  )}

                  {/* ways to pay */}
                  <p className="text-sm font-bold text-white pt-1">Payment</p>
                  <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800">
                    <div className="flex items-center gap-3 px-4 py-3.5">
                      <Wallet className="w-5 h-5 text-[#0095f6] shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-white">My Wallet</span>
                        <span className="block text-xs text-zinc-400">{myPoints.toLocaleString()} noobs{enough ? '' : ` · ${(price.display - myPoints).toLocaleString()} more needed`}</span>
                      </span>
                      <span className={`text-xs font-bold shrink-0 ${enough ? 'text-emerald-400' : 'text-rose-400'}`}>{enough ? 'Enough' : 'Not enough'}</span>
                    </div>
                    <button type="button" onClick={openCoupons} data-testid="pay-coupons" className="w-full flex items-center gap-3 px-4 py-3.5 text-left cursor-pointer active:bg-zinc-800">
                      <Ticket className="w-5 h-5 text-[#0095f6] shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-white">Coupons</span>
                        <span className="block text-xs text-zinc-400 truncate">{appliedCoupon ? `${appliedCoupon.code} applied: ${appliedCoupon.percent}% off` : 'See the coupons you can use on this plan'}</span>
                      </span>
                      <span className="text-sm font-bold text-[#0095f6] shrink-0">{appliedCoupon ? 'Change' : 'View'}</span>
                    </button>
                    <button type="button" onClick={() => openAsk(payTier)} className="w-full flex items-center gap-3 px-4 py-3.5 text-left cursor-pointer active:bg-zinc-800">
                      <HeartHandshake className="w-5 h-5 text-amber-400 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-white">Ask a friend to pay</span>
                        <span className="block text-xs text-zinc-400">They pay all of it, or only what you are missing.</span>
                      </span>
                      <ChevronRight className="w-5 h-5 text-zinc-500 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-t border-zinc-800 bg-black px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <div className="max-w-xl mx-auto">
                  <button
                    onClick={() => handleSubscribe(payTier)}
                    disabled={!enough || busy}
                    className="w-full h-12 rounded-xl whitespace-nowrap bg-[#0095f6] text-white text-sm font-extrabold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 active:scale-[0.99] transition-transform"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : `Pay ${compact(price.display)} noobs`}
                  </button>
                  {!enough && <p className="text-xs text-zinc-400 text-center mt-2">Not enough noobs in your Wallet. Use a coupon or ask a friend.</p>}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Coupon picker: a small sheet over the payment step */}
        {couponSheet && payTier && (() => {
          const base = priceFor(payTier).base;
          const usable = (myCoupons ?? []).filter((c) => c.type !== 'verification' && !c.usedByMe && c.discountPercent > 0).sort((x, y) => y.discountPercent - x.discountPercent);
          return (
            <div className="fixed inset-0 z-[120] bg-black/70 flex items-end sm:items-center justify-center" onClick={() => setCouponSheet(false)} data-testid="coupon-sheet">
              <div className="w-full sm:max-w-sm bg-zinc-950 border border-zinc-800 rounded-t-3xl sm:rounded-3xl max-h-[70vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-zinc-800 shrink-0">
                  <h3 className="text-base font-bold text-white">Coupons for this plan</h3>
                  <button onClick={() => setCouponSheet(false)} aria-label="Close" className="p-1 text-zinc-400 cursor-pointer"><X className="w-5 h-5" /></button>
                </div>
                <div className="overflow-y-auto px-5 py-4 space-y-3">
                  {couponMsg && couponMsg.type === 'error' && <p className="text-xs text-rose-400">{couponMsg.text}</p>}
                  {myCoupons === null ? (
                    <div className="h-16 rounded-2xl bg-zinc-900 animate-pulse" />
                  ) : usable.length === 0 ? (
                    <p className="text-sm text-zinc-400 text-center py-4">You have no coupon for this plan right now.</p>
                  ) : usable.map((c) => {
                    const off = Math.round(base * c.discountPercent / 100);
                    const isApplied = appliedCoupon?.code === c.code;
                    return (
                      <div key={c.id} className="flex items-center gap-3 p-3 rounded-2xl bg-zinc-900 border border-zinc-800">
                        <div className="w-11 h-11 rounded-full p-[2px] shrink-0 bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]">
                          <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center text-xs font-extrabold text-white">{c.discountPercent}%</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-white truncate">{c.title}</p>
                          <p className="text-xs text-emerald-400 truncate">You save {off.toLocaleString()} noobs</p>
                        </div>
                        {isApplied ? (
                          <button onClick={() => { setAppliedCoupon(null); setCouponInput(''); }} className="h-9 px-4 rounded-lg bg-zinc-800 text-white text-xs font-bold cursor-pointer shrink-0">Remove</button>
                        ) : (
                          <button onClick={() => applyListed(c)} disabled={applyingId !== null} className="h-9 px-4 rounded-lg bg-[#0095f6] text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0">
                            {applyingId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Apply'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <div className="pt-1">
                    <p className="text-xs font-semibold text-zinc-400 mb-1.5">Have a code?</p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Enter coupon code"
                        value={couponInput}
                        onChange={(e) => { setCouponInput(e.target.value); setCouponMsg(null); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' && couponInput.trim()) { void handleApplyCoupon().then(() => setCouponSheet(false)); } }}
                        className="flex-1 min-w-0 w-0 h-10 bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600 font-mono"
                      />
                      <button onClick={() => { void handleApplyCoupon(); }} disabled={!couponInput.trim() || checkingCoupon} className="h-10 px-4 rounded-xl bg-zinc-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 shrink-0">{checkingCoupon ? '...' : 'Apply'}</button>
                    </div>
                    {couponMsg && couponMsg.type === 'success' && <p className="text-xs text-emerald-400 mt-1.5">{couponMsg.text}</p>}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Ask a friend to pay: the sheet */}
        {askTier && (
          <div className="fixed inset-0 z-[110] bg-black/80 flex items-end sm:items-center justify-center p-3" onClick={() => setAskTier(null)}>
            <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl p-5 space-y-3 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2"><HeartHandshake className="w-4 h-4 text-amber-400" /> Ask a friend to pay</h3>
                <button onClick={() => setAskTier(null)} className="text-zinc-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
              </div>
              {askSent ? (
                <div className="space-y-3">
                  <p className="text-xs text-noob bg-noob/10 border border-noob/30 rounded-xl p-3">{askSent}</p>
                  <button onClick={() => setAskTier(null)} className="w-full py-3 rounded-xl bg-[#0095f6] text-white text-sm font-bold cursor-pointer">Done</button>
                </div>
              ) : (
                <>
                  <p className="text-[11px] text-zinc-400">
                    NOOB Pro <span className="text-white font-bold">{askTier.name}</span> · {billing === 'monthly' ? 'monthly' : 'yearly'} ·{' '}
                    <span className="text-white font-bold">{fullPrice(askTier).toLocaleString()}</span> noobs. Coupons do not apply to a friend's payment.
                  </p>
                  <div className="space-y-2">
                    <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${askMode === 'full' ? 'border-amber-400/60 bg-amber-500/10' : 'border-zinc-800 bg-zinc-900/60'}`}>
                      <input type="radio" checked={askMode === 'full'} onChange={() => setAskMode('full')} className="mt-0.5" />
                      <span className="text-[11px] text-zinc-200"><b className="text-white">My friend pays the whole price</b><br />{fullPrice(askTier).toLocaleString()} noobs from their wallet.</span>
                    </label>
                    {myPoints > 0 && myPoints < fullPrice(askTier) ? (
                      <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer ${askMode === 'topup' ? 'border-amber-400/60 bg-amber-500/10' : 'border-zinc-800 bg-zinc-900/60'}`}>
                        <input type="radio" checked={askMode === 'topup'} onChange={() => setAskMode('topup')} className="mt-0.5" />
                        <span className="text-[11px] text-zinc-200">
                          <b className="text-white">My friend pays only what I am missing</b><br />
                          They pay {(fullPrice(askTier) - myPoints).toLocaleString()} noobs, and my {myPoints.toLocaleString()} noobs are taken at the same time.
                        </span>
                      </label>
                    ) : myPoints >= fullPrice(askTier) ? (
                      <p className="text-[10px] text-zinc-500">You already have enough noobs for this plan — you can subscribe yourself.</p>
                    ) : null}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={friendQuery}
                      onChange={(e) => { setFriendQuery(e.target.value); setFriend(null); }}
                      placeholder="Search a friend by username"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {candidates.map((u) => (
                      <button
                        key={u.id}
                        onClick={() => setFriend(u)}
                        className={`w-full flex items-center gap-2.5 p-2 rounded-xl text-left cursor-pointer ${friend?.id === u.id ? 'bg-amber-500/15 border border-amber-400/50' : 'hover:bg-zinc-900 border border-transparent'}`}
                      >
                        <img src={u.avatar || '/noob-logo-circle.png'} alt="" loading="lazy" className="w-8 h-8 rounded-full object-cover bg-zinc-800" />
                        <span className="text-xs font-semibold text-white truncate">@{u.username}</span>
                        {friend?.id === u.id && <Check className="w-3.5 h-3.5 text-amber-300 ml-auto" />}
                      </button>
                    ))}
                    {candidates.length === 0 && <p className="text-[11px] text-zinc-500 text-center py-3">No one found.</p>}
                  </div>
                  {askError && <p className="text-[11px] text-rose-400">{askError}</p>}
                  <button
                    onClick={handleAsk}
                    disabled={!friend || askBusy || (askMode === 'topup' && !(myPoints > 0 && myPoints < fullPrice(askTier)))}
                    className="w-full py-2.5 rounded-xl bg-amber-500 text-black text-xs font-extrabold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {askBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    {friend ? `Send request to @${friend.username}` : 'Choose a friend'}
                  </button>
                </>
              )}
            </div>
          </div>
        )}

    </div>
  );
};
