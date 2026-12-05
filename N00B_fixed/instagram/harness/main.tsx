// @ts-nocheck
// NOOB visual harness (dev only, see harness/README.md): renders signed-in pages with a fake login and a fake backend.
// Order matters: the fake login and the fake fetch are installed FIRST, the app's own modules are imported afterwards (dynamic imports below).
import { FAKE_USER_ID, makeUser, rpcMocks, tableMocks } from './mocks';

const q = new URLSearchParams(window.location.search);
const page = q.get('page') || 'menu';
const theme = q.get('theme') === 'light' ? 'light' : 'dark';
const phone = q.get('phone') === '1';
const state = (['full', 'empty', 'loading', 'error'].includes(q.get('state') || '') ? q.get('state') : 'full') as 'full' | 'empty' | 'loading' | 'error';
const admin = q.get('admin') === '1';
const voted = q.get('voted') === '1';
const target = q.get('target') || undefined;
const signedOut = q.get('user') === '0';
const user = makeUser(admin);

// ---- 1. what public/theme-init.js and the phone-edge rules do in the real app
const root = document.documentElement;
try { localStorage.setItem('noob_theme', theme); } catch { /* storage blocked */ }
root.setAttribute('data-theme', theme);
root.setAttribute('data-theme-pref', theme);
const envName = q.get('env') || 'ios';   // phone=1&env=android | ios (default) | ioslight (a phone page with no phone-edge: iOS light, the browser keeps its own bar)
if (phone && envName === 'ioslight') {
  root.style.setProperty('--h-sat', '0px'); root.style.setProperty('--h-sab', '34px');
} else if (phone) {
  if (envName === 'android') root.classList.add('phone-android');
  root.classList.add('phone-edge');                       // the page is drawn under the clock; html.phone-edge rules in src/index.css
  root.style.setProperty('--h-sat', '47px');              // env(safe-area-inset-top) / bottom are rewritten to these by vite.harness.config.ts
  root.style.setProperty('--h-sab', '34px');
  root.style.setProperty('--safe-area-inset-top', '47px');
  root.style.setProperty('--sat', '47px');
}
document.body.classList.toggle('light', theme === 'light');
try { localStorage.setItem('noob.devicePrefs.v1', JSON.stringify(q.get('doodle') === '0' ? { doodleBackground: false } : {})); } catch { /* storage blocked */ }   // &doodle=0 = the app's own "doodle background" switch off (utils/devicePrefs.ts)
//   // hides the faint wallpaper pattern behind pages (the app's own switch)

// ---- 2. a fake, non-expired login in the place the app reads it (src/services/tabSessions.ts)
const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;
const accessToken = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: FAKE_USER_ID, role: 'authenticated', aud: 'authenticated', exp })}.harness`;
const authUser = { id: FAKE_USER_ID, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: { provider: 'email' }, user_metadata: { username: user.username }, created_at: new Date(Date.now() - 400 * 864e5).toISOString() };
const session = { access_token: accessToken, token_type: 'bearer', expires_in: 10 * 365 * 24 * 3600, expires_at: exp, refresh_token: 'harness-refresh-token', user: authUser };
try {
  if (!signedOut) {
    localStorage.setItem(`noob_session_v1_${FAKE_USER_ID}`, JSON.stringify(session));
    localStorage.setItem('noob_last_account_v1', FAKE_USER_ID);
    sessionStorage.setItem('noob_tab_account_v1', FAKE_USER_ID);
  } else {
    localStorage.removeItem(`noob_session_v1_${FAKE_USER_ID}`);
    sessionStorage.setItem('noob_tab_account_v1', '');
  }
} catch { /* storage blocked: the pages then see no login */ }

// ---- 3. the fake backend: every request to the Supabase host is answered here
const SB = String(import.meta.env.VITE_SUPABASE_URL || 'https://harness.invalid').replace(/\/+$/, '');
const realFetch = window.fetch.bind(window);
const ctx = { state, admin, voted, user };
const NEVER = ['fun_can_manage', 'get_app_settings', 'is_account_suspended', 'form_role', 'ask_my_settings'];   // not delayed / failed by ?state=
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(status === 204 ? null : JSON.stringify(body ?? null), { status, headers: { 'content-type': 'application/json', ...headers } });
const warned = new Set<string>();
const warn = (kind: string, name: string) => { const k = kind + name; if (!warned.has(k)) { warned.add(k); console.warn(`[harness] no mock for ${kind} "${name}"`); } };
(window as any).__harnessLog = [];

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : null;
  const href = req ? req.url : String(input);
  if (!href.startsWith(SB)) return realFetch(input as any, init);
  const url = new URL(href);
  const method = (init?.method || req?.method || 'GET').toUpperCase();
  const path = url.pathname;
  let body: any = init?.body ?? undefined;
  if (req && body === undefined) { try { body = await req.clone().text(); } catch { body = undefined; } }
  let args: any = {};
  if (typeof body === 'string' && body) { try { args = JSON.parse(body); } catch { args = {}; } }
  const headers = new Headers(init?.headers || req?.headers || {});
  (window as any).__harnessLog.push(`${method} ${path}${url.search}`);

  if (path.startsWith('/auth/v1/')) {
    if (path.endsWith('/logout')) return json(null, 204);
    if (path.endsWith('/user')) return json(authUser);
    if (path.endsWith('/token')) return json(session);
    return json({});
  }
  if (path.startsWith('/rest/v1/rpc/')) {
    const fn = decodeURIComponent(path.slice('/rest/v1/rpc/'.length));
    const mock = rpcMocks[fn];
    if (!NEVER.includes(fn)) {
      if (state === 'loading') return new Promise<Response>(() => undefined);
      if (state === 'error') return json({ message: 'Harness: forced error (?state=error)', code: 'HX000', details: null, hint: null }, 500);
    }
    if (!mock) { warn('rpc', fn); return json(null); }
    try { return json(mock(args, ctx) ?? null); } catch (e) { console.error('[harness] mock for rpc "' + fn + '" threw', e); return json({ message: 'Harness mock threw: ' + (e as Error).message, code: 'HX001' }, 500); }
  }
  if (path.startsWith('/rest/v1/')) {
    const table = decodeURIComponent(path.slice('/rest/v1/'.length));
    if (state === 'loading') return new Promise<Response>(() => undefined);
    if (state === 'error') return json({ message: 'Harness: forced error (?state=error)', code: 'HX000' }, 500);
    if (method !== 'GET' && method !== 'HEAD') return json(Array.isArray(args) ? args : [args], method === 'POST' ? 201 : 200);
    const mock = tableMocks[table];
    if (!mock) { warn('table', table); return json([]); }
    const rows = mock(url.searchParams, ctx) || [];
    if (/vnd\.pgrst\.object/.test(headers.get('accept') || '')) return rows.length ? json(rows[0]) : json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains 0 rows' }, 406);
    return json(rows, 200, { 'content-range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` });
  }
  if (path.startsWith('/functions/v1/')) {
    // ?giphy=1: pretend the online GIF library is switched on (30 per page, endless), to test the picker's online mode
    try {
      const b = JSON.parse(String(init?.body || '{}'));
      if (b.action === 'gifs' && new URLSearchParams(location.search).has('giphy')) {
        const ids = b.kind === 'stickers' ? ['10a8AOSeP6Rqfu', 'DH1Au7j1gCGxGOkvUm', 'vS8deMiryn69PFGwJQ', '4VSJeMhJo0Smk1gBbJ', 'ibjOWWBs0x3c2syap9'] : ['hv14mGOF3MY7wDKPkE', 'oYtVHSxngR3lC', '13n7XeyIXEIrbG', 'ji6zzUZwNIuLS', '7Wcyq7KvKFNTO'];
        const off = Number(b.offset) || 0;
        return json({ configured: true, more: off < 90, gifs: Array.from({ length: 30 }, (_, i) => { const id = ids[(off + i) % ids.length]; return { id: `${b.kind}-${b.q}-${off + i}`, title: `${b.q || 'Trending'} ${off + i + 1}`, url: `https://i.giphy.com/media/${id}/giphy.gif`, preview: `https://i.giphy.com/media/${id}/200w.gif` }; }) });
      }
    } catch { /* not JSON */ }
    warn('function', path.slice('/functions/v1/'.length)); return json({});
  }
  if (path.startsWith('/storage/v1/')) return json({ message: 'Harness: storage is not available' }, 404);
  warn('request', method + ' ' + path);
  return json({}, 404);
};

// ---- 4. the app itself (imported only now, so it sees the fake login and the fake fetch)
async function boot() {
  await import('@fontsource/dejavu-sans/latin-400.css');
  await import('@fontsource/dejavu-sans/latin-700.css');
  await import('../src/index.css');
  await import('../src/polish.css');
  await import('../src/utils/devicePrefs.ts');
  if (phone) {   // a touch phone matches (pointer: coarse) / (hover: none); a desktop mouse does not. Make those media rules apply so the phone-only rules (e.g. the fixed .msg-safe-strip) are really active.
    const fake = () => { for (const sh of Array.from(document.styleSheets)) { let rules: CSSRuleList; try { rules = sh.cssRules; } catch { continue; } const walk = (list: CSSRuleList) => { for (const r of Array.from(list)) { if (r instanceof CSSMediaRule) { if (/pointer:\s*coarse|hover:\s*none/.test(r.media.mediaText) && !/hover:\s*hover|pointer:\s*fine/.test(r.media.mediaText)) r.media.mediaText = 'all'; walk(r.cssRules); } else if ((r as any).cssRules) walk((r as any).cssRules); } }; walk(rules); } };
    fake(); window.setTimeout(fake, 500); window.setTimeout(fake, 1500);
  }
  const React = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { initTheme } = await import('../src/utils/theme.ts');
  const { installPageFrames } = await import('../src/utils/pageFrames.ts');
  const { startTextFit } = await import('../src/utils/textFit.ts');
  const { initLanguage } = await import('../src/i18n/engine.ts');
  const { ErrorBoundary } = await import('../src/components/ErrorBoundary.tsx');
  const { MusicPlayerProvider } = await import('../src/context/MusicPlayerContext.tsx');
  // Screenshots: by default every CSS animation / transition jumps to its end state (an entrance animation caught half-way looks washed out). &anim=1 keeps them running.
  if (q.get('anim') !== '1') {
    const still = document.createElement('style');
    still.textContent = '*,*::before,*::after{animation-duration:0.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:0s!important;transition-delay:0s!important}';
    document.head.appendChild(still);
  }
  installPageFrames();
  initTheme();
  void initLanguage();
  startTextFit();

  const el = document.getElementById('root')!;
  const noop = () => undefined;
  const h = React.createElement;
  const currentUser = signedOut ? null : user;

  const Menu = () => {
    const pages = [['draw', 'NOOB Draw'], ['games', 'Games'], ['tot', 'This or That'], ['ask', 'Ask Me Anything (inbox)'], ['ask&target=priya.nair', 'Ask Me Anything (someone\'s page)'], ['polls', 'Public Polls'], ['mood', 'Mood Status (slider)'], ['moodclassic', 'Mood Status (picker, notes, lists)'], ['anon', 'Anonymous Messages'], ['studio', 'NOOB Studio'], ['chat', 'Messages (chat list + chats)'], ['forms', 'NOOB Forms (my forms)'], ['userdata&admin=1', "Admin: User's data (green map)"], ['form', 'NOOB Forms (public form)']];
    return h('div', { style: { padding: 20, fontFamily: 'sans-serif', color: theme === 'light' ? '#111' : '#eee' } },
      h('h2', null, 'NOOB visual harness'),
      h('p', null, 'Add &theme=light|dark &phone=1 &state=full|empty|loading|error &admin=1 &voted=1 &user=0 to any link.'),
      ...pages.map(([p, label]) => h('p', { key: p }, h('a', { href: `?page=${p}&theme=${theme}${phone ? '&phone=1' : ''}`, style: { color: 'inherit', textDecoration: 'underline' } }, label))));
  };


  let Page: any = Menu;
  if (page === 'draw') {
    const { NoobDrawPage } = await import('../src/components/Draw/NoobDrawPage.tsx');
    Page = () => { const [me, setMe] = React.useState(currentUser); return h(NoobDrawPage, { currentUser: me, onUserUpdated: setMe, onClose: () => console.info('[harness] onClose') }); };
  } else if (page === 'thought') {
    const { FunHub } = await import('../src/components/Fun/FunHub.tsx');
    Page = () => h(FunHub, { currentUser, location: { feature: 'thought', target: '1ea66c31-37d3-4ece-997c-40ab11c856ee' }, onNavigate: () => undefined, onBack: () => console.info('[harness] onBack'), onHome: () => console.info('[harness] onHome') });
  } else if (['tot', 'ask', 'polls', 'mood', 'forms', 'form'].includes(page)) {
    const { FunHub } = await import('../src/components/Fun/FunHub.tsx');
    const feature = { tot: 'this-or-that', ask: 'ask', polls: 'polls', mood: 'mood', forms: 'forms', form: 'form' }[page];
    Page = () => {
      const [loc, setLoc] = React.useState({ feature, target: target ?? (page === 'form' ? 'cs-f1' : undefined) });
      return h(FunHub, { currentUser, location: loc, onNavigate: setLoc, onBack: () => console.info('[harness] onBack'), onHome: () => console.info('[harness] onHome'), onLogin: () => console.info('[harness] onLogin'), onOpenProfile: (u) => console.info('[harness] onOpenProfile', u?.username) });
    };
  } else if (page === 'moodclassic') {
    const mod = await import('../src/components/Fun/MoodClassic.tsx');
    const MoodClassic = mod.default;
    Page = () => h(MoodClassic, { currentUser, onBack: () => console.info('[harness] onBack'), onLogin: () => console.info('[harness] onLogin'), onOpenProfile: (u) => console.info('[harness] onOpenProfile', u?.username) });
  } else if (page === 'anon') {
    const mod = await import('../src/components/Anonymous/AnonymousMessagesPage.tsx');
    const AnonymousMessagesPage = mod.AnonymousMessagesPage || mod.default;
    Page = () => h(AnonymousMessagesPage, { currentUser, onClose: () => console.info('[harness] onClose'), onLogin: () => console.info('[harness] onLogin') });
  } else if (page === 'chat') {
    // the Messages screen inside the same wrapper App.tsx uses (main.overflow-hidden, body padding-top from html.phone-edge)
    const { ChatView } = await import('../src/components/Chat/ChatView.tsx');
    root.setAttribute('data-page', 'chat');
    Page = () => h(React.Fragment, null,
      h('main', { className: 'relative w-full max-w-[480px] bg-page shadow-2xl flex flex-col min-h-screen md:mx-auto overflow-hidden shrink-0' },
        h(ChatView, { currentUser, onMobileViewChange: noop, onUserUpdated: noop, onNavigateToProfile: (u) => console.info('[harness] profile', u?.username) })),
      // a stand-in for the bottom bar (the real one is fixed, z-40, --nav-h tall)
      h('nav', { id: 'floating-bottom-nav', className: 'fixed bottom-0 left-1/2 -translate-x-1/2 z-40 w-full max-w-[480px] md:hidden', style: { color: '#888', textAlign: 'center', fontSize: 12, paddingTop: 20 } }, 'bottom bar (stand-in)'));
  } else if (page === 'home') {
    // Home (FeedView) with a few made-up posts and stories, to scroll and look at the frosted glass
    await import('../src/components/Feed/home.css');
    const { FeedView } = await import('../src/components/Feed/FeedView.tsx');
    const mk = (i: number) => ({ id: 'hp' + i, userId: 'u' + (i % 4), username: 'person' + (i % 4), displayName: 'Person ' + (i % 4), userAvatar: '', isVerified: i % 2 === 0, caption: 'Post number ' + i, category: 'art', hashtags: [], slides: [{ id: 's' + i, mediaUrl: '', mediaType: 'image' }], likesCount: i * 3, commentsCount: i, createdAt: new Date(Date.now() - i * 3600e3).toISOString(), likedBy: [], savedBy: [], comments: [] }) as any;
    const posts = Array.from({ length: 12 }, (_, i) => mk(i));
    root.setAttribute('data-page', 'home');
    Page = () => h('main', { className: 'relative w-full max-w-[480px] md:max-w-2xl md:mx-auto overflow-hidden shrink-0 pb-24' },
      h(FeedView as any, { currentUser, posts, stories: [], storyTray: { own: { hasStory: false, ring: 'none', startIndex: -1, storyIds: [] }, items: [{ kind: 'story', userId: 'u1', username: 'ana', avatar: '', isVerified: false, ring: 'new', closeFriends: false, startIndex: 0 }, { kind: 'story', userId: 'u2', username: 'ben', avatar: '', isVerified: false, ring: 'seen', closeFriends: false, startIndex: 1 }], viewerStories: [] }, onToggleLike: noop, onToggleSave: noop, onOpenStoryViewer: noop, onOpenCreateStory: noop, onOpenNotifications: noop, onRefreshFeed: noop, onOpenTab: noop }));
  } else if (page === 'explore') {
    // Explore: the people list comes from the mocks (search_users)
    const { ExploreView } = await import('../src/components/Explore/ExploreView.tsx');
    Page = () => h(ExploreView, { currentUser, posts: [], reels: [], onSelectPost: noop, onSelectReel: noop, onStartChat: noop, onNavigateToUserProfile: noop, onToggleFollowUser: async () => undefined });
  } else if (page === 'settings') {
    // Settings and activity; &open=<page id> opens that page straight away (the hub itself has no deep link, so it is clicked open after the first paint)
    const { SettingsHub } = await import('../src/components/Settings/SettingsHub.tsx');
    const actions = new Proxy({}, { get: () => () => console.info('[harness] settings action') });
    Page = () => h(SettingsHub, { ctx: { currentUser, allUsers: [currentUser], onUserUpdated: noop, actions, isStaff: admin, canLogout: true, canDeleteAccount: true }, onClose: () => console.info('[harness] onClose') });
  } else if (page === 'profile') {
    // a profile: &own=1 for my own; otherwise someone else's. It opens as the picture card.
    const { ProfileView } = await import('../src/components/Profile/ProfileView.tsx');
    const other = { ...currentUser, id: 'other-1', username: 'priya.nair', displayName: 'Priya Nair', followingIds: [currentUser.id], isFollowing: false } as any;
    const own = new URLSearchParams(location.search).get('own') === '1';
    Page = () => h(ProfileView as any, { currentUser, viewingUser: own ? null : other, startWithCard: new URLSearchParams(location.search).get('card') === '1', allUsers: [], posts: [], reels: [], onSelectPost: noop, onUpdateBio: noop, onOpenProfessionalDashboard: noop, onToggleFollowUser: async () => ({ success: true, isFollowing: true, followersCount: 1 }), onGoBack: () => console.info('[harness] back') });
  } else if (page === 'rooms') {
    const { NoobRoomsLobbyView } = await import('../src/components/NoobRooms/NoobRoomsLobbyView.tsx');
    Page = () => h(NoobRoomsLobbyView, { currentUser, onClose: () => console.info('[harness] closed') });
  } else if (page === 'song') {
    const { GuessTheSongView } = await import('../src/components/NoobRooms/GuessTheSongView.tsx');
    Page = () => h(GuessTheSongView, { currentUser, onClose: () => console.info('[harness] closed') });
  } else if (page === 'lounge') {
    // &locked=1 = not unlocked yet (the price page)
    const { LiveLoungePage } = await import('../src/components/Profile/LiveLoungePage.tsx');
    const locked = new URLSearchParams(location.search).get('locked') === '1';
    Page = () => h(LiveLoungePage as any, { currentUser: { ...currentUser, hasLiveLounge: !locked, noobPoints: 2500000 }, allUsers: [], onClose: () => console.info('[harness] closed') });
  } else if (page === 'mform' || page === 'mlist' || page === 'mdetail' || page === 'mjoin') {
    // Live Lounge meeting screens: ?page=mform&m=now|schedule, ?page=mlist (&state=empty), ?page=mdetail, ?page=mjoin
    const q = new URLSearchParams(location.search);
    const people = ['priya.nair', 'kabir.xo', 'ananya.r', 'rohan_k', 'meera.s'].map((u, i) => ({ ...currentUser, id: 'mu' + i, username: u, displayName: u.split(/[._]/)[0], avatar: '' }));
    if (page === 'mform') { const { MeetingForm } = await import('../src/components/Profile/meeting/MeetingForm.tsx'); Page = () => h(MeetingForm as any, { currentUser, allUsers: people, mode: q.get('m') || 'now', onClose: noop, onDone: noop }); }
    else if (page === 'mlist') { const { MeetingList } = await import('../src/components/Profile/meeting/MeetingList.tsx'); Page = () => h(MeetingList as any, { currentUser, allUsers: people, onBack: noop, onOpen: noop, onStart: noop, onJoin: noop, onSchedule: noop }); }
    else if (page === 'mdetail') { const { MeetingDetails } = await import('../src/components/Profile/meeting/MeetingDetails.tsx'); Page = () => h(MeetingDetails as any, { meetingId: 'm1', currentUser, allUsers: people, justCreated: q.get('new') === '1', onBack: noop, onStart: noop, onJoin: noop, onEdit: noop }); }
    else { const { LiveLoungeRoomView } = await import('../src/components/LiveStream/LiveLoungeRoomView.tsx'); Page = () => h(LiveLoungeRoomView as any, { currentUser, mode: q.get('m') || 'join', allUsers: people, onClose: noop }); }
  } else if (page === 'games') {
    // the Games page (the people list is the harness user only; the leaderboard comes from the mocks, or is empty)
    const { GamesView } = await import('../src/components/Games/GamesView.tsx');
    Page = () => h(GamesView, { currentUser, allUsers: [currentUser], onUserUpdated: noop, onNavigateToUserProfile: noop, onBack: () => console.info('[harness] onBack') });
  } else if (page === 'comments') {
    // the comments sheet of a post, as on every screen: ?n=<how many comments>
    await import('../src/components/Feed/home.css');
    await import('../src/components/Common/nzPage.css');   // loaded in the real app: it also styles .cs-sheet (the Create sheet), which once leaked onto the comment sheets
    const { CommentsSheet } = await import('../src/components/Feed/CommentsSheet.tsx');
    Page = () => h('div', { style: { minHeight: '100dvh', background: '#222' } }, h(CommentsSheet, { post: { id: 'post-1', userId: 'someone', username: 'someone', caption: 'x', slides: [] } as any, currentUser, onClose: () => console.info('[harness] closed') }));
  } else if (page === 'support') {
    // the Customer Support page with the Report a problem sheet host, as in main.tsx
    const { CustomerSupportModal } = await import('../src/components/Support/CustomerSupportModal.tsx');
    const { ReportProblemHost } = await import('../src/components/Common/ReportProblemSheet.tsx');
    Page = () => h(React.Fragment, null, h(CustomerSupportModal as any, { currentUser, onClose: () => console.info('[harness] closed') }), h(ReportProblemHost));
  } else if (page === 'shop') {
    const { StorePage } = await import('../src/components/Store/StorePage.tsx');
    Page = () => h(StorePage, { currentUser, onClose: () => console.info('[harness] onClose') });
  } else if (page === 'create') {
    const { CreateChooser } = await import('../src/components/PostCreation/CreateChooser.tsx');
    Page = () => h(CreateChooser, { onClose: () => console.info('[harness] onClose'), onPick: (k) => console.info('[harness] pick', k) });
  } else if (page === 'share') {
    // the Share sheet of a post, over a plain page
    const { SharePostSheet } = await import('../src/components/Common/SharePostSheet.tsx');
    Page = () => h(SharePostSheet, { type: 'post', currentUser, itemId: '00000000-0000-0000-0000-000000000001', ownerUsername: 'someone', ownerId: 'x', onClose: () => console.info('[harness] onClose') } as any);
  } else if (page === 'contentreport') {
    const { ContentReportHost, openContentReport } = await import('../src/components/Common/ContentReportSheet.tsx');
    Page = () => { React.useEffect(() => { openContentReport({ type: 'reel', id: '00000000-0000-0000-0000-000000000001' }); }, []); return h(ContentReportHost); };
  } else if (page === 'reels') {
    // Reels with a made-up video: tap the comment button and the video shrinks above the sheet
    const { ReelsView } = await import('../src/components/Reels/ReelsView.tsx');
    const makeVideo = (hue: number): Promise<string> => new Promise((resolve) => {
      const c = document.createElement('canvas'); c.width = 270; c.height = 480; const g = c.getContext('2d')!;
      const rec = new MediaRecorder((c as any).captureStream(15), { mimeType: 'video/webm' }); const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data); rec.onstop = () => resolve(URL.createObjectURL(new Blob(chunks, { type: 'video/webm' })));
      let t = 0; const timer = setInterval(() => { t++; g.fillStyle = `hsl(${(hue + t * 4) % 360} 70% 45%)`; g.fillRect(0, 0, 270, 480); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText('REEL ' + t, 20, 240); }, 66);
      rec.start(); setTimeout(() => { clearInterval(timer); rec.stop(); }, 4000);
    });
    Page = () => {
      const [urls, setUrls] = React.useState<string[]>([]);
      React.useEffect(() => { void Promise.all([makeVideo(20), makeVideo(200)]).then(setUrls); }, []);
      if (urls.length === 0) return h('p', { style: { color: '#fff', padding: 24 } }, 'making two test videos (4 seconds)...');
      const reels = urls.map((u, i) => ({ id: 'reel-' + i, userId: 'someone', username: 'someone', userAvatar: '', videoUrl: u, thumbnailUrl: '', caption: 'test reel ' + i, hashtags: [], likesCount: 3, commentsCount: 2, viewsCount: 5, isLiked: false, isSaved: false, createdAt: new Date().toISOString() }));
      return h(ReelsView, { reels: reels as any, currentUser, onGoBack: noop, onNavigateToProfile: noop });
    };
  } else if (page === 'home') {
    // Home (the header with the For You / Following switch, the story tray, the topic pills with the Filters button, a few posts); &filter=1 opens the Filters sheet; &fav=1 adds the third tab
    await import('../src/components/Feed/home.css');
    const { FeedView } = await import('../src/components/Feed/FeedView.tsx');
    const { buildStoryTray } = await import('../src/utils/storyTray.ts');
    const pic = (hue: number, label: string): string => { const c = document.createElement('canvas'); c.width = 480; c.height = 600; const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 480, 600); gr.addColorStop(0, `hsl(${hue} 70% 45%)`); gr.addColorStop(1, `hsl(${(hue + 60) % 360} 70% 30%)`); g.fillStyle = gr; g.fillRect(0, 0, 480, 600); g.fillStyle = '#fff'; g.font = 'bold 48px sans-serif'; g.fillText(label, 30, 90); return c.toDataURL('image/jpeg', 0.7); };
    const mkPost = (i: number, extra: object = {}) => ({ id: 'p' + i, userId: 'u' + i, username: 'person' + i, displayName: 'Person ' + i, userAvatar: '', isVerified: i % 2 === 0, caption: 'Post number ' + i, createdAt: new Date(Date.now() - i * 3600_000).toISOString(), slides: [{ id: 's' + i, mediaUrl: pic(i * 70, 'POST ' + i), mediaType: 'image' }], likesCount: i * 3, commentsCount: i, sharesCount: 0, savesCount: 0, isLiked: i === 2, isSaved: false, isDisliked: false, hashtags: i % 2 ? ['tech'] : [], ...extra });
    const posts = [1, 2, 3, 4].map((i) => mkPost(i));
    const tray = buildStoryTray([], [], (currentUser as any)?.id || '', new Set<string>(), new Set<string>());
    if (q.get('fav') === '1') { try { localStorage.setItem('noob_favourites_v1', JSON.stringify(['u1'])); } catch { /* none */ } }
    Page = () => h(FeedView as any, {
      currentUser, posts, stories: [], storyTray: tray, onToggleLike: noop, onToggleSave: noop, onToggleArchive: noop, onToggleComments: noop, onToggleLikeCount: noop, onDeletePost: noop,
      onOpenStoryViewer: noop, onOpenCreateStory: noop, onOpenStatusNoteModal: noop, onOpenNotifications: noop, onRefreshFeed: noop, onOpenTab: noop, allUsers: [], onNavigateToProfile: noop
    });
  } else if (page === 'birthday') {
    // the birthday box: &card=0 = no scratch card (only the wish)
    const { BirthdayPopup } = await import('../src/components/Modals/BirthdayPopup.tsx');
    Page = () => h(BirthdayPopup as any, { name: 'Aarav', age: 18, wish: 'Happy 18th birthday! May your day be full of laughter, your people close and your dreams a little closer. We are so glad you are part of NOOB.', cardId: q.get('card') === '0' ? undefined : 'card-1', onScratch: (id: string) => console.info('[harness] scratch', id), onClose: () => console.info('[harness] close') });
  } else if (page === 'lensgrid') {
    // every lens drawn on the made-up face of the lens list (the very code the camera uses): &group=animals|funny|beauty|party|looks|all, &size=150
    const { LENSES, lensesIn } = await import('../src/lenses/catalog.ts');
    const { lensThumb } = await import('../src/lenses/scene.ts');
    const group = (q.get('group') || 'all') as any, size = Number(q.get('size') || 150);
    Page = () => h('div', { style: { display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))`, gap: 8, padding: 8, background: '#111', color: '#ddd', font: '11px sans-serif' } },
      ...(group === 'all' ? LENSES : lensesIn(group)).map((l: any) => h('div', { key: l.id, style: { textAlign: 'center' } }, h('img', { src: lensThumb(l, size), width: size, height: size, style: { borderRadius: 12, display: 'block' } }), l.name)));
  } else if (page === 'avatar3d') {
    // one 3D avatar as the Avatars page shows it: &id=nova, &bg=%2302c8e2
    const mod = await import('../src/components/Avatars/AvatarModel3D.tsx');
    const AvatarModel3D = (mod as any).default || (mod as any).AvatarModel3D;
    const id = q.get('id') || 'nova', bg = q.get('bg') || '#02c8e2';
    Page = () => h('div', { style: { position: 'fixed', inset: 0, background: bg } }, h(AvatarModel3D, { src: `/avatars/${id}.glb`, name: id, calm: true }));
  } else if (page === 'featured') {
    // NOOB's own posts on Home (3D model + picture) with the like / comment / share / repost / save bar
    await import('../src/components/Feed/home.css');
    const hm = await import('../src/components/Feed/HomeMix.tsx');
    const { FEATURED_POSTS } = await import('../src/data/featuredPosts.ts');
    Page = () => h('div', { style: { maxWidth: 480, margin: '0 auto', padding: '16px 0' } }, ...FEATURED_POSTS.map((f: any) => h(hm.HomeMixCard, { key: f.id, item: { kind: 'featured', at: f.at, featured: f }, currentUser, canManage: false, onRemoved: () => {}, onPollChanged: () => {} })));
  } else if (page === 'proicon') {
    // "Feel the Pro privilege" (after upgrading to NOOB Pro, Android app only)
    const { ProIconPrompt } = await import('../src/components/Modals/ProIconPrompt.tsx');
    Page = () => h(ProIconPrompt as any, { onYes: () => console.info('[harness] yes'), onNo: () => console.info('[harness] no') });
  } else if (page === 'homemix') {
    // the anonymous thoughts and polls as they sit on Home: the cards with the like / comment / share bar
    await import('../src/components/Feed/home.css');
    const hm = await import('../src/components/Feed/HomeMix.tsx');
    Page = () => {
      const mix = hm.useHomeMix(true, true, 0);
      return h('div', { style: { maxWidth: 480, margin: '0 auto', padding: '16px 0' } }, ...mix.items.slice(0, 4).map((it) => h(hm.HomeMixCard, { key: hm.mixKey(it), item: it, currentUser, canManage: false, onRemoved: mix.remove, onPollChanged: mix.updatePoll })));
    };
  } else if (page === 'feedvideo') {
    // Videos in the posts of Home: three video posts in a column that scrolls; the one that fills the screen plays by itself. The test videos are made here, in the page.
    const { FeedVideoSlot } = await import('../src/components/Feed/FeedVideoSlot.tsx');
    const makeVideo = (label: string, hue: number): Promise<string> => new Promise((resolve) => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 400;
      const g = c.getContext('2d')!;
      const stream = (c as any).captureStream(15);
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => resolve(URL.createObjectURL(new Blob(chunks, { type: 'video/webm' })));
      let t = 0;
      const timer = setInterval(() => { t++; g.fillStyle = `hsl(${(hue + t * 4) % 360} 70% 45%)`; g.fillRect(0, 0, 320, 400); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText(label, 24, 120); g.fillRect(24, 200 + Math.sin(t / 4) * 60, 80, 80); }, 66);
      rec.start();
      setTimeout(() => { clearInterval(timer); rec.stop(); }, 6000);
    });
    Page = () => {
      const [urls, setUrls] = React.useState<string[]>([]);
      React.useEffect(() => { void Promise.all([makeVideo('ONE', 10), makeVideo('TWO', 120), makeVideo('THREE', 220)]).then(setUrls); }, []);
      if (urls.length === 0) return h('p', { style: { color: '#fff', padding: 24 } }, 'making three test videos (6 seconds)...');
      return h('div', { 'data-testid': 'fv-scroll', style: { height: '100dvh', overflowY: 'auto', background: '#0a0a0a', padding: '0 12px' } },
        h('div', { style: { height: 120 } }),
        ...urls.map((u, i) => h('div', { key: i, style: { position: 'relative', width: '100%', aspectRatio: '4 / 5', margin: '0 0 80px', borderRadius: 24, overflow: 'hidden' } },
          h(FeedVideoSlot, { id: 'post-' + i, src: u, autoplay: q.get('autoplay') !== '0' }))),
        h('div', { style: { height: 400 } }));
    };
  } else if (page === 'daily') {
    const { DailyNoobView } = await import('../src/components/Daily/DailyNoobView.tsx');
    Page = () => h(DailyNoobView, { currentUser, onClose: () => console.info('[harness] onClose') });
  } else if (page === 'loader') {
    // the loading page. &steps=0..5 = how many start-up requests are done, &steps=end = ready (100 %), &tracked=0 = the turning ring of a page being fetched
    const { NoobStackLoader } = await import('../src/components/Common/NoobStackLoader.tsx');
    const lp = await import('../src/utils/loadProgress.ts');
    const st = q.get('steps') || '0';
    lp.resetLoadProgress();
    if (st === 'end') { lp.LOAD_STEPS.forEach((k) => lp.markLoadStep(k)); lp.finishLoadProgress(); } else lp.LOAD_STEPS.slice(0, Number(st) || 0).forEach((k) => lp.markLoadStep(k));
    Page = () => h(NoobStackLoader, { mode: 'quick', tracked: q.get('tracked') !== '0', subtitle: q.get('sub') || undefined });
  } else if (page === 'userdata') {
    // the admin page "User's data" (green map). ?state=empty|error|loading, ?denied=1 = the database refuses
    const { AdminUserDataPage } = await import('../src/components/Modals/AdminUserDataPage.tsx');
    Page = () => h(AdminUserDataPage, { onBack: () => console.info('[harness] onBack') });
  } else if (page === 'studio') {
    const studioPath = '../src/components/Studio/StudioApp.tsx'; const mod = await import(/* @vite-ignore */ studioPath);   // (the Studio page moved: the harness no longer stops on it)
    const StudioApp = mod.StudioApp || mod.default;
    const media = q.get('media') || 'image';
    const files: File[] = [];
    try {
      if (media === 'image') {
        const blob = await (await realFetch('/screens/noob-socials-feed-post.jpg')).blob();
        files.push(new File([blob], 'sample-photo.jpg', { type: blob.type || 'image/jpeg' }));
      } else if (media === 'video') {
        files.push(await makeSampleVideo());
      }
    } catch (e) { console.warn('[harness] could not make the sample media', e); }
    Page = () => h(StudioApp, { initialFiles: files, onClose: () => console.info('[harness] onClose'), onUse: (f, t) => console.info('[harness] onUse', f.name, t) });
  }

  createRoot(el).render(h(ErrorBoundary, null, h(MusicPlayerProvider, null, h(Page))));
}

// a 3 s clip drawn on a canvas, so NOOB Studio can be looked at with a video loaded (?media=video)
async function makeSampleVideo(): Promise<File> {
  const c = document.createElement('canvas'); c.width = 540; c.height = 960;
  const g = c.getContext('2d')!;
  const stream = c.captureStream(24);
  const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => { rec.onstop = () => r(); });
  rec.start();
  const t0 = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      const grad = g.createLinearGradient(0, 0, 540, 960); grad.addColorStop(0, `hsl(${(t * 60) % 360},80%,55%)`); grad.addColorStop(1, `hsl(${(t * 60 + 120) % 360},80%,35%)`);
      g.fillStyle = grad; g.fillRect(0, 0, 540, 960);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(270 + Math.cos(t * 3) * 150, 480 + Math.sin(t * 3) * 220, 70, 0, 7); g.fill();
      g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.fillText('NOOB', 270, 140);
      if (t < 3) requestAnimationFrame(tick); else resolve();
    };
    tick();
  });
  rec.stop(); await done;
  return new File([new Blob(chunks, { type: 'video/webm' })], 'sample-clip.webm', { type: 'video/webm' });
}

void boot();
