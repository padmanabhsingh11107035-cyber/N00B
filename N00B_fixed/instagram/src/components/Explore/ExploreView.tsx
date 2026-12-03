import { Bounce } from '../Common/Bounce';
import { FriendlyEmpty } from '../Common/FriendlyEmpty';
import { UserRowsSkeleton } from '../Common/Skeletons';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  Users,
  UserCheck,
  UserPlus,
  MessageSquare,
  Sparkles,
  Heart,
  MessageCircle,
  X,
  Smile,
  Globe,
  Film,
  Layers,
  CheckCircle2,
  Share2,
  Lock,
  Briefcase,
  Clock,
  Mail,
  Phone,
  Mic,
  RefreshCw,
  ArrowDown,
  Handshake,
  User as UserIcon,
  Loader2,
  Play
} from 'lucide-react';
import { Post, Reel, User } from '../../types';
import { fetchUsersStrict, peekUsersDirectory, subscribeToOnlinePresence, type PresenceEntry } from '../../services/api';
import { mergePeople, realPeople, shufflePeople } from '../../utils/peopleList';
import { predictFollowToggle, predictFollowersCount } from '../../utils/followPredict';
import { getContactsPermissionState, findFriendsFromContacts } from '../../services/contactSync';
import { VerifiedBadge } from '../Common/VerifiedBadge';
import { PostThumbnailMedia } from '../Common/PostThumbnailMedia';
import { JoinUsModal } from './JoinUsModal';
import { LazyVideo } from '../Common/LazyVideo';
import { buildIndex, searchIndex, popularity } from '../../utils/searchEngine';
import { coverBackground } from '../Profile/ProfileCover';
import './explore.css';

// Once someone taps "Not now", don't ask again on this device — re-showing it every visit would be
// exactly the kind of nagging that makes people distrust a permission prompt.
const CONTACTS_PROMPT_DISMISSED_KEY = 'noob_contacts_prompt_dismissed_v1';

interface ToggleFollowResult {
  success: boolean;
  isFollowing: boolean;
  isFollowRequested?: boolean;
  followersCount: number;
  message?: string;
}

interface ExploreViewProps {
  currentUser?: User | null;
  posts: Post[];
  reels: Reel[];
  onSelectPost: (post: Post) => void;
  onSelectReel: (reel: Reel) => void;
  onStartChat?: (user: User) => void;
  onNavigateToUserProfile?: (user: User) => void;
  // Owns the actual follow/unfollow API call and syncs app-wide user state —
  // ExploreView must not call the API itself, only reflect the result here.
  onToggleFollowUser?: (userId: string) => Promise<ToggleFollowResult | void>;
  // The admin's "share this link" ?join=team deep link (App.tsx) resolves here — opens the Join Us
  // modal automatically once this view has actually mounted.
  autoOpenJoinTeam?: boolean;
  onAutoOpenJoinTeamHandled?: () => void;
  // Admin Control Panel → Platform: "join the NOOB team" applications open?
  joinTeamOpen?: boolean;
  // A Story hashtag sticker's tap-through arrives here — prefills the search and jumps to the
  // Posts tab, mirroring autoOpenJoinTeam's "arrive with a pending action" pattern above.
  initialSearchQuery?: string;
  onInitialSearchQueryHandled?: () => void;
}

const CATEGORIES = ['All', 'Humor', 'Gaming', 'Music', 'Art & Design', 'Vibes', 'Tech', 'Lifestyle'];
const ITEMS_PER_PAGE = 6;

const EXPLORE_HINTS = ['people', 'friends', 'creators', 'posts', 'reels', '@username', 'music', '#hashtags'];

const shuffleArr = <T,>(arr: T[]): T[] => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** people the viewer does not follow yet (never themselves), in the list's own (already shuffled) order; `second` = the other half, ordered by followers */
const suggestPeople = (all: User[], meId: string | undefined, page: number, byFollowers = false): User[] => {
  const pool = all.filter((u) => u.id !== meId && !u.isFollowing && !u.isFollowRequested);
  const ordered = byFollowers ? pool.slice().sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0)) : pool;
  return ordered.slice(page * 10, page * 10 + 10);
};

const ExplorePeopleStrip: React.FC<{ title: string; users: User[]; onOpen: (u: User) => void; onFollow: (id: string) => void; busyId: string | null | undefined }> = ({ title, users, onOpen, onFollow, busyId }) => {
  if (users.length === 0) return null;
  return (
    <section className="ex-strip" data-testid="explore-people-strip">
      <h3 className="ex-strip-title">{title}</h3>
      <div className="ex-strip-row no-scrollbar">
        {users.map((u) => (
          <div key={u.id} className="ex-pcard">
            <div className="ex-pcard-cover" style={coverBackground(u)} onClick={() => onOpen(u)} />
            <button type="button" className="ex-pcard-av" onClick={() => onOpen(u)} aria-label={`Open @${u.username}`}><img loading="lazy" decoding="async" src={u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'} alt="" referrerPolicy="no-referrer" /></button>
            <b className="ex-pcard-name truncate" onClick={() => onOpen(u)}>{u.displayName || u.username}</b>
            <span className="ex-pcard-sub block truncate">@{u.username}</span>
            <span className="ex-pcard-sub">{Intl.NumberFormat('en', { notation: 'compact' }).format(u.followersCount || 0)} followers</span>
            <button type="button" className="ex-btn ex-primary w-full justify-center" style={{ height: 34, fontSize: 13 }} onClick={() => onFollow(u.id)} disabled={busyId === u.id}>{u.accountType === 'private' ? 'Request' : 'Noob'}</button>
          </div>
        ))}
      </div>
    </section>
  );
};

export const ExploreView: React.FC<ExploreViewProps> = ({
  currentUser,
  posts,
  reels,
  onSelectPost,
  onSelectReel,
  onStartChat,
  onNavigateToUserProfile,
  onToggleFollowUser,
  autoOpenJoinTeam,
  onAutoOpenJoinTeamHandled,
  joinTeamOpen = true,
  initialSearchQuery,
  onInitialSearchQueryHandled
}) => {
  const [onlinePresence, setOnlinePresence] = useState<Record<string, PresenceEntry[]>>({});
  useEffect(() => subscribeToOnlinePresence(setOnlinePresence), []);
  const isUserOnline = (userId: string) => !!onlinePresence[userId]?.length;
  const [searchQuery, setSearchQuery] = useState('');
  const [showJoinUsModal, setShowJoinUsModal] = useState(false);

  useEffect(() => {
    if (!autoOpenJoinTeam) return;
    setShowJoinUsModal(true);
    onAutoOpenJoinTeamHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenJoinTeam]);

  useEffect(() => {
    if (!initialSearchQuery) return;
    setSearchQuery(initialSearchQuery);
    onInitialSearchQueryHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSearchQuery]);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState<'shuffled' | 'followers' | 'az' | 'new'>('shuffled');
  const [extra, setExtra] = useState<{ bio: boolean; city: boolean; interests: boolean }>({ bio: false, city: false, interests: false });
  const [peopleFilter, setPeopleFilter] = useState<'all' | 'online' | 'verified' | 'business' | 'popular' | 'private' | 'nearby'>('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [hintIdx, setHintIdx] = useState(0);
  const [listening, setListening] = useState(false);
  const searchBox = useRef<HTMLInputElement | null>(null);
  useEffect(() => { const t = window.setInterval(() => setHintIdx((n) => (n + 1) % EXPLORE_HINTS.length), 2400); return () => window.clearInterval(t); }, []);
  const startVoice = (): void => {
    const SR = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SR) { searchBox.current?.focus(); return; }
    try {
      setListening(true);
      const r = new SR(); r.lang = 'en-IN'; r.interimResults = false;
      r.onresult = (e: any) => { const t = e?.results?.[0]?.[0]?.transcript; if (t) setSearchQuery(String(t)); };
      r.onend = () => setListening(false);
      r.onerror = () => setListening(false);
      r.start();
    } catch { setListening(false); }
  };
  // People already known from an earlier visit (or from start-up) are shown at once and brought up to date in the background; the spinner is only for a first-ever load.
  const [usersList, setUsersList] = useState<User[]>(() => {
    const known = peekUsersDirectory(currentUser?.id);
    return known ? shufflePeople(realPeople(known.list)) : [];
  });
  const [loadingUsers, setLoadingUsers] = useState(usersList.length === 0);
  const [usersFailed, setUsersFailed] = useState(false);
  const usersRequest = useRef(0);
  const usersShown = useRef(usersList);
  usersShown.current = usersList;
  const usersAreEveryone = useRef(usersList.length > 0);   // the list on screen is the full list, not the answer to a typed search
  const [followLoadingId, setFollowLoadingId] = useState<string | null>(null);

  // "Find friends from your contacts" — real, native contact access exists only inside the actual
  // Android app (there is no meaningful equivalent for a website, on any browser, including on an
  // iPhone); getContactsPermissionState() already resolves to 'unsupported' everywhere else, so the
  // banner below simply never appears there.
  const [contactsPromptState, setContactsPromptState] = useState<'checking' | 'ask' | 'hidden'>('checking');
  const [contactMatches, setContactMatches] = useState<User[]>([]);
  const [loadingContactMatches, setLoadingContactMatches] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const state = await getContactsPermissionState();
      if (!alive) return;
      if (state === 'granted') {
        setContactsPromptState('hidden');
        setLoadingContactMatches(true);
        const matches = await findFriendsFromContacts();
        if (alive) {
          setContactMatches(matches);
          setLoadingContactMatches(false);
        }
      } else if (state === 'prompt' && localStorage.getItem(CONTACTS_PROMPT_DISMISSED_KEY) !== '1') {
        setContactsPromptState('ask');
      } else {
        setContactsPromptState('hidden');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const handleAllowContactsAccess = async () => {
    setContactsPromptState('hidden');
    setLoadingContactMatches(true);
    try {
      const matches = await findFriendsFromContacts();
      setContactMatches(matches);
    } finally {
      setLoadingContactMatches(false);
    }
  };

  const handleDismissContactsPrompt = () => {
    try {
      localStorage.setItem(CONTACTS_PROMPT_DISMISSED_KEY, '1');
    } catch {
      // private browsing or storage disabled — the prompt just reappears next visit, harmless
    }
    setContactsPromptState('hidden');
  };

  // Pagination & Infinite Scroll
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Explore keeps the order it was opened with (only the Home page refreshes (pull down there): no other page has a refresh button, a pull-down refresh or a timer that reloads it).
  // "Suggested for you" is shuffled every time Explore is opened (and by the shuffle button). New posts that arrive later join at the end, so the list never jumps under a finger.
  const [shuffledPosts, setShuffledPosts] = useState<Post[]>(() => shuffleArr(posts));
  const [shuffledReels, setShuffledReels] = useState<Reel[]>(() => shuffleArr(reels));
  const [peopleSeed, setPeopleSeed] = useState(0);

  // Sync shuffled items when props update (same order, fresh counts; new ones at the end)
  useEffect(() => {
    setShuffledPosts((prev) => {
      const byId = new Map(posts.map((p) => [p.id, p] as const));
      const kept = prev.filter((p) => byId.has(p.id)).map((p) => byId.get(p.id)!);
      const seen = new Set(kept.map((p) => p.id));
      return [...kept, ...shuffleArr(posts.filter((p) => !seen.has(p.id)))];
    });
  }, [posts]);

  useEffect(() => {
    setShuffledReels((prev) => {
      const byId = new Map(reels.map((r) => [r.id, r] as const));
      const kept = prev.filter((r) => byId.has(r.id)).map((r) => byId.get(r.id)!);
      const seen = new Set(kept.map((r) => r.id));
      return [...kept, ...shuffleArr(reels.filter((r) => !seen.has(r.id)))];
    });
  }, [reels]);

  // Load the registered people (without NOOB's own AI account). Only the newest request may change the screen; a failure never shows "nobody is here" - it keeps what is
  // on screen, or offers Retry when there is nothing yet.
  const loadUsers = async (query?: string) => {
    const id = ++usersRequest.current;
    const haveSome = usersShown.current.length > 0;
    if (!haveSome || query) setLoadingUsers(true);
    setUsersFailed(false);
    try {
      const res = realPeople(await fetchUsersStrict(query));
      if (id !== usersRequest.current) return;
      setUsersList(haveSome && !query && usersAreEveryone.current ? mergePeople(usersShown.current, res) : shufflePeople(res));
      usersAreEveryone.current = !query;
    } catch (err) {
      if (id !== usersRequest.current) return;
      console.error('Error fetching registered users:', err);
      setUsersFailed(true);
    } finally {
      if (id === usersRequest.current) setLoadingUsers(false);
    }
  };

  // A typed search waits for a short pause in typing; an empty search (the full list) loads at once.
  useEffect(() => {
    setVisibleCount(ITEMS_PER_PAGE);
    if (!searchQuery.trim()) { void loadUsers(''); return; }
    const t = window.setTimeout(() => { void loadUsers(searchQuery); }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Back online, or back on this tab, after a failed or empty load: try again by itself.
  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === 'hidden') return;
      if (usersShown.current.length === 0) void loadUsers(searchQuery);
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => { window.removeEventListener('online', retry); document.removeEventListener('visibilitychange', retry); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Handle follow / follow-request toggle — the actual API call lives in
  // onToggleFollowUser (App.tsx), which also syncs app-wide user state;
  // this just reflects the result back into this view's own local list.
  const handleToggleFollow = async (userId: string) => {
    // The button changes AT ONCE to what the tap will most likely turn into (utils/followPredict.ts); the answer from the server is put in when it
    // comes, and if the follow failed the old state comes back.
    const person = [...usersList, ...contactMatches].find((u) => u.id === userId);
    const before = { isFollowing: !!person?.isFollowing, isFollowRequested: !!person?.isFollowRequested };
    const show = (st: { isFollowing: boolean; isFollowRequested: boolean }, followers?: number) => {
      const patch = (u: User) => (u.id === userId ? { ...u, isFollowing: st.isFollowing, isFollowRequested: st.isFollowRequested, ...(followers !== undefined ? { followersCount: followers } : {}) } : u);
      setUsersList((prev) => prev.map(patch));
      setContactMatches((prev) => prev.map(patch));
    };
    if (person) {
      const guess = predictFollowToggle(before, person);
      show(guess, predictFollowersCount(person.followersCount, before, guess));
    }
    try {
      setFollowLoadingId(userId);
      const res = await onToggleFollowUser?.(userId);
      if (res && res.success) show({ isFollowing: !!res.isFollowing, isFollowRequested: !!res.isFollowRequested }, res.followersCount);
      else if (person) show(before, person.followersCount);
    } catch (err) {
      console.error('Follow error:', err);
      if (person) show(before, person.followersCount);
    } finally {
      setFollowLoadingId(null);
    }
  };

  // Search works like a search engine, not like "the caption must contain exactly this": every word on its own, typing mistakes and word endings
  // forgiven, related words found (music ~ songs), best match first (see utils/searchEngine.ts).
  const searchWords = searchQuery.trim();
  const postRanked = useMemo(() => {
    if (!searchWords) return null;
    const index = buildIndex<Post>(shuffledPosts.map((p) => ({
      item: p,
      boost: popularity({ views: 0, likes: p.likesCount, comments: p.commentsCount, createdAt: p.createdAt }),
      fields: [{ text: p.caption || '', weight: 5 }, { text: (p.hashtags || []).join(' '), weight: 4 }, { text: p.username || '', weight: 3 }, { text: p.category || '', weight: 2 }]
    })));
    return searchIndex<Post>(searchWords, index).map((h) => h.item);
  }, [shuffledPosts, searchWords]);
  const reelRanked = useMemo(() => {
    if (!searchWords) return null;
    const index = buildIndex<Reel>(shuffledReels.map((r) => ({
      item: r,
      boost: popularity({ views: r.viewsCount, likes: r.likesCount, comments: r.commentsCount, createdAt: r.createdAt }),
      fields: [{ text: r.caption || '', weight: 5 }, { text: r.audioTrackTitle || r.audioTrack?.title || '', weight: 4 }, { text: r.username || '', weight: 3 }]
    })));
    return searchIndex<Reel>(searchWords, index).map((h) => h.item);
  }, [shuffledReels, searchWords]);

  // Filter posts
  const filteredPosts = (postRanked ?? shuffledPosts).filter((p) => {
    const matchesCategory =
      selectedCategory === 'All' ||
      p.category?.toLowerCase() === selectedCategory.toLowerCase() ||
      (p.hashtags && p.hashtags.some((h) => h.toLowerCase().includes(selectedCategory.toLowerCase())));

    return matchesCategory;
  });

  // Filter reels
  const filteredReels = reelRanked ?? shuffledReels;

  // ONE page: "Suggested for you" (people, shuffled). A search word turns it into People, Posts and Reels results on the same page.
  const q = searchQuery.trim();
  const myCountry = (currentUser as { countryCode?: string } | undefined)?.countryCode;
  const people = usersList.filter((u) => {
    if (u.id === currentUser?.id) return false;
    if (verifiedOnly && !u.isVerified) return false;
    if (extra.bio && !(u.bio || '').trim()) return false;
    if (extra.city && !((currentUser as { city?: string } | undefined)?.city && (u.city || '').trim().toLowerCase() === String((currentUser as { city?: string }).city).trim().toLowerCase())) return false;
    if (extra.interests && !((u.interests || []).length)) return false;
    switch (peopleFilter) {
      case 'online': return isUserOnline(u.id);
      case 'verified': return !!u.isVerified;
      case 'business': return u.accountType === 'business' || !!u.isBusiness;
      case 'popular': return (u.followersCount || 0) >= 50;
      case 'private': return u.accountType === 'private';
      case 'nearby': return !!myCountry && u.countryCode === myCountry;
      default: return true;
    }
  });
  const byFollowers = (a: User, b: User): number => (b.followersCount || 0) - (a.followersCount || 0);
  const orderedPeople = sortBy === 'followers' || peopleFilter === 'popular' ? people.slice().sort(byFollowers)
    : sortBy === 'az' ? people.slice().sort((a, b) => (a.displayName || a.username || '').localeCompare(b.displayName || b.username || ''))
    : sortBy === 'new' ? people.slice().reverse()
    : people;
  const onlinePeople = usersList.filter((u) => u.id !== currentUser?.id && isUserOnline(u.id)).slice(0, 16);
  const totalItemsCount = orderedPeople.length;

  const hasMore = visibleCount < totalItemsCount;

  // IntersectionObserver for Infinite Scrolling
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMore || isLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleCount((prev) => prev + ITEMS_PER_PAGE);
            setIsLoadingMore(false);
          }, 300);
        }
      },
      { rootMargin: '200px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, totalItemsCount, visibleCount]);

  const paginatedUsers = orderedPeople.slice(0, visibleCount);

  return (
    <div
      id="explore-view-container"
      className="w-full max-w-4xl mx-auto px-3 sm:px-4 pt-3 pb-24 space-y-5 select-none relative"
    >
      {/* "Find friends from your contacts" — ask once, then show any matches right here at the top */}
      {contactsPromptState === 'ask' && (
        <div className="p-4 rounded-3xl bg-zinc-950 border border-noob/30 shadow-lg flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-noob/15 border border-noob/30 flex items-center justify-center shrink-0">
            <Phone className="w-5 h-5 text-noob" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-bold text-white">Find friends from your contacts</h3>
            <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
              See which of your phone contacts are already on NOOB, right here at the top of Explore. Your contacts are only ever used to find matches — never stored or shown to anyone else.
            </p>
            <div className="flex items-center gap-2 mt-3">
              <button
                onClick={handleAllowContactsAccess}
                className="px-3.5 py-1.5 rounded-xl bg-noob hover:bg-noob/90 text-black text-xs font-black cursor-pointer transition-colors"
              >
                Allow
              </button>
              <button
                onClick={handleDismissContactsPrompt}
                className="px-3.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer transition-colors border border-zinc-800"
              >
                Not Now
              </button>
            </div>
          </div>
          <button onClick={handleDismissContactsPrompt} className="text-zinc-500 hover:text-white cursor-pointer shrink-0" title="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {(loadingContactMatches || contactMatches.length > 0) && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5 px-1">
            <Phone className="w-3.5 h-3.5 text-noob" /> From Your Contacts
          </h3>
          {loadingContactMatches ? (
            <div className="flex items-center gap-2 text-xs text-zinc-500 px-1 py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking your contacts…
            </div>
          ) : (
            <div className="flex items-center gap-3 overflow-x-auto pb-1 scrollbar-none">
              {contactMatches.map((user) => (
                <div
                  key={user.id}
                  className="ex-contact min-w-0"
                >
                  <img loading="lazy" decoding="async"
                    onClick={() => onNavigateToUserProfile?.(user)}
                    src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
                    alt={user.username}
                    className="w-14 h-14 rounded-full object-cover cursor-pointer"
                    referrerPolicy="no-referrer"
                  />
                  <span
                    onClick={() => onNavigateToUserProfile?.(user)}
                    className="ex-name block truncate w-full cursor-pointer" style={{ fontSize: 13.5 }}
                  >
                    {user.displayName || user.username}
                  </span>
                  {user.id !== currentUser?.id && (
                    <button
                      onClick={() => handleToggleFollow(user.id)}
                      disabled={followLoadingId === user.id}
                      className={`ex-btn w-full justify-center cursor-pointer disabled:opacity-50 ${user.isFollowing || user.isFollowRequested ? 'ex-quiet' : 'ex-primary'}`}
                      style={{ height: 32, fontSize: 12.5 }}
                    >
                      {user.isFollowing ? 'Noobed' : user.isFollowRequested ? 'Requested' : 'Noob'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Zomato-style top: a half-width search pill whose hint keeps changing, a glowing mic, and a "Verified only" switch (like the Veg-mode switch) */}
      <div className="exs-top" data-testid="explore-top">
        <div className="exs-pill">
          <Search className="w-[17px] h-[17px] shrink-0" />
          <div className="exs-field">
            <input ref={searchBox} type="text" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setVisibleCount(ITEMS_PER_PAGE); }} aria-label="Search people, handles, posts and reels" enterKeyHint="search" data-testid="explore-search" />
            {!searchQuery && <span className="exs-hint" aria-hidden="true">Search <span key={hintIdx} className="exs-hintword">&ldquo;{EXPLORE_HINTS[hintIdx]}&rdquo;</span></span>}
          </div>
          {searchQuery && <button type="button" onClick={() => setSearchQuery('')} className="exs-x" aria-label="Clear search"><X className="w-4 h-4" /></button>}
        </div>
        <button type="button" className={`exs-mic${listening ? ' is-on' : ''}`} onClick={startVoice} aria-label="Search by voice" data-testid="explore-mic"><Mic className="w-[18px] h-[18px]" /></button>
        <label className="exs-veg" data-testid="explore-verified-switch"><span>VERIFIED<br />ONLY</span><input type="checkbox" checked={verifiedOnly} onChange={(e) => { setVerifiedOnly(e.target.checked); setVisibleCount(ITEMS_PER_PAGE); }} role="switch" aria-label="Verified accounts only" /><i /></label>
        {joinTeamOpen && (
          <button onClick={() => setShowJoinUsModal(true)} className="ex-icon-btn shrink-0 cursor-pointer" style={{ width: 40, height: 40, borderRadius: 14 }} title="Join the NOOB team" aria-label="Join the NOOB team"><Handshake className="w-[18px] h-[18px]" /></button>
        )}
      </div>

      {showJoinUsModal && <JoinUsModal closed={!joinTeamOpen} onClose={() => setShowJoinUsModal(false)} />}

      <div className="ex-sug-head" data-testid="explore-suggested">
        <h1>{q ? 'Results' : 'Suggested for you'}</h1>
      </div>

      <div data-testid="explore-tabs">
      <div className="ex-chips" data-testid="explore-people-chips">
        {([['all', 'All'], ['online', '● Online now'], ['verified', '✔ Verified'], ['business', '💼 Business'], ['popular', '🔥 Popular'], ['nearby', '📍 In my country'], ['private', '🔒 Private']] as const).map(([id, label]) => (
          <button key={id} onClick={() => { setPeopleFilter(id); setVisibleCount(ITEMS_PER_PAGE); }} className={`ex-chip cursor-pointer ${peopleFilter === id ? 'ex-on' : ''}`} aria-pressed={peopleFilter === id}>{label}</button>
        ))}
      </div>
      <div className="ex-chips ex-chips-2" data-testid="explore-people-sort">
        <span className="ex-chips-l">Sort</span>
        {([['shuffled', 'Mixed'], ['followers', 'Most followers'], ['az', 'A to Z'], ['new', 'Newest first']] as const).map(([id, label]) => (
          <button key={id} onClick={() => { setSortBy(id); setVisibleCount(ITEMS_PER_PAGE); }} className={`ex-chip ex-chip-s cursor-pointer ${sortBy === id ? 'ex-on' : ''}`} aria-pressed={sortBy === id}>{label}</button>
        ))}
        <span className="ex-chips-l">Only</span>
        {([['bio', 'Has a bio'], ['city', 'My city'], ['interests', 'Has interests']] as const).map(([id, label]) => (
          <button key={id} onClick={() => { setExtra((e) => ({ ...e, [id]: !e[id] })); setVisibleCount(ITEMS_PER_PAGE); }} className={`ex-chip ex-chip-s cursor-pointer ${extra[id] ? 'ex-on' : ''}`} aria-pressed={extra[id]}>{label}</button>
        ))}
      </div>
      </div>

      {/* Active now: the people who are online, as round pictures (like a story row) */}
      {!q && peopleFilter === 'all' && onlinePeople.length > 0 && (
        <section className="ex-strip" data-testid="explore-online-strip">
          <h3 className="ex-strip-title">Active now</h3>
          <div className="ex-strip-row no-scrollbar">
            {onlinePeople.map((u) => (
              <button key={u.id} type="button" className="ex-online-av" onClick={() => onNavigateToUserProfile?.(u)} aria-label={`Open @${u.username}`}>
                <span className="ex-online-pic"><img loading="lazy" decoding="async" src={u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'} alt="" referrerPolicy="no-referrer" /><i /></span>
                <span className="ex-online-name block truncate">{u.username}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* People: Facebook-style cards (cover, picture, numbers, Noob and dismiss) with an Instagram-style strip between them */}
      {loadingUsers && usersList.length === 0 ? (
        <UserRowsSkeleton rows={6} label="Finding people" />
      ) : usersList.length === 0 && usersFailed ? (
        <div className="ex-empty">
          <Users className="w-10 h-10 mx-auto mb-2 opacity-50" />
          <h3>Could not load people</h3>
          <p className="text-sm mt-1">Check your connection and try again.</p>
          <button onClick={() => { void loadUsers(searchQuery); }} className="ex-btn ex-primary mt-4 cursor-pointer">Try again</button>
        </div>
      ) : paginatedUsers.length === 0 ? (
        <FriendlyEmpty kind={q ? 'search' : 'people'} title={q ? 'No one found' : 'No one to suggest here'} text={q ? 'Try another search word.' : 'Try another filter, or switch off Verified only.'} action={q ? { label: 'Clear search', onClick: () => setSearchQuery('') } : (peopleFilter !== 'all' || verifiedOnly || extra.bio || extra.city || extra.interests) ? { label: 'Show everyone', onClick: () => { setPeopleFilter('all'); setVerifiedOnly(false); setExtra({ bio: false, city: false, interests: false }); setSortBy('shuffled'); } } : undefined} />
      ) : (
        <div className="ex-rowlist" data-testid="explore-people-grid">
          {paginatedUsers.map((user, i) => {
            const isPrivate = user.accountType === 'private';
            const isBusiness = user.accountType === 'business' || user.isBusiness;
            const compact = (n?: number) => Intl.NumberFormat('en', { notation: 'compact' }).format(n || 0);
            return (
              <React.Fragment key={user.id}>
                <article className="ex-ur" style={{ animationDelay: `${(i % 8) * 40}ms` }} data-testid="explore-person-card">
                  <button type="button" className="ex-ur-av" onClick={() => onNavigateToUserProfile?.(user)} aria-label={`Open @${user.username}`}>
                    <img loading="lazy" decoding="async" src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'} alt="" referrerPolicy="no-referrer" />
                    {isUserOnline(user.id) && <span className="ex-ur-on" />}
                  </button>
                  <div className="ex-ur-main" onClick={() => onNavigateToUserProfile?.(user)}>
                    <div className="ex-ur-name"><b className="truncate">{user.displayName || user.username}</b>{user.isVerified && <VerifiedBadge size="sm" />}</div>
                    <span className="ex-ur-handle block truncate">@{user.username}</span>
                    <div className="ex-ur-why">
                      {isUserOnline(user.id) ? <span className="ex-why is-on">● Online now</span> : null}
                      {user.isVerified ? <span className="ex-why is-v">Verified</span> : null}
                      {(user.followersCount || 0) >= 50 ? <span className="ex-why">🔥 {compact(user.followersCount)} followers</span> : <span className="ex-why">{compact(user.followersCount)} followers</span>}
                      {myCountry && user.countryCode === myCountry ? <span className="ex-why">📍 Near you</span> : null}
                      {isBusiness ? <span className="ex-why"><Briefcase className="w-3 h-3" /> Business</span> : isPrivate ? <span className="ex-why"><Lock className="w-3 h-3" /> Private</span> : null}
                    </div>
                  </div>
                  <div className="ex-ur-actions">
                    <button type="button" className={`ex-ur-follow${user.isFollowing || user.isFollowRequested ? ' is-done' : ''}`} onClick={() => handleToggleFollow(user.id)} disabled={followLoadingId === user.id}>
                      <Bounce value={user.isFollowing ? 'f' : user.isFollowRequested ? 'r' : 'n'}>{user.isFollowing ? '✓ Noobed' : user.isFollowRequested ? 'Requested' : isPrivate ? 'Request' : 'Noob'}</Bounce>
                    </button>
                    {onStartChat && <button type="button" className="ex-ur-icon" onClick={() => onStartChat(user)} aria-label={`Message @${user.username}`}><MessageSquare className="w-4 h-4" /></button>}
                  </div>
                </article>
                {!q && i === 7 && <div className="ex-pgrid-wide"><ExplorePeopleStrip key={`p-${peopleSeed}`} title="Popular right now" users={suggestPeople(usersList, currentUser?.id, 0, true)} onOpen={(u) => onNavigateToUserProfile?.(u)} onFollow={handleToggleFollow} busyId={followLoadingId} /></div>}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Searching also finds posts and reels, as plain rows (no pictures) */}
      {q && filteredPosts.length > 0 && (
        <section className="ex-strip" data-testid="explore-post-results">
          <h3 className="ex-strip-title">Posts</h3>
          <div className="ex-rows">
            {filteredPosts.slice(0, 12).map((post) => (
              <button key={post.id} type="button" className="ex-row" onClick={() => onSelectPost(post)}>
                <img loading="lazy" decoding="async" className="ex-row-av" src={post.userAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'} alt="" referrerPolicy="no-referrer" />
                <span className="ex-row-main"><b className="block truncate">{post.displayName || post.username}{post.isVerified ? ' ✔' : ''}</b><span className="ex-row-cap">{post.caption || 'Photo post'}</span></span>
                <span className="ex-row-n"><Heart className="w-3.5 h-3.5" /> {Intl.NumberFormat('en', { notation: 'compact' }).format(post.likesCount || 0)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {q && filteredReels.length > 0 && (
        <section className="ex-strip" data-testid="explore-reel-results">
          <h3 className="ex-strip-title">Reels</h3>
          <div className="ex-rows">
            {filteredReels.slice(0, 10).map((reel) => (
              <button key={reel.id} type="button" className="ex-row" onClick={() => onSelectReel(reel)}>
                <span className="ex-row-av ex-row-play"><Play className="w-4 h-4 fill-white" /></span>
                <span className="ex-row-main"><b className="block truncate">@{reel.username}</b><span className="ex-row-cap">{reel.caption || 'Reel'}</span></span>
                <span className="ex-row-n"><Play className="w-3 h-3" /> {Intl.NumberFormat('en', { notation: 'compact' }).format(reel.viewsCount || 0)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Infinite Scroll Load More Sentinel */}
      <div ref={loadMoreSentinelRef} className="w-full py-4 flex items-center justify-center">
        {isLoadingMore ? (
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 text-noob animate-spin" />
            <span>Loading more Explore items...</span>
          </div>
        ) : hasMore ? (
          <div className="h-4" />
        ) : totalItemsCount > ITEMS_PER_PAGE ? (
          <div className="text-center py-2 text-[11px] text-zinc-500 font-medium">
            ✓ End of Explore
          </div>
        ) : null}
      </div>
    </div>
  );
};
