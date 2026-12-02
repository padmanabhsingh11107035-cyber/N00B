import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { orderUnseenFirst, mergeIntoOrder, getSeenSet } from '../../utils/seenContent';
import { mergeIntoOrderPaged, NEAR_END } from '../../utils/feedPaging';
import {
  Bell,
  Video,
  Sparkles,
  RefreshCw,
  SlidersHorizontal,
  ChevronDown,
  Filter,
  CheckCircle2,
  Users,
  UserPlus,
  UserCheck,
  Heart,
  MessageCircle,
  X,
  ArrowDown,
  Loader2,
  Rocket,
  Handshake,
  Coins,
  Menu,
  Flame,
  Trophy,
  ShoppingBag,
  Music2,
  Layers,
  CupSoda,
  Gift,
  GraduationCap,

  Music,
  Bot,
  UtensilsCrossed,
  ChevronLeft
} from 'lucide-react';
import { openNoobDraw } from '../Draw/drawStore';
import { adsAvailable } from '../../ads/noobAds';
import { Repeat2, Clock, ListVideo } from 'lucide-react';
import { HomeFilterSheet } from './HomeFilterSheet';
import { HomeLiveRail } from './HomeLiveRail';
import { EMPTY_FILTER, activeCount, applyHomeFilter, isFiltered, mixPasses, readFilter, toggleExtra, toggleFrom, toggleKind, type HomeFilter } from '../../utils/homeFilter';
import { fetchFeedReposts, toggleLikePost, toggleSavePost, type FeedRepost } from '../../services/api';
import { mergeFeedReposts, type Reposter } from '../../utils/repostFeed';
import { sendLike } from '../../utils/likeSync';
import { applyLike, useLikeLedgerVersion } from '../../utils/likeLedger';
import { useLensOpen } from '../Lenses/lensStore';
import { FileText } from 'lucide-react';
import { ScrollMoreHint, useScrollMore } from './ScrollMoreHint';
import { useFullPage } from '../../utils/fullPage';
import { captureScroll, restoreScroll, usePageHidden, LAYERS_BACK_EVENT, LAYERS_CLEARED_EVENT, type ScrollSnapshot } from '../../utils/pageLayers';
import { markMenuEntry, currentMenuEntry, scrollToMenuEntry } from '../../utils/menuReturn';
import { useNoobDrawOpen } from '../Draw/drawStore';
import { Zap, MessageCircleQuestion, Smile, BarChart3 } from 'lucide-react';
import { ArrowUp } from 'lucide-react';
import { FUN_FEATURES, type FunFeature, type FunLocation } from '../../utils/funRoutes';
import { preloadNoobDraw } from '../Draw/NoobDrawHost';
import { Post, Reel, Story, User, AppNotification } from '../../types';
import { StoryTray } from '../Stories/StoryTray';
import { LoadingPage } from '../Common/LoadingPages';
import { favouriteCount, isFavourite, isPostMuted, useFeedLists } from '../../services/settingsApi';
import type { StoryTrayModel } from '../../utils/storyTray';
import { PinnedFeedSection } from './PinnedFeedSection';
import { usePinnedFeedItems, refreshPinnedFeed } from '../../services/pinnedFeed';
import { PostCard } from './PostCard';
import { notInterestedIds, hiddenAuthorIds, syncInterest } from '../../utils/feedInterest';
import { HomeMixCard, useHomeMix, useCanManagePolls, mixKey } from './HomeMix';
import { holdSongs } from '../../utils/songSound';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import { CommentsSheet } from './CommentsSheet';
import { FeedVideoWatchView } from './FeedVideoWatchView';
import { SparkXApplicationModal } from './SparkXApplicationModal';
import { JoinUsModal } from '../Explore/JoinUsModal';
import { ErrorBoundary } from '../ErrorBoundary';
import { NoobAiPage } from '../Profile/NoobAiPage';
import { MenuList, type MenuGroupSpec, type MenuItemSpec } from '../Navigation/SideMenu';
import { publishMenuGroups, clearMenuGroups } from '../../utils/menuEntries';
import { AdBanner } from '../Ads/AdBanner';
import { useFeaturesOff } from '../../utils/featureFlags';
import { funFeatureKey } from '../../utils/features';
import { MoreCreationsPage } from './MoreCreationsPage';
import { takeRestorePage, setResumePage } from '../../utils/pageResume';
import { isMainAdmin } from '../../adminAccess';
import { requestPostBonusOffer, fetchSettings, fetchPostViewCounts } from '../../services/api';
import { startsInsideOverlay } from '../../utils/pullToRefresh';
import './home.css';
import { CONTENT_CATEGORIES } from '../../data/mockData';

// The shop and the food stall (with the map and QR code libraries they use) are only fetched when somebody opens them.
const StorePage = React.lazy(() => import('../Store/StorePage').then((m) => ({ default: m.StorePage })));
const FoodStallView = React.lazy(() => import('../Store/FoodStallView').then((m) => ({ default: m.FoodStallView })));
const OurTeamPage = React.lazy(() => import('../Team/OurTeamPage'));
const AnonymousMessagesPage = React.lazy(() => import('../Anonymous/AnonymousMessagesPage').then((m) => ({ default: m.AnonymousMessagesPage })));
const preloadOurTeam = () => { void import('../Team/OurTeamPage'); };
const preloadFunHub = () => { void import('../Fun/FunHub'); };
// The four Fun pages in the menu, with the icon each one wears there.
const FUN_MENU_ICONS: Record<FunFeature, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = { 'this-or-that': Zap, ask: MessageCircleQuestion, mood: Smile, polls: BarChart3 };
const DailyNoobView = React.lazy(() => import('../Daily/DailyNoobView').then((m) => ({ default: m.DailyNoobView })));
const NoobRoomsLobbyView = React.lazy(() => import('../NoobRooms/NoobRoomsLobbyView').then((m) => ({ default: m.NoobRoomsLobbyView })));
const GuessTheSongView = React.lazy(() => import('../NoobRooms/GuessTheSongView').then((m) => ({ default: m.GuessTheSongView })));
const LiveLoungePage = React.lazy(() => import('../Profile/LiveLoungePage').then((m) => ({ default: m.LiveLoungePage })));
const CustomerSupportModal = React.lazy(() => import('../Support/CustomerSupportModal').then((m) => ({ default: m.CustomerSupportModal })));

// A visible spinner instead of a blank Suspense fallback — on a slow connection the first tap of any
// of these menu items could otherwise look like it did nothing for several seconds.
const LazyFallback: React.FC = () => <LoadingPage />;

interface FeedViewProps {
  currentUser: User;
  posts: Post[];
  stories: Story[];
  // Who is in the home-page story tray and in which order (utils/storyTray.ts); `stories` is kept for callers that only need the raw list.
  storyTray: StoryTrayModel;
  reels?: Reel[];
  unreadNotificationCount?: number;
  unreadChatCount?: number;
  latestNotification?: AppNotification | null;
  notificationSettingsEnabled?: boolean;
  onToggleLike: (postId: string) => void;
  onToggleSave: (postId: string) => void;
  onToggleArchive: (postId: string) => void;
  onToggleComments: (postId: string) => void;
  onToggleLikeCount: (postId: string) => void;
  onDeletePost: (postId: string) => void;
  onDeleteSlide?: (postId: string, slideId: string) => void;
  onOpenStoryViewer: (index: number, peek?: boolean) => void;   // an index into storyTray.viewerStories
  onOpenCreateStory: () => void;
  // Create moved to this header (used to be a bottom-nav tab) — opens the post/reel picker.
  onOpenPostCreation?: () => void;
  onOpenStatusNoteModal: () => void;
  onClearStatusNote?: () => void;
  onOpenNotifications: () => void;
  onRefreshFeed: () => void;
  // Paged Home feed (build switch VITE_FEED_PAGING=1; both are left out when it is off and Home behaves exactly as before): ask for the next older page when few posts are left below,
  // and the ids that arrived as such an older page (they are laid out AFTER what is already ordered, never above it).
  onNeedMorePosts?: () => void;
  appendedPostIds?: ReadonlySet<string>;
  onNavigateToPost?: (postId: string) => void;
  onNavigateToReel?: (reelId: string) => void;
  onNavigateToVideo?: (videoId: string) => void;
  onNavigateToLive?: (stream: import('../../services/supabaseApi').LiveStreamSummary) => void;
  /** Watch history, playlists or liked videos (the video player page opens on it, closing goes back to Home) */
  onOpenVideoPage?: (page: 'history' | 'playlists' | 'liked') => void;
  // A specific post to scroll to and highlight (e.g. tapped from a profile grid or Explore) — the
  // feed is shuffled and paginated, so without this the target post may not even be rendered yet.
  initialPostId?: string;
  onInitialPostIdHandled?: () => void;
  onNavigateToProfile?: (user: User) => void;
  // The Fun pages of the three-line menu (This or That, Ask Me Anything, Mood Status, Public Polls): they open on top of this page.
  onOpenFunPage?: (loc: FunLocation) => void;
  // The pages that do not fit on the bottom bar (the Videos feed and Music) open from the menu here.
  onOpenTab?: (tab: 'videos' | 'music') => void;   // Music has its own button at the top of this page, so the menu lists only Videos
  musicHidden?: boolean;
  onToggleFollowUser?: (userId: string) => Promise<{ success: boolean; isFollowing: boolean; isFollowRequested?: boolean } | void>;
  // Admin Control Panel → Platform switches (both open unless switched off)
  sparkxOpen?: boolean;
  joinTeamOpen?: boolean;
  // For the hamburger menu's Live Lounge entry (LiveLoungePage needs the full user list to invite people).
  allUsers?: User[];
  onUserUpdated?: (user: User) => void;
}

const POSTS_PER_PAGE = 4;
const categories = ['All', 'gaming', 'tech', 'code', 'robotics', 'cad', 'fashion', 'art', 'others'];

// Posts this person hasn't seen yet (newest first) go on top; everything they've already seen, and
// their own posts, is shuffled in behind them.
const buildFeedOrder = (posts: Post[], userId: string): string[] => orderUnseenFirst(posts, userId, 'posts').map((p) => p.id);

export const FeedView: React.FC<FeedViewProps> = ({
  currentUser,
  posts,
  stories,
  storyTray,
  reels = [],
  unreadNotificationCount = 0,
  unreadChatCount = 0,
  latestNotification,
  notificationSettingsEnabled = true,
  onToggleLike,
  onToggleSave,
  onToggleArchive,
  onToggleComments,
  onToggleLikeCount,
  onDeletePost,
  onDeleteSlide,
  onOpenStoryViewer,
  onOpenCreateStory,
  onOpenPostCreation,
  onOpenStatusNoteModal,
  onOpenNotifications,
  onRefreshFeed,
  onNeedMorePosts,
  appendedPostIds,
  onNavigateToPost,
  onNavigateToReel,
  onNavigateToVideo,
  onNavigateToLive,
  onOpenVideoPage,
  onNavigateToProfile,
  onOpenFunPage,
  onOpenTab,
  musicHidden = false,
  onToggleFollowUser,
  sparkxOpen = true,
  joinTeamOpen = true,
  allUsers = [],
  onUserUpdated,
  initialPostId,
  onInitialPostIdHandled
}) => {
  const [activeFeedFilter, setActiveFeedFilter] = useState<'foryou' | 'following' | 'favourites'>('foryou');
  const [showJoinUsModal, setShowJoinUsModal] = useState(false);
  const [selectedPostForComments, setSelectedPostForComments] = useState<Post | null>(null);
  const [watchVideoPost, setWatchVideoPost] = useState<Post | null>(null);
  // the songs on posts stay quiet while the full video page or the Music player makes its own sound
  const { isPlaying: musicPlaying } = useMusicPlayer();
  useEffect(() => (watchVideoPost || musicPlaying ? holdSongs() : undefined), [watchVideoPost, musicPlaying]);
  const [hiddenAdIds, setHiddenAdIds] = useState<string[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [isRefreshing, setIsRefreshing] = useState(false);
  // what the people you follow reposted (loaded when the Following tab is open, again after a pull-to-refresh)
  const [feedReposts, setFeedReposts] = useState<FeedRepost[]>([]);
  const [extraPatch, setExtraPatch] = useState<Record<string, Partial<Post>>>({});
  useEffect(() => {
    if (activeFeedFilter !== 'following' || isRefreshing) return;
    let alive = true;
    void fetchFeedReposts(20).then((list) => { if (alive) setFeedReposts(list); });
    return () => { alive = false; };
  }, [activeFeedFilter, isRefreshing, currentUser.id]);
  const [isTopBannerDismissed, setIsTopBannerDismissed] = useState(false);
  const [isEarnPointsBannerDismissed, setIsEarnPointsBannerDismissed] = useState(false);
  const [bonusOfferAmount, setBonusOfferAmount] = useState<number | null>(null);
  // the pages the administrator has switched off for users have no entry in the menu
  const featuresOff = useFeaturesOff();
  const featOn = (key: string) => !featuresOff.has(key);
  const [showNoobMenu, setShowNoobMenu] = useState(false);
  // the "Scroll for more" doodle at the bottom of the three-line menu, while the list is cut off
  const menuScroll = useScrollMore(showNoobMenu);
  // The menu page that was open when the app was closed / refreshed opens again (see utils/pageResume.ts).
  const [restoredPage] = useState(() => takeRestorePage(currentUser.id));
  const [showSuggestionBox, setShowSuggestionBox] = useState(restoredPage === 'suggestions');
  const [showDailyNoob, setShowDailyNoob] = useState(restoredPage === 'daily');
  const [showOurTeam, setShowOurTeam] = useState(false);
  const [showCreations, setShowCreations] = useState(false);
  // Anonymous Messages has its own address (/anonymous) so it can be opened and shared directly; the menu entry opens it, closing goes back to the home address.
  const [showAnonymous, setShowAnonymous] = useState(() => {
    if (typeof window === 'undefined' || window.location.pathname.replace(/\/+$/, '') !== '/anonymous') return false;
    if (isMainAdmin(currentUser)) return true;
    try { window.history.replaceState(null, '', '/' + window.location.search); } catch { /* Home opens anyway */ }   // the thoughts are on Home now
    return false;
  });
  const closeAnonymous = () => {
    try { window.history.replaceState(null, '', '/' + window.location.search); } catch { /* nothing to undo */ }
    setShowAnonymous(false);
  };

  const [showNoobRooms, setShowNoobRooms] = useState(restoredPage === 'rooms');
  const [showGuessTheSong, setShowGuessTheSong] = useState(restoredPage === 'song');
  const [showLiveLoungePage, setShowLiveLoungePage] = useState(restoredPage === 'lounge');
  const [showStorePage, setShowStorePage] = useState(restoredPage === 'store');
  const [showFoodStall, setShowFoodStall] = useState(restoredPage === 'food');
  const [foodStallVisible, setFoodStallVisible] = useState(false);
  const [foodStallComingSoon, setFoodStallComingSoon] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchSettings().then((s) => {
      if (!alive) return;
      setFoodStallVisible(!!s.foodStallVisible);
      setFoodStallComingSoon(!!s.foodStallComingSoon);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [showNoobAi, setShowNoobAi] = useState(restoredPage === 'ai');
  const [showSupportModal, setShowSupportModal] = useState(restoredPage === 'support');
  const [showSparkXModal, setShowSparkXModal] = useState(false);

  // Keeps note of which menu page is open (null once it is closed). A layout effect, so it is noted before the page's own effects
  // start saving their progress.
  const openPage = showDailyNoob ? 'daily' : showNoobRooms ? 'rooms' : showGuessTheSong ? 'song' : showLiveLoungePage ? 'lounge'
    : showStorePage ? 'store' : showFoodStall ? 'food' : showNoobAi ? 'ai' : showSupportModal ? 'support' : showSuggestionBox ? 'suggestions' : null;
  useLayoutEffect(() => { setResumePage(currentUser.id, openPage); }, [currentUser.id, openPage]);

  // Rolled once per mount, not re-rolled on every render — the amount has to stay the same between
  // when it's shown and when "Accept" is tapped, otherwise the number on screen would lie.
  useEffect(() => {
    if (!onOpenPostCreation) return;
    let alive = true;
    requestPostBonusOffer().then((res) => {
      if (alive && res.available && typeof res.amount === 'number') setBonusOfferAmount(res.amount);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Feed order: frozen between re-renders (so scrolling never reshuffles content under someone's
  // thumb). Built when the feed opens: anything new to this person on top, newest first, then what
  // they've already seen shuffled. When the set of posts later changes (a new post arrives, one is
  // removed) the existing order is kept and new unseen posts are added on top; only an explicit
  // pull-to-refresh rebuilds it from scratch, which is also what moves just-viewed posts back into the mix.
  const [feedOrder, setFeedOrder] = useState<string[]>(() => buildFeedOrder(posts, currentUser.id));
  const [refreshNonce, setRefreshNonce] = useState(0);
  // Anonymous thoughts and public polls are part of Home: they sit between the posts of the plain "For You" feed (not in a topic, Following or Favourites)
  const [interestTick, setInterestTick] = useState(0);
  useEffect(() => { let alive = true; void syncInterest().then((ok) => { if (alive && ok) setInterestTick((n) => n + 1); }); return () => { alive = false; }; }, []);   // the person's answers from the server (once per start)
  const noInterestFrozen = useMemo(() => notInterestedIds('post'), [refreshNonce, interestTick]);
  const hiddenAuthorsFrozen = useMemo(() => hiddenAuthorIds(), [refreshNonce, interestTick]);   // read again only when Home is refreshed: a post marked "Not interested" folds away in place (with Undo) instead of vanishing
  const mix = useHomeMix(featOn('anonymous'), featOn('fun-polls'), refreshNonce, featOn('videos'), false, featOn('featured'), featOn('ads') && adsAvailable());   // the lives are not in the mix any more: they sit on top of Home (HomeLiveRail)
  const canManagePolls = useCanManagePolls(featOn('fun-polls'));
  // the Filters sheet next to the topic pills (utils/homeFilter.ts): kept on this phone, so it is still there the next time Home opens
  const [homeFilter, setHomeFilter] = useState<HomeFilter>(() => { try { return readFilter(JSON.parse(localStorage.getItem('noob_home_filter_v1') || 'null')); } catch { return EMPTY_FILTER; } });
  const [showFilter, setShowFilter] = useState(false);
  // Zomato-style details: a "Back to top" pill shows after a long scroll
  const [showTop, setShowTop] = useState(false);
  const [scrolled, setScrolled] = useState(false);   // the frosted panel is showing: it comes down while you scroll down, and goes away at the first little scroll up
  const [glassTop, setGlassTop] = useState(0);
  const HOME_TIPS = ['Tip · Hold a story to peek at it', 'Tip · Double-tap a post to like it', 'Tip · Pull down to refresh', 'Tip · Filters remember your choices', 'Tip · Swipe the chips for more topics'];
  const [tipIdx, setTipIdx] = useState(0);
  useEffect(() => { const t = window.setInterval(() => setTipIdx((i) => (i + 1) % 5), 3200); return () => window.clearInterval(t); }, []);
  useEffect(() => {
    let lastY = window.scrollY || 0;
    const onScroll = () => {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      setShowTop((v) => (v ? y > 500 : y > 1400));
      setGlassTop(Math.max(0, Math.round(headerRef.current?.getBoundingClientRect().bottom ?? 0)));
      const dy = y - lastY;
      if (y <= 8) setScrolled(false);
      else if (dy > 3) setScrolled(true);
      else if (dy < -3) setScrolled(false);
      if (Math.abs(dy) > 3) lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // "Most viewed": how many different people viewed each post, asked from the database only when that order is chosen (once per post)
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  const askedViews = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (homeFilter.sort !== 'viewed') return;
    const need = posts.map((p) => p.id).filter((id) => !askedViews.current.has(id)).slice(0, 200);
    if (!need.length) return;
    need.forEach((id) => askedViews.current.add(id));
    void fetchPostViewCounts(need).then((r) => { if (Object.keys(r).length) setViewCounts((prev) => ({ ...prev, ...r })); });
  }, [homeFilter.sort, posts]);
  useEffect(() => { try { if (isFiltered(homeFilter)) localStorage.setItem('noob_home_filter_v1', JSON.stringify(homeFilter)); else localStorage.removeItem('noob_home_filter_v1'); } catch { /* the filter simply is not remembered */ } }, [homeFilter]);
  // the thoughts, polls, videos and streams that pass the filter (each keeps the place it was given)
  const mixView = useMemo(() => {
    if (!isFiltered(homeFilter)) return { items: mix.items, slots: mix.slots };
    const now = Date.now();
    const keep = mix.items.map((it) => mixPasses(it, homeFilter, now));
    return { items: mix.items.filter((_, i) => keep[i]), slots: mix.slots.filter((_, i) => keep[i]) };
  }, [mix.items, mix.slots, homeFilter]);
  const mixOn = activeFeedFilter === 'foryou' && activeCategory === 'All';
  const lastRefreshNonceRef = useRef(0);
  const postIdsKey = posts.map((p) => p.id).join(',');
  const appendedPostIdsRef = useRef(appendedPostIds);
  appendedPostIdsRef.current = appendedPostIds;
  // The first posts of a visit: the order is made ONCE, in the render that first has posts, and the effect below keeps that very order. (Before, the first render showed the posts as they came, newest
  // first, and the effect then swapped in the shuffled order: the first post flashed on every open.)
  const firstOrderRef = useRef<string[] | null>(null);
  if (feedOrder.length > 0) firstOrderRef.current = null;
  else if (posts.length > 0 && !firstOrderRef.current) firstOrderRef.current = buildFeedOrder(posts, currentUser.id);
  useEffect(() => {
    const refreshed = lastRefreshNonceRef.current !== refreshNonce;
    lastRefreshNonceRef.current = refreshNonce;
    const appended = appendedPostIdsRef.current;
    setFeedOrder((prev) => (refreshed ? buildFeedOrder(posts, currentUser.id) : prev.length === 0 && firstOrderRef.current ? firstOrderRef.current : appended ? mergeIntoOrderPaged(prev, posts, currentUser.id, 'posts', appended, getSeenSet(currentUser.id, 'posts')) : mergeIntoOrder(prev, posts, currentUser.id, 'posts')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postIdsKey, refreshNonce]);

  // Infinite Scroll State
  const [visibleCount, setVisibleCount] = useState(POSTS_PER_PAGE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Pull-to-refresh Touch State
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // The pages of the three-line menu are separate pages. While one is open the Home page behind it is HIDDEN (not just covered): nothing of it can show through when the keyboard
  // pushes the screen up or a finger drags past the end of the page, its videos and songs stop, and the app knows this is not the place to refresh. When the page is closed Home
  // comes back exactly as it was: same posts, same place (the scroll is noted when the menu is opened, which is always before any of its pages).
  const drawOpen = useNoobDrawOpen();
  const menuPageOpen = !!(showAnonymous || showOurTeam || showCreations || openPage || drawOpen);
  useFullPage(menuPageOpen);
  const homeSnapshot = useRef<ScrollSnapshot | null>(null);
  useEffect(() => { if (showNoobMenu) homeSnapshot.current = captureScroll(containerRef.current, 'feed'); }, [showNoobMenu]);
  const menuPageWasOpen = useRef(false);
  useLayoutEffect(() => {
    if (menuPageWasOpen.current && !menuPageOpen && homeSnapshot.current) { restoreScroll(homeSnapshot.current); homeSnapshot.current = null; }
    menuPageWasOpen.current = menuPageOpen;
  }, [menuPageOpen]);

  // Back to the three-line menu: a page that was opened from the menu drops the person back in the menu, at the button they pressed, when it is closed (utils/menuReturn.ts).
  // The pages of this file, Draw and Study are seen closing right here; the Fun pages are layers of the app (utils/pageLayers.tsx), which says so with an event when the
  // person goes back from the last layer. Nothing happens when Home is not on screen (another tab was opened meanwhile) or when the page was not opened from the menu.
  const pageHidden = usePageHidden();
  const pageHiddenRef = useRef(pageHidden);
  pageHiddenRef.current = pageHidden;
  const lensesOpen = useLensOpen();
  const entryPageOpen = !!(menuPageOpen || showJoinUsModal || showSparkXModal || lensesOpen);
  const entryPageWasOpen = useRef(false);
  const backToMenu = () => {
    const id = currentMenuEntry();
    if (!id) return;
    markMenuEntry(null);
    if (window.matchMedia?.('(min-width: 768px)').matches) return;   // a tablet / computer has the long strip, not the three-line menu: nothing to come back to
    setShowNoobMenu(true);
    scrollToMenuEntry(id);
  };
  useLayoutEffect(() => {
    if (entryPageWasOpen.current && !entryPageOpen) { if (pageHiddenRef.current) markMenuEntry(null); else backToMenu(); }
    entryPageWasOpen.current = entryPageOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryPageOpen]);
  useEffect(() => {
    const onBack = () => { const id = currentMenuEntry(); if (id && id.startsWith('fun-') && !pageHiddenRef.current) backToMenu(); };
    const onCleared = () => { const id = currentMenuEntry(); if (id && id.startsWith('fun-')) markMenuEntry(null); };
    window.addEventListener(LAYERS_BACK_EVENT, onBack);
    window.addEventListener(LAYERS_CLEARED_EVENT, onCleared);
    return () => { window.removeEventListener(LAYERS_BACK_EVENT, onBack); window.removeEventListener(LAYERS_CLEARED_EVENT, onCleared); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    onRefreshFeed();
    void refreshPinnedFeed(true);
    setVisibleCount(POSTS_PER_PAGE);
    setTimeout(() => {
      setIsRefreshing(false);
      setPullDistance(0);
      setRefreshNonce((n) => n + 1);
    }, 700);
  };

  const handleHideAd = (postId: string) => {
    setHiddenAdIds([...hiddenAdIds, postId]);
  };

  // Display order follows feedOrder (unseen first, then shuffled), not the raw posts array.
  const postsById = new Map(posts.map((p) => [p.id, p]));
  const shownOrder = feedOrder.length === 0 && firstOrderRef.current ? firstOrderRef.current : feedOrder;
  const orderedPosts = shownOrder.map((id) => postsById.get(id)).filter((p): p is Post => !!p);
  // A post that arrived after the last rebuild (e.g. between renders, before the effect above has
  // run) has no spot in feedOrder yet — tack it on at the front rather than hiding it.
  const knownIds = new Set(shownOrder);
  const notYetOrdered = posts.filter((p) => !knownIds.has(p.id));
  // an older page that has just arrived waits at the END (that is where its place is), only really new posts wait at the front
  const notYetEnd = notYetOrdered.filter((p) => appendedPostIds?.has(p.id));
  const notYetFront = notYetOrdered.filter((p) => !appendedPostIds?.has(p.id));

  // Filter posts
  let filteredPosts = [...new Map([...notYetFront, ...orderedPosts, ...notYetEnd].map((p) => [p.id, p] as const)).values()].filter((p) => !hiddenAdIds.includes(p.id));   // one card per post, whatever the lists above hold

  if (activeCategory !== 'All') {
    filteredPosts = filteredPosts.filter(
      (p) =>
        p.category?.toLowerCase() === activeCategory.toLowerCase() ||
        p.hashtags.some((h) => h.toLowerCase().includes(activeCategory.toLowerCase()))
    );
  }

  // Muted accounts (Settings and activity): their posts and reels do not show up here. Your own posts always do.
  const listsVersion = useFeedLists();     // redraw when the muted / favourite lists change
  // the Favourites tab only exists while there are favourites: if the last one is removed, go back to For You
  useEffect(() => { if (activeFeedFilter === 'favourites' && favouriteCount() === 0) setActiveFeedFilter('foryou'); }, [listsVersion, activeFeedFilter]);
  filteredPosts = filteredPosts.filter((p) => p.userId === currentUser.id || !isPostMuted(p.userId));
  if (noInterestFrozen.size || hiddenAuthorsFrozen.size) filteredPosts = filteredPosts.filter((p) => !noInterestFrozen.has(p.id) && !(p.userId !== currentUser.id && hiddenAuthorsFrozen.has(p.userId)));   // "Not interested" in the three-dot sheet

  // Reposts of the people you follow (Following tab only): the original is shown as an ordinary card with a "Reposted by" line (see utils/repostFeed.ts).
  const likeLedgerVersion = useLikeLedgerVersion();   // redraw when a heart is pressed on a repost-only card
  const repostedBy: Record<string, Reposter> = {};
  const repostOnlyIds = new Set<string>();
  if (activeFeedFilter === 'following' && feedReposts.length > 0) {
    const wantedCategory = activeCategory.toLowerCase();
    const merged = mergeFeedReposts<Post>(filteredPosts, feedReposts as Array<FeedRepost & { item: Post }>, {
      ownUserId: currentUser.id,
      isHidden: (item, rp) =>
        hiddenAdIds.includes(item.id) || isPostMuted(item.userId) || isPostMuted(rp.id) || item.userId === currentUser.id ||
        (activeCategory !== 'All' && !(item.category?.toLowerCase() === wantedCategory || (item.hashtags || []).some((h) => h.toLowerCase().includes(wantedCategory)))),
    });
    Object.assign(repostedBy, merged.repostedBy);
    merged.added.forEach((id) => repostOnlyIds.add(id));
    filteredPosts = merged.posts.map((p) => (repostOnlyIds.has(p.id) ? applyLike({ ...p, ...(extraPatch[p.id] || {}) }, 'post') : p));
  }
  void likeLedgerVersion;

  // Favourites: only posts from the accounts you marked as favourites.
  if (activeFeedFilter === 'favourites') filteredPosts = filteredPosts.filter((p) => isFavourite(p.userId));

  // Following: only posts from the accounts you follow.
  if (activeFeedFilter === 'following') {
    const following = new Set(currentUser.followingIds || []);
    filteredPosts = filteredPosts.filter((p) => following.has(p.userId));
  }

  // The Filters sheet: the content kinds, the order, your activity, the time, who from and the extras (utils/homeFilter.ts)
  const filterCtx = { userId: currentUser.id, following: new Set<string>(currentUser.followingIds || []), seen: getSeenSet(currentUser.id, 'posts'), now: Date.now(), views: viewCounts };
  const preFilterPosts = filteredPosts;
  filteredPosts = applyHomeFilter(filteredPosts, homeFilter, filterCtx);
  const countForFilter = (f: HomeFilter): number => applyHomeFilter(preFilterPosts, f, filterCtx).length + (mixOn ? mix.items.filter((it) => mixPasses(it, f, filterCtx.now)).length : 0);

  // What the admin pinned to the top of the Feed: shown above everything in the plain "For You / All" view, and a pinned post is not
  // repeated further down the list.
  const pinnedItems = usePinnedFeedItems();
  const showPinned = activeCategory === 'All' && activeFeedFilter === 'foryou' && pinnedItems.length > 0;
  const pinnedPostIds = new Set(showPinned ? pinnedItems.filter((i) => i.kind === 'post' && i.post).map((i) => i.itemId) : []);
  if (pinnedPostIds.size > 0) filteredPosts = filteredPosts.filter((p) => !pinnedPostIds.has(p.id));
  useEffect(() => { void refreshPinnedFeed(true); }, [currentUser.id]);

  // A card that only exists here because somebody reposted it is not in the app's list of posts, so the heart and the bookmark are handled here.
  const likeRepostOnly = (postId: string) => {
    const before = filteredPosts.find((p) => p.id === postId);
    if (!before) return;
    const want = !before.isLiked;
    const show = (isLiked: boolean, likesCount: number) => setExtraPatch((prev) => ({ ...prev, [postId]: { ...prev[postId], isLiked, likesCount } }));
    show(want, Math.max(0, before.likesCount + (want ? 1 : -1)));
    sendLike(`post:${postId}`, want, () => toggleLikePost(postId), (r) => show(r.isLiked, r.likesCount), () => show(before.isLiked, before.likesCount));
  };
  const saveRepostOnly = async (postId: string) => {
    try { const res = await toggleSavePost(postId); setExtraPatch((prev) => ({ ...prev, [postId]: { ...prev[postId], isSaved: res.isSaved } })); } catch { /* the bookmark stays as it was */ }
  };
  const openReposter = (rp: Reposter) => {
    const known = allUsers.find((u) => u.id === rp.id);
    onNavigateToProfile?.(known ?? ({ id: rp.id, username: rp.username, displayName: rp.displayName, avatar: rp.avatar } as User));
  };
  const renderPostCard = (post: Post) => {
    const card = renderPostCardBody(post);
    const by = repostedBy[post.id];
    if (!by) return card;
    return (
      <div key={post.id} data-testid="reposted-by-card">
        <div className="flex items-center gap-1.5 min-w-0 px-2 pb-1.5 text-[12px] font-semibold text-zinc-400">
          <Repeat2 className="w-3.5 h-3.5 shrink-0" />
          <span className="shrink-0">Reposted by</span>
          <button type="button" data-testid="reposted-by-name" onClick={() => openReposter(by)} className="min-w-0 truncate text-white font-bold cursor-pointer">{by.displayName || by.username}</button>
        </div>
        {card}
      </div>
    );
  };
  const renderPostCardBody = (post: Post) => (
    <PostCard
      key={post.id}
      post={post}
      currentUser={currentUser}
      onToggleLike={(id) => (repostOnlyIds.has(id) ? likeRepostOnly(id) : onToggleLike(id))}
      onToggleSave={(id) => (repostOnlyIds.has(id) ? void saveRepostOnly(id) : onToggleSave(id))}
      onOpenComments={(p) => setSelectedPostForComments(p)}
      onToggleArchive={onToggleArchive}
      onToggleComments={onToggleComments}
      onToggleLikeCount={onToggleLikeCount}
      onDeletePost={onDeletePost}
      onDeleteSlide={onDeleteSlide}
      onHideAd={handleHideAd}
      onSelectCategory={(cat) => setActiveCategory(cat)}
      onNavigateToProfile={onNavigateToProfile}
      allUsers={allUsers}
      onToggleFollowUser={onToggleFollowUser}
      onOpenVideoWatch={(p) => setWatchVideoPost(p)}
    />
  );

  const paginatedPosts = filteredPosts.slice(0, visibleCount);
  const hasMore = visibleCount < filteredPosts.length;

  const headerRef = useRef<HTMLElement | null>(null);
  const postListRef = useRef<HTMLElement | null>(null);
  const alignSessionRef = useRef<{ id: string; stop: (notify: boolean) => void } | null>(null);
  useEffect(() => () => alignSessionRef.current?.stop(true), []);   // leaving the feed early still clears the pending jump
  const startAlignToPost = (postId: string) => {
    alignSessionRef.current?.stop(false);
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let observer: ResizeObserver | null = null;
    const userEvents = ['wheel', 'touchstart', 'mousedown', 'keydown'] as const;
    const align = () => {
      if (done) return;
      const el = document.getElementById(`post-card-${postId}`);
      if (!el) return;
      const headerHeight = headerRef.current?.getBoundingClientRect().height ?? 0;
      const target = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - headerHeight - 8));
      if (Math.abs(window.scrollY - target) > 1) window.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior });
    };
    const stop = (notify: boolean) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      observer?.disconnect();
      userEvents.forEach((ev) => window.removeEventListener(ev, onUser));
      if (alignSessionRef.current?.id === postId) alignSessionRef.current = null;
      if (notify) onInitialPostIdHandled?.();
    };
    const onUser = () => stop(true);
    userEvents.forEach((ev) => window.addEventListener(ev, onUser, { passive: true }));
    if (typeof ResizeObserver !== 'undefined' && postListRef.current) {
      observer = new ResizeObserver(align);
      observer.observe(postListRef.current);
    }
    [0, 60, 160, 320, 600, 1000, 1600, 2400].forEach((ms) => timers.push(setTimeout(align, ms)));
    timers.push(setTimeout(() => stop(true), 3000));
    alignSessionRef.current = { id: postId, stop };
    align();
  };

  // Deep-linking to one specific post (from a profile grid, Explore, etc.): the feed is shuffled and
  // paginated, so the target post may not be in filteredPosts at all yet (wrong filter/tab) or may
  // sit past the currently-rendered page — in either case scrollIntoView would silently find nothing
  // and leave the view wherever it already was, which is exactly the "always lands on the top post"
  // bug this fixes. Widening visibleCount to include it guarantees its DOM node exists before the
  // scroll attempt below.
  useEffect(() => {
    if (!initialPostId) return;
    // a pinned post is drawn in the pinned section at the top: it is already on the page
    if (pinnedPostIds.has(initialPostId)) {
      if (alignSessionRef.current?.id !== initialPostId) startAlignToPost(initialPostId);
      return;
    }
    const idx = filteredPosts.findIndex((p) => p.id === initialPostId);
    if (idx === -1) {
      if (activeFeedFilter !== 'foryou') setActiveFeedFilter('foryou');
      if (activeCategory !== 'All') setActiveCategory('All');
      return;
    }
    // Show the post and a few after it: a post at the very bottom of what is rendered cannot be scrolled up to the top of the screen.
    const needed = Math.min(filteredPosts.length, idx + 1 + POSTS_PER_PAGE);
    if (visibleCount < needed) {
      setVisibleCount(needed);
      return;
    }
    // The post is on the page: take it to the top of the screen and KEEP it there while the pictures and videos above it finish
    // loading (they change the page's height after the first scroll, which used to leave the post 2-3 posts away from where the
    // person had tapped). Stops the moment they scroll or touch the screen themselves.
    if (alignSessionRef.current?.id !== initialPostId) startAlignToPost(initialPostId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPostId, filteredPosts.length, visibleCount, activeFeedFilter, activeCategory]);

  // Paged feed: when few posts are left below what is drawn, ask for the next older page (the App shares one request at a time and knows when the end is reached).
  const needMoreRef = useRef(onNeedMorePosts);
  needMoreRef.current = onNeedMorePosts;
  useEffect(() => {
    if (needMoreRef.current && filteredPosts.length - visibleCount <= NEAR_END) needMoreRef.current();
  }, [filteredPosts.length, visibleCount, activeFeedFilter, activeCategory]);

  // IntersectionObserver for lag-free infinite scrolling
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMore || isLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !isLoadingMore) {
          setIsLoadingMore(true);
          setTimeout(() => {
            setVisibleCount((prev) => Math.min(prev + POSTS_PER_PAGE, filteredPosts.length));
            setIsLoadingMore(false);
          }, 350);
        }
      },
      { rootMargin: '250px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, filteredPosts.length, visibleCount]);

  // Touch handlers for Pull-to-Refresh
  const handleTouchStart = (e: React.TouchEvent) => {
    // a finger that lands on a menu / sheet / pop-up drawn over the page is scrolling that, never pulling the page
    if (startsInsideOverlay(e.target, e.currentTarget)) return;
    if (window.scrollY <= 5) {
      touchStartY.current = e.touches[0].clientY;
      setIsPulling(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current === null || window.scrollY > 10) return;
    const currentY = e.touches[0].clientY;
    const diff = currentY - touchStartY.current;
    if (diff > 0) {
      // Apply elastic resistance
      const elastic = Math.min(diff * 0.45, 90);
      setPullDistance(elastic);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance > 55) {
      handleRefresh();
    } else {
      setPullDistance(0);
    }
    touchStartY.current = null;
    setIsPulling(false);
  };

  // every category a person can choose when making a post (data/mockData.ts), so each one can also be picked here
  const categories = [{ id: 'All', label: '⚡ All Updates' }, ...CONTENT_CATEGORIES];

  // The pages of the NOOB menu as one list (components/Navigation/SideMenu.tsx). The three-line menu of a phone draws it, and it is published (utils/menuEntries.ts) for the long
  // strip of a tablet / laptop / computer, so both show the same pages, with the same switches of the administrator. Pressing a row remembers it (markMenuEntry) to come back to.
  const go = (id: string, open: () => void) => () => { markMenuEntry(id); setShowNoobMenu(false); open(); };
  const menuItems = (list: Array<MenuItemSpec | false | null | undefined>): MenuItemSpec[] => list.filter((i): i is MenuItemSpec => !!i);
  const menuGroups: MenuGroupSpec[] = [
    {
      id: 'noob',
      title: 'NOOB',
      items: menuItems([
        featOn('daily') && { id: 'daily', entryId: 'daily', label: 'Daily NOOB', icon: <Flame />, hint: "Today's challenge: win real points", onClick: go('daily', () => setShowDailyNoob(true)) },
        featOn('draw') && { id: 'draw', entryId: 'draw', label: 'NOOB Draw', tag: 'NEW', icon: <Gift />, hint: 'Free weekly spins: win Pro, the tick and millions', onPointerDown: preloadNoobDraw, onClick: go('draw', openNoobDraw) },
        featOn('team') && { id: 'team', entryId: 'team', label: 'Our Team', icon: <Users />, hint: 'Meet the people behind NOOB', onPointerDown: preloadOurTeam, onClick: go('team', () => setShowOurTeam(true)) },
        joinTeamOpen && { id: 'join', entryId: 'join', label: 'Join the NOOB team', icon: <Handshake />, hint: 'Apply to help build NOOB', onClick: go('join', () => setShowJoinUsModal(true)) },
        { id: 'spark', entryId: 'spark', label: 'Join our SparkX team', icon: <Rocket />, hint: 'IIT Bombay Techfest', onClick: go('spark', () => setShowSparkXModal(true)) },
      ]),
    },
    {
      id: 'fun',
      title: 'Fun & community',
      items: menuItems([
        ...(onOpenFunPage ? FUN_FEATURES.filter((f) => featOn(funFeatureKey(f.id)) && f.id !== 'polls').map((f): MenuItemSpec => {
          const Icon = FUN_MENU_ICONS[f.id];
          return { id: 'fun-' + f.id, entryId: 'fun-' + f.id, label: f.label, icon: <Icon aria-hidden={true} />, hint: f.blurb, onPointerDown: preloadFunHub, onClick: go('fun-' + f.id, () => onOpenFunPage({ feature: f.id })) };
        }) : []),
      ]),
    },
    {
      id: 'more',
      title: 'More from NOOB',
      items: menuItems([
        featOn('rooms') && { id: 'rooms', entryId: 'rooms', label: 'NOOB Rooms', icon: <Trophy />, hint: 'Live voice rooms: join, talk, play', onClick: go('rooms', () => setShowNoobRooms(true)) },
        featOn('song') && { id: 'song', entryId: 'song', label: 'Guess the Song', icon: <Music2 />, hint: 'A clip plays: pick the right title, score points', onClick: go('song', () => setShowGuessTheSong(true)) },
        featOn('lounge') && { id: 'lounge', entryId: 'lounge', label: `NOOB Live Lounge${currentUser.hasLiveLounge ? ' (Unlocked)' : ''}`, icon: <Sparkles />, hint: 'Private meeting rooms: screen share, whiteboard & chat', onClick: go('lounge', () => setShowLiveLoungePage(true)) },
        featOn('shop') && { id: 'shop', entryId: 'shop', label: 'Shop NOOB', icon: <ShoppingBag />, hint: 'Browse products & your cart', onClick: go('shop', () => setShowStorePage(true)) },
        foodStallVisible && (foodStallComingSoon
          ? { id: 'food', entryId: 'food', label: 'NOOB Food Stall', tag: 'Soon', icon: <UtensilsCrossed /> }
          : { id: 'food', entryId: 'food', label: 'NOOB Food Stall', icon: <UtensilsCrossed />, hint: 'Burgers, bhel, fries, manchurian & coke', onClick: go('food', () => setShowFoodStall(true)) }),
        featOn('ai') && { id: 'ai', entryId: 'ai', label: 'NOOB AI', icon: <Bot />, hint: 'Talk to your AI friend by voice', onClick: go('ai', () => setShowNoobAi(true)) },
        featOn('support') && { id: 'support', entryId: 'support', label: 'Customer Support', icon: <MessageCircle />, hint: 'Chat with the NOOB support team', onClick: go('support', () => setShowSupportModal(true)) },
        // NOOB Cold Drinks: the scrolling page of ten 3D cans, a page of its own at /cold-drinks/ (it has a way back to the app)
        featOn('drinks') && { id: 'drinks', entryId: 'drinks', label: 'NOOB Cold Drinks', icon: <CupSoda />, hint: 'Ten cans, ten flavours: scroll to explore in 3D', onClick: go('drinks', () => window.location.assign('/cold-drinks/')) },
        featOn('creations') && { id: 'creations', entryId: 'creations', label: 'More of our creations', icon: <Layers />, hint: 'Other websites we made: visit and explore', onClick: go('creations', () => setShowCreations(true)) },
      ]),
    },
  ];
  useEffect(() => { publishMenuGroups(menuGroups.filter((g) => g.id !== 'more-pages')); });
  useEffect(() => () => clearMenuGroups(), []);

  return (
    <div
      id="feed-view-page"
      ref={containerRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="w-full flex flex-col items-center pb-24 relative select-none"
    >
      {/* the Home page itself: hidden while a page of the three-line menu is open (see above) */}
      <div data-home-content style={{ display: menuPageOpen ? 'none' : 'contents' }}>
      {/* Pull To Refresh Visual Indicator */}
      <div
        className="w-full flex flex-col items-center justify-center overflow-hidden transition-all duration-200"
        style={{
          height: isRefreshing ? '50px' : `${pullDistance}px`,
          opacity: pullDistance > 10 || isRefreshing ? 1 : 0
        }}
      >
        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-noob/40 text-white text-xs font-bold shadow-lg shadow-noob/10">
          {isRefreshing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 text-noob animate-spin" />
              <span className="text-noob">Updating Feed...</span>
            </>
          ) : pullDistance > 55 ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-noob animate-spin" />
              <span className="text-noob">Release to refresh</span>
            </>
          ) : (
            <>
              <ArrowDown className="w-3.5 h-3.5 text-zinc-400 animate-bounce" />
              <span className="text-zinc-400">Pull down to refresh</span>
            </>
          )}
        </div>
      </div>
      {/* Frosted glass over the top quarter of the screen once the page has moved, laid out like Zomato's pinned top: greeting, stories, topics with the Filters button, one-tap quick filters, a tip line.
          A fixed layer of its own (the Home top bar is NOT sticky: it scrolls away with the page, so anything inside it would too); its top padding is however much of the bar is still on screen. It slides away at the first little scroll up. */}
        <div className={`hs-glass${scrolled ? ' is-on' : ''}`} style={{ paddingTop: glassTop }} aria-hidden={!scrolled} data-testid="home-glass">
          <div className="hs-g-row hs-g-hello">
            <span className="hs-g-greet">{new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening'}, <b>{(currentUser.displayName || currentUser.username || '').split(' ')[0]}</b></span>
            <span className="hs-g-right">
              {onNavigateToLive && <button type="button" tabIndex={scrolled ? 0 : -1} className="hs-g-live" onClick={() => onNavigateToLive()} data-testid="glass-live"><i /> Live</button>}
              <span className="hs-g-count">{storyTray.items.filter((i) => i.kind === 'story').length} stories</span>
            </span>
          </div>
          <div className="hs-g-row hs-g-stories no-scrollbar">
            {storyTray.items.filter((i) => i.kind === 'story').slice(0, 14).map((i) => (
              <button key={i.userId} type="button" tabIndex={scrolled ? 0 : -1} className={`hs-g-ava${i.ring === 'seen' ? ' is-seen' : ''}`} onClick={() => onOpenStoryViewer(i.startIndex)} aria-label={`View ${i.username}'s story`}>
                <img src={i.avatar} alt="" loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
          <div className="hs-g-row hs-g-topics">
            <div className="hs-g-chips no-scrollbar">
              {categories.map((c) => (
                <button key={c.id} type="button" tabIndex={scrolled ? 0 : -1} className={`hs-g-chip${activeCategory === c.id ? ' is-on' : ''}`} onClick={() => setActiveCategory(c.id)}>{c.label}</button>
              ))}
            </div>
            <button type="button" tabIndex={scrolled ? 0 : -1} className={`hs-g-filter${isFiltered(homeFilter) ? ' is-on' : ''}`} onClick={() => setShowFilter(true)} aria-label="Filters" data-testid="glass-filters">
              <SlidersHorizontal size={16} strokeWidth={2.4} />{isFiltered(homeFilter) ? <em>{activeCount(homeFilter)}</em> : null}
            </button>
          </div>
          <div className="hs-g-row hs-g-quick no-scrollbar" data-testid="glass-quick">
            {([
              { id: 'newest', label: '⚡ Newest', on: homeFilter.sort === 'newest', set: () => setHomeFilter({ ...homeFilter, sort: homeFilter.sort === 'newest' ? 'default' : 'newest' }) },
              { id: 'liked', label: '🔥 Most liked', on: homeFilter.sort === 'liked', set: () => setHomeFilter({ ...homeFilter, sort: homeFilter.sort === 'liked' ? 'default' : 'liked' }) },
              { id: 'today', label: '🕐 Today', on: homeFilter.time === 'today', set: () => setHomeFilter({ ...homeFilter, time: homeFilter.time === 'today' ? 'any' : 'today' }) },
              { id: 'photos', label: '📷 Photos', on: homeFilter.kinds.includes('photos'), set: () => setHomeFilter(toggleKind(homeFilter, 'photos')) },
              { id: 'videos', label: '🎬 Videos', on: homeFilter.kinds.includes('videos'), set: () => setHomeFilter(toggleKind(homeFilter, 'videos')) },
              { id: 'music', label: '🎵 With music', on: homeFilter.extras.includes('music'), set: () => setHomeFilter(toggleExtra(homeFilter, 'music')) },
              { id: 'place', label: '📍 With a place', on: homeFilter.extras.includes('location'), set: () => setHomeFilter(toggleExtra(homeFilter, 'location')) },
              { id: 'verified', label: '✔ Verified', on: homeFilter.from.includes('verified'), set: () => setHomeFilter(toggleFrom(homeFilter, 'verified')) },
              { id: 'following', label: '👥 People I follow', on: homeFilter.from.includes('following'), set: () => setHomeFilter(toggleFrom(homeFilter, 'following')) },
              { id: 'new', label: '✨ New people', on: homeFilter.from.includes('new'), set: () => setHomeFilter(toggleFrom(homeFilter, 'new')) }
            ] as const).map((q) => (
              <button key={q.id} type="button" tabIndex={scrolled ? 0 : -1} className={`hs-g-q${q.on ? ' is-on' : ''}`} onClick={q.set} aria-pressed={q.on}>{q.label}</button>
            ))}
            {isFiltered(homeFilter) && <button type="button" tabIndex={scrolled ? 0 : -1} className="hs-g-q hs-g-clear" onClick={() => setHomeFilter(EMPTY_FILTER)}>✕ Clear</button>}
          </div>
          <div className="hs-g-row hs-g-tip" aria-hidden="true"><span key={tipIdx} className="hs-g-tipword">{HOME_TIPS[tipIdx]}</span></div>
        </div>
      {/* 1. Minimalist Top Header */}
      <header ref={headerRef} className={`hv-top sticky top-0 z-40 w-full px-2.5 py-2.5 flex items-center gap-1.5${scrolled ? ' hv-scrolled' : ''}`}>
        {/* Brand Wordmark + menu — the hamburger opens NOOB's extra features (Daily NOOB, Rooms) */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => { markMenuEntry(null); setShowNoobMenu(true); }}
            className="md:hidden p-1 -ml-1 text-zinc-300 hover:text-white rounded-lg hover:bg-zinc-900 transition-colors cursor-pointer"
            title="More from NOOB"
            data-testid="noob-menu-button"
          >
            <Menu className="w-4.5 h-4.5" />
          </button>
          <h1 className="noob-brand text-lg font-black italic tracking-tighter text-white select-none">
            NOOB
          </h1>
        </div>

        {/* Feed Switcher — centered in the remaining space between the left and right zones, in
            normal flex flow (not absolutely positioned) so it can never overlap either of them,
            no matter how wide they get as more icons are added either side. */}
        <div className="flex-1 min-w-0 flex items-center justify-center gap-1">
          {/* Apply to join the NOOB team — a normal flex sibling now, not absolutely placed */}
          {joinTeamOpen && (
            <button
              onClick={() => setShowJoinUsModal(true)}
              className="p-1 text-zinc-400 hover:text-violet-300 rounded-lg hover:bg-zinc-900 transition-colors cursor-pointer shrink-0 max-[560px]:hidden"
              title="Join the NOOB team"
              aria-label="Join the NOOB team"
            >
              <Handshake className="w-4 h-4" />
            </button>
          )}
          <div className="hv-seg flex items-center rounded-full p-0.5 text-[11px] min-w-0 max-w-full">
            <button
              onClick={() => setActiveFeedFilter('foryou')}
              className={`px-2 min-[400px]:px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap transition-all cursor-pointer ${
                activeFeedFilter === 'foryou'
                  ? 'hv-on bg-rose-600 text-white shadow-sm font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              For You
            </button>
            <button
              onClick={() => setActiveFeedFilter('following')}
              className={`px-2 min-[400px]:px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap transition-all cursor-pointer ${
                activeFeedFilter === 'following'
                  ? 'hv-on bg-rose-600 text-white shadow-sm font-bold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Following
            </button>
            {favouriteCount() > 0 && (
              <button
                onClick={() => setActiveFeedFilter('favourites')}
                data-testid="feed-favourites"
                className={`px-2 min-[400px]:px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap transition-all cursor-pointer ${
                  activeFeedFilter === 'favourites'
                    ? 'hv-on bg-rose-600 text-white shadow-sm font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Favourites
              </button>
            )}
          </div>
        </div>

        {/* Action Icons (Notification Bar, Refresh, Chat) */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Apply to join the SparkX team */}
          <button
            onClick={() => setShowSparkXModal(true)}
            className="p-1.5 text-zinc-400 hover:text-orange-300 rounded-lg hover:bg-zinc-900 transition-colors cursor-pointer max-[560px]:hidden"
            title="Join our SparkX team (IIT Bombay Techfest)"
          >
            <Rocket className="w-4 h-4" />
          </button>

          {/* The Feed page (long videos and live streams) is on the bottom bar now, not here. */}

          {/* The Music page (Create is the circled plus in the middle of the bottom bar); not drawn while the administrator has the page hidden */}
          {onOpenTab && !musicHidden && (
            <button
              onClick={() => onOpenTab('music')}
              data-testid="feed-music-button"
              className="p-1.5 bg-noob text-black rounded-lg hover:bg-noob/90 transition-colors cursor-pointer"
              title="Music"
              aria-label="Music"
            >
              <Music className="w-4 h-4 stroke-[2.5]" />
            </button>
          )}

          {/* Notifications Bar Trigger: a solid bell in the accent colour (white in the dark modes, black in Light) that never changes size; a new
              notification only puts a small red number on its corner. */}
          <button
            id="notifications-bar-trigger"
            onClick={onOpenNotifications}
            className="relative w-9 h-9 shrink-0 flex items-center justify-center text-noob cursor-pointer active:scale-90 transition-transform"
            title="Activity & Notifications Bar"
            aria-label={unreadNotificationCount > 0 ? `Notifications, ${unreadNotificationCount} new` : 'Notifications'}
          >
            <Bell className="w-6 h-6" fill="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
            {unreadNotificationCount > 0 && (
              <span
                data-testid="notification-badge"
                className="absolute top-0 right-0 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 text-white text-[10px] leading-none font-extrabold flex items-center justify-center ring-2 ring-[var(--page)]"
              >
                {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
              </span>
            )}
          </button>

        </div>
      </header>

      {/* Dynamic Notification Bar Banner (Appears when there are unread updates or latest event) */}
      {/* Switched off on purpose: unread notifications show only as the red number on the bell, never as a bar under the header. */}
      {false && unreadNotificationCount > 0 && !isTopBannerDismissed && latestNotification && (
        <div
          onClick={onOpenNotifications}
          className="w-full max-w-[480px] xl:max-w-[640px] px-3 pt-2 cursor-pointer group"
        >
          <div className="p-2.5 rounded-2xl bg-gradient-to-r from-zinc-900 via-zinc-900/90 to-zinc-950 border border-noob/40 flex items-center justify-between gap-2 shadow-lg shadow-noob/5 group-hover:border-noob transition-all">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-noob/20 border border-noob/30 flex items-center justify-center shrink-0">
                {latestNotification.type === 'follow_request_accepted' ? (
                  <UserCheck className="w-3.5 h-3.5 text-noob" />
                ) : latestNotification.type === 'follow_request_received' ? (
                  <UserPlus className="w-3.5 h-3.5 text-purple-400" />
                ) : latestNotification.type === 'new_follower' ? (
                  <UserPlus className="w-3.5 h-3.5 text-cyan-400" />
                ) : (
                  <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                )}
              </div>

              <div className="truncate text-xs text-zinc-300">
                <span className="font-bold text-white mr-1">
                  @{latestNotification.actorUsername}
                </span>
                <span className="text-zinc-300">{latestNotification.text}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-noob text-black font-extrabold">
                {unreadNotificationCount} New
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsTopBannerDismissed(true);
                }}
                className="text-zinc-500 hover:text-zinc-300 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Random post-bonus offer — posts, reels and long videos normally award a flat 10,000,000 NOOB
          Points on publish; the server rolls a one-off 5,000,000–30,000,000 bonus instead when
          this offer is accepted, credited the moment anything actually gets published. Rejecting
          just dismisses it; it quietly expires server-side and that next post earns the normal 25.
          Deliberately left out of the story/instant creation flows, which don't earn points. */}
      {onOpenPostCreation && !isEarnPointsBannerDismissed && bonusOfferAmount !== null && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center p-6 bg-black/50"
          role="dialog"
          aria-modal="true"
        >
          <div data-testid="bonus-offer-popup" className="w-full max-w-[320px] rounded-2xl bg-zinc-800 text-center overflow-hidden shadow-2xl shadow-black/60">
            <div className="px-6 pt-6 pb-5">
              <div className="mx-auto w-16 h-16 rounded-full p-[3px] bg-[linear-gradient(45deg,#feda75,#fa7e1e,#d62976,#962fbf,#4f5bd5)]">
                <div className="w-full h-full rounded-full bg-zinc-800 flex items-center justify-center">
                  <Coins className="w-7 h-7 text-white" />
                </div>
              </div>
              <p className="mt-3 text-sm text-zinc-400">You've been offered</p>
              <p className="mt-0.5 text-2xl font-bold text-white leading-tight tracking-tight">{bonusOfferAmount.toLocaleString()}</p>
              <p className="text-sm font-semibold text-white">NOOB Points</p>
              <p className="mt-2 text-sm text-zinc-400 leading-snug">Post a Post, Reel or Video now and it's credited instantly.</p>
            </div>
            <button
              onClick={() => {
                setIsEarnPointsBannerDismissed(true);
                onOpenPostCreation();
              }}
              className="block w-full py-3 border-t border-zinc-700 text-sm font-bold text-[#0095f6] cursor-pointer active:bg-white/5"
            >
              Accept &amp; Post
            </button>
            <button
              onClick={() => setIsEarnPointsBannerDismissed(true)}
              className="block w-full py-3 border-t border-zinc-700 text-sm text-white cursor-pointer active:bg-white/5"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {/* An ad at the top of Home (NOOB Ads), when one is running here */}
      <AdBanner page="home" className="mx-3 mt-3" />

      {/* 2. Stories Tray */}
      <StoryTray
        currentUser={currentUser}
        model={storyTray}
        onOpenStoryViewer={onOpenStoryViewer}
        onOpenCreateStory={onOpenCreateStory}
        onOpenStatusNoteModal={onOpenStatusNoteModal}
        onNavigateToProfile={onNavigateToProfile}
        onToggleFollowUser={onToggleFollowUser}
        allUsers={allUsers}
      />

      {/* 2b. Live now: the lives that are on right now, in curved boxes with a heart and the live chat */}
      {featOn('live') && onNavigateToLive && <HomeLiveRail onOpen={onNavigateToLive} meId={currentUser.id} />}

      {/* 3. Category Topic Filter Pills */}
      <div className="hf-chips-wrap">
      <div className="w-full px-3 py-1.5 flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar hf-chips" data-testid="feed-topic-chips">
        {categories.map((c) => { const cat = c.id; return (
          <button
            key={cat}
            onClick={() => setActiveCategory(cat)}
            className={`hv-chip shrink-0 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              activeCategory === cat
                ? 'hv-on bg-noob text-black shadow-[0_0_12px_rgba(255,255,255,0.35)] font-bold'
                : 'bg-zinc-900/80 text-zinc-400 hover:text-white border border-white/5'
            }`}
          >
            {c.label}
          </button>
        ); })}
      </div>
      <div className="hf-dock">
        <button type="button" className={`hf-btn${isFiltered(homeFilter) ? ' is-on' : ''}`} onClick={() => setShowFilter(true)} aria-label={isFiltered(homeFilter) ? `Filters, ${activeCount(homeFilter)} on` : 'Filters'} data-testid="home-filter-button">
          <SlidersHorizontal size={17} strokeWidth={2.4} />{isFiltered(homeFilter) ? <em>{activeCount(homeFilter)}</em> : null}
        </button>
      </div>
      </div>
      {showFilter && <HomeFilterSheet value={homeFilter} countFor={countForFilter} onApply={(f) => { setHomeFilter(f); }} onClose={() => setShowFilter(false)} />}

      {/* 4. Feed Posts Stack */}
      <main ref={postListRef} className="hv-feed w-full max-w-[480px] xl:max-w-[640px] px-2 sm:px-3 mt-1 space-y-4">
        {filteredPosts.length === 0 && mixOn && mixView.items.length > 0 ? (
          <>{mixView.items.map((item) => <HomeMixCard key={mixKey(item)} item={item} currentUser={currentUser} canManage={canManagePolls} onRemoved={mix.remove} onPollChanged={mix.updatePoll} onOpenProfile={onNavigateToProfile} onOpenVideo={onNavigateToVideo} onOpenLive={onNavigateToLive} />)}</>
        ) : filteredPosts.length === 0 ? (
          <div className="text-center py-16 px-4 bg-zinc-900/40 rounded-2xl border border-white/5">
            <Sparkles className="w-10 h-10 text-noob mx-auto mb-2 opacity-60" />
            <h3 className="text-sm font-bold text-white">{isFiltered(homeFilter) ? 'Nothing matches your filters' : 'No Posts in this feed'}</h3>
            {isFiltered(homeFilter) && <button type="button" className="hf-empty-clear" onClick={() => setHomeFilter(EMPTY_FILTER)} data-testid="hf-empty-clear">Clear filters</button>}
            <p className="text-xs text-zinc-400 mt-1">
              {activeFeedFilter === 'favourites'
                ? 'Your favourites have not posted anything here yet.'
                : activeFeedFilter === 'following'
                ? (currentUser.followingIds || []).length === 0
                  ? 'Noob people to see their posts here.'
                  : 'The people you noob haven’t posted anything here yet.'
                : 'Try selecting another topic filter or refreshing.'}
            </p>
          </div>
        ) : (
          <>
            {showPinned && <PinnedFeedSection items={pinnedItems} renderPost={(p) => renderPostCard(postsById.get(p.id) ?? p)} onOpenReel={onNavigateToReel} onOpenVideo={onNavigateToVideo} />}
            {paginatedPosts.map((post, i) => {
              const slot = mixOn ? mixView.slots.indexOf(i) : -1;
              const extra = slot >= 0 ? mixView.items[slot] : undefined;   // shuffled items at uneven gaps (see useHomeMix)
              return (
                <React.Fragment key={post.id}>
                  {renderPostCard(post)}
                  {extra && <HomeMixCard key={mixKey(extra)} item={extra} currentUser={currentUser} canManage={canManagePolls} onRemoved={mix.remove} onPollChanged={mix.updatePoll} onOpenProfile={onNavigateToProfile} onOpenVideo={onNavigateToVideo} onOpenLive={onNavigateToLive} />}
                </React.Fragment>
              );
            })}

            {/* Infinite Scroll Load More Sentinel */}
            <div ref={loadMoreSentinelRef} className="w-full py-4 flex items-center justify-center">
              {isLoadingMore ? (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-4 h-4 text-noob animate-spin" />
                  <span>Loading more posts...</span>
                </div>
              ) : hasMore ? (
                <div className="h-4" />
              ) : filteredPosts.length > POSTS_PER_PAGE ? (
                <div className="text-center py-3 text-[11px] text-zinc-500 font-medium">
                  ✓ You're all caught up!
                </div>
              ) : null}
            </div>
          </>
        )}
      </main>

      {showTop && (
        <button type="button" className="hs-top" data-testid="home-back-to-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <ArrowUp size={15} strokeWidth={2.6} /> Back to top
        </button>
      )}

      {/* 5. Comments Sheet Modal */}
      {selectedPostForComments && (
        <CommentsSheet
          post={selectedPostForComments}
          currentUser={currentUser}
          onClose={() => setSelectedPostForComments(null)}
          onNavigateToProfile={onNavigateToProfile}
        />
      )}

      {watchVideoPost && (
        <FeedVideoWatchView
          post={watchVideoPost}
          currentUser={currentUser}
          onClose={() => setWatchVideoPost(null)}
          onNavigateToProfile={onNavigateToProfile}
        />
      )}

      {showSparkXModal && <SparkXApplicationModal closed={!sparkxOpen} onClose={() => setShowSparkXModal(false)} />}
      {showJoinUsModal && <JoinUsModal closed={!joinTeamOpen} onClose={() => setShowJoinUsModal(false)} />}

      {/* NOOB's menu on a phone: the three lines next to the wordmark open it, as a page that fills the whole screen from the first moment (a tablet / laptop / computer has the long strip
          instead). data-noob-keep: the app's page-frame rules (utils/pageFrames.ts) leave it alone; they used to judge it a narrow drawer and a page by turns, so it grew and shrank. */}
      {showNoobMenu && createPortal(
        <div
          className="nmenu md:hidden fixed inset-0 z-[95] flex flex-col overscroll-contain overflow-hidden"
          style={{ touchAction: 'pan-y', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
          data-noob-keep="1"
          data-testid="noob-menu-drawer"
        >
          <div className="shrink-0 flex items-center gap-2 px-3 pt-3 pb-2">
            <button onClick={() => setShowNoobMenu(false)} className="nmenu-iconbtn" aria-label="Close menu" data-testid="noob-menu-close">
              <ChevronLeft />
            </button>
            <h2 className="nmenu-wordmark text-xl">NOOB</h2>
          </div>
          {/* every page of the menu: it scrolls when they do not all fit (short phones, many pages) */}
          <div className="relative flex-1 min-h-0">
            <div ref={menuScroll.ref} className="h-full overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))] no-scrollbar">
              <MenuList groups={menuGroups} />
            </div>
            {menuScroll.more && <ScrollMoreHint onClick={menuScroll.scrollDown} />}
          </div>
        </div>,
        document.body
      )}
      </div>
      {showAnonymous && (
        <ErrorBoundary showErrorDetails>
          <React.Suspense fallback={<LazyFallback />}>
            <AnonymousMessagesPage currentUser={currentUser} onClose={closeAnonymous} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {showOurTeam && (
        <React.Suspense fallback={<LazyFallback />}>
          <OurTeamPage
            currentUser={currentUser}
            onClose={() => setShowOurTeam(false)}
            onOpenProfile={(m) => {
              if (!m.userId || !onNavigateToProfile) return;
              const known = allUsers.find((u) => u.id === m.userId);
              onNavigateToProfile(known || ({ id: m.userId, username: m.username || '', displayName: m.name, avatar: m.avatar || '' } as unknown as User));
            }}
          />
        </React.Suspense>
      )}
      {showCreations && <MoreCreationsPage onClose={() => setShowCreations(false)} />}
      {showDailyNoob && (
        <React.Suspense fallback={<LazyFallback />}>
          <DailyNoobView currentUser={currentUser} onNavigateToProfile={onNavigateToProfile} onClose={() => setShowDailyNoob(false)} />
        </React.Suspense>
      )}
      {showNoobRooms && (
        <ErrorBoundary showErrorDetails>
          <React.Suspense fallback={<LazyFallback />}>
            <NoobRoomsLobbyView currentUser={currentUser} onClose={() => setShowNoobRooms(false)} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {showGuessTheSong && (
        <ErrorBoundary showErrorDetails>
          <React.Suspense fallback={<LazyFallback />}>
            <GuessTheSongView currentUser={currentUser} onClose={() => setShowGuessTheSong(false)} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {showLiveLoungePage && (
        <ErrorBoundary showErrorDetails>
          <React.Suspense fallback={<LazyFallback />}>
            <LiveLoungePage currentUser={currentUser} allUsers={allUsers} onClose={() => setShowLiveLoungePage(false)} onUserUpdated={onUserUpdated} />
          </React.Suspense>
        </ErrorBoundary>
      )}
      {showStorePage && (
        <React.Suspense fallback={<LazyFallback />}>
          <StorePage currentUser={currentUser} onClose={() => setShowStorePage(false)} />
        </React.Suspense>
      )}
      {showFoodStall && (
        <React.Suspense fallback={<LazyFallback />}>
          <FoodStallView currentUser={currentUser} onClose={() => setShowFoodStall(false)} />
        </React.Suspense>
      )}
      {showNoobAi && <NoobAiPage onClose={() => setShowNoobAi(false)} isMainAdmin={isMainAdmin(currentUser)} onBye={() => setShowNoobAi(false)} />}
      {(showSupportModal || showSuggestionBox) && (
        <React.Suspense fallback={<LazyFallback />}>
          <CustomerSupportModal currentUser={currentUser} initialScreen={showSupportModal ? undefined : 'suggestions'} onClose={() => { setShowSupportModal(false); setShowSuggestionBox(false); }} />
        </React.Suspense>
      )}
    </div>
  );
};

