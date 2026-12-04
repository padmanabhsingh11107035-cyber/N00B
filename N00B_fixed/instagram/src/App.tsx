import { installPictureTapWatcher, tapWasOnPicture } from './utils/pictureTap';
import { LoginApprovalNudge } from './components/Common/LoginApprovalNudge';
import { showErrorDialog } from './utils/errorDialog';
import { SignupSourceCard } from './components/Common/SignupSourceCard';
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import {
  Home,
  Compass,
  Film,
  MessageSquare,
  Gamepad2,
  Music,
  BarChart3,
  Bell,
  BellRing,
  Sparkles,
  Wallet as WalletIcon,
  Bot,
  Radio,
  CheckCircle2,
  ChevronRight,
  LogOut,
  Users,
  UserCheck,
  UserPlus,
  Plus,
  CirclePlus,
  PanelLeftOpen,
  PanelLeftClose
} from 'lucide-react';
import { Post, Reel, Story, User, StatusNote, AppNotification } from './types';
import {
  checkSessionStatus,
  loadSignedInUser,
  fetchPosts,
  fetchPostsPage,
  fetchPostById,
  fetchHomeStoryTray,
  fetchReels,
  fetchReelById,
  fetchUsers,
  fetchUserByUsername,
  fetchUserById,
  pokeMediaCleanup,
  toggleFollowUser,
  endLiveStream,
  removeFollower,
  acceptFollowRequest,
  declineFollowRequest,
  respondToSuggestedUser,
  toggleLikePost,
  toggleSavePost,
  toggleArchivePost,
  toggleCommentsPost,
  toggleLikeCountPost,
  deletePost,
  deletePostSlide,
  createPost,
  createReel,
  createStory,
  addCommentToStory,
  deleteStory,
  updateUserBio,
  updateUserStatusNote,
  logoutUser,
  checkAndRegisterDevice,
  subscribeToDeviceRevoked,
  isThisDeviceRevoked,
  deleteMyAccount,
  setSessionUserId,
  fetchAppNotifications,
  subscribeToNotificationChanges,
  clearAllNotifications,
  clearOneNotification,
  markNotificationsAsRead,
  startPresenceHeartbeat,
  startLastSeenHeartbeat,
  startInFrontHeartbeat,
  noteSignupDevice
} from './services/api';
import { FloatingNavBar, NavTab } from './components/Navigation/FloatingNavBar';
import { announceMixItem } from './components/Feed/HomeMix';
import type { LiveStreamSummary } from './services/supabaseApi';
import { HintedScroll } from './components/Feed/ScrollMoreHint';
import { FeedView } from './components/Feed/FeedView';
// Statically imported before, which meant every single page load of the whole app (not just opening
// Chat) paid for its full weight upfront — E2EE crypto setup, the Instants camera/viewer, encryption
// modals, sticker/GIF panels, confetti, group management, all bundled into the one main chunk. Lazy
// just like every other heavy, occasional screen in this file.
const { View: ChatView, preload: preloadChat } = lazyTab(() => import('./components/Chat/ChatView').then((m) => m.ChatView));
import { IncomingCallModal } from './components/Chat/IncomingCallModal';
import { useIncomingCalls } from './components/Chat/useIncomingCalls';
import { useUnreadChatCount } from './components/Chat/useUnreadChatCount';
import { armNotificationSound, playNotificationSound } from './utils/notificationSound';
import { armSongPlayer } from './utils/songSound';
import { takeRestorePage } from './utils/pageResume';
const AnonComposer = React.lazy(() => import('./components/Feed/HomeMix').then((m) => ({ default: m.AnonComposer })));
const PollComposer = React.lazy(() => import('./components/Feed/PollComposer'));
import { predictFollowToggle, predictFollowersCount } from './utils/followPredict';
import { buildStoryTray, topUpSuggestions, loadOwnSeenStoryIds, saveOwnSeenStoryIds, type StoryTraySuggestion } from './utils/storyTray';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { NotificationSettingsState } from './components/Modals/NotificationsModal';
import { SwitchAccountModal } from './components/Modals/SwitchAccountModal';
import { OPEN_SWITCH_SHEET_EVENT, QUICK_SWITCH_MESSAGE_EVENT } from './utils/quickSwitch';
// The login screens and the legal pages are only needed by people who are logged out / who open them, so they load on demand (about 170 KB less code to read before Home can show for everyone who is already logged in).
const AuthView = React.lazy(() => import('./components/Auth/AuthView').then((m) => ({ default: m.AuthView })));
const TermsAndConditions = React.lazy(() => import('./components/Legal/TermsAndConditions').then((m) => ({ default: m.TermsAndConditions })));
const PrivacyPolicy = React.lazy(() => import('./components/Legal/PrivacyPolicy').then((m) => ({ default: m.PrivacyPolicy })));
import { VerifiedBadge } from './components/Common/VerifiedBadge';
import { AvatarMedia } from './components/Common/AvatarMedia';
import { ALL_50_MINI_GAMES, MiniGameMeta } from './components/Games/types';
import { PushNotificationPrompt, shouldShowPushPrompt, resumePendingPush } from './components/Common/PushNotificationPrompt';
import { MiniToast } from './components/Common/MiniToast';
import { TimeReminder } from './components/Settings/TimeReminder';
import { NativeUpdateBanner } from './components/Common/NativeUpdateBanner';
import { AndroidAppPrompt } from './components/Common/AndroidAppPrompt';
import { RenditionStrip } from './components/Common/RenditionStrip';
import { hardReload } from './utils/reloadApp';
import { preloadStoryPictures } from './utils/preloadStoryMedia';
import { LoadingPage, TabLoading } from './components/Common/LoadingPages';
import { getSettings, isStoryMuted, loadFeedLists, loadSettings, resetFeedLists, resetSettingsStore, useFeedLists, useSetting } from './services/settingsApi';
import { useDevicePrefs } from './utils/devicePrefs';
import { InAppBrowserHost } from './components/Common/InAppBrowser';
import { NoobDrawHost } from './components/Draw/NoobDrawHost';
import { LensHost } from './components/Lenses/LensHost';
import { closeLenses, openLenses } from './components/Lenses/lensStore';
import { BoothHost } from './components/Booth/BoothHost';
import { FamilyHost } from './components/Family/FamilyHost';
import { FamilyTracker } from './components/Family/FamilyTracker';
import { closeBooth } from './components/Booth/boothStore';
import { closeFamily } from './components/Family/familyStore';
import { closeNoobDraw } from './components/Draw/drawStore';
import { TeamJoinHost } from './components/Team/TeamJoinHost';
import { openTeamJoin, rememberTeamJoin, hasRememberedTeamJoin, forgetTeamJoin } from './components/Team/teamJoinStore';
import { teamJoinRequested } from './utils/ourTeam';
import { installLinkInterceptor } from './utils/inAppBrowser';
import { sendLike } from './utils/likeSync';
import { lazyTab } from './utils/lazyTab';
import { usePageLayers, PageLayerSlot, KeepAliveTab, useTabScroll, navDirection } from './utils/pageLayers';
import { LogoLightbox } from './components/Common/LogoLightbox';
import { MenuList, type MenuGroupSpec, type MenuItemSpec } from './components/Navigation/SideMenu';
import { useMenuGroups, menuItemClick } from './utils/menuEntries';
import { useNewSince } from './utils/navBadges';
import { applyLikes, useLikeLedgerVersion } from './utils/likeLedger';
import { parseFunPath, funPath, type FunLocation } from './utils/funRoutes';
import { FeatureFlagsContext } from './utils/featureFlags';
import { TAB_FEATURE, disabledFeatureSet, funFeatureKey, setCalcLocked } from './utils/features';
import { TAB_PATHS, cleanPath, contentPath, parseContentPath, parseContentQuery, tabFromPath, FEATURE_PAGES, type ContentRoute } from './utils/routes';
import { afterHistoryIdle } from './utils/historyGate';
import { showTabAddress, tabFromHistoryEntry } from './utils/addressBar';
import { useAnyFullPage } from './utils/fullPage';
import { setInAppLinkHandler, setHashtagHandler, setMentionHandler } from './utils/inAppLinks';
import { normalizeTag, isValidTag } from './utils/hashtags';
import { onCaptionEdited } from './utils/captionEvents';
import { isOwnHost } from './utils/siteUrl';
import { findPinnedPost, patchPinnedPost } from './services/pinnedFeed';
import { UpdateAvailableBanner } from './components/Common/UpdateAvailableBanner';
import { SystemPage } from './components/Common/SystemPage';
import { NoobStackLoader } from './components/Common/NoobStackLoader';
import { finishLoadProgress, markLoadStep, resetLoadProgress, type LoadStep } from './utils/loadProgress';
import { useUpdateAvailable } from './utils/appVersion';
import { isInstalled } from './utils/pwaInstall';
import { AppLockGate } from './components/Common/AppLockGate';
import { applyAppIcon, canChangeHomeIcon, getIconChoice, setIconChoice } from './utils/appIcon';
import { detectPlatform } from './utils/appPlatform';
import { startVisitTracking, noteVisit } from './services/visitTracker';
import { pickBirthdayPopup, ageToday, wishFor, readShown, writeShown, type BirthdayNote, type BirthdayPick } from './utils/birthdayPopup';
import { getDeviceId, getDeviceLabel } from './utils/deviceId';
import { initPushNotifications, nativePushNeedsAsk } from './services/pushNotifications';
import { Capacitor } from '@capacitor/core';
import { initialWatch, stepWatch, SESSION_ENDED_MESSAGE, type WatchState } from './utils/sessionWatch';
import { readDiag, explainSessionEnd } from './services/authDiag';
import { installContentProtection } from './utils/contentProtection';
import { applyAccountLanguage, setSignedIn } from './i18n/account.ts';
import { isMainAdmin } from './adminAccess';
import { fetchPublicPlatformSettings, recoverPendingSignupAvatar, type PlatformSettings } from './services/api';
import { claimInviteReward } from './services/api';
import { claimPendingReferral } from './utils/referral';
import { setVisibleInterval } from './utils/visibleInterval';
import { feedCache, clearFeedCache } from './utils/feedCache';
import { createFeedPager, mergePages, shouldLoadMore, countUnseen, FULL_LIST_CAP } from './utils/feedPaging';
import { getSeenSet } from './utils/seenContent';

// Lazy-loaded: each of these pulls a large, rarely-needed chunk out of the main bundle (the admin
// console alone is ~3000 lines nobody but the admin ever opens; Live Streaming/Lounge additionally
// drag in the Agora SDK) — loaded on first use instead of on every visit, no matter who's using the app.
const { View: ExploreView, preload: preloadExplore } = lazyTab(() => import('./components/Explore/ExploreView').then((m) => m.ExploreView));
const { View: ReelsView, preload: preloadReels } = lazyTab(() => import('./components/Reels/ReelsView').then((m) => m.ReelsView));
const { View: GamesView, preload: preloadGames } = lazyTab(() => import('./components/Games/GamesView').then((m) => m.GamesView));
const { View: MusicHubView, preload: preloadMusic } = lazyTab(() => import('./components/Music/MusicHubView').then((m) => m.MusicHubView));
const { View: ProfileView, preload: preloadProfile } = lazyTab(() => import('./components/Profile/ProfileView').then((m) => m.ProfileView));
import { BackToTop } from './components/Common/BackToTop';
import { SupportPopup, useWideScreen } from './components/Support/SupportPopup';
const HashtagPage = React.lazy(() => import('./components/Explore/HashtagPage').then((m) => ({ default: m.HashtagPage })));
const FunHub = React.lazy(() => import('./components/Fun/FunHub'));
const PublicContentPage = React.lazy(() => import('./components/Public/PublicContentPage').then((m) => ({ default: m.PublicContentPage })));
const AnonymousMessagesPage = React.lazy(() => import('./components/Anonymous/AnonymousMessagesPage').then((m) => ({ default: m.AnonymousMessagesPage })));
const StoryViewerModal = React.lazy(() => import('./components/Stories/StoryViewerModal').then((m) => ({ default: m.StoryViewerModal })));
const StoryCameraScreen = React.lazy(() => import('./components/Stories/StoryCameraScreen').then((m) => ({ default: m.StoryCameraScreen })));
const CreateStoryModal = React.lazy(() => import('./components/Stories/CreateStoryModal').then((m) => ({ default: m.CreateStoryModal })));
const PostCreationModal = React.lazy(() => import('./components/PostCreation/PostCreationModal').then((m) => ({ default: m.PostCreationModal })));
const CreateChooser = React.lazy(() => import('./components/PostCreation/CreateChooser').then((m) => ({ default: m.CreateChooser })));
const NotificationsModal = React.lazy(() => import('./components/Modals/NotificationsModal').then((m) => ({ default: m.NotificationsModal })));
const ProIconPrompt = React.lazy(() => import('./components/Modals/ProIconPrompt').then((m) => ({ default: m.ProIconPrompt })));
const BirthdayPopup = React.lazy(() => import('./components/Modals/BirthdayPopup').then((m) => ({ default: m.BirthdayPopup })));
const ScratchCardModal = React.lazy(() => import('./components/Modals/ScratchCardModal').then((m) => ({ default: m.ScratchCardModal })));
const StatusNoteModal = React.lazy(() => import('./components/Modals/StatusNoteModal').then((m) => ({ default: m.StatusNoteModal })));
const FindFriendsModal = React.lazy(() => import('./components/Modals/FindFriendsModal').then((m) => ({ default: m.FindFriendsModal })));
const AdminControlModal = React.lazy(() => import('./components/Modals/AdminControlModal').then((m) => ({ default: m.AdminControlModal })));
const CustomerSupportModal = React.lazy(() => import('./components/Support/CustomerSupportModal').then((m) => ({ default: m.CustomerSupportModal })));
const GamePlayModal = React.lazy(() => import('./components/Games/GamePlayModal').then((m) => ({ default: m.GamePlayModal })));
const ProfessionalDashboardModal = React.lazy(() => import('./components/Modals/ProfessionalDashboardModal').then((m) => ({ default: m.ProfessionalDashboardModal })));
const LiveStreamView = React.lazy(() => import('./components/LiveStream/LiveStreamView').then((m) => ({ default: m.LiveStreamView })));
const LiveLoungePage = React.lazy(() => import('./components/Profile/LiveLoungePage').then((m) => ({ default: m.LiveLoungePage })));
const NoobAiPage = React.lazy(() => import('./components/Profile/NoobAiPage').then((m) => ({ default: m.NoobAiPage })));
const AccountsStatisticsModal = React.lazy(() => import('./components/Profile/AccountsStatisticsModal').then((m) => ({ default: m.AccountsStatisticsModal })));
import { PaymentReceiptHost } from './components/Payments/PaymentReceiptHost';
const ProFeaturesModal = React.lazy(() => import('./components/Profile/ProFeaturesModal').then((m) => ({ default: m.ProFeaturesModal })));
const { View: HomeVideoFeedView, preload: preloadVideos } = lazyTab(() => import('./components/Videos/HomeVideoFeedView').then((m) => m.HomeVideoFeedView));
// The bottom bar's pages, in the order they are fetched ahead of time (see the effect below) and by tab, so a tap can start the fetch early.
const TAB_PRELOADS: [NavTab, () => Promise<unknown>][] = [
  ['profile', preloadProfile], ['explore', preloadExplore], ['reels', preloadReels], ['videos', preloadVideos],
  ['music', preloadMusic], ['games', preloadGames], ['chat', preloadChat]
];
const KEEP_ALIVE_TABS: readonly NavTab[] = ['feed', 'explore'];
const UploadVideoModal = React.lazy(() => import('./components/Videos/UploadVideoModal').then((m) => ({ default: m.UploadVideoModal })));

// Shown for the moment it takes one of the above to load in — quick and unobtrusive rather than a
// full loading screen, since by the time it appears the user already tapped something and expects
// a response right away.
const LazyFallback: React.FC = () => <LoadingPage />;

// While a profile's page is still arriving the person is shown straight away (their picture, name and @handle with the page's outline filling in), never an empty black screen.
const ProfileSkeleton: React.FC<{ user: User }> = ({ user }) => (
  <div className="w-full flex flex-col items-center px-4 pt-8 pb-24 gap-4" role="status" aria-label="Opening profile">
    <div className="w-24 h-24 rounded-full overflow-hidden ring-2 ring-zinc-50/70 bg-zinc-900">
      {user.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : null}
    </div>
    <div className="text-center">
      <p className="text-lg font-extrabold text-white">{user.displayName || user.username}</p>
      <p className="text-xs text-zinc-400">@{user.username}</p>
    </div>
    <div className="flex gap-3 w-full max-w-sm">
      {[0, 1, 2].map((i) => <div key={i} className="flex-1 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 animate-pulse" />)}
    </div>
    <div className="grid grid-cols-3 gap-1 w-full max-w-sm">
      {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="aspect-square rounded-lg bg-zinc-900 border border-zinc-800 animate-pulse" />)}
    </div>
  </div>
);

const INITIAL_NOTIFICATIONS: AppNotification[] = [];

// What can be opened on top of the page that is showing: someone's profile, or the Fun pages of the three-line menu (This or That, Ask Me Anything, Mood Status, Public Polls).
type AppLayer =
  | { id: string; kind: 'profile'; user: User; card?: boolean }
  | { id: string; kind: 'hashtag'; tag: string }
  | { id: 'fun'; kind: 'fun'; loc: FunLocation };

const SHOW_SAVED_FEED = false;   // see loadInitialData
// Build switch (default OFF = Home loads the newest 200 posts in one call, exactly as always). On (VITE_FEED_PAGING=1): Home loads 40, then older pages of 30 as the person scrolls (utils/feedPaging.ts).
const FEED_PAGING = import.meta.env.VITE_FEED_PAGING === '1';

export default function App() {
  // The page the address bar names (/explore, /reels ...) is the page that opens; anything else (/, a shared reel or profile link) opens Home.
  const [activeTab, setActiveTabState] = useState<NavTab>(() => { const t = typeof window !== 'undefined' ? tabFromPath(window.location.pathname) : null; return t && t !== 'post' ? t : 'feed'; });   // ('post' is the Create button, a window over a page, never a page of its own)
  // "Go to previous page": a profile opens as a LAYER on top of the page that is showing (Home, Explore, Reels, Chat, another profile...) instead of replacing it, so the page
  // underneath stays exactly as it was (same posts in the same order, same scroll) and the "Go to previous page" button, or the phone's back button, brings it back (utils/pageLayers.tsx).
  const pageLayers = usePageLayers<AppLayer>(activeTab);
  const layerCountRef = useRef(0);
  // the page that is open, for the laptop / computer rules in index.css (where the doodle shows, the colour of the middle box). (Kept up here, before any early return: a hook below one would crash the app when somebody logs in.)
  const openPageName: NavTab = pageLayers.layers.length > 0 ? 'profile' : activeTab;
  // (a LAYOUT effect: the page name changes in the same frame as the page itself, never one frame later. Colours that belong to one page - the Messages list's coloured top - are tied to this name, so they can not flash on the next page.)
  useLayoutEffect(() => { document.documentElement.setAttribute('data-page', openPageName); window.dispatchEvent(new Event('noob-page')); return () => { document.documentElement.removeAttribute('data-page'); }; }, [openPageName]);
  const clearPageLayers = pageLayers.clear;
  // Any jump to a page (a bottom-bar tab, "open this post", "message this person"...) closes the profile layers first.
  // Closing the profile layers goes back through the browser history; the answer (a popstate) arrives a moment later and must NOT switch the page again (it used to send "Message" to Explore the first time).
  const ignoreTabPopsUntil = useRef(0);
  const setActiveTab = useCallback((tab: NavTab) => { if (layerCountRef.current > 0) ignoreTabPopsUntil.current = Date.now() + 1500; clearPageLayers({ restore: false }); setActiveTabState(tab); }, [clearPageLayers]);
  // Only the Home page can be refreshed (pull down there). Everywhere else - every other tab, a profile, any page of the three-line menu - pulling down does nothing: the app has no
  // pull-down refresh there, and the browser's own one (Android Chrome) is switched off too (see index.css, html[data-refresh="off"]). Anyone who wants a refresh goes Home.
  const fullPageOpen = useAnyFullPage();
  const refreshableHere = activeTab === 'feed' && pageLayers.layers.length === 0 && !fullPageOpen;
  // Home and Explore, once opened, stay alive (hidden) while another tab shows: going back to them is instant, with nothing rebuilt or fetched again, at the place they were left.
  const visitedTabs = useRef<{ uid?: string; tabs: Set<NavTab> }>({ tabs: new Set<NavTab>() });
  // The long strip on the left of a tablet / laptop / computer: icons only by default, the Extend button shows the words too (the choice is remembered; on a screen under 1280 px
  // wide the extended strip opens over the page instead of pushing it).
  const homeMenuGroups = useMenuGroups();
  const [sideExtended, setSideExtended] = useState<boolean>(() => { try { return localStorage.getItem('noob.sideMenu') === 'open' && window.matchMedia('(min-width: 1280px)').matches; } catch { return false; } });
  // Laptop / computer: the doodle pattern is only behind the middle part (the feed and its sides). The two numbers are where that part starts and how far from the right edge it ends.
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(min-width: 1024px) and (pointer: fine)');
    const measure = () => {
      if (!mq.matches) { root.removeAttribute('data-doodle-mid'); root.style.removeProperty('--doodle-l'); root.style.removeProperty('--doodle-r'); return; }
      const left = document.querySelector('[data-testid="desktop-side-menu"]') as HTMLElement | null;
      const right = document.querySelector('[data-testid="desktop-people-panel"]') as HTMLElement | null;
      let l = left && left.getClientRects().length ? Math.round(left.getBoundingClientRect().right) : 0;
      let r = right && right.getClientRects().length ? Math.max(0, Math.round(window.innerWidth - right.getBoundingClientRect().left + 16)) : 0;
      // the doodle also fills the empty space beside the box of the open page (between the side menu and the members panel), not only the box itself
      // Explore: plain black around, the doodle only inside the Explore box itself (the column of its tabs and cards)
      if (document.documentElement.getAttribute('data-page') === 'explore') {
        const tabs = document.querySelector('[data-testid="explore-tabs"]') as HTMLElement | null;
        if (tabs && tabs.getClientRects().length) {
          const tr = tabs.getBoundingClientRect();
          l = Math.max(l, Math.round(tr.left - 44));
          r = Math.max(r, Math.round(window.innerWidth - tr.right - 20));
        }
      }
      root.style.setProperty('--doodle-l', `${l}px`);
      root.style.setProperty('--doodle-r', `${r}px`);
      root.setAttribute('data-doodle-mid', '1');
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    [document.querySelector('[data-testid="desktop-side-menu"]'), document.querySelector('[data-testid="desktop-people-panel"]'), document.body].forEach((el) => { if (el && ro) ro.observe(el); });
    window.addEventListener('resize', measure);
    window.addEventListener('noob-page', measure);
    const t = window.setInterval(measure, 1500);   // a page that changes the side panels (Games, Music) is caught within a moment
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('noob-page', measure); window.clearInterval(t); root.removeAttribute('data-doodle-mid'); };
  }, [sideExtended]);

  const toggleSideMenu = () => setSideExtended((v) => { const n = !v; try { localStorage.setItem('noob.sideMenu', n ? 'open' : 'closed'); } catch { /* the choice just is not remembered */ } return n; });
  useTabScroll(activeTab, KEEP_ALIVE_TABS, pageLayers.layers.length === 0 && !fullPageOpen);
  useEffect(() => { document.documentElement.setAttribute('data-refresh', refreshableHere ? 'on' : 'off'); }, [refreshableHere]);
  // Tracks the tab the user was on immediately before the current one, so
  // the Reels page's back arrow can return them to wherever they actually
  // came from (feed, explore, profile, etc.) instead of a hardcoded tab.
  const activeTabRef = useRef<NavTab>(activeTab);
  const previousTabRef = useRef<NavTab>(activeTab);
  useEffect(() => {
    previousTabRef.current = activeTabRef.current;
    activeTabRef.current = activeTab;
  }, [activeTab]);
  const [chatConversationOpenOnMobile, setChatConversationOpenOnMobile] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  // Invite rewards: a link opened before the account existed is asked for once, now that it does (the server decides; a refusal just clears it)
  useEffect(() => { if (currentUser?.id) void claimPendingReferral((ref) => claimInviteReward(ref)); }, [currentUser?.id]);
  // The icon on the phone's home screen follows the NOOB Pro plan: the Pro icon while a plan that chose it runs, the normal one when it ends (utils/appIcon.ts; only the Android app can change it)
  useEffect(() => { if (currentUser) void applyAppIcon(currentUser.proTier); }, [currentUser?.proTier]);
  // "Feel the Pro privilege": every time somebody buys NOOB Pro (a first plan, or a step up to a bigger one) the Android app offers the special Pro icon. Not when the app merely opens on an account
  // that is already Pro, and not to someone who already uses a Pro icon. A short pause (5 minutes) stops a double ask when the plan's details arrive twice.
  const [showProIconPrompt, setShowProIconPrompt] = useState(false);
  const proSeenRef = useRef<{ id: string; tier: string } | null>(null);
  const proAskedAtRef = useRef(0);
  useEffect(() => {
    if (!currentUser?.id) return;
    const tier = currentUser.proTier || '', prev = proSeenRef.current;
    proSeenRef.current = { id: currentUser.id, tier };
    if (!prev || prev.id !== currentUser.id || !tier || prev.tier === tier || !canChangeHomeIcon()) return;   // only a purchase: no plan -> a plan, or one plan -> another
    if (getIconChoice() !== 'default') return;                                                              // already wears a Pro icon
    if (Date.now() - proAskedAtRef.current < 5 * 60 * 1000) return;
    proAskedAtRef.current = Date.now();
    const t = window.setTimeout(() => setShowProIconPrompt(true), 1200);
    return () => window.clearTimeout(t);
  }, [currentUser?.id, currentUser?.proTier]);
  // Refresh / reopened app while on the Games page: go straight back to it (with the game that was open, see utils/pageResume.ts).
  // Decided once, as soon as the account is known and before the home screen is ever drawn.
  const restoredTabRef = useRef(false);
  if (currentUser && !restoredTabRef.current) {
    restoredTabRef.current = true;
    // ...but never over an address that names another page (/music, /me, a shared link): the address wins
    const openedAt = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '').toLowerCase() : '';
    if (takeRestorePage(currentUser.id) === 'games' && (openedAt === '' || openedAt === '/games')) setActiveTab('games');
  }
  // Mounted app-wide (not inside ChatView) so an incoming call reaches someone no matter which tab
  // they're currently on — a hook, so it must be called unconditionally, before any early return
  // below. It internally no-ops until currentUser is actually set.
  const { incoming: incomingCall, decline: declineIncomingCall, clearAfterAccept: clearIncomingCallAfterAccept } = useIncomingCalls(currentUser);
  // Defined up here (not just before the main return) so it's available to the IncomingCallModal
  // rendered inside the main-admin early-return below too — the admin needs to be able to accept a
  // call while looking at the admin console, same as anywhere else in the app.
  const acceptIncomingCall = () => {
    if (!incomingCall) return;
    const chatId = incomingCall.chatId;
    clearIncomingCallAfterAccept();
    // The main admin normally sees the admin console instead of the real app (see the isMainAdmin
    // early-return below) — accepting a call has to step them out into it, or there's nowhere for
    // the call screen to actually show.
    setViewAsUser(true);
    setActiveTab('chat');
    setPendingCallChatId(chatId);
  };
  // The main NOOB admin normally opens straight into the admin console (see the isMainAdmin gate
  // below) — this lets them step into the app exactly as any other member sees it, then step back
  // out via the computer icon on their own profile page. Resets to the admin console on every fresh
  // login/reload on purpose, so the account never gets "stuck" outside it by accident.
  const [viewAsUser, setViewAsUser] = useState(false);
  // A chat message that arrives while the app is open makes NO sound and no banner (the red number on the Chat icon is enough); alerts are for a person who is away.
  const unreadChatCount = useUnreadChatCount(currentUser);

  // The admin console's "whole-app maintenance lock" (see AdminControlModal's Platform tab) — checked
  // once someone is signed in so a non-admin mid-lockdown sees the block screen below instead of the
  // app; the main admin always gets through regardless, so they can switch it back off.
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  useEffect(() => {
    if (!currentUser) return;
    let alive = true;
    let last = Date.now();
    const load = () => { last = Date.now(); fetchPublicPlatformSettings().then((s) => { if (alive) setPlatformSettings(s); }); };
    load();
    // An administrator's change (the Music page hidden or shown, a lock...) reaches everyone without logging in again: whenever the app comes back to the front, at most
    // every two minutes. (It is a tiny answer, a few hundred bytes.)
    const onBack = () => { if (document.visibilityState === 'visible' && Date.now() - last > 120_000) load(); };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return () => { alive = false; document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); };
  }, [currentUser?.id, viewAsUser]);
  // The Music page can be hidden by the administrator (Admin Control Panel -> Platform): it leaves the bottom bar and the side menu, and anyone who was on it goes Home.
  const musicHidden = platformSettings?.musicPageHidden === true;
  useEffect(() => {
    if (musicHidden && activeTab === 'music') setActiveTab('feed');
  }, [musicHidden, activeTab]);
  // The pages the administrator has switched OFF for users (Admin Control Panel -> Pages). A page that is off leaves the
  // bottom bar, the side menu, the menu on Home and every button that opens it, and anyone who is on it when it goes off is taken Home.
  // 2026-11-17: the administrator is NOT exempt any more. A page that is off is off on every screen for everybody, so the laptop (where the administrator is signed in) and the phones agree.
  // To look at a page that is off, switch it on again in the Pages tab for a moment.
  const offList = platformSettings?.disabledFeatures?.join(',') ?? '';
  const featuresOff = useMemo<ReadonlySet<string>>(() => disabledFeatureSet(offList ? offList.split(',') : []), [offList]);
  const featOn = (key: string) => !featuresOff.has(key);
  useEffect(() => { setCalcLocked(!!platformSettings?.disabledFeatures?.includes('calc')); }, [offList]);   // the calculator lock (it also applies to the administrator)
  useEffect(() => {
    const key = TAB_FEATURE[activeTab];
    if (key && featuresOff.has(key)) setActiveTab('feed');
  }, [featuresOff, activeTab]);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  // Double-tap on the "You" tab (utils/quickSwitch.ts): the sheet to sign in to another account of the same e-mail, and a short message while switching.
  const [showQuickSwitchSheet, setShowQuickSwitchSheet] = useState(false);
  const [quickSwitchMessage, setQuickSwitchMessage] = useState('');
  useEffect(() => {
    const open = () => setShowQuickSwitchSheet(true);
    const say = (e: Event) => { setQuickSwitchMessage(String((e as CustomEvent).detail || '')); window.setTimeout(() => setQuickSwitchMessage(''), 2600); };
    window.addEventListener(OPEN_SWITCH_SHEET_EVENT, open);
    window.addEventListener(QUICK_SWITCH_MESSAGE_EVENT, say);
    return () => { window.removeEventListener(OPEN_SWITCH_SHEET_EVENT, open); window.removeEventListener(QUICK_SWITCH_MESSAGE_EVENT, say); };
  }, []);
  const isUpdateAvailable = useUpdateAvailable();
  // Every like the person makes is remembered in one place (utils/likeLedger.ts) and every list below is shown through it, so a like can never look lost on another screen.
  const likeVersion = useLikeLedgerVersion();
  const [postsState, setPosts] = useState<Post[]>([]);
  const posts = useMemo(() => applyLikes(postsState, 'post'), [postsState, likeVersion]);
  // the same list object until the posts really change, so drawing the app again (e.g. when a profile opens) never makes Home or Explore start over
  const visiblePosts = useMemo(() => posts.filter((p) => !p.isArchived), [posts]);
  const postsRef = useRef<Post[]>([]);
  postsRef.current = posts;
  // Paged Home feed (only when FEED_PAGING is on; otherwise none of this exists): the pager asks the server for pages, `appendedIds` are the posts that arrived as an older page (Home lays them out after what it already shows).
  const feedPager = useMemo(() => (FEED_PAGING ? createFeedPager<Post>({ fetchPage: fetchPostsPage }) : null), []);
  const [appendedIds, setAppendedIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const pagerOwnerRef = useRef<string | null>(null);   // whose list the pager is building: a page that arrives after another person signed in is thrown away
  const [storiesState, setStories] = useState<Story[]>([]);
  const stories = useMemo(() => applyLikes(storiesState, 'story'), [storiesState, likeVersion]);
  // The home-page story tray: the stories this person may see plus random accounts to follow (reshuffled each time the
  // feed loads or is refreshed), worked out in utils/storyTray.ts. The full-screen viewer plays the same list in the same order;
  // that order is fixed when the viewer opens, so a ring turning grey while you watch can't shuffle the stories under you.
  const [homeSuggestions, setHomeSuggestions] = useState<StoryTraySuggestion[]>([]);
  const [ownSeenStoryIds, setOwnSeenStoryIds] = useState<Set<string>>(() => loadOwnSeenStoryIds());
  const [storyViewerOrder, setStoryViewerOrder] = useState<string[]>([]);
  const storyViewerStories = useMemo(() => {
    const byId = new Map(stories.map((s) => [s.id, s] as const));
    return storyViewerOrder.map((id) => byId.get(id)).filter((s): s is Story => !!s);
  }, [stories, storyViewerOrder]);
  const [reelsState, setReels] = useState<Reel[]>([]);
  const reels = useMemo(() => applyLikes(reelsState, 'reel'), [reelsState, likeVersion]);
  const [registeredUsers, setRegisteredUsers] = useState<User[]>([]);
  // The tray's circles: the server's suggestions topped up with random people from the app's own list of users (a new random order each time the feed loads or
  // is refreshed, steady in between), then ordered with the stories (utils/storyTray.ts).
  const [traySeed, setTraySeed] = useState(() => Math.random());
  // Muted accounts (Settings and activity) have no circle and their stories are not played; "Suggested accounts" off removes the plus-badge circles.
  const feedListsVersion = useFeedLists();
  const { suggestedAccounts } = useDevicePrefs();
  const trayStories = useMemo(
    () => stories.filter((st) => !st.userId || st.userId === currentUser?.id || !isStoryMuted(st.userId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stories, currentUser?.id, feedListsVersion]
  );
  const traySuggestions = useMemo(
    () => (!suggestedAccounts ? [] : topUpSuggestions(homeSuggestions, registeredUsers, {
      meId: currentUser?.id ?? '',
      followingIds: new Set(currentUser?.followingIds ?? []),
      blockedIds: new Set(currentUser?.blockedUserIds ?? []),
      hiddenFromIds: new Set(currentUser?.hiddenFromIds ?? []),
      takenIds: new Set(stories.map((st) => st.userId).filter((x): x is string => !!x)),
      seed: traySeed
    }).filter((sg) => !isStoryMuted(sg.id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [homeSuggestions, registeredUsers, currentUser?.id, currentUser?.followingIds, currentUser?.blockedUserIds, currentUser?.hiddenFromIds, stories, traySeed, suggestedAccounts, feedListsVersion]
  );
  const storyTray = useMemo(
    () => buildStoryTray(trayStories, traySuggestions, currentUser?.id ?? '', new Set(currentUser?.followingIds ?? []), ownSeenStoryIds),
    [trayStories, traySuggestions, currentUser?.id, currentUser?.followingIds, ownSeenStoryIds]
  );
  // A hashtag story sticker tap sets this, then switches to Explore — consumed once and cleared,
  // mirroring the existing autoOpenJoinTeam "arrive with a pending action" pattern below.
  const [pendingExploreSearch, setPendingExploreSearch] = useState<string | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>(INITIAL_NOTIFICATIONS);
  // The red numbers on the bottom bar and the long strip (utils/navBadges.ts): new posts from the people you follow (Home), new reels (Reels), unread messages (Chat, counted by
  // useUnreadChatCount). The Home number also counts the unread items of the bell (likes, comments, follows ...) and Games the unread challenges. Chat alerts are not in that list:
  // they only ring the phone.
  const followsAuthor = useCallback((p: { userId: string }) => !!currentUser?.followingIds?.includes(p.userId), [currentUser?.followingIds]);
  const newPosts = useNewSince(posts, { uid: currentUser?.id || '', name: 'home', active: activeTab === 'feed', only: followsAuthor });
  const newReels = useNewSince(reels, { uid: currentUser?.id || '', name: 'reels', active: activeTab === 'reels' });
  const unreadGames = notifications.filter((n) => !n.isRead && (n.type === 'game_challenge' || n.type === 'noob_draw_ready')).length;
  const navBadges = { feed: newPosts + Math.max(0, unreadNotificationCount - unreadGames), reels: newReels, games: unreadGames };
  // New notifications make a sound (see utils/notificationSound.ts): the ids already known are remembered, so only ones that
  // arrive after the first load count as new, and nothing sounds for a notification the person has already seen.
  const seenNotificationIdsRef = useRef<Set<string> | null>(null);
  const announceNotifications = (list: any[], silent = false) => {
    const known = seenNotificationIdsRef.current;
    seenNotificationIdsRef.current = new Set<string>([...(known || []), ...list.map((n) => String(n.id))]);
    if (silent || !known) return;
    const fresh = list.some((n) => !n.isRead && !known.has(String(n.id)));
    if (fresh && notificationSettingsRef.current.masterEnabled) playNotificationSound('notification');
  };
  useEffect(() => { armNotificationSound(); armSongPlayer(); }, []);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettingsState>({
    masterEnabled: true,
    followRequests: true,
    newFollowers: true,
    likesComments: true,
    gamesLeaderboard: true,
    musicHub: true,
    soundAlerts: true
  });
  const notificationSettingsRef = useRef(notificationSettings);
  notificationSettingsRef.current = notificationSettings;
  const [loading, setLoading] = useState(true);
  // The yellow opening screen (index.html, public/splash.js) stays until the app has loaded (at most 1.8 s), after that the loading screen (NoobStackLoader) shows by itself if the app is still loading.
  useEffect(() => { if (!loading) { finishLoadProgress(); (window as unknown as { __noobSplash?: { ready: () => void } }).__noobSplash?.ready(); } }, [loading]);
  // /anonymous: the Anonymous Messages feed can be read by anyone, before logging in (it asks them to log in only to share or report).
  const [anonPublic, setAnonPublic] = useState(() => window.location.pathname.replace(/\/+$/, '') === '/anonymous');
  // A Fun page opened from its own address (/polls/<id>, /ask/<username>, /mood ...): shown to a visitor who is not logged in (they can look; the page asks them to log in for the
  // rest) and opened on top of Home once someone is logged in. `bootFun` is that address until it has been opened.
  const [bootFun, setBootFun] = useState<FunLocation | null>(() => parseFunPath(window.location.pathname));
  // A post / reel / video / profile opened from its own address (/reel/<id>, /u/<name>, or the older ?reel=<id>): anyone can look at it without an account (PublicContentPage);
  // once someone is logged in it opens inside the app. `bootRoute` is that address until the person leaves the public page.
  const [bootRoute] = useState<ContentRoute | null>(() => (typeof window !== 'undefined' ? parseContentPath(window.location.pathname) || parseContentQuery(window.location.search) : null));
  const [publicRouteOpen, setPublicRouteOpen] = useState(true);
  // Opened from the address of a page (/reels ...) while logged out: the sign-in page says which page the person asked for, and the page opens after they log in.
  const [bootNotice] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const path = cleanPath(window.location.pathname);
    const feature = FEATURE_PAGES.find((f) => f.path === path && path !== '/');
    return feature ? `Log in to open ${feature.title}.` : null;
  });
  const [publicFunOpen, setPublicFunOpen] = useState(true);
  // A single failed/rejected call in the initial Promise.all (a network
  // blip, a transient 5xx, the brief boot gap right after a deploy) used to
  // silently drop straight through to the logged-out screen with only a
  // console.error — a logged-in user would see it as being signed out "for
  // no reason" and have no way to recover except guessing to reload.
  const [initialLoadFailed, setInitialLoadFailed] = useState(false);
  const [loadFailReason, setLoadFailReason] = useState('');

  // Active Modals & Selected items
  const [activeStoryViewerIndex, setActiveStoryViewerIndex] = useState<number | null>(null);
  const [activeScratchCardId, setActiveScratchCardId] = useState<string | null>(null);
  // the birthday box (utils/birthdayPopup.ts): opens once on the person's birthday, with the wish, the scratch card and a birthday tune
  const [birthdayPick, setBirthdayPick] = useState<BirthdayPick | null>(null);
  const [showCreateStoryModal, setShowCreateStoryModal] = useState(false);
  const [showStoryCamera, setShowStoryCamera] = useState(false);   // the camera screen that comes before the story editor
  // "+" opens the Create chooser (Post / Reel / Story / Video / Live / Thought); a Post, Reel or Thought then opens the creator
  const [showPostCreationModal, setShowPostCreationModal] = useState(false);
  const [createKind, setCreateKind] = useState<null | 'post' | 'reel' | 'thought'>(null);
  const [homeCompose, setHomeCompose] = useState<null | 'anon' | 'poll'>(null);
  // A picture or video finished in Lenses / Buddy Booth / the story camera: the Post / Reel / Story creator opens with it (it is only published when the person does that there)
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [pickedStoryFile, setPickedStoryFile] = useState<File | null>(null);
  // (the settings arrive a moment after the address opens it: if Draw is switched off for this person it closes again)
  useEffect(() => { if (featuresOff.has('draw')) closeNoobDraw(); if (featuresOff.has('lenses')) closeLenses(); if (featuresOff.has('booth')) closeBooth(); if (featuresOff.has('family')) closeFamily(); }, [featuresOff]);
  const [createSound, setCreateSound] = useState<null | { title: string; artist?: string; coverUrl?: string; audioUrl?: string; trackId?: string }>(null);   // "Use this sound" on a reel
  const [showUploadVideoModal, setShowUploadVideoModal] = useState(false);
  // Bumped after a successful long-video upload so HomeVideoFeedView refetches — simpler than
  // threading the new video through app-level state for a tab that's lazy-loaded anyway.
  const [videosRefreshKey, setVideosRefreshKey] = useState(0);
  const [showGoLiveHost, setShowGoLiveHost] = useState(false);
  // A host can step out of the full-screen live without ending it: the picture hides, the broadcast goes on, and "You are live" shows on the Create sheet
  // and in a small bar, each with a way back and a button that turns the live off.
  const [liveMinimized, setLiveMinimized] = useState(false);
  const [liveInfo, setLiveInfo] = useState<{ phase: string; id?: string }>({ phase: 'setup' });
  const [endingLive, setEndingLive] = useState(false);
  const hostIsLive = showGoLiveHost && liveInfo.phase === 'live';
  const [showLiveLoungeUpsell, setShowLiveLoungeUpsell] = useState(false);
  // Desktop/tablet sidebar shortcuts straight to pages that otherwise only open from inside the
  // Profile ⋮ menu — same underlying modals, just a second entry point for a wider screen.
  const [showNoobAiPage, setShowNoobAiPage] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [showSubscriptionsModal, setShowSubscriptionsModal] = useState(false);
  const [liveLoungeInviteRoomId, setLiveLoungeInviteRoomId] = useState<string | null>(null);
  const [showProfessionalDashboardModal, setShowProfessionalDashboardModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [showStatusNoteModal, setShowStatusNoteModal] = useState(false);
  const [showCustomerSupportModal, setShowCustomerSupportModal] = useState(false);
  // computers and tablets: the small "Hi, how can we help?" chat box above the round support picture (Support/SupportPopup.tsx); it shows itself once per visit, a message typed there opens the chat and goes to the AI
  const wideScreen = useWideScreen();
  const [supportSeed, setSupportSeed] = useState('');
  // it is always there on computers and tablets (no cross); a message typed in it opens the chat, "More help options" and the round picture open the help page
  // "Help" on the Terms / Privacy / encryption pages (components/Legal/LegalShell.tsx) asks the app to open Customer Support
  useEffect(() => {
    const open = () => setShowCustomerSupportModal(true);
    window.addEventListener('noob-open-support', open);
    return () => window.removeEventListener('noob-open-support', open);
  }, []);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [selectedReelId, setSelectedReelId] = useState<string | undefined>(undefined);
  const [selectedVideoId, setSelectedVideoId] = useState<string | undefined>(undefined);
  const [selectedPostId, setSelectedPostId] = useState<string | undefined>(undefined);
  const [reelsVisited, setReelsVisited] = useState(false);
  useEffect(() => { if (activeTab === 'reels') setReelsVisited(true); }, [activeTab]);
  const [pendingChatUser, setPendingChatUser] = useState<User | null>(null);
  const [pendingChatId, setPendingChatId] = useState<string | null>(null);
  const [pendingCallChatId, setPendingCallChatId] = useState<string | null>(null);
  const [gameToPlay, setGameToPlay] = useState<{
    game: MiniGameMeta;
    challenger?: string;
    roomCode?: string;
  } | null>(null);
  const [sharedProfileUsername, setSharedProfileUsername] = useState<string | null>(null);
  const [sharedLiveLoungeCode, setSharedLiveLoungeCode] = useState<string | null>(null);
  const [sharedLiveLoungePasscode, setSharedLiveLoungePasscode] = useState<string | null>(null);
  const [liveLoungeMeetingId, setLiveLoungeMeetingId] = useState<string | null>(null);   // a planned meeting opened from a notification
  const [sharedPostId, setSharedPostId] = useState<string | null>(null);
  const [sharedTag, setSharedTag] = useState<string | null>(null);   // a link ?tag=<hashtag>: opens that hashtag page once someone is signed in
  const [sharedReelId, setSharedReelId] = useState<string | null>(null);
  const [sharedVideoId, setSharedVideoId] = useState<string | null>(null);
  // "Pay with NOOB Points" link from an email (?pro=<plan>&billing=<monthly|yearly>): opens that plan's payment page once signed in
  const [proLink, setProLink] = useState<{ tier: string; billing: 'monthly' | 'yearly' } | null>(null);
  const [pendingJoinTeam, setPendingJoinTeam] = useState(false);
  // The shared "join the Our Team page" link (?team=join): opens the form once someone is signed in (it is remembered for a day, in case sign-in leaves the page and comes back)
  const [pendingTeamPageJoin, setPendingTeamPageJoin] = useState(false);
  const [showFindFriendsModal, setShowFindFriendsModal] = useState(false);
  const [sessionEndedNotice, setSessionEndedNotice] = useState<string | null>(null);

  useEffect(() => {
    loadInitialData();

    // Check URL parameters for direct game invite / shared profile links
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const gameParam = params.get('playGame');
        const challengerParam = params.get('challenger');
        const roomParam = params.get('room');
        const profileParam = params.get('profile');
        const joinParam = params.get('join');
        const postParam = params.get('post');
        const tagParam = params.get('tag');
        const reelParam = params.get('reel');
        const videoParam = params.get('video');
        const liveLoungeParam = params.get('liveLounge');
        const proParam = params.get('pro');
        const proBillingParam = params.get('billing');

        if (proParam && ['starter', 'plus', 'pro', 'elite', 'ultimate'].includes(proParam)) {
          setProLink({ tier: proParam, billing: proBillingParam === 'yearly' ? 'yearly' : 'monthly' });
        }

        if (gameParam) {
          const matched = ALL_50_MINI_GAMES.find(
            (g) => g.id === gameParam || g.id.toLowerCase() === gameParam.toLowerCase()
          );
          if (matched) {
            setGameToPlay({
              game: matched,
              challenger: challengerParam || undefined,
              roomCode: roomParam || undefined
            });
            setActiveTab('games');
          }
        }

        if (profileParam) {
          setSharedProfileUsername(profileParam);
        }

        if (joinParam === 'team') {
          setPendingJoinTeam(true);
        }

        if (teamJoinRequested(window.location.search)) {
          rememberTeamJoin();
          setPendingTeamPageJoin(true);
        } else if (hasRememberedTeamJoin()) {
          setPendingTeamPageJoin(true);
        }

        const route = parseContentPath(window.location.pathname);
        if (route?.kind === 'profile') setSharedProfileUsername(route.id);
        else if (route?.kind === 'post') setSharedPostId(route.id);
        else if (route?.kind === 'reel') setSharedReelId(route.id);
        else if (route?.kind === 'video') setSharedVideoId(route.id);

        if (postParam) {
          setSharedPostId(postParam);
        }

        if (tagParam && isValidTag(tagParam)) {
          setSharedTag(normalizeTag(tagParam));
        }

        if (reelParam) {
          setSharedReelId(reelParam);
        }

        if (videoParam) {
          setSharedVideoId(videoParam);
        }

        if (liveLoungeParam) {
          setSharedLiveLoungeCode(liveLoungeParam);
          const pwdParam = params.get('pwd');
          if (pwdParam) setSharedLiveLoungePasscode(pwdParam);
        }
      } catch (err) {
        console.error('URL param parse error:', err);
      }
    }
  }, []);

  // Resolve a shared-profile link once the viewer is logged in and the user
  // directory has loaded — a login/signup can happen in between, so this
  // can't just run once on mount alongside the URL parsing above.
  useEffect(() => {
    if (!sharedProfileUsername || !currentUser || registeredUsers.length === 0) return;

    const target = registeredUsers.find(
      (u) => u.username.toLowerCase() === sharedProfileUsername.toLowerCase()
    );
    if (target) {
      if (target.id === currentUser.id) setActiveTab('profile');
      else pageLayers.push({ id: 'p:' + target.id, kind: 'profile', user: target });
    }
    setSharedProfileUsername(null);

    const url = new URL(window.location.href);
    url.searchParams.delete('profile');
    window.history.replaceState({}, '', url.toString());
  }, [sharedProfileUsername, currentUser, registeredUsers]);

  // Same deep-link pattern as the shared-profile one above.
  useEffect(() => {
    if (!sharedLiveLoungeCode || !currentUser) return;
    setLiveLoungeInviteRoomId(null); // this is a code join, not a targeted invite — don't let a stale one race it
    setShowLiveLoungeUpsell(true);
    const url = new URL(window.location.href);
    url.searchParams.delete('liveLounge');
    url.searchParams.delete('pwd');   // the passcode is not left sitting in the address bar
    window.history.replaceState({}, '', url.toString());
    // sharedLiveLoungeCode itself is left set — LiveLoungePage reads it as initialJoinCode below.
  }, [sharedLiveLoungeCode, currentUser]);

  useEffect(() => {
    if (!sharedPostId || !currentUser) return;
    handleNavigateToPost(sharedPostId);
    setSharedPostId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('post');
    window.history.replaceState({}, '', url.toString());
  }, [sharedPostId, currentUser]);

  useEffect(() => {
    if (!sharedTag || !currentUser) return;
    openHashtagPage(sharedTag);
    setSharedTag(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('tag');
    window.history.replaceState({}, '', url.toString());
  }, [sharedTag, currentUser]);

  useEffect(() => {
    if (!sharedReelId || !currentUser) return;
    handleNavigateToReel(sharedReelId);
    setSharedReelId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('reel');
    window.history.replaceState({}, '', url.toString());
  }, [sharedReelId, currentUser]);

  // Only resolved once someone is signed in (the link may arrive before login), then the link is removed from the address bar.
  useEffect(() => {
    if (!proLink || !currentUser) return;
    setShowSubscriptionsModal(true);
    const url = new URL(window.location.href);
    url.searchParams.delete('pro');
    url.searchParams.delete('billing');
    window.history.replaceState({}, '', url.toString());
  }, [proLink, currentUser]);

  useEffect(() => {
    if (!sharedVideoId || !currentUser) return;
    handleNavigateToVideo(sharedVideoId);
    setSharedVideoId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('video');
    window.history.replaceState({}, '', url.toString());
  }, [sharedVideoId, currentUser]);

  // Same deep-link pattern as the shared-profile one above: only resolved once someone is actually
  // logged in (a login/signup can happen first), lands on Explore with the "apply to join us" form
  // already open.
  useEffect(() => {
    if (!pendingTeamPageJoin || !currentUser) return;
    setPendingTeamPageJoin(false);
    forgetTeamJoin();
    openTeamJoin();
    const url = new URL(window.location.href);
    url.searchParams.delete('team');
    window.history.replaceState({}, '', url.toString());
  }, [pendingTeamPageJoin, currentUser]);

  useEffect(() => {
    if (!pendingJoinTeam || !currentUser) return;
    setActiveTab('explore');

    const url = new URL(window.location.href);
    url.searchParams.delete('join');
    window.history.replaceState({}, '', url.toString());
  }, [pendingJoinTeam, currentUser]);

  // the admin panel's Visitors page: this device opened NOOB (also with no account), and again once the person logs in so the visit is linked to them
  useEffect(() => { startVisitTracking(); }, []);
  useEffect(() => { if (currentUser?.id) void noteVisit(true, true); }, [currentUser?.id]);
  // the birthday box: a moment after Home is up, once per birthday on this device
  useEffect(() => {
    if (!currentUser?.id || birthdayPick) return;
    const pick = pickBirthdayPopup({ dob: currentUser.dateOfBirth, notifications: notifications as BirthdayNote[], now: new Date(), shownKey: readShown(currentUser.id) });
    if (!pick) return;
    const uid = currentUser.id;
    const t = window.setTimeout(() => { writeShown(uid, pick.key); setBirthdayPick(pick); }, 1500);
    return () => window.clearTimeout(t);
  }, [currentUser?.id, currentUser?.dateOfBirth, notifications, birthdayPick]);

  useEffect(() => {
    if (currentUser) {
      initPushNotifications();
      void noteSignupDevice();   // fills a still-empty sign-up address/platform (only blanks are ever written)
      resumePendingPush();   // a "turn on notifications" that was cut short (phone offline, app closed) finishes by itself now
    }
  }, [currentUser?.id]);

  // A sign-up photo that did not finish saving (app closed, bad connection) is kept on the phone: save it now.
  const ownId = currentUser?.id;
  const ownHasAvatar = !!currentUser?.avatar;
  useEffect(() => {
    if (!ownId || ownHasAvatar) return;
    void recoverPendingSignupAvatar(ownId).then((avatar) => { if (avatar) setCurrentUser((u) => (u && u.id === ownId ? { ...u, avatar } : u)); });
  }, [ownId, ownHasAvatar]);

  // A new account's profile photo is saved in the background right after sign-up; when it is, the copy shown meanwhile is swapped for the saved one.
  useEffect(() => {
    const onOwnAvatar = (e: Event) => {
      const d = (e as CustomEvent<{ userId: string; avatar: string }>).detail;
      if (d?.userId && d.avatar) setCurrentUser((u) => (u && u.id === d.userId ? { ...u, avatar: d.avatar } : u));
    };
    window.addEventListener('noob:own-avatar', onOwnAvatar);
    return () => window.removeEventListener('noob:own-avatar', onOwnAvatar);
  }, []);

  // Suspending an account only stops it dead on its NEXT request — there's
  // no push channel to end an already-open session instantly. Polling
  // /api/users/me (which the server now returns 200+null once suspended)
  // is what makes that show up as "logged out" within moments instead of
  // only on the next full page reload.
  //
  // checkSessionStatus distinguishes "the server said you're logged out"
  // from "the request didn't work" (a network blip, a 502/503 during a
  // deploy, a timeout) — collapsing those together was a real bug: any
  // routine deploy hiccup landing on this poll logged the user out with a
  // scary "your account was suspended" message even though nothing had
  // actually happened to their account. `unknown` is now ignored outright,
  // and even a real `invalid` needs to repeat on the very next poll before
  // acting, so one fluky response can't end a session by itself.
  //
  // What it says matters: "suspended" only when the database really says the account is suspended. A login that simply
  // ended (the saved login was removed after a failed renewal, another tab signed out...) is reported as "you were
  // signed out", and a check that could not be completed does nothing (see utils/sessionWatch.ts).
  //
  // Each tab uses its own account (services/tabSessions.ts), so another tab logging in as someone else no longer affects this one.
  // The check still compares whose login this tab reads with whose account it shows ("switched" is only a safety net now), and it
  // runs again the moment you come back to the tab, which is when another tab may have logged this account out.
  const watchRef = useRef<WatchState>(initialWatch);
  useEffect(() => {
    if (!currentUser) return;
    const myId = currentUser.id;
    watchRef.current = initialWatch;
    let checking = false;
    let ended = false;
    let lastAt = 0;
    const check = async () => {
      // never two checks at once, and never counted closer than 5 seconds apart (the "twice in a row" rule needs real time between)
      if (checking || ended || Date.now() - lastAt < 5000) return;
      checking = true;
      try {
        // logged out from another phone (the live channel can miss it): end this login now
        if (await isThisDeviceRevoked(getDeviceId(), myId)) {
          ended = true;
          void logoutUser();
          setSessionEndedNotice('Your account is signed in on another device. Log in again to continue here.');
          setSessionUserId(null);
          setCurrentUser(null);
          return;
        }
        const step = stepWatch(watchRef.current, await checkSessionStatus(myId));
        lastAt = Date.now();
        watchRef.current = step.state;
        if (!step.end) return;
        ended = true;
        // say WHY in plain words (from what the login recorder saw) instead of guessing
        const why = step.end === 'signed-out' ? ` (Reason: ${explainSessionEnd(readDiag())}.)` : '';
        setSessionEndedNotice(SESSION_ENDED_MESSAGE[step.end] + why);
        setSessionUserId(null);
        setCurrentUser(null);
      } finally {
        checking = false;
      }
    };
    const stopInterval = setVisibleInterval(check, 30000);   // rests while the page is hidden
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    return () => {
      stopInterval();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
    };
  }, [currentUser?.id]);

  // Single-device login: the moment this device's own device_sessions row is revoked (someone logged
  // it out from the picker shown on another device), sign out locally right away instead of waiting
  // for the 30s poll above to eventually notice via checkSessionStatus.
  useEffect(() => {
    if (!currentUser) return;
    const deviceId = getDeviceId();
    const unsubscribe = subscribeToDeviceRevoked(deviceId, currentUser.id, () => {
      void logoutUser();
      setSessionUserId(null);
      setSessionEndedNotice('Your account is signed in on another device. Log in again to continue here.');
      setCurrentUser(null);
    });
    return unsubscribe;
  }, [currentUser?.id]);

  // The big screens are loaded on demand (smaller first download). Right after sign-in every page of the bottom bar is fetched quietly in the
  // background (two at a time), so that opening one for the first time shows the page at once instead of waiting.
  // Skipped when the phone is set to save data (a tap still fetches just that page).
  useEffect(() => {
    if (!currentUser) return;
    if ((navigator as any).connection?.saveData) return;
    let stopped = false;
    // Two files at a time (the pages people open most first), starting a moment after sign-in; Settings and activity (small) comes along at the end.
    const queue: Array<() => Promise<unknown>> = [...TAB_PRELOADS.map(([, preload]) => preload), () => import('./components/Settings/SettingsHub')];
    const worker = async () => {
      while (!stopped) {
        const next = queue.shift();
        if (!next) return;
        try { await next(); } catch { /* the page loads when opened instead */ }
      }
    };
    const timer = window.setTimeout(() => { void worker(); void worker(); }, 600);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [currentUser?.id]);

  // Tapping a circle in the tray shows the story at once: the story screen itself and the first picture of each of the first circles are fetched quietly beforehand
  // (the viewer then also fetches what comes next). Skipped when the phone is set to save data.
  useEffect(() => {
    if (!currentUser || (navigator as any).connection?.saveData) return;
    const timer = window.setTimeout(() => { void import('./components/Stories/StoryViewerModal').catch(() => undefined); }, 1500);
    return () => window.clearTimeout(timer);
  }, [currentUser?.id]);
  useEffect(() => {
    if (!currentUser || (navigator as any).connection?.saveData) return;
    const list = storyTray.viewerStories;
    const starts = [storyTray.own.hasStory ? storyTray.own.startIndex : -1, ...storyTray.items.slice(0, 10).map((it) => it.startIndex)].filter((i) => i >= 0);
    if (!starts.length) return;
    const timer = window.setTimeout(() => preloadStoryPictures(starts.flatMap((i) => [list[i]?.mediaUrl, list[i + 1]?.mediaUrl])), 700);
    return () => window.clearTimeout(timer);
  }, [storyTray, currentUser?.id]);

  // Links to other websites open inside NOOB, under a bar that says NOOB (utils/inAppBrowser.ts), like Instagram does.
  useEffect(() => installLinkInterceptor(), []);

  // Content protection (see utils/contentProtection.ts): no saving of pictures or videos, and the screen goes black for screenshot
  // shortcuts and when the tab is hidden. The main administrator is exempt (needs their own screenshots to look after the app).
  useEffect(() => {
    if (!currentUser || isMainAdmin(currentUser)) return;
    return installContentProtection();
  }, [currentUser?.id]);

  // Language: a logged-in person gets the language saved on their account (or their account takes the one this device is showing),
  // and the translator quietly prepares the rest of the app while they use it.
  useEffect(() => {
    setSignedIn(!!currentUser);
    if (currentUser) void applyAccountLanguage();
  }, [currentUser?.id]);

  // Notifications arrive LIVE: the database tells this screen the moment one is created (Realtime), and it also
  // refreshes when the connection comes back, when the tab is opened again, and once a minute as a safety net.
  // A failed refresh (bad connection, session renewing) keeps the list already on screen rather than emptying it.
  useEffect(() => {
    if (!currentUser) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const notifRes = await fetchAppNotifications();
        if (stopped || notifRes.failed || !Array.isArray(notifRes.notifications)) return;
        announceNotifications(notifRes.notifications);
        setNotifications(notifRes.notifications);
        setUnreadNotificationCount(notifRes.notifications.filter((n: any) => !n.isRead).length);
      } catch (err) {
        console.error(err);
      }
    };
    const unsubscribe = subscribeToNotificationChanges(refresh);
    const stopInterval = setVisibleInterval(refresh, 60000);   // rests while the page is hidden
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      unsubscribe();
      stopInterval();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [currentUser?.id]);

  // Soft-ask for push notification permission a few seconds after login — only on the website (the
  // Push API isn't reliably available inside the Capacitor native-app WebView, which has its own
  // native push path this doesn't cover), only for someone who installed it (shouldShowPushPrompt
  // checks it's running standalone — Home Screen on iOS, "Install app" on Android/desktop — never an
  // ordinary browser tab), and only once per browser (it also checks actual Notification.permission
  // and a localStorage "already asked" flag, so this never nags someone who already answered).
  useEffect(() => {
    if (!currentUser) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (Capacitor.isNativePlatform()) {
      // Android app: the same box, shown whenever the phone has not been asked yet
      void nativePushNeedsAsk().then((need) => { if (need) timer = setTimeout(() => setShowPushPrompt(true), 1500); });
    } else if (shouldShowPushPrompt()) {
      timer = setTimeout(() => setShowPushPrompt(true), 1500);
    }
    return () => { if (timer) clearTimeout(timer); };
  }, [currentUser?.id]);

  // The account's own settings and its muted / favourite lists belong to whoever is signed in: forget them when the account changes, read them for the new one.
  useEffect(() => {
    resetSettingsStore();
    resetFeedLists();
    if (!currentUser?.id) return;
    void loadSettings(true);
    void loadFeedLists();
  }, [currentUser?.id]);

  // Keeps this account's "last seen" moving while the tab/app stays open (the admin panel's last-seen column).
  useEffect(() => {
    if (!currentUser) return;
    // 'app' is the real Android app only; the website put on the home screen is 'pwa' (still the website, so no "has the app" tick in the admin panel); a browser tab is 'web'.
    const platform = detectPlatform(Capacitor.isNativePlatform(), isInstalled());
    const stopLastSeen = startLastSeenHeartbeat(platform);
    const stopInFront = startInFrontHeartbeat();   // chat alerts on the phone are held back while the app is open in front (supabase/migrations/20261105000003)
    return () => { stopLastSeen(); stopInFront(); };
  }, [currentUser?.id]);

  // Shows this session as online (the live status in chats and the admin panel) for as long as this tab/app stays open - Presence is per-connection, so it disappears on its
  // own when the tab closes or the socket drops. When the person turned Activity status off (Settings and activity) it is sent as hidden. The choice is read first, so a hidden account is
  // never shown for even a moment. If it cannot be read (offline, update not installed yet) the usual behaviour applies.
  const activityStatusOn = useSetting('activity.status');
  useEffect(() => {
    if (!currentUser) return;
    const platform = detectPlatform(Capacitor.isNativePlatform(), isInstalled());
    let cancelled = false;
    let stopPresence = () => {};
    void loadSettings().then(() => {
      if (!cancelled) stopPresence = startPresenceHeartbeat(currentUser.id, platform, !getSettings()['activity.status']);
    });
    return () => { cancelled = true; stopPresence(); };
  }, [currentUser?.id, activityStatusOn]);

  // "Find users from my contacts" (Settings and activity): opens the same page, any time
  useEffect(() => {
    const open = () => setShowFindFriendsModal(true);
    window.addEventListener('noob-open-find-friends', open);
    return () => window.removeEventListener('noob-open-find-friends', open);
  }, []);

  // Prompt for contacts access (to suggest friends already on NOOB) once per
  // install, and only on the native app — there is no contacts permission to
  // request on the website, so this must never fire there.
  useEffect(() => {
    if (!currentUser || !Capacitor.isNativePlatform()) return;
    if (localStorage.getItem('noob_find_friends_prompted')) return;

    localStorage.setItem('noob_find_friends_prompted', '1');
    setShowFindFriendsModal(true);
  }, [currentUser?.id]);

  // Once someone is signed in, nudge the server's cleanup (finished Daily NOOB days, files nothing uses any more). The server ignores it if it ran in the last 10 minutes.
  useEffect(() => { if (currentUser?.id) pokeMediaCleanup(); }, [currentUser?.id]);

  // Nobody signed in (log out, ended session, deleted account): the saved Home feed is wiped, so it can never be shown to the next person. (Not while the app is still loading or
  // showing the retry page: then nothing is known about who is signed in.)
  useEffect(() => { if (!loading && !initialLoadFailed && !currentUser) clearFeedCache(); }, [loading, initialLoadFailed, currentUser]);
  // (paged feed) nobody signed in: forget the cursor and who the pager was working for, so a page that is still on its way is thrown away
  useEffect(() => {
    if (feedPager && !loading && !initialLoadFailed && !currentUser) { feedPager.reset(); pagerOwnerRef.current = null; setAppendedIds(new Set<string>()); }
  }, [loading, initialLoadFailed, currentUser]);

  // People who left (an account that was deleted) disappear from the lists and the numbers right away: the people list and my own follower / following numbers are asked for again
  // when the app comes back to the front, when the connection comes back, every few minutes while it is open, and whenever a Followers / Following page opens.
  const lastPeopleRefresh = useRef(0);
  const currentUserRef = useRef<User | null>(null);
  currentUserRef.current = currentUser;
  const refreshPeopleNow = useCallback(async (force = false) => {
    const meId = currentUserRef.current?.id;
    if (!meId) return;
    const now = Date.now();
    if (!force && now - lastPeopleRefresh.current < 180000) return;
    lastPeopleRefresh.current = now;
    const list = await fetchUsers();
    if (!list.length || currentUserRef.current?.id !== meId) return;   // a failed request never empties what is on screen
    setRegisteredUsers(list);
    const me = list.find((u) => u.id === meId);
    if (me) setCurrentUser((prev) => (prev && prev.id === meId ? { ...prev, followersCount: me.followersCount ?? prev.followersCount, followingCount: me.followingCount ?? prev.followingCount, followingIds: me.followingIds ?? prev.followingIds } : prev));
  }, []);
  useEffect(() => {
    if (!currentUser?.id) return;
    const onShow = () => { if (document.visibilityState === 'visible') void refreshPeopleNow(); };
    const onOpen = () => { void refreshPeopleNow(true); };
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refreshPeopleNow(); }, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('online', onShow);
    window.addEventListener('noob:refresh-people', onOpen);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('online', onShow); window.removeEventListener('noob:refresh-people', onOpen); };
  }, [currentUser?.id, refreshPeopleNow]);

  const loadInitialData = async () => {
    try {
      setLoading(true);
      setInitialLoadFailed(false);
      // Everything starts at once, but Home no longer waits for the slowest request: as soon as the signed-in account is known, the feed and story tray
      // it saw last time (utils/feedCache.ts, this account's own copy) are shown, and the fresh ones replace them when they arrive.
      // a failed request is an error (Retry screen), not "logged out". It is asked up to 3 times first: on a phone's mobile network one dropped or slow answer is common
      // and must not put the whole app on the "short break" page.
      const userP = (async () => {
        let lastErr: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try { return await loadSignedInUser(); } catch (e) { lastErr = e; if (attempt < 2) await new Promise((r) => window.setTimeout(r, 1500 * (attempt + 1))); }
        }
        throw lastErr;
      })();
      const postsP = feedPager ? feedPager.first().catch(() => [] as Post[]) : fetchPosts();   // (paged: 40 posts; a failed request is an empty list, as with fetchPosts)
      const trayP = fetchHomeStoryTray();
      const reelsP = fetchReels();
      const notifP = fetchAppNotifications().catch(() => ({ notifications: [] as AppNotification[], failed: true }));
      // the loading page's percentage: each request marks its step when it settles (side effects only: the promises themselves, their results and errors are untouched)
      resetLoadProgress();
      const stepDone = (step: LoadStep) => () => markLoadStep(step);
      userP.then(stepDone('account'), stepDone('account')); postsP.then(stepDone('posts'), stepDone('posts')); trayP.then(stepDone('stories'), stepDone('stories'));
      reelsP.then(stepDone('reels'), stepDone('reels')); notifP.then(stepDone('notifications'), stepDone('notifications'));
      for (const p of [postsP, trayP, reelsP, notifP]) p.catch(() => undefined);   // (so a failure of the user request below never leaves these unhandled)
      let shownCached = false;
      const earlyUser = await userP;
      // Switched off: showing last time's saved feed first made every opening start with the SAME posts in the SAME order and then swap them for the fresh feed.
      // (The fresh feed is still saved below, so this can be turned back on.)
      if (SHOW_SAVED_FEED && earlyUser && postsRef.current.length === 0) {
        const cached = await feedCache().read<Post, Story>(earlyUser.id, { blockedIds: earlyUser.blockedUserIds }).catch(() => null);
        if (cached && cached.posts.length > 0) {
          shownCached = true;
          setCurrentUser(earlyUser);
          setPosts(cached.posts);
          setStories(cached.stories);
          setLoading(false);
        }
      }
      const [user, pList, trayData, rList, notifRes] = await Promise.all([userP, postsP, trayP, reelsP, notifP]);
      // Best-effort only: keeps this device's last-seen time fresh for the device list, but never
      // forces a logout from here. This used to also sign a conflicting session out on every app
      // load/refresh — but every tab in a browser shares the same device id (see utils/deviceId.ts),
      // so two DIFFERENT accounts open in two tabs (an already-supported, unrelated feature — see
      // services/tabSessions.ts) could trip this and knock one of them out on a refresh. Single-device
      // enforcement now only ever acts at the moment of an explicit login/signup (AuthView.tsx), the
      // one place it's unambiguous which account is actually trying to sign in.
      if (user) void checkAndRegisterDevice(getDeviceId(), getDeviceLabel());
      setCurrentUser(user);
      // A failed request returns an empty list: never wipe what is on screen for that. And someone who has scrolled further than a screen keeps the list they are reading
      // (the fresh one is saved for next time and shown on the next pull-to-refresh), so nothing jumps under their finger.
      const keepShown = shownCached && (pList.length === 0 || window.scrollY > window.innerHeight);
      if (!keepShown) {
        setPosts(pList);
        setStories(trayData.stories);
        if (feedPager) setAppendedIds(new Set<string>());
      }
      if (feedPager && user) { pagerOwnerRef.current = user.id; void topUpUnseen(user.id, pList); }
      if (user && pList.length > 0) void feedCache().write(user.id, pList, trayData.stories);
      setHomeSuggestions(trayData.suggestions);
      setTraySeed(Math.random());
      setReels(rList);
      // The people list is the heaviest request there is and nothing on the first screen needs it: it loads after Home is up (and Explore, opened meanwhile, shares the same request).
      if (user) void fetchUsers().then((list) => { if (list.length) setRegisteredUsers(list); });
      if (notifRes && !notifRes.failed && Array.isArray(notifRes.notifications)) {
        announceNotifications(notifRes.notifications, true);   // the first load: everything here is already known
        setNotifications(notifRes.notifications);
        setUnreadNotificationCount(notifRes.notifications.filter((n: any) => !n.isRead).length);
      }
    } catch (err) {
      console.error('Failed to load initial data:', err);
      setLoadFailReason(String((err as { message?: string } | null)?.message || err || 'unknown').slice(0, 160));
      setInitialLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  // ---- paged Home feed (FEED_PAGING) ----
  // The next older page. Returns the posts that were really added (null: nothing to do, it failed, or the list it belonged to is gone).
  // Never touches what is already in the list: new rows only go to the end, an id already held is skipped.
  const loadMorePosts = async (): Promise<Post[] | null> => {
    if (!feedPager) return null;
    const owner = pagerOwnerRef.current;
    if (!owner) return null;
    const rows = await feedPager.more();
    if (!rows || pagerOwnerRef.current !== owner) return null;
    const { added } = mergePages<Post>(postsRef.current, rows);
    if (added.length > 0) {
      setPosts((prev) => mergePages<Post>(prev, added).posts);
      setAppendedIds((prev) => new Set<string>([...prev, ...added.map((p) => p.id)]));
    }
    return added;
  };
  // A first page with few unseen posts from other people: fetch a little further (at most up to UNSEEN_FILL_MAX posts) so that unseen older posts are not all missing. It runs after Home is drawn and never delays it.
  const topUpUnseen = async (uid: string, firstPage: Post[]) => {
    if (!feedPager) return;
    let all = firstPage;
    for (let n = 0; n < 10; n++) {
      const st = feedPager.state();
      if (!shouldLoadMore({ feedLength: Infinity, visibleCount: 0, unseenCount: countUnseen(all, uid, getSeenSet(uid, 'posts')), loaded: st.loaded, ended: st.ended, inflight: st.inflight })) break;
      const added = await loadMorePosts();
      if (!added) break;
      all = [...all, ...added];
    }
  };
  // Profile and Explore work from the whole list of posts the app holds (before paging that was always the newest 200): when one of them is open, load the pages up to that same size.
  useEffect(() => {
    if (!feedPager || !currentUser) return;
    if (!(activeTab === 'explore' || activeTab === 'profile' || pageLayers.layers.length > 0)) return;
    let stop = false;
    void (async () => {
      for (let n = 0; n < 10 && !stop; n++) {
        const st = feedPager.state();
        if (st.ended || st.loaded >= FULL_LIST_CAP) break;
        if (!(await loadMorePosts())) break;
      }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedPager, currentUser?.id, activeTab, pageLayers.layers.length]);

  // Both handlers only ever searched whatever was ALREADY loaded (the current reels/feed page) —
  // a reel or post from outside that locally-loaded set silently opened the generic reels/feed
  // screen instead of the real thing. Fetching it directly and injecting it into local state first
  // (so ReelsView's own "put the deep-linked reel first" logic, and PostCard's real DOM element,
  // both have something to find) is what actually fixes that — used by both the "?post=/?reel="
  // URL deep link and tapping a shared post/reel card in chat.
  const handleNavigateToReel = async (reelId: string) => {
    if (!reels.some((r) => r.id === reelId)) {
      const reel = await fetchReelById(reelId);
      if (!reel) return; // not found, or not allowed to view — nothing to open
      setReels((prev) => (prev.some((r) => r.id === reelId) ? prev : [reel, ...prev]));
    }
    setSelectedReelId(reelId);
    setActiveTab('reels');
  };

  const handleReelsGoBack = () => {
    setActiveTab(previousTabRef.current);
  };

  // Home shows long videos and live streams between the posts; tapping one opens the player (kept in the 'videos' tab, which is no longer a page of its own) and closing it comes back to Home
  const [selectedLive, setSelectedLive] = useState<LiveStreamSummary | undefined>(undefined);
  const handleNavigateToLive = (stream: LiveStreamSummary) => { setSelectedLive(stream); setActiveTab('videos'); };
  const [videoPage, setVideoPage] = useState<'history' | 'playlists' | 'liked' | undefined>(undefined);
  const handleOpenVideoPage = (page: 'history' | 'playlists' | 'liked') => { setVideoPage(page); setActiveTab('videos'); };
  const handleNavigateToVideo = async (videoId: string) => {
    setSelectedVideoId(videoId);
    setActiveTab('videos');
  };

  const handleNavigateToPost = async (postId: string) => {
    if (!posts.some((p) => p.id === postId)) {
      const post = await fetchPostById(postId);
      if (!post) return;
      setPosts((prev) => (prev.some((p) => p.id === postId) ? prev : [post, ...prev]));
    }
    setActiveTab('feed');
    // FeedView paginates and shuffles its own order, so a post could easily sit outside whatever's
    // currently rendered — handing it the id (like initialReelId for Reels) lets it guarantee the
    // post is actually loaded/visible before trying to scroll, instead of this just hoping the DOM
    // node already exists.
    setSelectedPostId(postId);
  };

  const [ownCard, setOwnCard] = useState(false);
  useEffect(() => { installPictureTapWatcher(); }, []);
  const handleNavigateToUserProfile = (user: User, isUpdate = false) => {
    // isUpdate: the same profile, with newer details, arriving after it was already opened (nothing else changes: not the page, not the scroll)
    if (isUpdate) {
      // only the person's details change; whether the picture page or the full profile is showing stays as it is (read from the live layer: this function can be an old copy from before the page opened)
      pageLayers.patch('p:' + user.id, (d) => (d.kind === 'profile' ? { ...d, user } : d));
      return;
    }
    // a tap on a picture opens the picture page; a tap on a name (or the Profile icon) opens the full profile
    const onPicture = tapWasOnPicture();
    preloadProfile().catch(() => undefined);
    const mine = user.id === currentUser?.id || user.username?.toLowerCase() === currentUser?.username?.toLowerCase();
    if (mine && !onPicture) {
      // a tap on my own name: my full profile is the Profile tab
      setOwnCard(false);
      setActiveTab('profile');
    } else if (mine) {
      // a tap on my own picture: the picture page opens on top of the page that is showing, so leaving it comes back exactly there
      pageLayers.push({ id: 'p:' + user.id, kind: 'profile', user: currentUser || user, card: true });
    } else {
      // someone else's profile opens on top of the page that is showing; the page stays where it is, and "Go to previous page" comes back to it
      pageLayers.push({ id: 'p:' + user.id, kind: 'profile', user, card: onPicture });
      // Some places (a chat, a notification) only know a person's name and picture: the counts and bio are missing there, so the page would show zeros and "no bio".
      // The full profile is fetched and put into the open page; Explore already hands over the full one.
      if (typeof user.followersCount !== 'number' || typeof user.followingCount !== 'number' || user.bio === undefined) {
        void fetchUserById(user.id).then((fresh) => { if (fresh) handleNavigateToUserProfile({ ...user, ...fresh }, true); }).catch(() => undefined);
      }
    }
  };

  // A tapped #hashtag (caption, comment, bio) or a ?tag= link opens the hashtag page on top of the page that is showing, like a profile: "Back" returns to that page as it was.
  const openHashtagPage = (raw: string) => {
    const tag = normalizeTag(raw);
    if (!isValidTag(tag)) return;
    const id = 'tag:' + tag;
    const top = pageLayers.layers[pageLayers.layers.length - 1];
    if (top && top.data.id === id) return;
    pageLayers.push({ id, kind: 'hashtag', tag });
  };
  useEffect(() => { setHashtagHandler(openHashtagPage); return () => setHashtagHandler(null); });
  // A tapped @username (caption, comment, bio) opens that profile like tapping the name in a comment; an unknown name says so.
  const openMentionProfile = async (name: string) => {
    const user = await fetchUserByUsername(name);
    if (user) handleNavigateToUserProfile(user);
    else window.dispatchEvent(new CustomEvent('noob-toast', { detail: 'No such user' }));
  };
  useEffect(() => { setMentionHandler(openMentionProfile); return () => setMentionHandler(null); });
  // The owner changed a caption: the copies in the app's lists show the new text and tags straight away.
  useEffect(() => onCaptionEdited((d) => {
    if (d.kind === 'post') setPosts((prev) => prev.map((p) => (p.id === d.id ? { ...p, caption: d.caption, hashtags: d.hashtags } : p)));
    else setReels((prev) => prev.map((r) => (r.id === d.id ? { ...r, caption: d.caption, hashtags: d.hashtags } : r)));
  }), []);

  // The Fun pages of the three-line menu open on top of the page that is showing, like a profile: closing them (or the phone's back button) returns to that page exactly as it was.
  const openFun = (loc: FunLocation) => {
    if (featuresOff.has(funFeatureKey(loc.feature))) return;   // that fun page is switched off for users
    const top = pageLayers.layers[pageLayers.layers.length - 1]?.data;
    if (top && top.kind === 'fun') pageLayers.update({ id: 'fun', kind: 'fun', loc });   // already on a Fun page: move within it
    else pageLayers.push({ id: 'fun', kind: 'fun', loc });
  };

  // A link that leads to one of NOOB's own Fun pages (the button on a Story: /ask/<name>, /polls/<id>...) opens inside the app, with the way back, instead of in the phone's browser.
  useEffect(() => {
    setInAppLinkHandler((url) => {
      try {
        const u = new URL(url, window.location.origin);
        if (!isOwnHost(u.hostname)) return false;
        const loc = parseFunPath(u.pathname);
        if (!loc) return false;
        setActiveStoryViewerIndex(null);   // the Story is left behind; "Back" returns to the page that was under it
        openFun(loc);
        return true;
      } catch { return false; }
    });
    return () => setInAppLinkHandler(null);
  });

  // A Fun page opened from its own address: once someone is logged in it opens on top of Home.
  useEffect(() => {
    if (!currentUser || !bootFun) return;
    if (featuresOff.has(funFeatureKey(bootFun.feature))) { setBootFun(null); return; }
    pageLayers.push({ id: 'fun', kind: 'fun', loc: bootFun });
    setBootFun(null);
  }, [currentUser?.id, bootFun]);

  // The address follows the page that is showing, so it can be copied, shared, refreshed and gone back to (like chatgpt.com/c/<id>):
  //  * a Fun page or someone's profile opened on top of a page shows its own address (/polls/<id>, /u/<name>); closing it brings the page's own address back (the browser
  //    restores the address of the history entry that Back returns to);
  //  * a bottom-bar page shows /explore, /reels ... : every move to another page adds a history entry, so the browser's Back (and the phone's) returns to the page before.
  const topLayerData = pageLayers.layers[pageLayers.layers.length - 1]?.data;
  const layerCount = pageLayers.layers.length;
  layerCountRef.current = layerCount;
  useEffect(() => {
    if (!currentUser || bootFun) return;   // the address of a page that is still waiting to be opened is left alone
    try {
      const here = window.location.pathname;
      if (topLayerData && topLayerData.kind === 'fun') {
        const want = funPath(topLayerData.loc);
        if (here !== want) window.history.replaceState(window.history.state, '', want + window.location.search);
      } else if (topLayerData && topLayerData.kind === 'profile') {
        const want = contentPath('profile', topLayerData.user.username);
        if (here !== want) window.history.replaceState(window.history.state, '', want);
      } else if (parseFunPath(here) || parseContentPath(here)) {
        window.history.replaceState(window.history.state, '', TAB_PATHS[activeTabRef.current] + window.location.search);
      }
    } catch { /* the page works without it */ }
  }, [topLayerData, currentUser?.id, bootFun]);

  const addressFirst = useRef(true);
  const cameByHistory = useRef(false);
  useEffect(() => {
    if (!currentUser || bootFun) return;
    const tab = activeTab;
    afterHistoryIdle(() => {
      if (layerCountRef.current > 0) return;   // a page opened on top of this one has its own address
      try { showTabAddress(tab, addressFirst.current || cameByHistory.current); } catch { /* the page works without it */ }
      addressFirst.current = false;
      cameByHistory.current = false;
    });
  }, [activeTab, currentUser?.id, bootFun, layerCount]);
  // The browser's Back / Forward (or the phone's back button) landing on a page of the bottom bar: show that page
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (Date.now() < ignoreTabPopsUntil.current) return;   // the answer to closing the profile layers, not a Back press
      const tab = tabFromHistoryEntry(e.state, window.location.pathname);
      if (!tab || tab === 'post' || tab === activeTabRef.current) return;
      cameByHistory.current = true;
      setActiveTabState(tab);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);


  // --- SMART POST OR REEL ACTIONS ---
  // Deliberately doesn't catch its own errors — PostCreationModal awaits
  // this and needs the rejection to know a post/reel actually failed (e.g.
  // hitting the daily free-tier limit) instead of showing success anyway.
  const handleCreatePostOrReel = async (data: {
    isReel?: boolean;
    reelData?: Partial<Reel>;
    postData?: Partial<Post>;
  }) => {
    if (data.isReel && data.reelData) {
      const newReel = await createReel(data.reelData);
      setReels((prev) => [newReel, ...prev]);
      setSelectedReelId(newReel.id);
      setActiveTab('reels');
    } else if (data.postData) {
      const newPost = await createPost(data.postData);
      setPosts((prev) => [newPost, ...prev]);
      setActiveTab('feed');
    }
  };

  // --- POST ACTIONS ---
  // The heart changes at once; the server is told in the background (see utils/likeSync.ts).
  const handleToggleLike = (postId: string) => {
    const before = postsRef.current.find((p) => p.id === postId) ?? findPinnedPost(postId);   // a pinned post may not be in the loaded feed
    if (!before) return;
    const want = !before.isLiked;
    const show = (isLiked: boolean, likesCount: number) => {
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, isLiked, likesCount } : p)));
      patchPinnedPost(postId, { isLiked, likesCount });
    };
    show(want, Math.max(0, before.likesCount + (want ? 1 : -1)));
    sendLike(`post:${postId}`, want, () => toggleLikePost(postId), (r) => show(r.isLiked, r.likesCount), () => show(before.isLiked, before.likesCount));
  };

  const handleToggleSave = async (postId: string) => {
    try {
      const res = await toggleSavePost(postId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, isSaved: res.isSaved } : p))
      );
      patchPinnedPost(postId, { isSaved: res.isSaved });
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleArchive = async (postId: string) => {
    try {
      const res = await toggleArchivePost(postId);
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, isArchived: res.isArchived } : p))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleComments = async (postId: string) => {
    try {
      const res = await toggleCommentsPost(postId);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, isCommentsDisabled: res.isCommentsDisabled } : p
        )
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleLikeCount = async (postId: string) => {
    try {
      const res = await toggleLikeCountPost(postId);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, isLikeCountHidden: res.isLikeCountHidden } : p
        )
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeletePost = async (postId: string) => {
    // one tap in a menu must never be able to remove a post for good
    if (!window.confirm('Delete this post? It will be removed for good and cannot be brought back.')) return;
    try {
      await deletePost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteSlide = async (postId: string, slideId: string) => {
    if (!window.confirm('Delete this photo from the post? It cannot be brought back.')) return;
    try {
      const res = await deletePostSlide(postId, slideId);
      if (res.success && res.post) {
        setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, slides: res.post!.slides } : p)));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCreatePost = async (postData: Partial<Post>) => {
    try {
      const newPost = await createPost(postData);
      setPosts([newPost, ...posts]);
      setActiveTab('feed');
    } catch (err) {
      console.error(err);
    }
  };

  // --- STORY ACTIONS ---
  // Takes an array because a poll turns into a second story "page" (see CreateStoryModal) that must
  // be posted right after the main one — sequential, not parallel, so they land in the right order.
  const handleCreateStory = async (storyDataList: Partial<Story>[]) => {
    try {
      const newStories: Story[] = [];
      for (const storyData of storyDataList) {
        newStories.push(await createStory(storyData));
      }
      setStories([...newStories.reverse(), ...stories]);
    } catch (err) {
      console.error(err);
    }
  };

  // Tapping a circle in the tray: play from that person's first unseen story. The order is frozen for as long as the viewer is open.
  const [storyPeek, setStoryPeek] = useState(false);   // NOOB Pro Ultimate: pressing and holding a circle shows the story without being counted as a viewer
  const handleOpenStoryViewer = (index: number, peek = false) => {
    const list = storyTray.viewerStories;
    if (!list[index]) return;
    setStoryPeek(peek && currentUser?.proTier === 'ultimate' && list[index].userId !== currentUser?.id);
    setStoryViewerOrder(list.map((s) => s.id));
    setActiveStoryViewerIndex(index);
    if (list[index].userId === currentUser?.id) {
      // the server never counts the owner as a viewer, so "I have looked at my own story" is remembered on this device
      const next = new Set<string>(ownSeenStoryIds);
      storyTray.own.storyIds.forEach((id) => next.add(id));
      setOwnSeenStoryIds(next);
      saveOwnSeenStoryIds(next);
    }
  };

  // The viewer reports each story the moment it is shown, so the ring in the tray turns grey as soon as it is closed.
  const handleStoryViewed = (storyId: string) => {
    setStories((prev) => prev.map((s) => (s.id === storyId && !s.isViewed ? { ...s, isViewed: true } : s)));
  };

  const handleAddStoryComment = async (storyId: string, text: string) => {
    try {
      const newComment = await addCommentToStory(storyId, text);
      // A malformed/failed response must never be pushed into the list —
      // a single undefined/null entry there crashes the whole app the next
      // time this story's comments render (this is exactly what used to
      // happen when the server endpoint didn't exist yet).
      if (!newComment || !newComment.id) return;
      setStories((prev) =>
        prev.map((s) =>
          s.id === storyId ? { ...s, comments: [...(s.comments || []), newComment] } : s
        )
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteStory = async (storyId: string) => {
    try {
      await deleteStory(storyId);
      setStories((prev) => prev.filter((s) => s.id !== storyId));
    } catch (err) {
      console.error(err);
    }
  };

  // The server call itself happens inside StoryViewerModal (it needs the optimistic update right
  // where the tap happened); this just keeps this top-level `stories` state in sync with the
  // confirmed result, so a like survives the viewer being closed and reopened — without this, the
  // viewer re-seeds its liked state from this same (until now never-updated) array every time it
  // mounts fresh, making an already-saved like look like it never saved.
  const handleToggleStoryLike = (storyId: string, isLiked: boolean, likesCount: number) => {
    setStories((prev) => prev.map((s) => (s.id === storyId ? { ...s, isLiked, likesCount } : s)));
  };

  // --- PROFILE ACTIONS ---
  const handleUpdateBio = async (newBio: string) => {
    try {
      const updatedUser = await updateUserBio(newBio);
      setCurrentUser(updatedUser);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateStatusNote = async (note: StatusNote | undefined) => {
    try {
      const updatedUser = await updateUserStatusNote(note);
      setCurrentUser(updatedUser);
    } catch (err) {
      console.error(err);
    }
  };

  // Every Follow / Requested button goes through here. The button changes AT ONCE (what the tap will most likely turn into, see utils/followPredict.ts)
  // and the server's answer is put in when it arrives; if the follow failed, the old state comes back. A second tap while the first is still
  // travelling joins it instead of sending another.
  const followInFlight = useRef(new Map<string, Promise<any>>());
  const handleToggleFollowUser = (userId: string): Promise<any> => {
    const running = followInFlight.current.get(userId);
    if (running) return running;
    const job = (async () => {
      const target = registeredUsers.find((u) => u.id === userId) || pageLayers.layers.map((l) => (l.data.kind === 'profile' ? l.data.user : null)).find((u) => u && u.id === userId) || undefined;
      const before = {
        isFollowing: !!target?.isFollowing || (currentUser?.followingIds || []).includes(userId),
        isFollowRequested: !!target?.isFollowRequested
      };
      const apply = (st: { isFollowing: boolean; isFollowRequested: boolean }, followers: number | undefined) => {
        setRegisteredUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, isFollowing: st.isFollowing, isFollowRequested: st.isFollowRequested, ...(followers !== undefined ? { followersCount: followers } : {}) } : u))
        );
        setCurrentUser((cur) => {
          if (!cur) return cur;
          const list = cur.followingIds || [];
          const next = st.isFollowing ? [...list.filter((id) => id !== userId), userId] : list.filter((id) => id !== userId);
          return next.length === list.length && next.every((id, i) => id === list[i]) ? cur : { ...cur, followingIds: next, followingCount: next.length };
        });
        pageLayers.patch('p:' + userId, (l) => (l.kind === 'profile'
          ? { ...l, user: { ...l.user, isFollowing: st.isFollowing, isFollowRequested: st.isFollowRequested, ...(followers !== undefined ? { followersCount: followers } : {}) } }
          : l));
      };
      if (target) {
        const guess = predictFollowToggle(before, target);
        apply(guess, predictFollowersCount(target.followersCount, before, guess));
      }
      try {
        const res = await toggleFollowUser(userId);
        if (res && res.success === false) {
          if (target) apply(before, target.followersCount);   // it did not go through: back to how it was
          return res;
        }
        apply({ isFollowing: !!res.isFollowing, isFollowRequested: !!res.isFollowRequested }, res.followersCount);
        return res;
      } catch (err) {
        console.error(err);
        if (target) apply(before, target.followersCount);
      }
    })().finally(() => { followInFlight.current.delete(userId); });
    followInFlight.current.set(userId, job);
    return job;
  };

  // Removes someone from MY OWN followers list — updates their followingIds (what the followers
  // list is derived from), not mine, since this never changes who I follow.
  const handleRemoveFollower = async (followerId: string) => {
    try {
      const res = await removeFollower(followerId);
      if (!res.success) return res;
      setRegisteredUsers((prev) =>
        prev.map((u) =>
          u.id === followerId
            ? { ...u, followingIds: (u.followingIds || []).filter((id) => id !== currentUser?.id) }
            : u
        )
      );
      if (currentUser) {
        setCurrentUser({ ...currentUser, followersCount: res.followersCount ?? Math.max(0, (currentUser.followersCount || 0) - 1) });
      }
      return res;
    } catch (err) {
      console.error(err);
      return { success: false };
    }
  };

  const handleOpenNotifications = () => {
    setShowNotificationsModal(true);
    setUnreadNotificationCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    // Persist "read" server-side too — otherwise this resets back to
    // unread on the very next login/page load, since the server never
    // actually remembered which notifications had been seen.
    markNotificationsAsRead().catch((err) => console.error('Failed to mark notifications as read:', err));
  };

  // One notification removed (the red bin on its card): gone from the list at once, hidden for this person on the server too.
  const handleDeleteNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    void clearOneNotification(id).catch(() => undefined);
  };

  const handleClearAllNotifications = async () => {
    try {
      await clearAllNotifications();
    } catch (err) {
      console.error('Failed to clear notifications:', err);
    }
    // Clear locally regardless — these are permanently dismissed for this
    // user server-side too, so they won't come back on the next fetch.
    setNotifications([]);
    setUnreadNotificationCount(0);
  };

  const handleAcceptFollowRequest = async (notifId: string, actorId: string) => {
    try {
      const res = await acceptFollowRequest(actorId);
      if (!res.success) return;
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notifId
            ? { ...n, actionStatus: 'accepted', text: 'You accepted their noob request.' }
            : n
        )
      );
      // The requester is the one who now follows US — from our side that
      // shows up as them being a follower, not us following them.
      setRegisteredUsers((prev) =>
        prev.map((u) => (u.id === actorId ? { ...u, followingIds: [...(u.followingIds || []), currentUser?.id || ''] } : u))
      );
      setCurrentUser((prev) => (prev ? { ...prev, followersCount: res.followersCount } : null));
    } catch (err) {
      console.error('Failed to accept follow request:', err);
    }
  };

  const handleDeclineFollowRequest = async (notifId: string, actorId: string) => {
    try {
      const res = await declineFollowRequest(actorId);
      if (!res.success) return;
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notifId
            ? { ...n, actionStatus: 'declined', text: 'Noob request dismissed.' }
            : n
        )
      );
    } catch (err) {
      console.error('Failed to decline follow request:', err);
    }
  };

  const handleRespondSuggestedUser = async (notifId: string, actorId: string, accept: boolean) => {
    try {
      const res = await respondToSuggestedUser(notifId, accept);
      if (!res.success) return;
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, actionStatus: accept ? 'accepted' : 'declined' } : n))
      );
      if (accept) {
        setRegisteredUsers((prev) =>
          prev.map((u) => (u.id === actorId ? { ...u, isFollowing: !!res.isFollowing, isFollowRequested: !!res.isFollowRequested } : u))
        );
        if (currentUser && res.isFollowing) {
          const curFollowing = currentUser.followingIds || [];
          if (!curFollowing.includes(actorId)) {
            setCurrentUser({ ...currentUser, followingIds: [...curFollowing, actorId], followingCount: curFollowing.length + 1 });
          }
        }
      }
    } catch (err) {
      console.error('Failed to respond to suggested user:', err);
    }
  };

  const handleGoLiveTap = () => {
    setShowPostCreationModal(false);
    if (featuresOff.has('live')) return;   // switched off by the administrator
    if (hostIsLive) { setLiveMinimized(false); return; }   // already live: back to it
    if (currentUser.hasLiveLounge) setShowGoLiveHost(true);
    else setShowLiveLoungeUpsell(true);
  };

  useEffect(() => { if (showPostCreationModal) void import('./components/LiveStream/LiveStreamView'); }, [showPostCreationModal]);   // the live screen's file is fetched while the Create sheet is open

  const closeHostLive = () => { setShowGoLiveHost(false); setLiveMinimized(false); setLiveInfo({ phase: 'setup' }); };
  // "Turn off live": ends the stream for everyone, then the live screen goes (which also lets go of the camera and the microphone)
  const endHostLive = async () => {
    if (endingLive) return;
    setEndingLive(true);
    try {
      if (liveInfo.id) await endLiveStream(liveInfo.id);
    } catch (err) {
      console.error('Could not end the live:', err);
    } finally {
      setEndingLive(false);
      closeHostLive();
      setShowPostCreationModal(false);
    }
  };

  const handleSelectNavTab = (tab: NavTab) => {
    if (tab === 'profile') setOwnCard(false);   // the Profile icon opens the full profile, never the picture page
    const offKey = TAB_FEATURE[tab];
    if (offKey && featuresOff.has(offKey)) return;   // the page is switched off for users
    if (tab === 'post') {
      setShowPostCreationModal(true);
    } else if (pageLayers.layers.length > 0 && tab === activeTab) {
      // the tab you are already on: back to that page, exactly where you left it (the profile opened over it closes)
      pageLayers.clear({ restore: true });
    } else {
      const order: NavTab[] = ['feed', 'explore', 'reels', 'videos', 'chat', 'games', 'music', 'profile'];
      navDirection.value = order.indexOf(tab) >= order.indexOf(activeTab) ? 1 : -1;
      setActiveTab(tab);
    }
  };

  const handleAuthSuccess = (user: User) => {
    if (user && user.id) {
      setSessionUserId(user.id);
    }
    setSessionEndedNotice(null);
    setCurrentUser(user);
    loadInitialData();
  };

  const handleLogout = async () => {
    // sessionEndedNotice only gets set by the false-suspension detector
    // above and is never cleared afterward — once it fires even once, it's
    // stuck in this component's state for the rest of the tab's life and
    // resurfaces on the login screen every subsequent time the user logs
    // out, voluntarily or not, even long after the account was confirmed
    // fine. A deliberate logout right here is definitionally not a
    // suspension, so it must always clear it.
    setSessionEndedNotice(null);
    try {
      setSessionUserId(null);
      await logoutUser();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setSessionUserId(null);
      setCurrentUser(null);
      setViewAsUser(false);
    }
  };

  // Self-service account deletion — permanently deletes only the calling
  // user's own account (Google Play requires this for any app with account
  // creation). Returns the server result so the Settings UI can show an
  // error inline instead of silently logging out on a wrong password.
  const handleDeleteMyAccount = async (password: string) => {
    const res = await deleteMyAccount(password);
    if (res.success) {
      setCurrentUser(null);
    }
    return res;
  };

  if (loading) {
    return (
      <>
        {isUpdateAvailable && <UpdateAvailableBanner />}
        <NoobStackLoader mode="quick" tracked />
      </>
    );
  }

  if (initialLoadFailed) {
    // NOOB could not reach its servers: only the "short break" page is shown, and it tries again by itself
    return <SystemPage kind="down" onRetry={loadInitialData} detail={loadFailReason ? `Reason: ${loadFailReason}` : undefined} />;
  }

  // If no user is logged in, present the main Login / Sign Up Page
  if (!currentUser) {
    if (bootRoute && publicRouteOpen) {
      // a post / reel / video / profile opened from its link: anyone can look at it first; "Log in" leaves this page (the address stays, so it opens inside the app afterwards)
      return (
        <>
          {isUpdateAvailable && <UpdateAvailableBanner />}
          <ErrorBoundary showErrorDetails>
            <React.Suspense fallback={<LazyFallback />}>
              <PublicContentPage route={bootRoute} onLogin={() => setPublicRouteOpen(false)} />
            </React.Suspense>
          </ErrorBoundary>
        </>
      );
    }
    if (bootFun && publicFunOpen) {
      // asking someone a question or looking at a poll from a shared link: look first, log in when it is time to send or vote
      const leaveFunPublic = () => setPublicFunOpen(false);   // (the address is kept: it opens as soon as someone has logged in)
      return (
        <>
          {isUpdateAvailable && <UpdateAvailableBanner />}
          <ErrorBoundary showErrorDetails>
            <React.Suspense fallback={<LazyFallback />}>
              <FunHub currentUser={null} location={bootFun} onNavigate={setBootFun} onBack={leaveFunPublic} onHome={leaveFunPublic} onLogin={leaveFunPublic} />
            </React.Suspense>
          </ErrorBoundary>
        </>
      );
    }
    if (anonPublic) {
      const leaveAnonymous = () => { try { window.history.replaceState(null, '', '/' + window.location.search); } catch { /* nothing to undo */ } setAnonPublic(false); };
      return (
        <>
          {isUpdateAvailable && <UpdateAvailableBanner />}
          <ErrorBoundary showErrorDetails>
            <React.Suspense fallback={<LazyFallback />}>
              <AnonymousMessagesPage currentUser={null} onClose={leaveAnonymous} onLogin={leaveAnonymous} />
            </React.Suspense>
          </ErrorBoundary>
        </>
      );
    }
    return (
      <>
        {isUpdateAvailable && <UpdateAvailableBanner />}
        <React.Suspense fallback={<LazyFallback />}>
          <AuthView onAuthSuccess={handleAuthSuccess} notice={sessionEndedNotice || undefined} hint={bootNotice || undefined} />
        </React.Suspense>
      </>
    );
  }

  // The NOOB account opens straight into the admin console instead of the normal app — see
  // AdminControlModal's fullPage mode, which is exactly this same panel with its dialog chrome
  // swapped for a whole-screen layout and a Log Out button in place of a close button. "Use as
  // User" (viewAsUser) steps out of this gate entirely so the admin can browse the real app; the
  // computer icon on their own profile page (ProfileView) flips it back.
  if (isMainAdmin(currentUser) && !viewAsUser) {
    return (
      <>
        {isUpdateAvailable && <UpdateAvailableBanner />}
        {incomingCall && featOn('calls') && (
          <IncomingCallModal ring={incomingCall} onAccept={acceptIncomingCall} onDecline={declineIncomingCall} />
        )}
        <React.Suspense fallback={<LazyFallback />}>
          <AdminControlModal
            currentUser={currentUser}
            fullPage
            onClose={() => {}}
            onLogout={handleLogout}
            onUseAsUser={() => setViewAsUser(true)}
          />
        </React.Suspense>
      </>
    );
  }

  // Whole-app maintenance lock (Admin Control Panel → Platform) — the main admin already returned
  // above regardless of this, so only a real visitor ever sees this screen.
  if (platformSettings?.maintenanceEnabled) {
    return (
      <>
        {isUpdateAvailable && <UpdateAvailableBanner />}
        <div className="w-full h-screen bg-black flex flex-col items-center justify-center text-white p-6 text-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-2xl">
            🛠️
          </div>
          <div>
            <h2 className="text-base font-bold text-white">NOOB is under maintenance</h2>
            <p className="text-xs text-zinc-400 mt-1.5 max-w-xs">{platformSettings.maintenanceMessage}</p>
          </div>
        </div>
      </>
    );
  }

  const otherUsers = registeredUsers.filter((u) => u.id !== currentUser.id && u.username !== currentUser.username);
  if (visitedTabs.current.uid !== currentUser.id) visitedTabs.current = { uid: currentUser.id, tabs: new Set<NavTab>() };   // another account: nothing of the last one is kept
  if (KEEP_ALIVE_TABS.includes(activeTab)) visitedTabs.current.tabs.add(activeTab);
  // On a tablet / laptop the strip lists the NOOB menu pages that Home publishes, so Home is kept loaded (hidden) from the start: opening NOOB on Chat or Profile shows the same full strip.
  if (!visitedTabs.current.tabs.has('feed') && KEEP_ALIVE_TABS.includes('feed') && window.matchMedia('(min-width: 768px)').matches) visitedTabs.current.tabs.add('feed');
  const kept = visitedTabs.current.tabs;
  // the page that is really showing: a profile layer counts as the Profile page for the layout
  const pageTab: NavTab = pageLayers.layers.length > 0 ? 'profile' : activeTab;

  // The profile page: my own (the Profile tab) or someone else's (a layer on top of the page that was showing, with "Go to previous page")
  const renderProfileView = (viewing: User | null, card = false) => (
    <React.Suspense fallback={<ProfileSkeleton user={viewing || currentUser} />}><ProfileView
      key={card ? 'card' : 'full'}
      startWithCard={card}
      currentUser={currentUser}
      viewingUser={viewing}
      allUsers={registeredUsers}
      posts={posts}
      reels={reels}
      onOpenLikedVideos={() => handleOpenVideoPage('liked')}
      onSelectPost={(post) => {
        handleNavigateToPost(post.id);
      }}
      postActions={{
        onToggleLike: handleToggleLike,
        onToggleSave: handleToggleSave,
        onToggleArchive: handleToggleArchive,
        onToggleComments: handleToggleComments,
        onToggleLikeCount: handleToggleLikeCount,
        onDeletePost: handleDeletePost,
        onDeleteSlide: handleDeleteSlide
      }}
      onOpenReel={(reelId) => { void handleNavigateToReel(reelId); }}
      onUpdateBio={handleUpdateBio}
      onOpenProfessionalDashboard={() => setShowProfessionalDashboardModal(true)}
      onLogout={handleLogout}
      onDeleteMyAccount={handleDeleteMyAccount}
      onUserUpdated={(u) => setCurrentUser(u)}
      onToggleFollowUser={handleToggleFollowUser}
      onRemoveFollower={handleRemoveFollower}
      onGoBack={pageLayers.back}
      onOpenFunPage={openFun}
      onNavigateToChatWithUser={(targetUser) => {
        setPendingChatUser(targetUser);
        setActiveTab('chat');
      }}
      onNavigateToUserProfile={handleNavigateToUserProfile}
      onOpenLongVideo={handleNavigateToVideo}
      onOpenCreate={() => setShowPostCreationModal(true)}
      onSwitchToAdminPanel={isMainAdmin(currentUser) ? () => setViewAsUser(false) : undefined}
    /></React.Suspense>
  );

  // The long strip (tablet / laptop / computer): the pages first, then the account, then the same pages as the three-line menu of a phone (Home publishes that list). A page of the
  // menu is opened by Home, so from another page the strip goes Home first. On a screen under 1280 px wide the extended strip closes again after a page is chosen.
  const STRIP_PAGE_IDS = ['rooms', 'lounge', 'song'];
  const sideItems = (list: Array<MenuItemSpec | false | null | undefined>): MenuItemSpec[] => list.filter((i): i is MenuItemSpec => !!i);
  const pressHomeEntry = (id: string) => () => {
    const fire = () => menuItemClick(id)?.();
    if (activeTab === 'feed' && pageLayers.layers.length === 0) { fire(); return; }
    handleSelectNavTab('feed');
    window.requestAnimationFrame(() => window.requestAnimationFrame(fire));
  };
  const closeNarrowStrip = () => { if (sideExtended && !window.matchMedia('(min-width: 1280px)').matches) setSideExtended(false); };
  const sideGroupsRaw: MenuGroupSpec[] = [
    {
      id: 'pages',
      title: 'Pages',
      items: sideItems([
        { id: 'home', label: 'Home', icon: <Home />, active: pageTab === 'feed', badge: navBadges.feed > 0 ? navBadges.feed : undefined, onClick: () => handleSelectNavTab('feed'), testId: 'side-home' },
        featOn('explore') && { id: 'explore', label: 'Explore', icon: <Compass />, active: pageTab === 'explore', onClick: () => handleSelectNavTab('explore'), testId: 'side-explore' },
        featOn('reels') && { id: 'reels', label: 'Reels', icon: <Film />, active: pageTab === 'reels', badge: navBadges.reels > 0 ? navBadges.reels : undefined, onClick: () => handleSelectNavTab('reels'), testId: 'side-reels' },
        featOn('create') && { id: 'create', label: 'Create', icon: <CirclePlus />, onClick: () => handleSelectNavTab('post'), testId: 'side-create' },
        featOn('chat') && { id: 'chat', label: 'Chat', icon: <MessageSquare />, active: pageTab === 'chat', badge: unreadChatCount > 0 ? unreadChatCount : undefined, onClick: () => handleSelectNavTab('chat'), testId: 'side-chat' },
        featOn('games') && { id: 'games', label: 'Mini-Games', icon: <Gamepad2 />, active: pageTab === 'games', badge: navBadges.games > 0 ? navBadges.games : undefined, onClick: () => handleSelectNavTab('games'), testId: 'side-games' },
        !musicHidden && { id: 'music', label: 'Music', icon: <Music />, active: pageTab === 'music', onClick: () => handleSelectNavTab('music'), testId: 'side-music' },
        // NOOB Rooms, Live Lounge and Guess the Song sit with the main pages (taken out of the Home menu groups below, so they are not listed twice); their page switches still decide
        ...STRIP_PAGE_IDS.map((id) => { const it = homeMenuGroups.flatMap((g) => g.items).find((i) => i.id === id); return it && it.onClick ? { ...it, label: id === 'lounge' ? 'Live Lounge' : it.label, hint: undefined, onClick: pressHomeEntry(id), testId: 'side-' + id } : null; }),
      ]),
    },
    {
      id: 'account',
      title: 'Account',
      items: sideItems([
        { id: 'notifications', label: 'Notifications', icon: <Bell />, badge: unreadNotificationCount > 0 ? unreadNotificationCount : undefined, onClick: handleOpenNotifications, testId: 'side-notifications' },
        { id: 'wallet', label: 'Wallet', icon: <WalletIcon />, onClick: () => setShowWalletModal(true), testId: 'side-wallet' },
        { id: 'subscriptions', label: 'Subscriptions', icon: <Sparkles />, onClick: () => setShowSubscriptionsModal(true), testId: 'side-subscriptions' },
        // Insights are for business accounts only. (Customer support is the round button at the bottom right.)
        currentUser.isBusiness && { id: 'insights', label: 'Account Insights', icon: <BarChart3 />, onClick: () => setShowProfessionalDashboardModal(true), testId: 'side-insights' },
      ]),
    },
    ...homeMenuGroups.map((g) => ({ ...g, items: g.items.filter((i) => !STRIP_PAGE_IDS.includes(i.id)).map((i) => (i.onClick ? { ...i, onClick: pressHomeEntry(i.id) } : i)) })).filter((g) => g.items.length > 0),
  ];
  const withClose = (groups: MenuGroupSpec[]): MenuGroupSpec[] => groups.map((g) => ({ ...g, items: g.items.map((i) => (i.onClick ? { ...i, onClick: () => { closeNarrowStrip(); i.onClick?.(); } } : i)) }));
  const sideGroups = withClose(sideGroupsRaw);
  const sideFootGroups: MenuGroupSpec[] = withClose([
    {
      id: 'me',
      items: [
        { id: 'profile', label: currentUser.displayName || currentUser.username, icon: <img src={currentUser.avatar || '/noob-logo-circle.png'} alt="" referrerPolicy="no-referrer" />, active: pageTab === 'profile', onClick: () => handleSelectNavTab('profile'), testId: 'side-profile' },
        { id: 'logout', label: 'Log out', icon: <LogOut />, onClick: handleLogout, danger: true, testId: 'side-logout' },
      ],
    },
  ]);

  return (
    <FeatureFlagsContext.Provider value={featuresOff}>
    <div className={`min-h-screen text-white selection:bg-red-500 selection:text-white font-sans antialiased flex flex-row items-start justify-center p-0 lg:px-6 lg:pt-6 lg:pb-0 lg:gap-8 md:justify-start md:pl-0 lg:pl-0 xl:justify-start xl:pl-0 ${pageTab === 'feed' ? 'xl:pr-4' : ''} ${pageTab === 'games' ? 'md:!p-0 lg:!p-0 lg:!gap-0' : ''} overflow-x-clip`} data-shell="1">
      {isUpdateAvailable && <UpdateAvailableBanner />}
      <SignupSourceCard userId={currentUser.id} />
      {incomingCall && featOn('calls') && (
        <IncomingCallModal ring={incomingCall} onAccept={acceptIncomingCall} onDecline={declineIncomingCall} />
      )}
      {/* 1. The long strip on the left (tablet / laptop / computer; a phone has the bottom bar and the three-line menu instead) */}
      <aside
        className={`hidden md:block ${pageTab === 'games' ? 'md:!hidden' : ''} sticky top-0 h-dvh lg:-my-6 shrink-0 select-none z-[45] transition-[width] duration-200 ${sideExtended ? 'w-[80px] xl:w-[272px]' : 'w-[80px]'}`}
        data-testid="desktop-side-menu"
        data-extended={sideExtended ? 'true' : 'false'}
      >
        {sideExtended && <button type="button" className="xl:hidden fixed inset-0 cursor-default" style={{ zIndex: 1 }} onClick={toggleSideMenu} aria-label="Close the menu" data-testid="side-menu-backdrop" />}
        <div className={`nmenu nmenu-panel ${sideExtended ? 'is-open' : ''}`} data-testid="desktop-side-menu-panel">
          <div className="nmenu-head">
            <LogoLightbox className="nmenu-logo cursor-pointer" />
            {sideExtended && <span className="nmenu-wordmark text-lg block flex-1 min-w-0 truncate">NOOB</span>}
            <button
              type="button"
              className="nmenu-iconbtn"
              onClick={toggleSideMenu}
              aria-label={sideExtended ? 'Collapse the menu' : 'Extend the menu'}
              aria-expanded={sideExtended}
              title={sideExtended ? 'Collapse the menu' : 'Extend the menu'}
              data-testid="side-menu-toggle"
            >
              {sideExtended ? <PanelLeftClose /> : <PanelLeftOpen />}
            </button>
          </div>
          {/* the pages scroll inside the strip on a short screen; the profile and Log out under them stay in view */}
          <HintedScroll wrapClassName="nmenu-scrollwrap" className="nmenu-scroll no-scrollbar" testId="desktop-side-menu-scroll" fade="var(--nm-bg, #000)" compact={!sideExtended} label="Scroll down for more pages">
            <MenuList groups={sideGroups} compact={!sideExtended} />
          </HintedScroll>
          <div className="nmenu-foot" data-testid="desktop-side-profile">
            <MenuList groups={sideFootGroups} compact={!sideExtended} />
          </div>
        </div>
      </aside>

      {/* 2. Center View / Main App Screen Container */}
      <main
        className={`relative w-full max-w-[480px] ${
          pageTab === 'music' ? 'md:max-w-3xl lg:max-w-[980px] 2xl:max-w-[1120px]' : pageTab === 'feed' ? 'md:max-w-2xl' : 'md:max-w-2xl 2xl:max-w-[800px] 3xl:max-w-[880px]'
        } ${pageTab === 'feed' ? 'xl:flex-1 xl:min-w-0 xl:max-w-[1200px] xl:mx-auto' : pageTab === 'music' ? 'xl:mx-auto' : 'xl:mx-0 xl:ml-auto'} ${pageTab === 'music' ? 'bg-[#050507]' : pageTab === 'games' ? 'bg-[#121316]' : 'bg-page'} ${pageTab === 'feed' ? 'doodle-wallpaper-feed' : pageTab === 'music' || pageTab === 'games' ? '' : 'doodle-wallpaper'} lg:rounded-t-[40px] lg:rounded-b-none lg:border lg:border-b-0 lg:border-zinc-800/80 shadow-2xl flex flex-col min-h-screen lg:min-h-[calc(100vh-1.5rem)] ${pageTab === 'games' ? 'md:!max-w-none md:!w-full md:!flex-1 md:!min-w-0 md:!mx-0 md:!rounded-none lg:!rounded-none md:!border-0 lg:!border-0 md:!shadow-none lg:!min-h-screen md:!bg-[#121316]' : ''} ${
          // The chat tab reserves its own bottom-nav clearance internally (its container's height
          // is already calc(100vh-80px)) — adding this pb-24 on top of that double-reserved the
          // same space, pushing the whole page taller than one viewport and creating a second,
          // unwanted page-level scroll on top of the chat list's own internal scroll.
          pageTab === 'chat' ? '' : 'pb-24'
        } md:mx-auto overflow-hidden shrink-0 md:shrink md:min-w-0 xl:shrink-0`}
      >
        {/* the page that is showing; it stays alive (hidden) while a profile is open on top of it */}
        <PageLayerSlot layerId={0} hidden={pageLayers.layers.length > 0} register={pageLayers.register}>
        {kept.has('feed') && (
          <KeepAliveTab hidden={activeTab !== 'feed'}>
          <FeedView
            currentUser={currentUser}
            posts={visiblePosts}
            stories={stories}
            storyTray={storyTray}
            reels={reels}
            unreadNotificationCount={unreadNotificationCount}
            unreadChatCount={unreadChatCount}
            latestNotification={notifications.find((n) => !n.isRead) || notifications[0]}
            onToggleLike={handleToggleLike}
            onToggleSave={handleToggleSave}
            onToggleArchive={handleToggleArchive}
            onToggleComments={handleToggleComments}
            onToggleLikeCount={handleToggleLikeCount}
            onDeletePost={handleDeletePost}
            onDeleteSlide={handleDeleteSlide}
            onOpenStoryViewer={handleOpenStoryViewer}
            onOpenCreateStory={() => setShowStoryCamera(true)}
            onOpenPostCreation={() => setShowPostCreationModal(true)}
            onOpenStatusNoteModal={() => setShowStatusNoteModal(true)}
            onOpenNotifications={handleOpenNotifications}
            onRefreshFeed={loadInitialData}
            onNeedMorePosts={feedPager ? () => { void loadMorePosts(); } : undefined}
            appendedPostIds={feedPager ? appendedIds : undefined}
            onNavigateToPost={handleNavigateToPost}
            onNavigateToReel={handleNavigateToReel}
            onNavigateToVideo={handleNavigateToVideo}
            onNavigateToLive={handleNavigateToLive}
            onOpenVideoPage={handleOpenVideoPage}
            onNavigateToProfile={handleNavigateToUserProfile}
            onOpenFunPage={openFun}
            onOpenTab={handleSelectNavTab}
            musicHidden={musicHidden}
            onToggleFollowUser={handleToggleFollowUser}
            allUsers={registeredUsers}
            onUserUpdated={(u) => setCurrentUser(u)}
            sparkxOpen={platformSettings?.sparkxOpen !== false}
            joinTeamOpen={platformSettings?.joinTeamOpen !== false}
            initialPostId={selectedPostId}
            onInitialPostIdHandled={() => setSelectedPostId(undefined)}
          />
          </KeepAliveTab>
        )}

        {kept.has('explore') && (
          <KeepAliveTab hidden={activeTab !== 'explore'}>
          <React.Suspense fallback={<TabLoading />}><ExploreView
            currentUser={currentUser}
            posts={visiblePosts}
            reels={reels}
            onSelectPost={(post) => {
              handleNavigateToPost(post.id);
            }}
            onSelectReel={(reel) => {
              handleNavigateToReel(reel.id);
            }}
            onStartChat={(user) => {
              // A private account you do not follow (and who does not follow you) cannot be messaged: say so instead of opening a chat that will refuse
              const connected = !!user.isFollowing || !!user.followingIds?.includes(currentUser.id);
              if (user.accountType === 'private' && !connected) {
                showErrorDialog(`@${user.username} has a private account. Follow this person to chat with them.`, { title: 'Follow to chat' });
                return;
              }
              setPendingChatUser(user);
              setActiveTab('chat');
            }}
            onNavigateToUserProfile={handleNavigateToUserProfile}
            onToggleFollowUser={handleToggleFollowUser}
            autoOpenJoinTeam={pendingJoinTeam}
            onAutoOpenJoinTeamHandled={() => setPendingJoinTeam(false)}
            joinTeamOpen={platformSettings?.joinTeamOpen !== false}
            initialSearchQuery={pendingExploreSearch || undefined}
            onInitialSearchQueryHandled={() => setPendingExploreSearch(null)}
          /></React.Suspense>
          </KeepAliveTab>
        )}

        {/* Reels is built the first time it is opened and then only hidden (like Home and Explore): going to another page and coming back finds the same reels in the same
            order, on the reel that was being watched, until the app is refreshed. Whatever plays is paused while it is hidden. */}
        {(activeTab === 'reels' || reelsVisited) && (
          <KeepAliveTab hidden={activeTab !== 'reels'}>
          <div className="py-2 px-2">
            <React.Suspense fallback={<TabLoading />}><ReelsView
              reels={reels}
              currentUser={currentUser}
              initialReelId={selectedReelId}
              onToggleFollowUser={handleToggleFollowUser}
              onGoBack={handleReelsGoBack}
              onNavigateToProfile={handleNavigateToUserProfile}
              onUseSound={(sound) => { setCreateSound(sound); setCreateKind('reel'); }}
              onCreateReel={() => setCreateKind('reel')}
              onOpenSearch={() => handleSelectNavTab('explore')}
            /></React.Suspense>
          </div>
          </KeepAliveTab>
        )}

        {activeTab === 'videos' && (
          <React.Suspense fallback={<TabLoading />}>
            <HomeVideoFeedView
              currentUser={currentUser}
              onOpenUpload={() => setShowUploadVideoModal(true)}
              onNavigateToProfile={handleNavigateToUserProfile}
              refreshKey={videosRefreshKey}
              initialOpenVideoId={selectedVideoId}
              onInitialOpenVideoIdHandled={() => setSelectedVideoId(undefined)}
              initialOpenLive={selectedLive}
              onInitialOpenLiveHandled={() => setSelectedLive(undefined)}
              openPage={videoPage}
              onOpenPageHandled={() => setVideoPage(undefined)}
              onLeave={() => setActiveTab('feed')}
            />
          </React.Suspense>
        )}

        {activeTab === 'chat' && (
          <div>
            <ErrorBoundary
              fallback={
                <div className="w-full max-w-6xl mx-auto h-[calc(100vh-var(--nav-h))] min-h-[580px] max-h-[880px] rounded-2xl border border-zinc-800/80 bg-zinc-950 flex items-center justify-center p-6">
                  <div className="max-w-sm w-full text-center space-y-4">
                    <div className="text-4xl">😬</div>
                    <h2 className="text-white text-base font-bold">This chat ran into a problem</h2>
                    <p className="text-zinc-400 text-sm">
                      The rest of NOOB is unaffected — your account and messages are safe. Reloading usually fixes it.
                    </p>
                    <button
                      onClick={hardReload}
                      className="w-full py-3 bg-noob text-black font-bold rounded-xl hover:scale-[1.02] transition-transform cursor-pointer"
                    >
                      Reload NOOB
                    </button>
                  </div>
                </div>
              }
            >
              <React.Suspense fallback={<TabLoading />}>
                <ChatView
                  currentUser={currentUser}
                  pendingChatUser={pendingChatUser}
                  onPendingChatUserHandled={() => setPendingChatUser(null)}
                  pendingChatId={pendingChatId}
                  onPendingChatIdHandled={() => setPendingChatId(null)}
                  pendingCallChatId={pendingCallChatId}
                  onPendingCallChatIdHandled={() => setPendingCallChatId(null)}
                  onMobileViewChange={(view) => setChatConversationOpenOnMobile(view === 'chat')}
                  onUserUpdated={(u) => setCurrentUser(u)}
                  onNavigateToProfile={handleNavigateToUserProfile}
                  onNavigateToPost={handleNavigateToPost}
                  onNavigateToReel={handleNavigateToReel}
                  onNavigateToVideo={handleNavigateToVideo}
                  onPlayGame={(gameId, challengerUsername, roomCode) => {
                    const matched = ALL_50_MINI_GAMES.find(
                      (g) => g.id === gameId || g.id.toLowerCase() === gameId.toLowerCase()
                    );
                    if (matched) {
                      setGameToPlay({
                        game: matched,
                        challenger: challengerUsername,
                        roomCode
                      });
                    }
                  }}
                />
              </React.Suspense>
            </ErrorBoundary>
          </div>
        )}

        {activeTab === 'games' && (
          <React.Suspense fallback={<TabLoading />}><GamesView
            currentUser={currentUser}
            allUsers={registeredUsers}
            onUserUpdated={(u) => setCurrentUser(u)}
            onNavigateToUserProfile={handleNavigateToUserProfile}
            onBack={() => setActiveTab(previousTabRef.current === 'games' ? 'feed' : previousTabRef.current)}
          /></React.Suspense>
        )}

        {activeTab === 'music' && !musicHidden && (
          <React.Suspense fallback={<TabLoading />}><MusicHubView currentUser={currentUser} /></React.Suspense>
        )}

        {activeTab === 'profile' && renderProfileView(null, ownCard)}
        </PageLayerSlot>

        {/* profiles opened from the page above: each is its own page, the one on top shows, the ones under it wait exactly as they were */}
        {pageLayers.layers.map((layer, i) => (
          <PageLayerSlot key={layer.id} layerId={layer.id} hidden={i !== pageLayers.layers.length - 1} register={pageLayers.register}>
            {layer.data.kind === 'profile' ? renderProfileView(layer.data.user, !!layer.data.card) : layer.data.kind === 'hashtag' ? (
              <ErrorBoundary showErrorDetails>
                <React.Suspense fallback={<LazyFallback />}>
                  <HashtagPage
                    tag={layer.data.tag}
                    onBack={pageLayers.back}
                    onOpenPost={(post) => { void handleNavigateToPost(post.id); }}
                    onOpenReel={(reel) => { void handleNavigateToReel(reel.id); }}
                  />
                </React.Suspense>
              </ErrorBoundary>
            ) : (
              <ErrorBoundary showErrorDetails>
                <React.Suspense fallback={<LazyFallback />}>
                  <FunHub
                    currentUser={currentUser}
                    location={layer.data.loc}
                    onNavigate={openFun}
                    onBack={pageLayers.back}
                    onHome={() => setActiveTab('feed')}
                    onOpenProfile={handleNavigateToUserProfile}
                  />
                </React.Suspense>
              </ErrorBoundary>
            )}
          </PageLayerSlot>
        ))}
      </main>

      {/* 3. Right Desktop Sidebar (Registered People & Community) */}
      <aside className={`${pageTab === 'music' || pageTab === 'games' ? 'hidden' : 'hidden lg:flex'} flex-col w-[280px] 2xl:w-[340px] 3xl:w-[380px] h-[92vh] sticky top-6 space-y-6 shrink-0 select-none ${pageTab === 'feed' ? '' : 'xl:mr-auto'}`} data-testid="desktop-people-panel">
        {/* Community People Directory: fills the sidebar from the top down to the footer links, and scrolls when there are more people */}
        <div className="bg-zinc-900/40 p-5 rounded-[28px] border border-white/5 shadow-xl backdrop-blur-md flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between mb-3.5 shrink-0">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-red-500" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">NOOB Members</h3>
            </div>
            {featOn('explore') && (
              <button
                onClick={() => setActiveTab('explore')}
                className="text-[10px] font-semibold text-red-400 hover:underline cursor-pointer"
              >
                Explore all
              </button>
            )}
          </div>

          <HintedScroll wrapClassName="flex-1 min-h-0 flex flex-col" className="space-y-3.5 flex-1 min-h-0 overflow-y-auto overscroll-contain no-scrollbar pr-1" testId="desktop-people-scroll" fade="var(--page, #000)" compact label="Scroll down for more people">
            {otherUsers.length === 0 ? (
              <div className="text-center py-4 text-xs text-zinc-500">
                You are the first member! Invite friends to sign up.
              </div>
            ) : (
              otherUsers.slice(0, 60).map((user) => (
                <div key={user.id} className="flex items-center justify-between gap-2">
                  <div
                    onClick={() => handleNavigateToUserProfile(user)}
                    className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
                    title={`View @${user.username}'s profile`}
                  >
                    <img
                      src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&auto=format&fit=crop&q=80'}
                      alt={user.username}
                      className="w-8 h-8 rounded-full object-cover ring-1 ring-white/10 group-hover:ring-red-500"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-bold text-white truncate block group-hover:text-red-400">
                          {user.displayName || user.username}
                        </span>
                        {user.isVerified && <VerifiedBadge size="xs" />}
                      </div>
                      <span className="text-[10px] text-zinc-500 truncate block">
                        @{user.username}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => handleToggleFollowUser(user.id)}
                    className={`px-3 py-1 rounded-full text-[10px] font-bold transition-all cursor-pointer shrink-0 ${
                      user.isFollowing
                        ? 'bg-zinc-800 text-zinc-300 hover:text-pink-400'
                        : user.isFollowRequested
                        ? 'bg-purple-950 text-purple-300 border border-purple-500/40'
                        : 'bg-gradient-to-r from-[#ff4e6a] to-[#ff758c] text-white hover:opacity-90 shadow-sm'
                    }`}
                  >
                    {user.isFollowing ? 'Noobed' : user.isFollowRequested ? 'Requested' : user.accountType === 'private' ? 'Request' : 'Noob'}
                  </button>
                </div>
              ))
            )}
          </HintedScroll>
        </div>

        {/* Minimal Sophisticated Footer Links */}
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-zinc-500 text-[10px] px-2 shrink-0">
          <button onClick={() => setShowPrivacyModal(true)} className="hover:underline cursor-pointer">
            Privacy Policy
          </button>
          <span>•</span>
          <button onClick={() => setShowTermsModal(true)} className="hover:underline cursor-pointer">
            Terms & Conditions
          </button>
          {featOn('explore') && (
            <>
              <span>•</span>
              <span onClick={() => setActiveTab('explore')} className="hover:underline cursor-pointer">
                Explore People
              </span>
            </>
          )}
          <span>•</span>
          <a href="/noob-features" className="hover:underline cursor-pointer" data-testid="footer-features">NOOB Features</a>
          <div className="w-full text-zinc-600 text-[9px] mt-1">
            © 2026 NOOB • Fun & Connecting People
          </div>
        </div>
      </aside>

      {showQuickSwitchSheet && <SwitchAccountModal onClose={() => setShowQuickSwitchSheet(false)} />}
      {quickSwitchMessage && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-24 z-[130] px-4 py-2 rounded-full bg-zinc-900/95 border border-white/15 text-white text-xs font-bold shadow-lg" role="status" data-testid="quick-switch-message">{quickSwitchMessage}</div>
      )}

      {/* Bottom navigation bar (phones and tablets; computers have the side menu) */}
      <FloatingNavBar
        activeTab={activeTab}
        onSelectTab={handleSelectNavTab}
        onPressTab={(tab) => { const hit = TAB_PRELOADS.find(([t]) => t === tab); if (hit) void hit[1]().catch(() => {}); }}
        userAvatar={currentUser.avatar}
        unreadChatCount={unreadChatCount}
        badges={navBadges}
        hideOnMobile={(activeTab === 'chat' && chatConversationOpenOnMobile && pageLayers.layers.length === 0) || (activeTab === 'reels' && pageLayers.layers.length === 0)}
      />

      {activeTab !== 'chat' && activeTab !== 'reels' && <BackToTop />}

      {/* Floating AI Customer Support Quick-Trigger Button (Bottom Right - hidden in Chat to prevent input overlap, hidden in Reels since it sits right on top of the mute/sound toggle there) */}
      {activeTab !== 'chat' && activeTab !== 'reels' && featOn('support') && (
        <button
          onClick={() => { setSupportSeed(''); setShowCustomerSupportModal(true); }}
          className="noob-buddy-btn fixed bottom-24 lg:bottom-8 right-4 sm:right-8 z-40 w-16 h-16 flex items-end cursor-pointer group"
          title="Open NOOB Support"
          aria-label="Open NOOB Support"
          data-testid="support-buddy"
        >
          {/* the NOOB support character (no background), always moving a little; a tap opens the help page */}
          <img
            src="/noob-support-circle.webp"
            alt=""
            width={64}
            height={64}
            draggable={false}
            className="noob-buddy w-16 h-16 rounded-full object-cover select-none pointer-events-none shadow-[0_4px_14px_rgba(0,0,0,0.55)]"
          />
        </button>
      )}

      {wideScreen && !showCustomerSupportModal && activeTab !== 'chat' && activeTab !== 'reels' && featOn('support') && (
        <SupportPopup
          open
          onSend={(text) => { setSupportSeed(text); setShowCustomerSupportModal(true); }}
          onMore={() => { setSupportSeed(''); setShowCustomerSupportModal(true); }}
        />
      )}

      {/* The animated receipt of any payment just made (components/Payments, utils/paymentReceipt.ts) */}
      <PaymentReceiptHost />

      {/* --- MODALS --- */}
      {/* 0. AI Customer Support Modal */}
      {showCustomerSupportModal && (
        <React.Suspense fallback={<LazyFallback />}>
          <CustomerSupportModal
            currentUser={currentUser}
            initialMessage={supportSeed || undefined}
            onUserUpdated={(u) => setCurrentUser(u)}
            onClose={() => { setShowCustomerSupportModal(false); setSupportSeed(''); }}
          />
        </React.Suspense>
      )}

      {/* 0.5 Find Friends from Contacts (native app only, shown once per install) */}
      {showFindFriendsModal && currentUser && (
        <React.Suspense fallback={null}><FindFriendsModal
          currentUser={currentUser}
          registeredUsers={registeredUsers}
          onClose={() => setShowFindFriendsModal(false)}
          onToggleFollowUser={handleToggleFollowUser}
        /></React.Suspense>
      )}

      {/* 0.6 Push notification soft-ask (website only, shown once per browser) */}
      {showPushPrompt && <PushNotificationPrompt onDone={() => setShowPushPrompt(false)} />}
      <MiniToast />
      {currentUser && <TimeReminder />}
      {currentUser && <LoginApprovalNudge userId={currentUser.id} />}
      {currentUser && <NativeUpdateBanner />}
      {currentUser && <AndroidAppPrompt />}
      {currentUser && <RenditionStrip />}
      <InAppBrowserHost />
      <NoobDrawHost currentUser={currentUser} onUserUpdated={(u) => setCurrentUser(u)} />
      {/* NOOB Lenses: a picture with a face filter goes into the normal Post / Story creator (nothing is published from the camera itself) */}
      <LensHost onUse={(file, target) => {
        if (target === 'story') { setPickedStoryFile(file); setShowCreateStoryModal(true); }
        else { setPickedFile(file); setCreateKind('post'); }
      }} />
      {/* Buddy Booth: a picture with a buddy next to you goes into the normal Post / Story / Reel creator (the booth itself sends nothing anywhere) */}
      <BoothHost onUse={(file, target) => {
        closeBooth();
        if (target === 'story') { setPickedStoryFile(file); setShowCreateStoryModal(true); }
        else { setPickedFile(file); setCreateKind(target); }
      }} />
      {/* Family Map: rooms where a family or friends see each other live on a map (opened from the Home menu; the same map is also the page /family) */}
      <FamilyHost lockUser={currentUser} />
      <FamilyTracker />
      <TeamJoinHost currentUser={currentUser} />

      {/* 1. Fullscreen Story Viewer */}
      {activeStoryViewerIndex !== null && storyViewerStories[activeStoryViewerIndex] && (
        <React.Suspense fallback={null}><StoryViewerModal
          stories={storyViewerStories}
          initialIndex={activeStoryViewerIndex}
          onClose={() => { setActiveStoryViewerIndex(null); setStoryPeek(false); }}
          currentUser={currentUser}
          peek={storyPeek}
          onStoryViewed={handleStoryViewed}
          onAddComment={handleAddStoryComment}
          onToggleLike={handleToggleStoryLike}
          onDeleteStory={handleDeleteStory}
          onNavigateToProfile={handleNavigateToUserProfile}
          onNavigateToHashtag={(tag) => {
            setActiveStoryViewerIndex(null);
            setPendingExploreSearch(tag);
            setActiveTab('explore');
          }}
        /></React.Suspense>
      )}

      {/* App lock: Face ID / fingerprint before NOOB or a chosen page opens (Settings and activity > App lock) */}
      <AppLockGate user={currentUser} activeTab={activeTab} onLeave={() => setActiveTab('feed')} />

      {/* 2. Story Creation Modal */}
      {showStoryCamera && (
        <React.Suspense fallback={null}><StoryCameraScreen
          onClose={() => setShowStoryCamera(false)}
          onFile={(file) => { setPickedStoryFile(file); setShowStoryCamera(false); setShowCreateStoryModal(true); }}
          onSwitchMode={(mode) => {
            setShowStoryCamera(false);
            if (mode === 'post') setCreateKind('post');
            else { try { sessionStorage.setItem('noob_open_instant', '1'); } catch { /* the chat page opens normally */ } setActiveTab('chat'); window.dispatchEvent(new CustomEvent('noob-open-instant')); }
          }}
        /></React.Suspense>
      )}

      {showCreateStoryModal && (
        <React.Suspense fallback={null}><CreateStoryModal
          initialFile={pickedStoryFile}
          avatar={currentUser.avatar}
          onClose={() => { setShowCreateStoryModal(false); setPickedStoryFile(null); }}
          onSubmitStory={handleCreateStory}
          allUsers={registeredUsers}
        /></React.Suspense>
      )}

      {homeCompose === 'anon' && <React.Suspense fallback={null}><AnonComposer onClose={() => setHomeCompose(null)} /></React.Suspense>}
      {homeCompose === 'poll' && <React.Suspense fallback={null}><PollComposer onClose={() => setHomeCompose(null)} /></React.Suspense>}
      {/* 3. Create: what to make (like Instagram's Create sheet) ... */}
      {showPostCreationModal && (
        <React.Suspense fallback={null}><CreateChooser
          live={hostIsLive ? { onReturn: () => { setShowPostCreationModal(false); setLiveMinimized(false); }, onEnd: () => void endHostLive(), ending: endingLive } : undefined}
          onClose={() => setShowPostCreationModal(false)}
          onPick={(kind) => {
            setShowPostCreationModal(false);
            if (kind === 'post' || kind === 'reel' || kind === 'thought') setCreateKind(kind);
            else if (kind === 'story') setShowStoryCamera(true);
            else if (kind === 'lenses') { if (featOn('lenses')) openLenses(); }
            else if (kind === 'video') setShowUploadVideoModal(true);
            else if (kind === 'live') handleGoLiveTap();
            else if (kind === 'anon' || kind === 'poll') { setActiveTab('feed'); setHomeCompose(kind); }   // an anonymous thought or a poll: written here, shown on Home
          }}
        /></React.Suspense>
      )}

      {/* ... and the Post / Reel / Thought creator: pick, edit, details */}
      {createKind && (
        <React.Suspense fallback={null}><PostCreationModal
          key={createKind}
          initialType={createKind}
          initialAudio={createSound}
          initialFile={pickedFile}
          currentUser={currentUser}
          allUsers={registeredUsers}
          onClose={() => { setCreateKind(null); setCreateSound(null); setPickedFile(null); }}
          onSubmitPost={handleCreatePostOrReel}
        /></React.Suspense>
      )}

      {/* 3b. Long-form Video Upload Modal (Home tab's "+") */}
      {showUploadVideoModal && (
        <React.Suspense fallback={<LazyFallback />}>
          <UploadVideoModal
            onClose={() => setShowUploadVideoModal(false)}
            onUploaded={(video) => {
              setShowUploadVideoModal(false);
              setVideosRefreshKey((k) => k + 1);
              if (video) { setActiveTab('feed'); announceMixItem({ kind: 'video', at: video.createdAt || new Date().toISOString(), video }); }   // the new video shows at the top of Home
            }}
          />
        </React.Suspense>
      )}

      {showGoLiveHost && (
        <React.Suspense fallback={<LazyFallback />}>
          <LiveStreamView
            currentUser={currentUser}
            mode="host"
            minimized={liveMinimized}
            onMinimize={() => setLiveMinimized(true)}
            onStateChange={(phase, id) => setLiveInfo({ phase, id })}
            onClose={closeHostLive}
          />
        </React.Suspense>
      )}

      {/* While the live is minimized: you are still live — a way back and a button to turn it off */}
      {hostIsLive && liveMinimized && (
        <div
          data-testid="live-bar"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--nav-h)+0.75rem)] z-40 w-[92%] max-w-[420px] flex items-center gap-2 rounded-2xl bg-zinc-950/95 border border-red-500/50 shadow-2xl backdrop-blur-xl pl-3 pr-2 py-2"
        >
          <span className="relative flex w-2.5 h-2.5 shrink-0"><span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-70" /><span className="relative w-2.5 h-2.5 rounded-full bg-red-500" /></span>
          <span className="flex-1 min-w-0 text-sm font-bold text-white truncate">You are live</span>
          <button onClick={() => setLiveMinimized(false)} className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">Return</button>
          <button onClick={() => void endHostLive()} disabled={endingLive} className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
            {endingLive ? 'Ending…' : 'Turn off live'}
          </button>
        </div>
      )}

      {showLiveLoungeUpsell && (
        <React.Suspense fallback={<LazyFallback />}>
          <LiveLoungePage
            currentUser={currentUser}
            allUsers={registeredUsers}
            initialRoomId={liveLoungeInviteRoomId || undefined}
            initialJoinCode={sharedLiveLoungeCode || undefined}
            initialJoinPasscode={sharedLiveLoungePasscode || undefined}
            initialMeetingId={liveLoungeMeetingId || undefined}
            onClose={() => { setShowLiveLoungeUpsell(false); setLiveLoungeInviteRoomId(null); setSharedLiveLoungeCode(null); setSharedLiveLoungePasscode(null); setLiveLoungeMeetingId(null); }}
            onUserUpdated={(u) => setCurrentUser(u)}
          />
        </React.Suspense>
      )}

      {showNoobAiPage && (
        <React.Suspense fallback={<LazyFallback />}>
          <NoobAiPage onClose={() => setShowNoobAiPage(false)} isMainAdmin={isMainAdmin(currentUser)} />
        </React.Suspense>
      )}

      {showWalletModal && (
        <React.Suspense fallback={<LazyFallback />}>
          <AccountsStatisticsModal
            currentUser={currentUser}
            allUsers={registeredUsers}
            onClose={() => setShowWalletModal(false)}
            onUserUpdated={(u) => setCurrentUser(u)}
          />
        </React.Suspense>
      )}

      {showSubscriptionsModal && (
        <React.Suspense fallback={<LazyFallback />}>
          <ProFeaturesModal
            currentUser={currentUser}
            onClose={() => { setShowSubscriptionsModal(false); setProLink(null); }}
            onUserUpdated={(u) => setCurrentUser(u)}
            allUsers={registeredUsers}
            focusTier={proLink?.tier}
            focusBilling={proLink?.billing}
          />
        </React.Suspense>
      )}

      {/* 4. Professional Dashboard Modal */}
      {showProfessionalDashboardModal && (
        <React.Suspense fallback={<LazyFallback />}>
          <ProfessionalDashboardModal
            currentUser={currentUser}
            onClose={() => setShowProfessionalDashboardModal(false)}
            onUserUpdated={(u) => setCurrentUser(u)}
          />
        </React.Suspense>
      )}

      {/* 6. Notifications & Following Activity Modal */}
      {showNotificationsModal && (
        <React.Suspense fallback={null}><NotificationsModal
          currentUser={currentUser}
          notifications={notifications}
          notificationSettings={notificationSettings}
          onUpdateSettings={setNotificationSettings}
          onAcceptFollowRequest={handleAcceptFollowRequest}
          onDeclineFollowRequest={handleDeclineFollowRequest}
          onFollowBack={handleToggleFollowUser}
          onRespondSuggestedUser={handleRespondSuggestedUser}
          onClearAll={handleClearAllNotifications}
          onDeleteOne={handleDeleteNotification}
          onClose={() => setShowNotificationsModal(false)}
          onNavigateToUser={(username) => { setShowNotificationsModal(false); void openMentionProfile(username); }}
          onOpenScratchCard={(id) => setActiveScratchCardId(id)}
          onOpenMix={(kind, id) => { setShowNotificationsModal(false); openFun(kind === 'poll' ? { feature: 'polls', target: id.toLowerCase() } : { feature: 'thought', target: id.toLowerCase() }); }}
          onOpenChat={(chatId) => {
            setPendingChatId(chatId);
            setActiveTab('chat');
            setShowNotificationsModal(false);
          }}
          onOpenLiveLoungeInvite={(roomId) => {
            setLiveLoungeInviteRoomId(roomId);
            setLiveLoungeMeetingId(null);
            setShowLiveLoungeUpsell(true);
            setShowNotificationsModal(false);
          }}
          onOpenLiveLoungeMeeting={(meetingId) => {
            setLiveLoungeInviteRoomId(null);
            setSharedLiveLoungeCode(null);
            setLiveLoungeMeetingId(meetingId);
            setShowLiveLoungeUpsell(true);
            setShowNotificationsModal(false);
          }}
        /></React.Suspense>
      )}

      {showProIconPrompt && currentUser && (
        <React.Suspense fallback={null}><ProIconPrompt
          onNo={() => setShowProIconPrompt(false)}
          onYes={() => { setIconChoice('pro-black'); void applyAppIcon(currentUser.proTier); setShowProIconPrompt(false); }}
        /></React.Suspense>
      )}

      {birthdayPick && currentUser && (
        <React.Suspense fallback={null}><BirthdayPopup
          name={(currentUser.displayName || currentUser.username || '').trim().split(/\s+/)[0] || 'friend'}
          age={ageToday(currentUser.dateOfBirth, new Date())}
          wish={wishFor(new Date().getFullYear(), ageToday(currentUser.dateOfBirth, new Date()))}
          cardId={birthdayPick.cardId}
          onScratch={(id) => setActiveScratchCardId(id)}
          onClose={() => setBirthdayPick(null)}
        /></React.Suspense>
      )}

      {activeScratchCardId && (
        <React.Suspense fallback={null}><ScratchCardModal
          scratchCardId={activeScratchCardId}
          onClose={() => setActiveScratchCardId(null)}
          onUserUpdated={(u) => setCurrentUser(u)}
        /></React.Suspense>
      )}

      {/* 7. Status Note & Music Snippet Modal */}
      {showStatusNoteModal && (
        <React.Suspense fallback={null}><StatusNoteModal
          currentUser={currentUser}
          onClose={() => setShowStatusNoteModal(false)}
          onSaveNote={handleUpdateStatusNote}
        /></React.Suspense>
      )}

      {/* 8. Legal Modals */}
      {showTermsModal && (
        <React.Suspense fallback={null}><TermsAndConditions onClose={() => setShowTermsModal(false)} /></React.Suspense>
      )}
      {showPrivacyModal && (
        <React.Suspense fallback={null}><PrivacyPolicy onClose={() => setShowPrivacyModal(false)} /></React.Suspense>
      )}

      {/* 9. Direct 1v1 Game Play Modal */}
      {gameToPlay && (
        <React.Suspense fallback={<LazyFallback />}>
          <GamePlayModal
            game={gameToPlay.game}
            currentUser={currentUser}
            allUsers={registeredUsers}
            initialChallenger={gameToPlay.challenger}
            initialRoomCode={gameToPlay.roomCode}
            onClose={() => setGameToPlay(null)}
            onPointsUpdated={(_pointsEarned, totalPoints) => {
              setCurrentUser((prev) => (prev ? { ...prev, noobPoints: totalPoints } : prev));
            }}
          />
        </React.Suspense>
      )}
    </div>
    </FeatureFlagsContext.Provider>
  );
}
