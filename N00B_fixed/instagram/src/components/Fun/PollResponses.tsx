import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ListChecks, X } from 'lucide-react';
import { fetchIsAdmin, fetchPollResponses, type Poll, type PollResponses as Responses } from '../../services/supabaseApi';
import './pollResponses.css';

// "Responses": who voted for what. Only for the person who published the poll and for the admin account (the database refuses everybody else, whatever this button does).
let adminPromise: Promise<boolean> | null = null;
const useIsAdmin = (): boolean => {
  const [v, setV] = useState(false);
  useEffect(() => { let on = true; adminPromise = adminPromise || fetchIsAdmin(); void adminPromise.then((x) => { if (on) setV(x); }); return () => { on = false; }; }, []);
  return v;
};

export const PollResponsesButton: React.FC<{ poll: Poll; className?: string }> = ({ poll, className }) => {
  const admin = useIsAdmin();
  const [open, setOpen] = useState(false);
  if (!poll.isMine && !admin) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} data-testid="poll-responses-btn"><ListChecks className="w-3.5 h-3.5" aria-hidden="true" />Responses</button>
      {open && createPortal(<ResponsesSheet poll={poll} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
};

const ResponsesSheet: React.FC<{ poll: Poll; onClose: () => void }> = ({ poll, onClose }) => {
  const [data, setData] = useState<Responses | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { let on = true; fetchPollResponses(poll.id).then((r) => { if (on) setData(r); }).catch((e) => { if (on) setErr(e instanceof Error ? e.message : 'Could not load the responses.'); }); return () => { on = false; }; }, [poll.id]);
  return (
    <div className="pr-wrap" role="dialog" aria-modal="true" aria-label="Poll responses">
      <div className="pr-scrim" onClick={onClose} aria-hidden="true" />
      <div className="pr-sheet">
        <div className="pr-head">
          <div className="min-w-0"><b>Responses</b><small>{poll.question}</small></div>
          <button type="button" onClick={onClose} aria-label="Close" className="pr-x"><X className="w-5 h-5" /></button>
        </div>
        <div className="pr-body">
          {err ? <p className="pr-none">{err}</p> : !data ? <p className="pr-none">Loading...</p> : (
            <>
              <p className="pr-total">{data.total} {data.total === 1 ? 'response' : 'responses'} · only you {''}and the admin can see this</p>
              {data.options.map((o) => (
                <section key={o.optionId} className="pr-opt">
                  <h4><span>{o.label}</span><em>{o.voters.length}</em></h4>
                  {o.voters.length === 0 ? <p className="pr-none">Nobody yet</p> : o.voters.map((v) => (
                    <div key={v.userId} className="pr-voter">
                      {v.avatar ? <img src={v.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="pr-ph" aria-hidden="true" />}
                      <span className="min-w-0"><b>{v.displayName}</b><small>@{v.username}</small></span>
                      <time>{new Date(v.votedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>
                    </div>
                  ))}
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
