import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { searchGifs, type GifItem } from '../../services/api';
import { StickerEntry, searchStickers, stickerCategories, stickerPreviewUrl, stickerUrl } from './emojiLogic';

const PAGE = 48;

interface AnimatedStickerPanelProps {
  // gets the address of the moving picture to send
  onPick: (url: string) => void;
}

// Hundreds of animated emoji stickers (Google's Noto Emoji Animation, free to use with credit). The grid shows light still pictures;
// the moving picture is only fetched by the people who receive the sticker.
export const AnimatedStickerPanel: React.FC<AnimatedStickerPanelProps> = ({ onPick }) => {
  const [list, setList] = useState<StickerEntry[] | null>(null);
  const [credit, setCredit] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let alive = true;
    import('../../data/stickerData.json').then((m: any) => {
      const d = m.default ?? m;
      if (alive) { setList(d.stickers as StickerEntry[]); setCredit(d.credit); }
    });
    return () => { alive = false; };
  }, []);

  useEffect(() => setLimit(PAGE), [query, category]);
  const categories = useMemo(() => (list ? stickerCategories(list) : []), [list]);
  const found = useMemo(() => (list ? searchStickers(list, query, category) : []), [list, query, category]);

  if (!list) return <p className="text-center text-[11px] text-zinc-500 py-6">Loading stickers…</p>;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="pk-label text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Animated stickers ({list.length})</span>
      </div>
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search stickers" className="pk-input w-full bg-zinc-900 text-xs text-white pl-8 pr-2 py-2 rounded-xl border border-zinc-800 focus:border-noob outline-none placeholder:text-zinc-600" />
      </div>
      <div className="flex gap-1 overflow-x-auto no-scrollbar">
        {[null, ...categories].map((c) => (
          <button key={c ?? 'all'} type="button" onClick={() => setCategory(c)} className={`pk-chip ${category === c ? 'is-on' : ''} px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap cursor-pointer border ${category === c ? 'border-noob text-noob bg-noob/10' : 'border-zinc-800 text-zinc-400 hover:text-white'}`}>
            {c ?? 'All'}
          </button>
        ))}
      </div>
      {found.length === 0 ? (
        <p className="text-center text-[11px] text-zinc-500 py-6">No stickers found.</p>
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {found.slice(0, limit).map((s) => (
            <button key={s[0]} type="button" onClick={() => onPick(stickerUrl(s[0]))} title={s[2]} aria-label={s[2] || 'Sticker'} className="pk-tile aspect-square rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-noob/50 flex items-center justify-center p-1.5 cursor-pointer transition-all">
              <img src={stickerPreviewUrl(s[0])} alt="" loading="lazy" decoding="async" draggable={false} className="max-w-full max-h-full object-contain" />
            </button>
          ))}
        </div>
      )}
      {found.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="w-full py-2 rounded-xl border border-zinc-800 text-[11px] font-bold text-zinc-300 hover:border-zinc-600 cursor-pointer">
          Show more
        </button>
      )}
      <p className="text-[9px] text-zinc-600 text-center">{credit}</p>
    </div>
  );
};

// The online GIF library (GIPHY, through our server so its key is never in the app): the first 30, then 30 more each time the
// person scrolls to the bottom. configured === false means the server has no key, so only the built-in set is shown.
function useOnlineLibrary(kind: 'gifs' | 'stickers', search: string) {
  const [items, setItems] = useState<GifItem[]>([]);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const run = React.useRef(0);
  const busy = React.useRef(false);

  useEffect(() => {
    const id = ++run.current;
    setItems([]); setMore(false);
    const t = window.setTimeout(async () => {
      setLoading(true); busy.current = true;
      const res = await searchGifs(search, 0, kind);
      if (id !== run.current) return;
      busy.current = false;
      setConfigured(res.configured); setItems(res.configured ? res.gifs : []); setMore(!!res.more); setLoading(false);
    }, search ? 400 : 0);
    return () => window.clearTimeout(t);
  }, [kind, search]);

  const loadMore = React.useCallback(async () => {
    if (busy.current || !more) return;
    const id = run.current;
    busy.current = true; setLoading(true);
    const res = await searchGifs(search, items.length, kind);
    if (id !== run.current) return;
    busy.current = false; setLoading(false);
    const seen = new Set(items.map((g) => g.id));
    setItems([...items, ...res.gifs.filter((g) => !seen.has(g.id))]);
    setMore(!!res.more);
  }, [items, more, search, kind]);

  return { items, configured, loading, more, loadMore };
}

// an invisible line at the end of a list: when it scrolls into view, the next page is asked for
const LoadMore: React.FC<{ onSeen: () => void; show: boolean; loading: boolean }> = ({ onSeen, show, loading }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !show) return;
    const io = new IntersectionObserver((e) => { if (e[0]?.isIntersecting) onSeen(); }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, [onSeen, show]);
  return <div ref={ref} className="py-2 text-center text-[11px] text-zinc-500">{loading ? 'Loading more…' : ''}</div>;
};

const Chips: React.FC<{ tags: string[]; value: string | null; onChange: (t: string | null) => void; allLabel: string }> = ({ tags, value, onChange, allLabel }) => (
  <div className="flex gap-1 overflow-x-auto no-scrollbar">
    {[null, ...tags].map((t) => (
      <button key={t ?? 'all'} type="button" onClick={() => onChange(t)} data-tag={t ?? 'all'} className={`pk-chip ${value === t ? 'is-on' : ''} px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap cursor-pointer border ${value === t ? 'border-noob text-noob bg-noob/10' : 'border-zinc-800 text-zinc-400 hover:text-white'}`}>
        {t ?? allLabel}
      </button>
    ))}
  </div>
);

interface GifPanelProps {
  // the built-in set, shown first and when the online library is not switched on
  curated: (GifItem & { tag?: string })[];
  // quick feeling chips (Thanks, LOL, Love ...)
  tags?: string[];
  onPick: (url: string) => void;
}

// GIFs: with the online library switched on, every GIF in it (search, feeling chips and endless scrolling); without it, the built-in set.
export const GifPanel: React.FC<GifPanelProps> = ({ curated, tags, onPick }) => {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const search = (query.trim() || tag || '').slice(0, 60);
  const online = useOnlineLibrary('gifs', search);

  const q = query.trim().toLowerCase();
  const tagged = tag ? curated.filter((g) => g.tag === tag) : curated;
  const builtIn = q ? tagged.filter((g) => g.title.toLowerCase().includes(q) || (g.tag || '').toLowerCase().includes(q)) : tagged;
  const isOnline = online.configured === true;
  // online: the library's results first, then the matching built-in ones (no doubles)
  const list = isOnline ? [...online.items, ...builtIn] : builtIn;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={isOnline ? 'Search all GIFs' : 'Search GIFs'} className="pk-input w-full bg-zinc-900 text-xs text-white pl-8 pr-2 py-2 rounded-xl border border-zinc-800 focus:border-noob outline-none placeholder:text-zinc-600" />
      </div>
      {tags && tags.length > 0 && <Chips tags={tags} value={tag} onChange={setTag} allLabel={isOnline ? 'Trending' : `All ${curated.length}`} />}
      {list.length === 0 ? (
        <p className="text-center text-[11px] text-zinc-500 py-6">{online.loading ? 'Searching…' : 'No GIFs found.'}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {list.map((gif) => (
            <button key={gif.id} type="button" onClick={() => onPick(gif.url)} className="pk-gif group relative rounded-xl overflow-hidden border border-zinc-800 hover:border-noob transition-all cursor-pointer text-left">
              <img src={gif.preview || gif.url} alt={gif.title} loading="lazy" className="w-full h-20 object-cover group-hover:scale-105 transition-transform" />
              <span className="pk-gif-name absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-bold text-white force-white-text py-0.5 px-1 truncate">{gif.title}</span>
            </button>
          ))}
        </div>
      )}
      {isOnline && <LoadMore onSeen={online.loadMore} show={online.more} loading={online.loading && list.length > 0} />}
      {isOnline && <p className="pk-label text-[10px] font-bold text-zinc-500 text-center tracking-wide">Powered by GIPHY</p>}
    </div>
  );
};

interface MovingStickerPanelProps {
  items: (GifItem & { tag?: string })[];
  tags: string[];
  onPick: (url: string) => void;
}

// Animated stickers with a see-through background. With the online library switched on: all of its stickers (search, chips,
// endless scrolling); without it, the built-in 100.
export const MovingStickerPanel: React.FC<MovingStickerPanelProps> = ({ items, tags, onPick }) => {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const search = (query.trim() || tag || '').slice(0, 60);
  const online = useOnlineLibrary('stickers', search);
  const isOnline = online.configured === true;
  const q = query.trim().toLowerCase();
  const builtIn = (tag ? items.filter((s) => s.tag === tag) : items).filter((s) => !q || s.title.toLowerCase().includes(q));
  const list = isOnline ? [...online.items, ...builtIn] : builtIn;
  return (
    <div className="space-y-2">
      <span className="pk-label text-[10px] font-bold text-zinc-400 uppercase tracking-wider block">{isOnline ? 'Moving stickers' : `Moving stickers (${items.length})`}</span>
      {isOnline && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all stickers" className="pk-input w-full bg-zinc-900 text-xs text-white pl-8 pr-2 py-2 rounded-xl border border-zinc-800 focus:border-noob outline-none placeholder:text-zinc-600" />
        </div>
      )}
      <Chips tags={tags} value={tag} onChange={setTag} allLabel={isOnline ? 'Trending' : 'All'} />
      {list.length === 0 ? (
        <p className="text-center text-[11px] text-zinc-500 py-6">{online.loading ? 'Searching…' : 'No stickers found.'}</p>
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {list.map((s) => (
            <button key={s.id} type="button" onClick={() => onPick(s.url)} title={s.title} aria-label={s.title} className="pk-tile aspect-square rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center p-1.5 cursor-pointer transition-all" data-testid="moving-sticker">
              <img src={s.preview || s.url} alt="" loading="lazy" decoding="async" draggable={false} className="max-w-full max-h-full object-contain" />
            </button>
          ))}
        </div>
      )}
      {isOnline && <LoadMore onSeen={online.loadMore} show={online.more} loading={online.loading && list.length > 0} />}
      {isOnline && <p className="pk-label text-[10px] font-bold text-zinc-500 text-center tracking-wide">Powered by GIPHY</p>}
    </div>
  );
};
