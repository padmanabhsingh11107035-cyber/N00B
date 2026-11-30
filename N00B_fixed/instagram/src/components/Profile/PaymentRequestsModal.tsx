import React, { useEffect, useState } from 'react';
import { ArrowLeft, HeartHandshake, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, Timer } from 'lucide-react';
import { User } from '../../types';
import { PaymentRequestSummary, fetchMyPaymentRequests, respondPaymentRequest } from '../../services/api';
import { buildPaymentReceipt, showPaymentReceipt } from '../../utils/paymentReceipt';
import { formatNoobPoints } from '../../utils/formatPoints';

function formatCountdown(expiresAt: string, now: number): string {
  const remainingMs = new Date(expiresAt).getTime() - now;
  if (remainingMs <= 0) return 'Expired';
  const totalSeconds = Math.floor(remainingMs / 1000);
  if (totalSeconds >= 3600) return `${Math.floor(totalSeconds / 3600)}h ${Math.floor((totalSeconds % 3600) / 60)}m`;   // a NOOB Pro request stays open for 24 hours
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

interface PaymentRequestsModalProps {
  currentUser: User;
  onClose: () => void;
  onUserUpdated?: (user: User) => void;
}

const PURCHASE_LABEL: Record<string, string> = { live_lounge: 'NOOB Live Lounge' };

export const PaymentRequestsModal: React.FC<PaymentRequestsModalProps> = ({ currentUser, onClose, onUserUpdated }) => {
  const [requests, setRequests] = useState<PaymentRequestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');
  const isMasterAdmin = currentUser.username?.toLowerCase() === 'noob';
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    fetchMyPaymentRequests().then((res) => { if (res.success) setRequests(res.requests); setLoading(false); });
  }, []);

  // Ticks the countdown and quietly drops a request the moment its 7 minutes run out — approving it
  // past that point fails server-side anyway, so there's no point leaving a dead "Approve" button up.
  useEffect(() => {
    const interval = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setRequests((prev) => prev.filter((r) => new Date(r.expiresAt).getTime() > t));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleDecline = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await respondPaymentRequest(id, false);
      if (res.success) setRequests((prev) => prev.filter((r) => r.id !== id));
      else setError(res.error || 'Could not decline that request.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async (id: string) => {
    if (!isMasterAdmin && !password) return;
    setBusy(true);
    setError('');
    try {
      const paid = requests.find((r) => r.id === id);
      const res = await respondPaymentRequest(id, true, isMasterAdmin ? undefined : password);
      if (res.success) {
        // you have paid for your friend: the animated receipt opens by itself
        if (paid) {
          const what = paid.purchaseType === 'live_lounge' ? 'NOOB Live Lounge' : paid.planName ? `NOOB Pro ${paid.planName}` : 'NOOB Pro';
          showPaymentReceipt(buildPaymentReceipt({ paidFor: what, paidTo: `@${paid.requester.username}`, amount: paid.amount }));
        }
        setRequests((prev) => prev.filter((r) => r.id !== id));
        setActiveId(null);
        setPassword('');
        setDoneMessage('Payment approved — they can use it now.');
        setTimeout(() => setDoneMessage(''), 3000);
      } else {
        setError(res.error || 'Could not approve that payment.');
      }
    } finally {
      setBusy(false);
    }
  };

  const planText = (r: PaymentRequestSummary) =>
    r.purchaseType === 'pro' || r.purchaseType === 'pro_topup'
      ? `NOOB Pro ${r.planName || ''} · ${r.planBilling === 'yearly' ? 'Yearly' : 'Monthly'}`
      : PURCHASE_LABEL[r.purchaseType] || r.purchaseType;

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col animate-in fade-in duration-200" data-testid="payment-requests-page">
      {/* Header: back arrow, centred title, one hairline (the Instagram top bar) */}
      <div className="relative flex items-center justify-center h-12 border-b border-zinc-800 shrink-0 pt-[env(safe-area-inset-top)] box-content">
        <button onClick={onClose} aria-label="Back" className="absolute left-2 top-1/2 -translate-y-1/2 mt-[calc(env(safe-area-inset-top)/2)] p-2 rounded-full active:bg-white/10 text-white cursor-pointer">
          <ArrowLeft className="w-6 h-6" />
        </button>
        <h1 className="text-base font-bold text-white">Payment requests</h1>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl w-full mx-auto px-4 py-5 pb-[max(2rem,env(safe-area-inset-bottom))] space-y-3">
          {doneMessage && (
            <p className="text-sm text-emerald-400 flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {doneMessage}
            </p>
          )}

          {loading ? (
            <div className="space-y-3" aria-label="Loading">
              {[0, 1].map((i) => <div key={i} className="h-28 rounded-2xl bg-zinc-900 animate-pulse" />)}
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center text-center py-16 gap-3">
              <div className="w-16 h-16 rounded-full p-[2px] bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]">
                <div className="w-full h-full rounded-full bg-black flex items-center justify-center"><HeartHandshake className="w-7 h-7 text-white" /></div>
              </div>
              <p className="text-base font-bold text-white">No payment requests</p>
              <p className="text-sm text-zinc-400 max-w-[270px]">When a friend asks you to pay for their NOOB Pro, it shows up here for 24 hours.</p>
            </div>
          ) : (
            requests.map((r) => (
              <div key={r.id} className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3" data-testid="payment-request">
                <div className="flex items-center gap-3">
                  <img src={r.requester.avatar || '/noob-logo-circle.png'} alt={r.requester.username} className="w-12 h-12 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white truncate"><span className="font-bold">@{r.requester.username}</span> asks you to pay</p>
                    <p className="text-sm font-bold text-[#0095f6] truncate">{planText(r)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-base font-extrabold text-white block leading-tight">{formatNoobPoints(r.amount)}</span>
                    <span className="text-[11px] text-zinc-400">points</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                  <span className="min-w-0">
                    {r.purchaseType === 'pro_topup'
                      ? `Plan ${formatNoobPoints(r.planPrice || 0)} pts. They add ${formatNoobPoints(r.requesterPays || 0)} pts, you pay the rest.`
                      : r.purchaseType === 'pro' ? 'You pay the whole plan price.' : ''}
                  </span>
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-800 text-amber-400 font-semibold"><Timer className="w-3 h-3" /> {formatCountdown(r.expiresAt, now)}</span>
                </div>

                {activeId === r.id ? (
                  <div className="space-y-2.5 pt-1">
                    {!isMasterAdmin && (
                      <>
                        <div className="flex items-center justify-between">
                          <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Your password to confirm</label>
                          <button type="button" onClick={() => setShowPassword((v) => !v)} className="text-xs font-bold text-[#0095f6] flex items-center gap-1 cursor-pointer">
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} {showPassword ? 'Hide' : 'Show'}
                          </button>
                        </div>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => { setPassword(e.target.value); setError(''); }}
                          onKeyDown={(e) => { if (e.key === 'Enter' && password && !busy) handleApprove(r.id); }}
                          placeholder="Password"
                          autoFocus
                          className="w-full h-11 bg-black border border-zinc-800 rounded-xl px-3.5 text-base text-white placeholder:text-sm placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
                        />
                      </>
                    )}
                    {error && <p className="text-xs text-rose-400 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 shrink-0" /> {error}</p>}
                    <div className="flex gap-2">
                      <button onClick={() => { setActiveId(null); setPassword(''); setError(''); }} className="flex-1 h-11 rounded-xl bg-zinc-800 text-white text-sm font-bold cursor-pointer active:scale-[0.98] transition">Cancel</button>
                      <button
                        onClick={() => handleApprove(r.id)}
                        disabled={busy || (!isMasterAdmin && !password)}
                        className="flex-1 h-11 rounded-xl bg-[#0095f6] text-white text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer active:scale-[0.98] transition"
                      >
                        {busy ? 'Confirming…' : 'Confirm and pay'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button onClick={() => handleDecline(r.id)} disabled={busy} className="flex-1 h-11 rounded-xl bg-zinc-800 text-white text-sm font-bold cursor-pointer disabled:opacity-40 active:scale-[0.98] transition">Decline</button>
                    <button onClick={() => setActiveId(r.id)} disabled={busy} className="flex-1 h-11 rounded-xl bg-[#0095f6] text-white text-sm font-bold cursor-pointer disabled:opacity-40 active:scale-[0.98] transition">Approve</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
